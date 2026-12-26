'use strict';

  const LEGACY_PBKDF2_ITERATIONS = 100000;
  const CURRENT_PBKDF2_ITERATIONS = 600000;
  // Reserved bounded headroom for future device-vault policy increases.
  // Versioned backup readers below continue to enforce their exact historical values.
  const FUTURE_VAULT_PBKDF2_ITERATIONS = 1200000;
  const KDF_NAME = 'PBKDF2-HMAC-SHA-256';
  const LEGACY_VERSIONED_BACKUP_VERSION = 2;
  const ENCRYPTED_BACKUP_VERSION = 3;
  const SALT_BYTES = 16;
  const IV_BYTES = 12;
  const MIN_PASSWORD_LENGTH = 12;
  const BASE64_CHUNK_BYTES = 16 * 1024;
  const MAX_BASE64_FIELD_LENGTH = 3_000_000;
  const GCM_TAG_BYTES = 16;
  const MAX_PLAINTEXT_BYTES = Math.floor(MAX_BASE64_FIELD_LENGTH * 3 / 4) - GCM_TAG_BYTES;
  const BACKUP_AAD_CONTEXT = 'habit-tracker:encrypted-backup-export';

  function backupAdditionalData(version,kdf,iterations){
    const canonicalHeader = BACKUP_AAD_CONTEXT +
      '|version=' + version +
      '|kdf=' + kdf +
      '|iterations=' + iterations;
    return new TextEncoder().encode(canonicalHeader);
  }

  function u8ToB64(bytes){
    const chunks=[];
    for(let offset=0;offset<bytes.length;offset+=BASE64_CHUNK_BYTES){
      const end=Math.min(offset+BASE64_CHUNK_BYTES,bytes.length);
      chunks.push(String.fromCharCode.apply(null,bytes.subarray(offset,end)));
    }
    return globalThis.btoa(chunks.join(''));
  }

  function b64ToU8(encoded){
    if(typeof encoded!=='string' || encoded.length>MAX_BASE64_FIELD_LENGTH){
      throw new TypeError('Invalid encrypted backup field');
    }
    if(encoded.length===0) return new Uint8Array(0);
    let binary;
    try{
      binary = globalThis.atob(encoded);
    }catch(_error){
      throw new TypeError('Encrypted backup data is corrupted or not valid Base64');
    }
    const bytes = new Uint8Array(binary.length);
    for (let index=0;index<binary.length;index++) bytes[index] = binary.charCodeAt(index);
    return bytes;
  }

  async function deriveKey(password,salt,iterations){
    if(typeof password!=='string') throw new TypeError('Backup password must be text');
    const workFactor=iterations===undefined ? CURRENT_PBKDF2_ITERATIONS : iterations;
    if(workFactor!==LEGACY_PBKDF2_ITERATIONS && workFactor!==CURRENT_PBKDF2_ITERATIONS &&
        workFactor!==FUTURE_VAULT_PBKDF2_ITERATIONS){
      throw new RangeError('Unsupported encrypted backup work factor');
    }
    if(!(salt instanceof Uint8Array) || salt.length!==SALT_BYTES){
      throw new TypeError('Encrypted backup salt is invalid');
    }
    const encoder = new TextEncoder();
    const material = await globalThis.crypto.subtle.importKey(
      'raw',encoder.encode(password),'PBKDF2',false,['deriveKey']
    );
    return globalThis.crypto.subtle.deriveKey(
      {name:'PBKDF2',salt,iterations:workFactor,hash:'SHA-256'},
      material,{name:'AES-GCM',length:256},false,['encrypt','decrypt']
    );
  }

  async function encryptData(plaintext,password){
    if(typeof password!=='string' || password.trim().length<MIN_PASSWORD_LENGTH){
      throw new TypeError('Use an encrypted-backup password with at least 12 characters (excluding leading/trailing spaces)');
    }
    if(typeof plaintext!=='string') throw new TypeError('Backup contents must be text');
    const encodedPlaintext = new TextEncoder().encode(plaintext);
    if(encodedPlaintext.length>MAX_PLAINTEXT_BYTES){
      throw new RangeError('Encrypted backup exceeds the maximum supported size (~2.25 MB). Export an unencrypted JSON backup or reduce stored history.');
    }
    const salt = globalThis.crypto.getRandomValues(new Uint8Array(SALT_BYTES));
    const iv = globalThis.crypto.getRandomValues(new Uint8Array(IV_BYTES));
    const key = await deriveKey(password,salt,CURRENT_PBKDF2_ITERATIONS);
    const ciphertext = await globalThis.crypto.subtle.encrypt(
      {
        name:'AES-GCM',
        iv,
        additionalData:backupAdditionalData(
          ENCRYPTED_BACKUP_VERSION,KDF_NAME,CURRENT_PBKDF2_ITERATIONS
        )
      },
      key,
      encodedPlaintext
    );
    return {
      encrypted:true,
      version:ENCRYPTED_BACKUP_VERSION,
      kdf:KDF_NAME,
      iterations:CURRENT_PBKDF2_ITERATIONS,
      salt:u8ToB64(salt),
      iv:u8ToB64(iv),
      data:u8ToB64(new Uint8Array(ciphertext))
    };
  }

  async function decryptData(encrypted,password){
    if(!encrypted || typeof encrypted!=='object' || encrypted.encrypted!==true){
      throw new TypeError('Invalid encrypted backup');
    }
    let iterations=LEGACY_PBKDF2_ITERATIONS;
    let additionalData=null;
    if(encrypted.version===undefined){
      // Backward compatibility for backups produced before KDF parameters
      // were versioned. Those exports used PBKDF2-HMAC-SHA-256 at 100,000.
      if(encrypted.kdf!==undefined || encrypted.iterations!==undefined){
        throw new TypeError('Legacy encrypted backup metadata is inconsistent');
      }
    }else if(encrypted.version===LEGACY_VERSIONED_BACKUP_VERSION){
      // Version 2 ciphertext was created without additional authenticated
      // data. Keep this exact read path so existing exports remain decryptable.
      if(encrypted.kdf!==KDF_NAME || encrypted.iterations!==CURRENT_PBKDF2_ITERATIONS){
        throw new TypeError('Encrypted backup cryptographic parameters are unsupported');
      }
      iterations=CURRENT_PBKDF2_ITERATIONS;
    }else if(encrypted.version===ENCRYPTED_BACKUP_VERSION){
      if(encrypted.kdf!==KDF_NAME || encrypted.iterations!==CURRENT_PBKDF2_ITERATIONS){
        throw new TypeError('Encrypted backup cryptographic parameters are unsupported');
      }
      iterations=CURRENT_PBKDF2_ITERATIONS;
      additionalData=backupAdditionalData(
        ENCRYPTED_BACKUP_VERSION,KDF_NAME,CURRENT_PBKDF2_ITERATIONS
      );
    }else{
      throw new TypeError('Encrypted backup version is unsupported');
    }

    const salt = b64ToU8(encrypted.salt);
    const iv = b64ToU8(encrypted.iv);
    const ciphertext = b64ToU8(encrypted.data);
    if(salt.length!==SALT_BYTES || iv.length!==IV_BYTES || ciphertext.length<16){
      throw new TypeError('Encrypted backup is incomplete or malformed');
    }
    const key = await deriveKey(password,salt,iterations);
    const algorithm={name:'AES-GCM',iv};
    if(additionalData) algorithm.additionalData=additionalData;
    const plaintext = await globalThis.crypto.subtle.decrypt(algorithm,key,ciphertext);
    try{
      return new TextDecoder('utf-8',{fatal:true}).decode(plaintext);
    }catch(_error){
      throw new TypeError('Encrypted backup plaintext is not valid UTF-8');
    }
  }

export const BackupCrypto = Object.freeze({
  u8ToB64,b64ToU8,deriveKey,encryptData,decryptData,
  LEGACY_PBKDF2_ITERATIONS,CURRENT_PBKDF2_ITERATIONS,FUTURE_VAULT_PBKDF2_ITERATIONS,
  LEGACY_VERSIONED_BACKUP_VERSION,ENCRYPTED_BACKUP_VERSION,
  KDF_NAME,BASE64_CHUNK_BYTES,MAX_BASE64_FIELD_LENGTH,MAX_PLAINTEXT_BYTES
});
