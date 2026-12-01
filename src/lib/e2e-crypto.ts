/**
 * Browser-side crypto for the optional encrypted draw. Uses only Web Crypto, so it also runs in Node tests.
 * The passphrase and the private key never leave the browser; the server stores the public key (JWK)
 * and the passphrase-encrypted private key blob.
 */
export const PBKDF2_ITERATIONS = 600_000;
export const MIN_PASSPHRASE = 8;

const subtle = () => globalThis.crypto.subtle;
const enc = new TextEncoder();
const dec = new TextDecoder();

export const toB64 = (buf: ArrayBuffer | Uint8Array): string => {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
};
export const fromB64 = (b64: string): Uint8Array<ArrayBuffer> => {
  const s = atob(b64);
  const out = new Uint8Array(new ArrayBuffer(s.length));
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
};

async function passphraseKey(passphrase: string, salt: Uint8Array<ArrayBuffer>, iterations: number): Promise<CryptoKey> {
  const base = await subtle().importKey("raw", enc.encode(passphrase), "PBKDF2", false, ["deriveKey"]);
  return subtle().deriveKey(
    { name: "PBKDF2", salt, iterations, hash: "SHA-256" },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

export type KeyBundle = { publicKey: JsonWebKey; encryptedKey: string };

/** Generate an RSA-OAEP 2048 / SHA-256 pair and encrypt the private key under the passphrase. */
export async function generateKeyBundle(passphrase: string, iterations = PBKDF2_ITERATIONS): Promise<KeyBundle> {
  const pair = await subtle().generateKey(
    { name: "RSA-OAEP", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
    true,
    ["encrypt", "decrypt"],
  );
  const publicKey = await subtle().exportKey("jwk", pair.publicKey);
  const pkcs8 = await subtle().exportKey("pkcs8", pair.privateKey);
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const aes = await passphraseKey(passphrase, salt, iterations);
  const ct = await subtle().encrypt({ name: "AES-GCM", iv }, aes, pkcs8);
  return {
    publicKey,
    encryptedKey: JSON.stringify({ v: 1, i: iterations, salt: toB64(salt), iv: toB64(iv), ct: toB64(ct) }),
  };
}

/** Throws if the passphrase is wrong (AES-GCM authentication fails). */
export async function unlockPrivateKey(encryptedKey: string, passphrase: string): Promise<CryptoKey> {
  const blob = JSON.parse(encryptedKey) as { v: number; i: number; salt: string; iv: string; ct: string };
  if (blob.v !== 1 || blob.i > 5_000_000) throw new Error("Unsupported key format");
  const aes = await passphraseKey(passphrase, fromB64(blob.salt), blob.i);
  const pkcs8 = await subtle().decrypt({ name: "AES-GCM", iv: fromB64(blob.iv) }, aes, fromB64(blob.ct));
  return subtle().importKey("pkcs8", pkcs8, { name: "RSA-OAEP", hash: "SHA-256" }, false, ["decrypt"]);
}

export async function encryptFor(publicKey: JsonWebKey, plaintext: string): Promise<string> {
  const key = await subtle().importKey("jwk", publicKey, { name: "RSA-OAEP", hash: "SHA-256" }, false, ["encrypt"]);
  return toB64(await subtle().encrypt({ name: "RSA-OAEP" }, key, enc.encode(plaintext)));
}

export async function decryptWith(privateKey: CryptoKey, ciphertext: string): Promise<string> {
  return dec.decode(await subtle().decrypt({ name: "RSA-OAEP" }, privateKey, fromB64(ciphertext)));
}
