// Says how a look-alike name differs from the real one, so the page can mark
// the exact letters. Worked out here from the two names, not reported by the server.

export const KINDS = [
    ["replaced", "One letter replaced"],
    ["swapped", "Two letters swapped"],
    ["missing", "One letter missing"],
    ["doubled", "One letter doubled"],
    ["extra", "One letter added"],
    ["hyphen", "A hyphen added"],
    ["word", "A word added"],
    ["ending", "Another ending"],
    ["other", "Other changes"],
];

const plain = (text) => ({ text, changed: false });
const marked = (text) => ({ text, changed: true });

/** { kind, parts: [{ text, changed }] }. A missing letter is a changed part with no text. */
export function compareNames(name, tld, domain) {
    const done = (kind, ...parts) => ({ kind, parts: parts.filter((p) => p.text || p.changed) });
    if (domain.startsWith(`${name}.`)) return done("ending", plain(name), marked(domain.slice(name.length)));
    if (!domain.endsWith(tld)) return done("other", plain(domain));
    const base = domain.slice(0, domain.length - tld.length);
    const end = (text = "") => plain(text + tld);

    if (base.length >= name.length + 2) {
        if (base.endsWith(name)) return done("word", marked(base.slice(0, -name.length)), end(name));
        if (base.startsWith(name)) return done("word", plain(name), marked(base.slice(name.length)), end());
    }
    let i = 0;
    while (i < base.length && base[i] === name[i]) i += 1;
    if (base.length === name.length + 1 && base.slice(i + 1) === name.slice(i)) {
        const kind = base[i] === "-" ? "hyphen" : base[i] === base[i - 1] ? "doubled" : "extra";
        return done(kind, plain(base.slice(0, i)), marked(base[i]), end(base.slice(i + 1)));
    }
    if (base.length === name.length - 1 && base.slice(i) === name.slice(i + 1)) return done("missing", plain(base.slice(0, i)), marked(""), end(base.slice(i)));
    if (base.length === name.length) {
        if (base.slice(i + 1) === name.slice(i + 1)) return done("replaced", plain(base.slice(0, i)), marked(base[i]), end(base.slice(i + 1)));
        if (base[i] === name[i + 1] && base[i + 1] === name[i] && base.slice(i + 2) === name.slice(i + 2)) return done("swapped", plain(base.slice(0, i)), marked(base.slice(i, i + 2)), end(base.slice(i + 2)));
    }
    return done("other", plain(domain));
}

/** [{ kind, title, items }] with sites that opened first in each group. */
export function groupLookalikes(result) {
    const items = (result?.registered ?? []).map((r) => ({ ...r, ...compareNames(result.name, result.tld, r.domain) }));
    return KINDS.map(([kind, title]) => ({
        kind, title,
        items: items.filter((x) => x.kind === kind).sort((a, b) => Number(b.live === true) - Number(a.live === true) || a.domain.localeCompare(b.domain)),
    })).filter((g) => g.items.length > 0);
}
