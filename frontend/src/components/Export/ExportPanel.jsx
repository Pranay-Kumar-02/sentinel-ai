// Take the result away: a PDF for people, a STIX 2.1 file for security tools, the raw
// answer as JSON, or a short text. Everything is made in the browser; nothing is sent.

import { useCallback, useState } from "react";
import { copyText } from "../../utils/clipboard";
import { caseText, evidenceOf } from "../../utils/caseReport";
import { defangText } from "../../utils/cmdCheck";
import { openWith } from "../../utils/handoff";
import { exportFilename, formatExportData } from "../../utils/formatters";
import { toStix } from "../../utils/stix";
import ReportSheet from "./ReportSheet";
import "./export.css";

function save(data, name, type) {
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type }));
    const a = Object.assign(document.createElement("a"), { href: url, download: name });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** `report` is the plain report (utils/caseReport.js), `raw` the server's own answer. */
export default function ExportPanel({ report, raw, kind = "report" }) {
    const [said, setSaid] = useState("");
    const [printing, setPrinting] = useState(false);
    const done = useCallback(() => setPrinting(false), []);
    const verdict = report.verdict ?? "result";
    const flagged = report.seen.filter((s) => s.bad).length;

    async function stix() {
        try {
            save(await toStix(report), exportFilename(kind, verdict, "stix.json"), "application/json");
            setSaid("STIX file saved.");
        } catch {
            setSaid("The STIX file could not be made in this browser.");
        }
    }
    function json() {
        save(formatExportData(raw, { scanType: kind, verdict, exportedAt: new Date().toISOString() }), exportFilename(kind, verdict, "json"), "application/json");
        setSaid("JSON file saved.");
    }
    const copy = async (text, words) => setSaid(await copyText(text) ? `${words} copied.` : "Your browser blocked copying.");

    return (
        <section className="export">
            <h2>Keep or share this report</h2>
            <div className="export-ways">
                <div>
                    <button type="button" className="ns-btn" onClick={() => setPrinting(true)}>Save as PDF</button>
                    <p>For people: a ticket, a manager, a police report. Your print window opens. Choose “Save as PDF” there.</p>
                </div>
                <div>
                    <button type="button" className="ns-btn" data-quiet="" onClick={stix}>Download STIX 2.1</button>
                    <p>For security tools such as OpenCTI and MISP. {flagged ? `${flagged} ${flagged === 1 ? "address is" : "addresses are"} marked as harmful, because an outside source lists ${flagged === 1 ? "it" : "them"}.` : report.seen.length ? "No outside source listed an address, so all of them are marked only as seen." : ""}</p>
                </div>
                <div>
                    <button type="button" className="ns-btn" data-quiet="" onClick={() => openWith("/incident", evidenceOf(report))}>Start an incident clock</button>
                    <p>If this happened to your company: whom the law makes you tell, and by when. The findings and addresses go into the drafts, the checked text does not.</p>
                </div>
            </div>
            <p className="export-more">
                <button type="button" className="ns-link" onClick={() => copy(caseText(report, defangText), "Summary")}>Copy summary</button>
                <button type="button" className="ns-link" onClick={json}>Download JSON</button>
                <button type="button" className="ns-link" onClick={() => copy(JSON.stringify(raw, null, 2), "Raw data")}>Copy raw data</button>
                <span role="status">{said}</span>
            </p>
            <p className="ns-quiet">Look through a file before you share it: links can contain personal details{report.text ? ", and the PDF contains the text you checked. The STIX file leaves that text out" : ""}.</p>
            {printing && <ReportSheet report={report} onDone={done} />}
        </section>
    );
}
