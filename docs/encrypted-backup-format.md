# Encrypted backup format

This document describes the password-protected JSON export envelope emitted by `backup-crypto.js`. Plain JSON exports are unchanged.

## Current export format: version 3

New encrypted exports contain these fields:

| Field | Value |
|---|---|
| `encrypted` | `true` |
| `version` | `3` |
| `kdf` | `PBKDF2-HMAC-SHA-256` |
| `iterations` | `600000` |
| `salt` | 16 random bytes, Base64 encoded |
| `iv` | 12 random bytes, Base64 encoded |
| `data` | AES-GCM ciphertext and authentication tag, Base64 encoded |

The encryption key is derived from the user password with PBKDF2-HMAC-SHA-256 at the fixed 600,000-iteration work factor. Encryption uses AES-GCM with a 256-bit key and a fresh random 96-bit IV.

### Authenticated additional data

Version 3 authenticates the backup domain/purpose and the versioned cryptographic header using UTF-8 AES-GCM additional authenticated data:

`habit-tracker:encrypted-backup-export|version=3|kdf=PBKDF2-HMAC-SHA-256|iterations=600000`

The same canonical byte string is supplied during encryption and decryption. The password-derived key alone is not sufficient to authenticate a header edited after export. Changing the format version, KDF, or iteration metadata causes validation or AES-GCM authentication to fail. In particular, changing a version 3 envelope's version field to `2` cannot downgrade it to the version 2 no-AAD decryption path.

## Backward compatibility

The reader deliberately supports two older formats:

- **Version 2:** `version: 2`, KDF `PBKDF2-HMAC-SHA-256`, fixed 600,000 iterations, AES-GCM with no AAD. This matches ciphertext already exported by prior releases. Its decryption parameters are not changed.
- **Pre-versioned legacy:** no `version`, `kdf`, or `iterations` fields; the fixed historical PBKDF2-HMAC-SHA-256 work factor is 100,000 iterations, AES-GCM with no AAD.

Other versions, KDF identifiers and iteration counts are rejected before key derivation. Imported metadata cannot select arbitrary or attacker-controlled PBKDF2 work factors.

## Binary-to-Base64 conversion

Binary values are encoded in bounded 16 KiB chunks to avoid oversized function argument lists. Decoding retains the existing maximum encoded-field length of 3,000,000 characters; an empty encoded field maps to an empty byte array. Conversion preserves byte ordering and does not enlarge the accepted field limit.
