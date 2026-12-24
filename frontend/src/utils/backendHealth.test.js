import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const SECOND = 1000;
let server, asked, stop, seen;

/** A server that answers after `ms` with `status`, or refuses the connection (status 0). */
const answers = (ms, status = 200) => { server = { ms, status }; };
const after = (seconds) => vi.advanceTimersByTimeAsync(seconds * SECOND);
const now = () => seen.at(-1).alive;

async function watch() {
    vi.resetModules();
    const { subscribeBackendHealth } = await import("./backendHealth");
    stop = subscribeBackendHealth((s) => seen.push(s));
}

beforeEach(() => {
    vi.useFakeTimers();
    asked = 0; seen = [];
    // AbortSignal.timeout runs on a real clock; here it has to follow the pretended one.
    vi.spyOn(AbortSignal, "timeout").mockImplementation((ms) => { const c = new AbortController(); setTimeout(() => c.abort(new DOMException("Too slow", "TimeoutError")), ms); return c.signal; });
    vi.stubGlobal("fetch", vi.fn((_, { signal } = {}) => new Promise((done, fail) => {
        asked += 1;
        const { ms, status } = server;
        signal?.addEventListener("abort", () => fail(signal.reason));
        setTimeout(() => (status ? done({ ok: status < 400, status }) : fail(new TypeError("Failed to fetch"))), ms);
    })));
});
afterEach(() => { stop?.(); vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("server status", () => {
    it("says online when the server answers", async () => {
        answers(200); await watch();
        expect(now()).toBe(null);
        await after(1);
        expect(now()).toBe(true);
    });
    it("does not call a slow server offline", async () => {
        answers(5 * SECOND); await watch();
        await after(20);
        expect(seen.map((s) => s.alive)).not.toContain(false);
        expect(now()).toBe(true);
    });
    it("asks again soon after one failure, without a false alarm", async () => {
        answers(100, 503); await watch();
        await after(1);
        expect(now()).toBe(null);
        answers(100);
        await after(5);
        expect(seen.map((s) => s.alive)).not.toContain(false);
        expect(now()).toBe(true);
    });
    it("keeps saying online through one failure in the middle", async () => {
        answers(100); await watch(); await after(1);
        answers(100, 0); await after(30);
        answers(100); await after(10);
        expect(seen.map((s) => s.alive)).not.toContain(false);
    });
    it("says offline within ten seconds when nothing is there", async () => {
        answers(100, 0); await watch();
        await after(10);
        expect(now()).toBe(false);
    });
    it("says offline within a minute when the server never answers", async () => {
        answers(1e9); await watch();
        await after(60);
        expect(now()).toBe(false);
    });
    it("notices within fifteen seconds that the server is back", async () => {
        answers(100, 0); await watch(); await after(12);
        expect(now()).toBe(false);
        answers(100); await after(15);
        expect(now()).toBe(true);
    });
    it("asks a healthy server twice a minute, not more", async () => {
        answers(100); await watch(); await after(119);
        expect(asked).toBe(4);
    });
    it("stops asking when nobody looks, and never runs twice", async () => {
        answers(2 * SECOND); await watch();
        await after(1);
        stop();
        const { subscribeBackendHealth } = await import("./backendHealth");
        stop = subscribeBackendHealth((s) => seen.push(s));
        await after(119);
        expect(asked).toBeLessThanOrEqual(5);
        stop(); const before = asked; await after(120);
        expect(asked).toBe(before);
    });
});
