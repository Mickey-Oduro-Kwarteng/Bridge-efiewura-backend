/*
 * Gatehouse browser crypto: the frontend contract from the README, in plain browser JavaScript.
 * Works in the browser (window) and in Node 20+ (globalThis), so the tests can check it against the server.
 * Needs hash-wasm's argon2id on globalThis.hashwasm.
 *
 *   masterKey = Argon2id(password, salt, kdfParams)        (never leaves the browser)
 *   authProof = HKDF-SHA256(masterKey, "gatehouse-auth")    (sent to the server)
 *   wrapKey   = HKDF-SHA256(masterKey, "gatehouse-wrap")    (never leaves the browser)
 *   envelope  = "v1.<iv base64url>.<AES-256-GCM ciphertext+tag base64url>"
 */
(function (root) {
  'use strict';
  const subtle = root.crypto.subtle;
  const enc = new TextEncoder();
  const dec = new TextDecoder();

  const b64 = {
    encode(bytes) {
      let s = '';
      for (const b of new Uint8Array(bytes)) s += String.fromCharCode(b);
      return root.btoa(s);
    },
    decode(str) {
      const s = root.atob(str);
      const out = new Uint8Array(s.length);
      for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
      return out;
    },
  };
  const b64url = {
    encode: (bytes) => b64.encode(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''),
    decode: (str) => b64.decode(str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4)),
  };

  const randomBytes = (n) => root.crypto.getRandomValues(new Uint8Array(n));

  async function deriveMasterKey(password, saltB64, kdf) {
    if (!root.hashwasm || !root.hashwasm.argon2id) throw new Error('Argon2id library not loaded');
    return root.hashwasm.argon2id({
      password,
      salt: b64.decode(saltB64),
      parallelism: kdf.parallelism,
      iterations: kdf.iterations,
      memorySize: kdf.memoryKiB,
      hashLength: 32,
      outputType: 'binary',
    });
  }

  async function hkdf(keyBytes, info) {
    const k = await subtle.importKey('raw', keyBytes, 'HKDF', false, ['deriveBits']);
    const bits = await subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(0), info: enc.encode(info) }, k, 256);
    return new Uint8Array(bits);
  }

  /** Everything the browser derives from a master password. A new salt is made when none is given. */
  async function passwordMaterial(password, saltB64, kdf) {
    const salt = saltB64 || b64.encode(randomBytes(16));
    const master = await deriveMasterKey(password, salt, kdf);
    return {
      salt,
      kdfParams: kdf,
      authProof: b64.encode(await hkdf(master, 'gatehouse-auth')),
      wrapKey: await hkdf(master, 'gatehouse-wrap'),
    };
  }

  async function seal(keyBytes, plaintext) {
    const iv = randomBytes(12);
    const key = await subtle.importKey('raw', keyBytes, 'AES-GCM', false, ['encrypt']);
    const data = typeof plaintext === 'string' ? enc.encode(plaintext) : plaintext;
    const ct = await subtle.encrypt({ name: 'AES-GCM', iv }, key, data);
    return `v1.${b64url.encode(iv)}.${b64url.encode(ct)}`;
  }

  async function open(keyBytes, envelope) {
    const [v, iv, ct] = envelope.split('.');
    if (v !== 'v1') throw new Error('Unknown envelope version');
    const key = await subtle.importKey('raw', keyBytes, 'AES-GCM', false, ['decrypt']);
    return new Uint8Array(await subtle.decrypt({ name: 'AES-GCM', iv: b64url.decode(iv) }, key, b64url.decode(ct)));
  }

  const openText = async (keyBytes, envelope) => dec.decode(await open(keyBytes, envelope));

  /** SR-12: the vault key encrypted to the company recovery public key (RSA-OAEP SHA-256), base64. */
  async function companyWrap(publicKeyPem, vaultKey) {
    const body = publicKeyPem.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
    const key = await subtle.importKey('spki', b64.decode(body), { name: 'RSA-OAEP', hash: 'SHA-256' }, false, ['encrypt']);
    return b64.encode(await subtle.encrypt({ name: 'RSA-OAEP' }, key, vaultKey));
  }

  /** The fixed PRF input every Gatehouse passkey is asked to evaluate. */
  async function prfSalt() {
    return new Uint8Array(await subtle.digest('SHA-256', enc.encode('gatehouse-prf-v1')));
  }

  /** SR-10: the key that wraps the vault key backup, from the passkey's PRF output. */
  const passkeyWrapKey = (prfOutput) => hkdf(new Uint8Array(prfOutput), 'gatehouse-passkey-wrap');

  root.GH = { b64, b64url, randomBytes, deriveMasterKey, hkdf, passwordMaterial, seal, open, openText, companyWrap, prfSalt, passkeyWrapKey };
})(typeof window !== 'undefined' ? window : globalThis);
