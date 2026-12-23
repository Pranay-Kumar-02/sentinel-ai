// The search field, opened. Paste something to check it, or find a tool by name.

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { homeName, useSite } from "../../site";
import { detectInput, handOff } from "../../utils/handoff";
import { NAV_FOOTER, NAV_GROUPS } from "../Sidebar/navigation";
import "./palette.css";

// Other words people use for a tool.
const ALSO = {
    "/": "home dashboard", "/scanner": "new scan phishing sms", "/email": "headers spf dkim dmarc", "/forensics": "image pdf ocr metadata", "/cve": "vulnerability kev epss patch",
    "/typosquat": "typosquat watchdog", "/ctwatch": "ct logs", "/breach": "hibp password leak", "/intelligence": "live intelligence threat feed map", "/cmdcheck": "clickfix",
    "/deps": "packages npm pip lockfile", "/workflows": "github actions", "/secrets": "api keys tokens", "/easy": "simple", "/workspace": "workspace modules",
};
const KEYS = { "/": "Ctrl Shift H", "/scanner": "Ctrl Shift S", "/forensics": "Ctrl Shift F", "/osint": "Ctrl Shift O", "/history": "Ctrl H" };

const TOOLS = [
    ...NAV_GROUPS.flatMap((g) => g.pages.map((p) => ({ ...p, group: g.label }))),
    ...NAV_FOOTER.map((p) => ({ ...p, group: "More" })),
].map((p) => ({ id: p.path, path: p.path, label: p.label, desc: p.desc ?? "", keys: KEYS[p.path], group: p.group, words: `${p.label} ${p.tab ?? ""} ${p.desc ?? ""} ${p.group} ${ALSO[p.path] ?? ""}`.toLowerCase() }));
const ACTIONS = [
    { id: "theme", action: "theme", label: "Switch theme", desc: "", keys: "Ctrl Shift T", group: "Actions", words: "switch theme colour color nebula cyber" },
    { id: "copilot", action: "copilot", label: "Open Copilot", desc: "Ask about a threat or a result", keys: "Ctrl Shift A", group: "Actions", words: "open ai copilot chat ask" },
];

// What the palette lists on each website. Only the first one has themes.
const LISTS = { 1: listOf(1), 2: listOf(2) };

function listOf(site) {
    const other = site === 2 ? 1 : 2;
    const name = homeName(site);
    return [
        ...TOOLS.map((t) => (t.path === "/" ? { ...t, label: name, words: `${t.words} ${name.toLowerCase()}` } : t)),
        { id: "other", path: "/", site: other, label: `Dashboard ${other}`, desc: "The other website, with the same tools", group: "More", words: `dashboard ${other} website switch more` },
        ...ACTIONS.filter((a) => site === 1 || a.id !== "theme"),
    ];
}

function results(query, all) {
    const q = query.trim().toLowerCase();
    if (!q) return all;
    const found = all.filter((c) => q.split(/\s+/).every((w) => c.words.includes(w)));
    const seen = detectInput(query);
    const check = { id: "check", check: seen, label: `Check this as ${seen.what}`, desc: `Opens ${seen.tool}`, group: "Check" };
    // A tool's name finds the tool first; anything else is taken as something to check.
    return found.length ? [...found, check] : [check];
}

function Palette({ onClose, onNavigate, onAction }) {
    const [query, setQuery] = useState("");
    const [selected, setSelected] = useState(0);
    const dialog = useRef(null);
    const list = results(query, LISTS[useSite()]);

    useEffect(() => {
        const el = dialog.current;
        el.showModal(); // keeps the keyboard inside and gives focus back on closing
        return () => el.close();
    }, []);
    useEffect(() => { document.getElementById(`palette-${selected}`)?.scrollIntoView({ block: "nearest" }); }, [selected]);

    function run(item) {
        if (!item) return;
        onClose();
        if (item.check) {
            handOff(item.check.path, query.trim(), item.check.type);
            onNavigate(item.check.path);
        } else if (item.action) onAction(item.action);
        else if (item.site) onNavigate(item.path, "", item.site);
        else onNavigate(item.path);
    }

    function onKeyDown(e) {
        const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
        if (step) {
            e.preventDefault();
            setSelected((s) => (s + step + list.length) % list.length);
        } else if (e.key === "Enter" && !e.nativeEvent.isComposing) {
            e.preventDefault();
            run(list[selected]);
        }
    }

    return (
        <dialog ref={dialog} className="palette" aria-label="Investigate anything" onKeyDown={(e) => { if (e.key === "Escape") { e.preventDefault(); onClose(); } }} onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => { if (e.target === dialog.current) onClose(); }}>
            <div className="palette-in">
                <input
                    autoFocus
                    value={query}
                    onChange={(e) => { setQuery(e.target.value); setSelected(0); }}
                    onKeyDown={onKeyDown}
                    placeholder="Paste something to check, or name a tool"
                    role="combobox"
                    aria-label="Paste something to check, or name a tool"
                    aria-expanded="true"
                    aria-controls="palette-list"
                    aria-activedescendant={`palette-${selected}`}
                />
                <ul id="palette-list" role="listbox" aria-label="Results">
                    {list.map((item, i) => (
                        <li key={item.id} id={`palette-${i}`} role="option" aria-selected={i === selected} onMouseMove={() => i !== selected && setSelected(i)} onClick={() => run(item)}>
                            <span>{item.group !== list[i - 1]?.group && item.group}</span>
                            <b>{item.label}</b>
                            <span>{item.desc}</span>
                            <kbd>{item.keys}</kbd>
                        </li>
                    ))}
                </ul>
            </div>
        </dialog>
    );
}

export default function CommandPalette({ isOpen, ...rest }) {
    return isOpen ? createPortal(<Palette {...rest} />, document.body) : null;
}
