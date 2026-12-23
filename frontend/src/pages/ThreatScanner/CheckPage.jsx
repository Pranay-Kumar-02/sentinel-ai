// Hand something over, see the verdict and the words behind it. The Threat
// Scanner, Email Analyzer and Forensics Lab are this page with other inputs.

import { useEffect, useState, useSyncExternalStore } from "react";
import CheckRuns from "../../components/Evidence/CheckRuns";
import EvidencePair from "../../components/Evidence/EvidencePair";
import VerdictHead from "../../components/Evidence/VerdictHead";
import RecentScans from "../../components/Evidence/RecentScans";
import { FILE_TYPES, SCAN_TYPES, useAnalysis } from "../../hooks/useAnalysis";
import { useHandoff } from "../../utils/handoff";
import { headline } from "../../utils/scanReport";
import { getSources, subscribeSources } from "../../utils/sources";
import FilePicture from "./FilePicture";
import InvestigationReport from "./InvestigationReport";
import ScanInput from "./ScanInput";
import "./scanner.css";

const LABEL = {
    message: "The message you pasted", url: "The link you pasted", email: "The email you pasted",
    screenshot: "Your screenshot", qr: "Your QR image", pdf: "Your PDF", docx: "Your Word file",
};
const STATE = { ok: "Ready", pending: "Ready", not_configured: "Not set up on this server", unavailable: "No answer last time" };

/** What the server will be asked to run for this kind of input. */
function planned(type, engines) {
    const engine = (id) => ({ words: STATE[engines[id]] ?? "Known after a scan", ran: ["ok", "pending"].includes(engines[id]) });
    const own = (name) => ({ name, words: "Ready", ran: true });
    const link = [own("Domain registration and hosting"), own("Look-alike of a known brand"), { name: "VirusTotal", ...engine("virustotal") }, { name: "Google Safe Browsing", ...engine("safebrowsing") }];
    if (type === SCAN_TYPES.URL) return link;
    const read = { [SCAN_TYPES.EMAIL]: "Sender and route checks", [SCAN_TYPES.QR]: "QR code reader", [SCAN_TYPES.PDF]: "PDF text reader", [SCAN_TYPES.DOCX]: "Word text reader", file: "Text, link and QR reader", [SCAN_TYPES.SCREENSHOT]: "Text reader for images" }[type];
    return [...(read ? [own(read)] : []), own("Sentinel’s own rules"), { name: "AI model", ...engine("ai") }, ...link.slice(1).map((r, i) => (i ? r : { ...r, name: type === SCAN_TYPES.EMAIL ? "Links, up to two" : "Links, up to three" }))];
}

function Waiting({ since, onCancel }) {
    const [now, setNow] = useState(since);
    useEffect(() => {
        const t = setInterval(() => setNow(Date.now()), 1000);
        return () => clearInterval(t);
    }, []);
    return (
        <section className="scan-wait">
            <h2>Waiting for the server</h2>
            <p>Sent {Math.max(0, Math.round((now - since) / 1000))} s ago. Link checks ask outside services, so this can take a while. A server that was asleep needs about a minute more.</p>
            <button type="button" className="ns-btn" data-quiet="" onClick={onCancel}>Cancel</button>
        </section>
    );
}

/**
 * path: where handed-over input arrives. kinds: what can be handed over.
 * first: the chosen kind at the start. samples: [{ name, type, text }].
 */
export default function CheckPage({ path, kinds, first = SCAN_TYPES.MESSAGE, title, intro, samples = [], aside, onVerdict, onNavigate }) {
    const { analyze, result, state, scanType, setScanType, input, error, startedAt, cancelScan, reset } = useAnalysis(first);
    const { engines } = useSyncExternalStore(subscribeSources, getSources);
    const [text, setText] = useState("");
    const [file, setFile] = useState(null);

    function check(value, type) {
        window.scrollTo({ top: 0, behavior: "instant" });
        analyze(value, type, { runOsint: true });
    }

    // Something sent from the Command Center or the search field is checked at once.
    useHandoff(path, (value, type = first) => {
        if (typeof value === "string") setText(value);
        else setFile(value);
        check(value, type);
    });

    const head = result ? headline(result) : null;
    const verdict = head?.verdict;
    useEffect(() => { if (verdict) onVerdict?.(verdict); }, [verdict, onVerdict]);
    const isFile = FILE_TYPES.includes(scanType);

    if (state === "success" && result) {
        return (
            <>
                <VerdictHead verdict={verdict} title={head.title}>
                    <p>{head.why}</p>
                    <button type="button" className="ns-btn scan-again" data-quiet="" onClick={() => { reset(); setText(""); setFile(null); }}>Check something else</button>
                </VerdictHead>
                <InvestigationReport result={result} input={input} label={LABEL[scanType]} file={isFile ? file : null} />
            </>
        );
    }

    if (state === "loading") {
        return (
            <>
                <VerdictHead title="Checking it now" />
                <div className="ns-work">
                    <EvidencePair text={isFile ? "" : input} label={isFile ? input : LABEL[scanType]} pre={isFile && <><FilePicture file={file} /><p className="ns-msg">Sent. Its text appears here once the server has read it.</p></>} empty={<Waiting since={startedAt} onCancel={cancelScan} />} />
                </div>
            </>
        );
    }

    return (
        <>
            <VerdictHead title={title}>
                <p>{intro}</p>
            </VerdictHead>
            <div className="ns-work">
                <div className="ns-pair">
                    <div>
                        {error && (
                            <div className="scan-error" role="alert">
                                <h2>The check did not finish</h2>
                                <p>{error}. Your {isFile ? "file" : "text"} is still here.</p>
                            </div>
                        )}
                        <ScanInput kinds={kinds} scanType={scanType} onScanTypeChange={setScanType} onSubmit={check} text={text} onText={setText} file={file} onFile={setFile} />
                    </div>
                    <CheckRuns title="What will run" rows={planned(kinds.includes("file") && !file ? "file" : scanType, engines)} />
                </div>
                <div className="ns-two">
                    <div>
                        {aside}
                        {samples.length > 0 && (
                            <section className="scan-try">
                                <h2>Try a safe sample</h2>
                                <ul className="scan-samples">
                                    {samples.map((s) => (
                                        <li key={s.name}><button type="button" className="ns-link" onClick={() => { setText(s.text); setScanType(s.type); }}>{s.name}</button></li>
                                    ))}
                                </ul>
                                <p className="ns-quiet">A sample fills the box above. It is then checked for real, like anything else.</p>
                            </section>
                        )}
                    </div>
                    <section>
                        <h2>Last checked in this browser</h2>
                        <RecentScans limit={4} onNavigate={onNavigate} />
                    </section>
                </div>
            </div>
        </>
    );
}
