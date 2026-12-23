import { describe, expect, it } from "vitest";
import { compareNames, groupLookalikes } from "./lookalikes";

const show = (domain, name = "wikipedia", tld = ".org") => {
    const { kind, parts } = compareNames(name, tld, domain);
    return [kind, parts.map((p) => (p.changed ? `[${p.text}]` : p.text)).join("")];
};

describe("compareNames", () => {
    it.each([
        ["wikiped1a.org", "replaced", "wikiped[1]a.org"],
        ["wikipeida.org", "swapped", "wikipe[id]a.org"],
        ["wikpedia.org", "missing", "wik[]pedia.org"],
        ["ikipedia.org", "missing", "[]ikipedia.org"],
        ["wikipediaa.org", "doubled", "wikipedia[a].org"],
        ["wikiopedia.org", "extra", "wiki[o]pedia.org"],
        ["wiki-pedia.org", "hyphen", "wiki[-]pedia.org"],
        ["my-wikipedia.org", "word", "[my-]wikipedia.org"],
        ["wikipedia-login.org", "word", "wikipedia[-login].org"],
        ["wikipedia.co.in", "ending", "wikipedia[.co.in]"],
        ["encyclopedia.org", "other", "encyclopedia.org"],
        ["wikiped1a.net", "other", "wikiped1a.net"],
    ])("%s", (domain, kind, text) => expect(show(domain)).toEqual([kind, text]));

    it("always spells the whole domain, whatever the change", () => {
        for (const d of ["signa1.org", "sgnal.org", "ssignal.org", "app-signal.org", "signal.io", "xyz.org"]) {
            expect(compareNames("signal", ".org", d).parts.map((p) => p.text).join("")).toBe(d);
        }
    });
});

it("groups every name once and puts the ones with a website first", () => {
    const groups = groupLookalikes({ name: "signal", tld: ".org", registered: [
        { domain: "signal.io", live: false }, { domain: "signal.net", live: true }, { domain: "sgnal.org", live: null }] });
    expect(groups.map((g) => [g.kind, g.items.map((i) => i.domain)])).toEqual([["missing", ["sgnal.org"]], ["ending", ["signal.net", "signal.io"]]]);
});
