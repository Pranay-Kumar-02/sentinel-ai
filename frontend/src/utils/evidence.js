// Finds the exact words each finding is about, so the page can underline them.
// Only words that are really in the text are marked. A finding whose words are
// not there stays in the list without a line: nothing is guessed.

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Every place `term` stands in `text` as whole words, as [start, end]. */
function places(text, term) {
    const re = new RegExp(`(?<![\\p{L}\\p{N}])${escape(term).replace(/\s+/g, "\\s+")}(?![\\p{L}\\p{N}])`, "giu");
    return [...text.matchAll(re)].map((m) => [m.index, m.index + m[0].length]);
}

const SEVERITY = { critical: 0, high: 1, medium: 2, low: 3, info: 4 };

/**
 * { parts, findings }. `parts` is the text cut into pieces, each
 * { text, marks: [numbers], ends: [numbers], severity }. `findings` is the same
 * findings in reading order with `n` and `matched`; unmatched ones come last,
 * most severe first.
 */
export function traceEvidence(text, findings) {
    const spans = [];
    const taken = ([a, b]) => spans.some((s) => a < s.end && b > s.start);
    const add = (id, [start, end]) => spans.push({ id, start, end });

    // Whole phrases first, longest first, so they get the best place.
    const list = (findings ?? []).map((f, id) => ({ f, id, entity: String(f.entity ?? "").trim() }));
    const rest = [];
    for (const item of [...list].sort((a, b) => b.entity.length - a.entity.length)) {
        const found = item.entity ? places(text, item.entity) : [];
        if (found.length) add(item.id, found.find((p) => !taken(p)) ?? found[0]);
        else rest.push(item);
    }
    // Then findings that name several words, such as "verify now, urgent".
    for (const { id, entity } of rest) {
        const words = entity.split(/,\s*/).filter((w) => w && w !== entity);
        const found = words.map((w) => places(text, w)).filter((p) => p.length);
        const free = found.map((p) => p.find((x) => !taken(x))).filter(Boolean);
        (free.length ? free : found.slice(0, 1).map((p) => p[0])).forEach((p) => add(id, p));
    }

    const first = new Map();
    for (const s of spans) first.set(s.id, Math.min(first.get(s.id) ?? Infinity, s.start));
    const order = list.map((x) => x.id).sort((a, b) =>
        (first.get(a) ?? Infinity) - (first.get(b) ?? Infinity)
        || (SEVERITY[findings[a].severity] ?? 9) - (SEVERITY[findings[b].severity] ?? 9)
        || a - b);
    const number = new Map(order.map((id, i) => [id, i + 1]));

    const cuts = [...new Set([0, text.length, ...spans.flatMap((s) => [s.start, s.end])])].sort((a, b) => a - b);
    const parts = [];
    for (let i = 0; i + 1 < cuts.length; i++) {
        const [a, b] = [cuts[i], cuts[i + 1]];
        const here = spans.filter((s) => s.start <= a && s.end >= b);
        const severity = here.map((s) => findings[s.id].severity).sort((x, y) => (SEVERITY[x] ?? 9) - (SEVERITY[y] ?? 9))[0] ?? null;
        parts.push({
            text: text.slice(a, b),
            marks: here.map((s) => number.get(s.id)),
            ends: here.filter((s) => s.end === b).map((s) => number.get(s.id)),
            severity,
        });
    }
    return { parts, findings: order.map((id) => ({ ...findings[id], n: number.get(id), matched: first.has(id) })) };
}
