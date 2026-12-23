import { afterEach, expect, it, vi } from "vitest";
import { timesLeaked } from "./password";

afterEach(() => vi.unstubAllGlobals());
const answer = (body, ok = true) => vi.fn(async () => ({ ok, status: ok ? 200 : 503, text: async () => body }));

// SHA-1("password") = 5BAA6 1E4C9B93F3F0682250B6CF8331B7EE68FD8
it("sends five characters of the hash and finds the rest locally", async () => {
    const fetch = answer("0018A45C4D1DEF81644B54AB7F969B88D65:3\r\n1E4C9B93F3F0682250B6CF8331B7EE68FD8:52\r\n");
    vi.stubGlobal("fetch", fetch);
    expect(await timesLeaked("password")).toBe(52);
    expect(fetch.mock.calls[0][0]).toBe("https://api.pwnedpasswords.com/range/5BAA6");
    expect(JSON.stringify(fetch.mock.calls)).not.toMatch(/password"|1E4C9/);
});
it("does not count padding rows, and says when the service fails", async () => {
    vi.stubGlobal("fetch", answer("1E4C9B93F3F0682250B6CF8331B7EE68FD8:0"));
    expect(await timesLeaked("password")).toBe(0);
    vi.stubGlobal("fetch", answer("", false));
    await expect(timesLeaked("password")).rejects.toThrow(/error 503/);
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("x"); }));
    await expect(timesLeaked("password")).rejects.toThrow(/could not be reached/);
});
