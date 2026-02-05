import { describe, it, expect } from "vitest";
import { encrypt, decrypt, encryptCredentials, decryptCredentials } from "../src/crypto.js";

const TEST_KEY = "a".repeat(64); // 32 bytes hex

describe("AES-256-GCM encryption", () => {
  it("encrypts and decrypts a string", () => {
    const plaintext = "hello world";
    const enc = encrypt(plaintext, TEST_KEY);
    expect(enc.ciphertext).toBeTruthy();
    expect(enc.iv).toHaveLength(24); // 12 bytes = 24 hex
    expect(enc.tag).toHaveLength(32); // 16 bytes = 32 hex

    const decrypted = decrypt(enc.ciphertext, enc.iv, enc.tag, TEST_KEY);
    expect(decrypted).toBe(plaintext);
  });

  it("fails with wrong key", () => {
    const enc = encrypt("secret", TEST_KEY);
    const wrongKey = "b".repeat(64);
    expect(() => decrypt(enc.ciphertext, enc.iv, enc.tag, wrongKey)).toThrow();
  });

  it("fails with tampered ciphertext", () => {
    const enc = encrypt("secret", TEST_KEY);
    const tampered = "X" + enc.ciphertext.slice(1);
    expect(() => decrypt(tampered, enc.iv, enc.tag, TEST_KEY)).toThrow();
  });

  it("rejects invalid key length", () => {
    expect(() => encrypt("test", "short")).toThrow("32 bytes");
  });

  it("produces different ciphertexts for same plaintext (random IV)", () => {
    const enc1 = encrypt("same", TEST_KEY);
    const enc2 = encrypt("same", TEST_KEY);
    expect(enc1.ciphertext).not.toBe(enc2.ciphertext);
    expect(enc1.iv).not.toBe(enc2.iv);
  });
});

describe("credential encryption", () => {
  it("encrypts and decrypts exchange credentials", () => {
    const encrypted = encryptCredentials(
      "my-api-key",
      "my-secret",
      "my-password",
      TEST_KEY,
    );

    expect(encrypted.apiKey).toBeTruthy();
    expect(encrypted.iv).toBeTruthy();
    expect(encrypted.tag).toBeTruthy();

    const decrypted = decryptCredentials(encrypted, TEST_KEY);
    expect(decrypted.apiKey).toBe("my-api-key");
    expect(decrypted.secret).toBe("my-secret");
    expect(decrypted.password).toBe("my-password");
  });

  it("handles missing password", () => {
    const encrypted = encryptCredentials(
      "api-key",
      "secret",
      undefined,
      TEST_KEY,
    );

    const decrypted = decryptCredentials(encrypted, TEST_KEY);
    expect(decrypted.apiKey).toBe("api-key");
    expect(decrypted.secret).toBe("secret");
    expect(decrypted.password).toBeUndefined();
  });
});
