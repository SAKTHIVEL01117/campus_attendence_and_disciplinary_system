import { describe, expect, it } from "vitest";
import {
  decryptTotpSecret,
  encryptTotpSecret,
  generateTotpSecret,
  hashPassword,
  signHmacToken,
  verifyHmacToken,
  verifyPassword,
} from "./crypto";

describe("crypto helpers", () => {
  const testKey =
    "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

  it("hashes and verifies passwords with scrypt N=16384 r=8 p=5", async () => {
    const hash = await hashPassword("StrongPass@2026");
    expect(hash.startsWith("scrypt$16384$8$5$")).toBe(true);
    expect(await verifyPassword("StrongPass@2026", hash)).toBe(true);
    expect(await verifyPassword("WrongPassword", hash)).toBe(false);
  });

  it("encrypts and decrypts TOTP secrets with AES-256-GCM", async () => {
    const secret = generateTotpSecret();
    const enc = await encryptTotpSecret(secret, testKey);
    expect(enc).not.toContain(secret);
    const dec = await decryptTotpSecret(enc, testKey);
    expect(dec).toBe(secret);
  });

  it("signs and verifies HMAC challenge tokens", async () => {
    const token = await signHmacToken({ sub: "u1", exp: 9999999999999 }, testKey);
    const parsed = await verifyHmacToken<{ sub: string }>(token, testKey);
    expect(parsed?.sub).toBe("u1");
    expect(await verifyHmacToken(`${token}tampered`, testKey)).toBeNull();
  });
});
