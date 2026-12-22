import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("../utils/api", () => ({
    default: { threatFeedLive: vi.fn() },
    APIError: class APIError extends Error {},
}));

import api from "../utils/api";
import {
    feedStatus,
    fetchThreatFeedShared,
    resetSharedThreatFeed,
    SHARED_MIN_INTERVAL_MS,
    SHARED_BATCH,
} from "./useThreatFeed";

let clock;
const now = () => clock;

beforeEach(() => {
    resetSharedThreatFeed();
    api.threatFeedLive.mockReset();
    api.threatFeedLive.mockResolvedValue({ items: [{ id: 1 }, { id: 2 }] });
    clock = 1_000_000;
});

describe("feedStatus", () => {
    it("never claims to be streaming when the feed request failed", () => {
        const status = feedStatus({ error: "Threat feed upstream failed" });
        expect(status.state).toBe("offline");
        expect(status.label).not.toContain("STREAMING");
        expect(status.empty).toContain("unavailable");
    });

    it("reports live and paused feeds", () => {
        expect(feedStatus({}).state).toBe("live");
        expect(feedStatus({ isPaused: true, error: "down" }).state).toBe("paused");
        expect(feedStatus({ isLive: false }).state).toBe("paused");
    });
});

describe("fetchThreatFeedShared", () => {
    it("serves every poller from one request within the interval", async () => {
        await Promise.all([
            fetchThreatFeedShared(now),
            fetchThreatFeedShared(now),
            fetchThreatFeedShared(now),
        ]);
        clock += 3_000;
        await fetchThreatFeedShared(now);
        expect(api.threatFeedLive).toHaveBeenCalledTimes(1);
        expect(api.threatFeedLive).toHaveBeenCalledWith(SHARED_BATCH);
    });

    it("refreshes after the interval", async () => {
        await fetchThreatFeedShared(now);
        clock += SHARED_MIN_INTERVAL_MS + 1;
        await fetchThreatFeedShared(now);
        expect(api.threatFeedLive).toHaveBeenCalledTimes(2);
    });

    it("shares failures instead of multiplying retries", async () => {
        api.threatFeedLive.mockRejectedValue(new Error("down"));
        await expect(fetchThreatFeedShared(now)).rejects.toThrow("down");
        await expect(fetchThreatFeedShared(now)).rejects.toThrow("down");
        expect(api.threatFeedLive).toHaveBeenCalledTimes(1);

        clock += SHARED_MIN_INTERVAL_MS + 1;
        api.threatFeedLive.mockResolvedValue({ items: [] });
        await expect(fetchThreatFeedShared(now)).resolves.toEqual({ items: [] });
    });

    it("a minute of the Intelligence page's pollers makes at most 5 requests", async () => {
        // Page 3 s, LiveFeed 3.2 s, ticker 4 s, map 20 s, top bar 60 s.
        const pollers = [3000, 3200, 4000, 20000, 60000];
        const start = clock;
        for (let t = 0; t <= 60_000; t += 100) {
            clock = start + t;
            for (const every of pollers) {
                if (t % every === 0) await fetchThreatFeedShared(now);
            }
        }
        expect(api.threatFeedLive.mock.calls.length).toBeLessThanOrEqual(5);
    });
});
