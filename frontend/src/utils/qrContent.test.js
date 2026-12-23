import { expect, it } from "vitest";
import { describeQr } from "./qrContent";

it("says what a phone would do with each kind of code", () => {
    expect(describeQr("https://example.com/a").facts).toEqual([["Site", "example.com"]]);
    expect(describeQr("www.example.com").what).toBe("Opens a website");
    const upi = describeQr("upi://pay?pa=shop@bank&pn=Corner%20Shop&am=250");
    expect(upi.facts).toEqual([["Pays", "Corner Shop"], ["UPI ID", "shop@bank"], ["Amount", "250 INR"]]);
    expect(upi.advice).toMatch(/always sends money/);
    expect(describeQr("WIFI:T:WPA;S:Cafe\\;One;P:made-up;;").facts).toEqual([["Network", "Cafe;One"], ["Security", "WPA"]]);
    expect(describeQr("tel:+441632960000").facts).toEqual([["Number", "+441632960000"]]);
    expect(describeQr("SMSTO:12345:JOIN").facts).toEqual([["To", "12345"], ["Text", "JOIN"]]);
    expect(describeQr("otpauth://totp/Example:me?secret=AAAA").kind).toBe("secret");
    expect(describeQr("BEGIN:VCARD\nFN:Ada Example\nEND:VCARD").facts).toEqual([["Name", "Ada Example"]]);
    expect(describeQr("Table 12").what).toBe("Shows text");
    expect(describeQr("Note: call back").what).toBe("Shows text");
});
it("points out tricks in a web address, and never repeats a password or secret", () => {
    expect(describeQr("http://mybank.com@evil.example/").facts.flat().join(" ")).toMatch(/evil\.example.*Not encrypted.*real site is evil\.example/);
    expect(describeQr("https://xn--pple-43d.com/").facts.flat().join(" ")).toMatch(/another alphabet/);
    expect(JSON.stringify([describeQr("WIFI:T:WPA;S:a;P:made-up;;"), describeQr("otpauth://totp/x?secret=AAAA")])).not.toMatch(/made-up|AAAA/);
});
