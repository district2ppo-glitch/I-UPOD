/**
 * Encrypted Super Admin Credential Vault (Web Crypto API)
 *
 * Uses asymmetric RSA-OAEP-2048 + AES-256-GCM (key derived via PBKDF2-SHA256, 120,000 iterations)
 * from the Super Admin's verified sign-in password:
 * - Any account creator (Super Admin or a Municipal Encoder creating an Assistant) can encrypt
 *   a staff member's password using the public key without ever being able to decrypt any password.
 * - Only the authenticated Super Admin can unwrap the private key in JS memory (never saved to
 *   localStorage/sessionStorage or hardcoded) and decrypt staff passwords for display.
 * - Staff authentication continues to verify solely against salted SHA-256 `passwordHash`.
 */

export interface WrappedVaultPrivateKey {
  salt: string;
  iv: string;
  ciphertext: string;
  iterations: number;
}

export interface EncoderAssistantVault {
  publicKeyJwk: JsonWebKey;
  wrappedPrivateKey: WrappedVaultPrivateKey;
  entries: Record<string, string>;
  updatedAt?: string;
}

export interface StaffCredentialVaultPayload {
  isStaffCredentialVault: true;
  version: 1;
  publicKeyJwk: JsonWebKey;
  wrappedPrivateKey: WrappedVaultPrivateKey;
  entries: Record<string, string>;
  encoderVaults?: Record<string, EncoderAssistantVault>;
  updatedAt?: string;
}

const PBKDF2_ITERATIONS = 120000;

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

async function deriveAesKeyFromPassword(
  password: string,
  salt: Uint8Array,
  iterations = PBKDF2_ITERATIONS
): Promise<CryptoKey> {
  const passwordBytes = new TextEncoder().encode(password.trim());
  const baseKey = await crypto.subtle.importKey(
    'raw',
    passwordBytes,
    { name: 'PBKDF2' },
    false,
    ['deriveKey']
  );

  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: toArrayBuffer(salt),
      iterations,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export function isValidStaffCredentialVault(raw: unknown): raw is StaffCredentialVaultPayload {
  if (!raw || typeof raw !== 'object') return false;
  const obj = raw as Record<string, any>;
  return (
    obj.isStaffCredentialVault === true &&
    obj.publicKeyJwk &&
    typeof obj.publicKeyJwk === 'object' &&
    obj.wrappedPrivateKey &&
    typeof obj.wrappedPrivateKey.salt === 'string' &&
    typeof obj.wrappedPrivateKey.iv === 'string' &&
    typeof obj.wrappedPrivateKey.ciphertext === 'string' &&
    obj.entries &&
    typeof obj.entries === 'object'
  );
}

export async function createStaffCredentialVault(
  superAdminPassword: string
): Promise<{ vault: StaffCredentialVaultPayload; privateKey: CryptoKey }> {
  const keyPair = await crypto.subtle.generateKey(
    {
      name: 'RSA-OAEP',
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: 'SHA-256',
    },
    true,
    ['encrypt', 'decrypt']
  );

  const publicKeyJwk = await crypto.subtle.exportKey('jwk', keyPair.publicKey);
  const pkcs8Buffer = await crypto.subtle.exportKey('pkcs8', keyPair.privateKey);

  const salt = new Uint8Array(16);
  const iv = new Uint8Array(12);
  crypto.getRandomValues(salt);
  crypto.getRandomValues(iv);

  const wrappingKey = await deriveAesKeyFromPassword(superAdminPassword, salt, PBKDF2_ITERATIONS);
  const encryptedPrivateKey = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: toArrayBuffer(iv) },
    wrappingKey,
    pkcs8Buffer
  );

  // Re-import as non-extractable private key for in-memory decryption only
  const nonExtractablePrivateKey = await crypto.subtle.importKey(
    'pkcs8',
    pkcs8Buffer,
    { name: 'RSA-OAEP', hash: 'SHA-256' },
    false,
    ['decrypt']
  );

  const vault: StaffCredentialVaultPayload = {
    isStaffCredentialVault: true,
    version: 1,
    publicKeyJwk,
    wrappedPrivateKey: {
      salt: bytesToBase64(salt),
      iv: bytesToBase64(iv),
      ciphertext: bytesToBase64(new Uint8Array(encryptedPrivateKey)),
      iterations: PBKDF2_ITERATIONS,
    },
    entries: {},
    updatedAt: new Date().toISOString(),
  };

  return { vault, privateKey: nonExtractablePrivateKey };
}

export async function unlockStaffCredentialVault(
  vault: StaffCredentialVaultPayload,
  superAdminPassword: string
): Promise<CryptoKey | null> {
  try {
    const salt = base64ToBytes(vault.wrappedPrivateKey.salt);
    const iv = base64ToBytes(vault.wrappedPrivateKey.iv);
    const ciphertext = base64ToBytes(vault.wrappedPrivateKey.ciphertext);
    const iterations =
      typeof vault.wrappedPrivateKey.iterations === 'number' &&
      vault.wrappedPrivateKey.iterations >= 100000
        ? vault.wrappedPrivateKey.iterations
        : PBKDF2_ITERATIONS;

    const unwrappingKey = await deriveAesKeyFromPassword(superAdminPassword, salt, iterations);
    const pkcs8Buffer = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: toArrayBuffer(iv) },
      unwrappingKey,
      toArrayBuffer(ciphertext)
    );

    return await crypto.subtle.importKey(
      'pkcs8',
      pkcs8Buffer,
      { name: 'RSA-OAEP', hash: 'SHA-256' },
      false,
      ['decrypt']
    );
  } catch {
    return null;
  }
}

export function isValidEncoderAssistantVault(raw: unknown): raw is EncoderAssistantVault {
  if (!raw || typeof raw !== 'object') return false;
  const obj = raw as Record<string, any>;
  return (
    Boolean(obj.publicKeyJwk && typeof obj.publicKeyJwk === 'object') &&
    Boolean(obj.wrappedPrivateKey) &&
    typeof obj.wrappedPrivateKey.salt === 'string' &&
    typeof obj.wrappedPrivateKey.iv === 'string' &&
    typeof obj.wrappedPrivateKey.ciphertext === 'string' &&
    Boolean(obj.entries && typeof obj.entries === 'object')
  );
}

export async function createEncoderAssistantVault(
  encoderPassword: string
): Promise<{ vault: EncoderAssistantVault; privateKey: CryptoKey }> {
  const { vault, privateKey } = await createStaffCredentialVault(encoderPassword);
  return {
    vault: {
      publicKeyJwk: vault.publicKeyJwk,
      wrappedPrivateKey: vault.wrappedPrivateKey,
      entries: {},
      updatedAt: new Date().toISOString(),
    },
    privateKey,
  };
}

export async function unlockEncoderAssistantVault(
  vault: EncoderAssistantVault,
  encoderPassword: string
): Promise<CryptoKey | null> {
  return unlockStaffCredentialVault(
    {
      isStaffCredentialVault: true,
      version: 1,
      publicKeyJwk: vault.publicKeyJwk,
      wrappedPrivateKey: vault.wrappedPrivateKey,
      entries: vault.entries || {},
      updatedAt: vault.updatedAt,
    },
    encoderPassword
  );
}

export async function encryptStaffPasswordForVault(
  publicKeyJwk: JsonWebKey,
  plainPassword: string
): Promise<string> {
  const publicKey = await crypto.subtle.importKey(
    'jwk',
    publicKeyJwk,
    { name: 'RSA-OAEP', hash: 'SHA-256' },
    false,
    ['encrypt']
  );

  const encoded = new TextEncoder().encode(plainPassword.trim());
  const encrypted = await crypto.subtle.encrypt({ name: 'RSA-OAEP' }, publicKey, encoded);
  return bytesToBase64(new Uint8Array(encrypted));
}

export async function decryptVaultEntries(
  entries: Record<string, string>,
  privateKey: CryptoKey
): Promise<Record<string, string>> {
  const decrypted: Record<string, string> = {};
  const pairs = Object.entries(entries || {});

  await Promise.all(
    pairs.map(async ([userId, ciphertextBase64]) => {
      if (!ciphertextBase64 || typeof ciphertextBase64 !== 'string') return;
      try {
        const cipherBytes = base64ToBytes(ciphertextBase64);
        const plainBuffer = await crypto.subtle.decrypt(
          { name: 'RSA-OAEP' },
          privateKey,
          toArrayBuffer(cipherBytes)
        );
        decrypted[userId] = new TextDecoder().decode(plainBuffer);
      } catch {
        // Ignore entries encrypted with an older/unmatched key
      }
    })
  );

  return decrypted;
}
