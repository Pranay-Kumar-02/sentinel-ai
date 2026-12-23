// The 18 tools in four folders. On a wide screen the folders slide over each other
// and their tabs stay in sight; a tab brings its folder back to the front.

import { useEffect, useRef, useState } from "react";
import PageLink from "../../components/Shell/PageLink";
import { TOOL_GROUPS } from "../Workspace/tools";

const ART = import.meta.glob("../../assets/dusk/*.webp", { eager: true, query: "?url", import: "default" });
const art = (path) => ART[`../../assets/dusk${path}.webp`];

const SAY = {
    analyse: "Someone sent you something. Find out what it is.",
    recon: "Find out who is behind a name, and who is copying yours.",
    exposure: "See what attackers use now, and what to fix first.",
    records: "Look back at what was checked in this browser.",
};

function Folder({ group, index, onFront, onNavigate }) {
    const [open, setOpen] = useState(0);
    return (
        <article className="d2-folder" data-tone={group.id} style={{ "--i": index }} onFocus={onFront}>
            <div className="d2-lean">
                <div className="d2-folder-back" aria-hidden="true" />
                <h3 className="d2-tab"><button type="button" onClick={onFront}>{group.label}<small>{group.tools.length} tools</small></button></h3>
                <p className="d2-say">{SAY[group.id]}</p>
                <ul className="d2-cards" style={{ "--n": group.tools.length }}>
                    {group.tools.map((t, i) => (
                        <li key={t.path} data-open={i === open} onPointerEnter={() => setOpen(i)} onFocus={() => setOpen(i)}>
                            <PageLink to={t.path} onNavigate={onNavigate} className="d2-card d2-lit">
                                <img src={art(t.path)} alt="" width="600" height="600" loading="lazy" decoding="async" draggable="false" />
                                <span className="d2-card-text">
                                    <b>{t.name}</b>
                                    <span className="d2-more"><span>{t.desc}</span> <small>{t.source}</small></span>
                                </span>
                            </PageLink>
                        </li>
                    ))}
                </ul>
            </div>
        </article>
    );
}

export default function Folders({ onNavigate, moving }) {
    const stack = useRef(null);

    // The pictures are unpacked while nothing else happens, so the first scroll finds them ready.
    useEffect(() => {
        const idle = window.requestIdleCallback ?? ((f) => setTimeout(f, 1200)), stop = window.cancelIdleCallback ?? clearTimeout;
        let next = 0, at;
        const one = () => { const img = stack.current?.querySelectorAll("img")[next++]; if (!img) return; img.loading = "eager"; const go = () => { at = idle(one); }; if (img.decode) img.decode().then(go, go); };
        const later = setTimeout(() => { at = idle(one); }, 2500);
        return () => { next = Infinity; clearTimeout(later); if (at) stop(at); };
    }, []);

    // The first folder ever painted makes the graphics chip stop for a quarter of a second
    // to prepare. A copy nobody can see gets that done while the page opens, not in the
    // middle of the first scroll.
    useEffect(() => {
        const copy = document.createElement("div");
        copy.className = "d2-ahead";
        copy.inert = true;
        copy.setAttribute("aria-hidden", "true");
        copy.append(stack.current.firstElementChild.cloneNode(true));
        stack.current.parentElement.append(copy);
        const gone = setTimeout(() => copy.remove(), 600);
        return () => { clearTimeout(gone); copy.remove(); };
    }, []);

    // A folder under another one is still on the page, so the browser would not
    // scroll to it. This goes to the place where the folder is in front.
    function front(index) {
        const el = stack.current;
        const folder = el.children[index];
        if (getComputedStyle(folder).position !== "sticky") return;
        const gap = parseFloat(getComputedStyle(el).rowGap) || 0;
        const before = [...el.children].slice(0, index).reduce((sum, f) => sum + f.offsetHeight + gap, 0);
        const y = el.getBoundingClientRect().top + window.scrollY + before - parseFloat(getComputedStyle(folder).top);
        const next = el.children[index + 1];
        const covered = next && next.getBoundingClientRect().top < folder.getBoundingClientRect().bottom - 40;
        const below = folder.getBoundingClientRect().top > window.innerHeight * 0.5;
        if (covered || below) window.scrollTo({ top: y, behavior: moving ? "smooth" : "instant" });
    }

    return (
        <section className="d2-tools" aria-labelledby="d2-tools">
            <h2 id="d2-tools" className="d2-slide">Pull out the right tool</h2>
            <div ref={stack} className="d2-stack">
                {TOOL_GROUPS.map((g, i) => <Folder key={g.id} group={g} index={i} onFront={() => front(i)} onNavigate={onNavigate} />)}
            </div>
        </section>
    );
}
