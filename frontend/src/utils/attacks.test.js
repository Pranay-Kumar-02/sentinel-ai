import { describe, expect, it } from "vitest";
import { AttackPlayer, attackWords, bandOf, matches, minuteView, routeWords, serviceName, worst } from "./attacks";

const at = (id, t, o = {}) => ({ id, t, from: "FR", to: "SG", kind: "vnc_auth_attempt", level: "medium", ...o });
const answer = (now, attacks) => ({ now, attacks, places: { FR: [2, 46], SG: [104, 1], US: [-95, 37] } });

describe("the player", () => {
    it("plays each attack once, at its own moment, a fixed time later", () => {
        const p = new AttackPlayer(45);
        p.add(answer(1000, [at("a", 960), at("b", 962)]), 1000);
        expect(p.take(1004)).toEqual([]);
        expect(p.take(1005.5).map((a) => a.id)).toEqual(["a"]);
        expect(p.take(1006)).toEqual([]);
        p.add(answer(1007, [at("b", 962)]), 1007);
        expect(p.take(1007.1).map((a) => a.id)).toEqual(["b"]);
        expect(p.take(1009)).toEqual([]);
    });
    it("goes by the clock of the server when this computer's is wrong", () => {
        const p = new AttackPlayer(45);
        p.add(answer(1000, [at("a", 960)]), 5000);
        expect(p.take(5004)).toEqual([]);
        expect(p.take(5005.5)).toHaveLength(1);
    });
    it("counts what is already past, but does not show it as new", () => {
        const p = new AttackPlayer(45);
        p.add(answer(1000, [at("old", 940), at("next", 956)]), 1000);
        expect(p.take(1000)).toEqual([]);
        expect(p.minute(1000).map((a) => a.id)).toEqual(["old"]);
        // Only what is known is called a minute.
        expect(p.span(1000)).toBe(15);
        expect(p.span(1080)).toBe(60);
        // The page was hidden for half a minute.
        expect(p.take(1030)).toEqual([]);
        expect(p.minute(1030).map((a) => a.id)).toEqual(["old", "next"]);
    });
    it("leaves out attacks without a place and says when the stream is dry", () => {
        const p = new AttackPlayer(10);
        expect(p.dry(1000)).toBe(false);
        p.add(answer(1000, [at("a", 991, { from: "ZZ" }), at("b", 992)]), 1000);
        expect(p.take(1002.5).map((a) => a.id)).toEqual(["b"]);
        expect(p.dry(1010)).toBe(false);
        expect(p.dry(1016)).toBe(true);
    });
});

it("sums up a minute", () => {
    const v = minuteView([at("a", 1), at("b", 2, { level: "critical", from: "US" }), at("c", 3, { level: "info" })]);
    expect(v).toMatchObject({ count: 3, bands: [1, 1, 1], from: [["FR", 2], ["US", 1]], to: [["SG", 3]] });
});
it("speaks plainly, and names an unknown kind as the source does", () => {
    expect(attackWords("sslvpn_login_attempt")).toBe("VPN login attempt");
    expect(attackWords("bgp_hijack_try")).toBe("Bgp hijack try");
    expect(serviceName("rdp")).toBe("Remote desktop (RDP)");
    expect(serviceName("xmpp")).toBe("XMPP");
    expect(routeWords(at("a", 1))).toBe("France to Singapore");
    expect(routeWords(at("a", 1, { to: "FR" }))).toBe("Inside France");
});
it("picks the most serious one for the log and filters by place and severity", () => {
    const list = [at("a", 1), at("b", 2, { level: "high" }), at("c", 3, { level: "low", from: "US" })];
    expect(worst(list).id).toBe("b");
    expect(worst([])).toBeNull();
    expect(bandOf("critical")).toBe(2);
    expect(list.filter((a) => matches(a, { place: "US" })).map((a) => a.id)).toEqual(["c"]);
    expect(list.filter((a) => matches(a, { place: "SG", band: 2 })).map((a) => a.id)).toEqual(["b"]);
});
