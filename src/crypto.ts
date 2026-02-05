import crypto from "crypto";

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12;
const TAG_LENGTH = 16;

export interface EncryptResult {
  ciphertext: string; // base64
  iv: string; // hex
  tag: string; // hex
}

/**
 * Encrypt a plaintext string with AES-256-GCM.
 * @param plaintext - the string to encrypt
 * @param keyHex - 64-char hex string (32 bytes)
 */
export function encrypt(plaintext: string, keyHex: string): EncryptResult {
  const key = Buffer.from(keyHex, "hex");
  if (key.length !== 32) {
    throw new Error("Encryption key must be 32 bytes (64 hex chars)");
  }

  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv, {
    authTagLength: TAG_LENGTH,
  });

  let encrypted = cipher.update(plaintext, "utf8", "base64");
  encrypted += cipher.final("base64");
  const tag = cipher.getAuthTag();

  return {
    ciphertext: encrypted,
    iv: iv.toString("hex"),
    tag: tag.toString("hex"),
  };
}

/**
 * Decrypt a ciphertext encrypted with AES-256-GCM.
 */
export function decrypt(
  ciphertext: string,
  ivHex: string,
  tagHex: string,
  keyHex: string,
): string {
  const key = Buffer.from(keyHex, "hex");
  if (key.length !== 32) {
    throw new Error("Encryption key must be 32 bytes (64 hex chars)");
  }

  const iv = Buffer.from(ivHex, "hex");
  const tag = Buffer.from(tagHex, "hex");

  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv, {
    authTagLength: TAG_LENGTH,
  });
  decipher.setAuthTag(tag);

  let decrypted = decipher.update(ciphertext, "base64", "utf8");
  decrypted += decipher.final("utf8");
  return decrypted;
}

/**
 * Encrypt exchange credentials, returning the encrypted form.
 */
export function encryptCredentials(
  apiKey: string,
  secret: string,
  password: string | undefined,
  keyHex: string,
): {
  apiKey: string;
  secret: string;
  password?: string;
  iv: string;
  tag: string;
} {
  // Use a single IV/tag for all fields for simplicity
  // In production, each field could have its own IV
  const encApiKey = encrypt(apiKey, keyHex);
  const encSecret = encrypt(secret, keyHex);
  const encPassword = password ? encrypt(password, keyHex) : undefined;

  // We store per-field iv/tag for proper decryption
  // Pack them into a combined structure
  const packed = JSON.stringify({
    apiKey: encApiKey,
    secret: encSecret,
    password: encPassword,
  });
  const outer = encrypt(packed, keyHex);

  return {
    apiKey: outer.ciphertext,
    secret: "", // stored in packed form
    password: undefined,
    iv: outer.iv,
    tag: outer.tag,
  };
}

/**
 * Decrypt exchange credentials.
 */
export function decryptCredentials(
  encrypted: { apiKey: string; iv: string; tag: string },
  keyHex: string,
): { apiKey: string; secret: string; password?: string } {
  const packed = decrypt(encrypted.apiKey, encrypted.iv, encrypted.tag, keyHex);
  const fields = JSON.parse(packed) as {
    apiKey: EncryptResult;
    secret: EncryptResult;
    password?: EncryptResult;
  };

  return {
    apiKey: decrypt(
      fields.apiKey.ciphertext,
      fields.apiKey.iv,
      fields.apiKey.tag,
      keyHex,
    ),
    secret: decrypt(
      fields.secret.ciphertext,
      fields.secret.iv,
      fields.secret.tag,
      keyHex,
    ),
    password: fields.password
      ? decrypt(
          fields.password.ciphertext,
          fields.password.iv,
          fields.password.tag,
          keyHex,
        )
      : undefined,
  };
}
