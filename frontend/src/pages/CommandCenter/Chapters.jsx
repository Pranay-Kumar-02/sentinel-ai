// The tools, told by the parts of the lock: each group of tools is one layer. One row of a
// chapter is open at a time and follows the pointer and the keyboard.

import { useState } from "react";
import PageLink from "../../components/Shell/PageLink";
import { objectUrl } from "../../components/Object3D/files";
import { LIVE_TOOLS, TOOL_GROUPS } from "../Workspace/tools";
import { STILLS } from "./stills";

const SAY = {
    analyse: "Someone sent you something. Find out what it is.",
    recon: "Find out who is behind a name, and who is copying yours.",
    exposure: "See what attackers use now, and what to fix first.",
    records: "Look back at what was checked in this browser.",
};

function Chapter({ group, onNavigate }) {
    const [open, setOpen] = useState(0);
    return (
        <article id={group.id} tabIndex={-1} className="d3-chapter" data-scene={group.id} aria-labelledby={`d3-${group.id}`}>
            <img className="d3-still" src={STILLS[group.id]} alt="" width="1200" height="1000" loading="lazy" decoding="async" draggable="false" />
            <div className="d3-hold">
                <div className="d3-text">
                    <h3 id={`d3-${group.id}`} data-rise>{group.label}</h3>
                    <p className="d3-say">{SAY[group.id]}</p>
                    <ul className="d3-rows" data-rows>
                        {group.tools.map((t, i) => (
                            <li key={t.path} data-open={i === open} onPointerEnter={() => setOpen(i)} onFocus={() => setOpen(i)}>
                                <PageLink to={t.path} onNavigate={onNavigate} className="d3-row">
                                    <img src={objectUrl(t.path.slice(1))} alt="" width="600" height="600" loading="lazy" decoding="async" draggable="false" />
                                    <b>{t.name}</b>
                                    <small>{t.source}</small>
                                    <span className="d3-more"><span>{t.desc}</span></span>
                                </PageLink>
                            </li>
                        ))}
                    </ul>
                </div>
            </div>
        </article>
    );
}

export default function Chapters({ onNavigate }) {
    return (
        <section className="d3-tools" aria-labelledby="d3-tools">
            <div id="tools" tabIndex={-1} className="d3-opening" data-scene="opening">
                <div className="d3-hold">
                    <h2 id="d3-tools" data-rise>Take it apart</h2>
                    <p>Four layers, {LIVE_TOOLS.length} tools. Each layer answers a different question.</p>
                </div>
            </div>
            {TOOL_GROUPS.map((g) => <Chapter key={g.id} group={g} onNavigate={onNavigate} />)}
        </section>
    );
}
