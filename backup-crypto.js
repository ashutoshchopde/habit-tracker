(function (global) {
  'use strict';

  function u8ToB64(bytes){
    let binary = '';
    for (let index=0;index<bytes.length;index++) binary += String.fromCharCode(bytes[index]);
    return global.btoa(binary);
  }

  function b64ToU8(encoded){
    const binary = global.atob(encoded);
    const bytes = new Uint8Array(binary.length);
    for (let index=0;index<binary.length;index++) bytes[index] = binary.charCodeAt(index);
    return bytes;
  }

  async function deriveKey(password,salt){
    const encoder = new TextEncoder();
    const material = await global.crypto.subtle.importKey(
      'raw',encoder.encode(password),'PBKDF2',false,['deriveKey']
    );
    return global.crypto.subtle.deriveKey(
      {name:'PBKDF2',salt,iterations:100000,hash:'SHA-256'},
      material,{name:'AES-GCM',length:256},false,['encrypt','decrypt']
    );
  }

  async function encryptData(plaintext,password){
    const salt = global.crypto.getRandomValues(new Uint8Array(16));
    const iv = global.crypto.getRandomValues(new Uint8Array(12));
    const key = await deriveKey(password,salt);
    const ciphertext = await global.crypto.subtle.encrypt(
      {name:'AES-GCM',iv},key,new TextEncoder().encode(plaintext)
    );
    return {
      encrypted:true,
      salt:u8ToB64(salt),
      iv:u8ToB64(iv),
      data:u8ToB64(new Uint8Array(ciphertext))
    };
  }

  async function decryptData(encrypted,password){
    const salt = b64ToU8(encrypted.salt);
    const iv = b64ToU8(encrypted.iv);
    const ciphertext = b64ToU8(encrypted.data);
    const key = await deriveKey(password,salt);
    const plaintext = await global.crypto.subtle.decrypt({name:'AES-GCM',iv},key,ciphertext);
    return new TextDecoder().decode(plaintext);
  }

  global.HabitBackupCrypto = Object.freeze({
    u8ToB64,b64ToU8,deriveKey,encryptData,decryptData
  });
})(window);
