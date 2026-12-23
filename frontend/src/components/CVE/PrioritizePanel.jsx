// Paste scanner output or any text: every CVE number in it is ranked by
// evidence of attacks.

import { useId, useState } from "react";
import { useLookup } from "../../hooks/useLookup";
import { feedsLine } from "../../utils/cvePriority";
import FlawList from "./FlawList";
import "./cve.css";

export default function PrioritizePanel() {
    const id = useId();
    const [text, setText] = useState("");
    const { data, error, loading, run } = useLookup();
    const submit = (e) => {
        e.preventDefault();
        if (text.trim() && !loading) run("/cve/prioritize", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text }) });
    };
    return (
        <section>
            <h2>Rank a list you already have</h2>
            <p className="ns-quiet cve-lead">Paste scanner output, an advisory or a ticket. Sentinel finds every CVE number in it and puts the ones used in attacks first.</p>
            {error && <div className="look-error cve-gap" role="alert"><h3>The list was not ranked</h3><p>{error}. Your text is still here.</p></div>}
            <form className="ns-lit cve-paste" onSubmit={submit}>
                <label className="ns-cap" htmlFor={id}>Text with CVE numbers</label>
                <textarea id={id} rows={5} value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} placeholder={"openssl 1.1.1k  CVE-2022-0778\nlibwebp  CVE-2023-4863"} />
                <div className="look-go"><button type="submit" className="ns-btn" disabled={loading || !text.trim()}>{loading ? "Ranking" : "Rank the list"}</button></div>
            </form>
            {data && (
                <div className="cve-gap" role="status">
                    <h3>{data.count} {data.count === 1 ? "flaw" : "flaws"} found in your text</h3>
                    <p className="ns-quiet">{feedsLine(data.feeds)?.replace(" · ", " and ")}. Scores are not loaded for a list. Search one number to see its full record.</p>
                    <FlawList cves={data.items} />
                </div>
            )}
        </section>
    );
}
