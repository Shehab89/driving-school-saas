import { describe, expect, it } from "vitest";
import { base32Decode, base32Encode, newRecoveryCodes, normalizeRecoveryCode, otpauthUri, totpCode, verifyTotp } from "@/lib/totp";

// RFC 6238 appendix B test secret ("12345678901234567890"), SHA-1, 8 digits there; we use the last 6.
const RFC_SECRET = base32Encode(Buffer.from("12345678901234567890"));

describe("TOTP", () => {
  it("round-trips base32", () => {
    const b = Buffer.from([0, 1, 2, 250, 255, 7, 8]);
    expect(base32Decode(base32Encode(b))).toEqual(b);
    expect(base32Encode(Buffer.from("12345678901234567890"))).toBe("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ");
  });

  it("matches the RFC 6238 test vectors", () => {
    // time 59 -> 94287082, 1111111109 -> 07081804, 1234567890 -> 89005924
    expect(totpCode(RFC_SECRET, Math.floor(59 / 30))).toBe("287082");
    expect(totpCode(RFC_SECRET, Math.floor(1111111109 / 30))).toBe("081804");
    expect(totpCode(RFC_SECRET, Math.floor(1234567890 / 30))).toBe("005924");
  });

  it("accepts one step of drift and refuses reuse", () => {
    const t = 1_700_000_000_000;
    const step = Math.floor(t / 30_000);
    const code = totpCode(RFC_SECRET, step - 1);
    expect(verifyTotp(RFC_SECRET, code, { time: t })).toBe(step - 1);
    expect(verifyTotp(RFC_SECRET, code, { time: t, afterStep: step - 1 })).toBeNull();
    expect(verifyTotp(RFC_SECRET, totpCode(RFC_SECRET, step - 2), { time: t })).toBeNull();
    expect(verifyTotp(RFC_SECRET, "12345", { time: t })).toBeNull();
    expect(verifyTotp(RFC_SECRET, "abcdef", { time: t })).toBeNull();
  });

  it("builds an otpauth link and recovery codes", () => {
    expect(otpauthUri("ABC", "me@x.nl")).toBe("otpauth://totp/Drivolt%3Ame%40x.nl?secret=ABC&issuer=Drivolt&algorithm=SHA1&digits=6&period=30");
    const codes = newRecoveryCodes();
    expect(codes).toHaveLength(10);
    expect(new Set(codes).size).toBe(10);
    for (const c of codes) expect(c).toMatch(/^[a-z0-9]{4}-[a-z0-9]{4}-[a-z0-9]{4}$/);
    expect(normalizeRecoveryCode(" K7QD 2MXP 9TZR ")).toBe("k7qd-2mxp-9tzr");
  });
});
