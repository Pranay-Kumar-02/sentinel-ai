// QR Safe Scanner: read a code and check its link before anyone opens it.

import { useState } from "react";
import CheckRuns from "../../components/Evidence/CheckRuns";
import GoogleAdvisory from "../../components/Evidence/GoogleAdvisory";
import VerdictHead from "../../components/Evidence/VerdictHead";
import Steps from "../../components/Lookup/Steps";
import Waiting from "../../components/Lookup/Waiting";
import { SCAN_TYPES } from "../../hooks/useAnalysis";
import { ask, useTask } from "../../hooks/useLookup";
import { useHandoff, handOff } from "../../utils/handoff";
import { describeQr } from "../../utils/qrContent";
import { markCheckUsed } from "../../utils/scoreEngine";
import FilePicture from "../ThreatScanner/FilePicture";
import ScanInput from "../ThreatScanner/ScanInput";
import "../ThreatScanner/scanner.css";
import "./tools.css";

const HEAD = {
    MALICIOUS: { verdict: "DANGEROUS", title: "Do not open this link", words: "At least one checker lists it as malicious." },
    SUSPICIOUS: { verdict: "SUSPICIOUS", title: "Be careful with this link", words: "At least one checker finds it suspicious." },
    CLEAN: { verdict: "SAFE", title: "No checker flagged this link", words: "New scam pages are often not listed yet, so look at the address before you open it." },
    UNSCANNED: { verdict: "UNKNOWN", title: "The link was read, not checked", words: "The outside checkers gave no full answer. The address is shown below so that you can judge it." },
    UNKNOWN: { verdict: "UNKNOWN", title: "This code holds no web link", words: "There is no address to check. Below is what your phone would do with it." },
};

function Engines({ vt }) {
    const quiet = Math.max(0, vt.total - vt.malicious - vt.suspicious - vt.harmless);
    const rows = [["red", vt.malicious, "malicious"], ["amber", vt.suspicious, "suspicious"], ["ok", vt.harmless, "harmless"], ["none", quiet, "no opinion"]];
    return (
        <section>
            <h2>What {vt.total} VirusTotal engines say</h2>
            <div className="qr-engines" aria-hidden="true">{rows.filter(([, n]) => n > 0).map(([t, n]) => <i key={t} data-tone={t} style={{ flexGrow: n }} />)}</div>
            <p className="ns-quiet">{rows.map(([, n, w]) => `${n} ${w}`).join(", ")}</p>
            {vt.flagged?.length > 0 && <dl className="qr-facts">{vt.flagged.map((f) => <div key={f.engine}><dt>{f.engine}</dt><dd>{f.result || f.category}</dd></div>)}</dl>}
            {vt.permalink?.startsWith("https://www.virustotal.com/") && <p><a className="ns-link" href={vt.permalink} target="_blank" rel="noopener noreferrer">See the VirusTotal record</a></p>}
        </section>
    );
}

function Item({ item, onNavigate }) {
    const does = describeQr(item.value);
    const { vt, gsb } = item;
    return (
        <div className="qr-item">
            <section>
                <h2>{does.what}</h2>
                {does.facts.length > 0 && <dl className="qr-facts">{does.facts.map(([k, v], i) => <div key={i}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>}
                {does.advice && <p className="qr-advice">{does.advice}</p>}
                {item.is_url && <div className="look-again"><button type="button" className="ns-btn" data-quiet="" onClick={() => { handOff("/scanner", item.value, SCAN_TYPES.URL); onNavigate("/scanner"); }}>Run the full link check</button></div>}
            </section>
            {vt?.available && <Engines vt={vt} />}
            {item.is_url && (
                <CheckRuns title="What ran" rows={[
                    { name: "QR code reader", words: "read", ran: true },
                    { name: "VirusTotal", ran: Boolean(vt?.available), words: vt?.available ? `${vt.malicious + vt.suspicious} of ${vt.total} flagged it` : vt?.reason ?? "did not run" },
                    { name: "Google Safe Browsing", ran: Boolean(gsb?.available), words: gsb?.available ? (gsb.flagged ? `listed: ${gsb.threats.join(", ").replaceAll("_", " ").toLowerCase()}` : "not listed") : "did not run" },
                ]} />
            )}
            <GoogleAdvisory show={gsb?.flagged} />
        </div>
    );
}

function advice(verdict) {
    if (verdict === "UNKNOWN") return ["Read what the code does above before you scan it with your phone.", "Ask the person or shop it came from if you did not expect it.", "Check that the code is not a sticker placed over another one."];
    if (verdict === "MALICIOUS" || verdict === "SUSPICIOUS") return ["Do not open the link, and do not scan the code with your phone.", "If the code is a sticker in a public place, tell the owner. Criminals paste their own codes over real ones.", "If you already opened it and typed a password, change that password now.", "If you gave card details, call your bank."];
    return ["Read the site name from the end: in “bank.example.com”, the owner is “example.com”.", "Be careful with codes on stickers, parking meters and unexpected letters.", "Leave the page if it asks for a password or card right away."];
}

export default function QRSafeScanner({ onNavigate }) {
    const { data, error, loading, startedAt, run, reset } = useTask();
    const [file, setFile] = useState(null);

    async function check(f) {
        window.scrollTo({ top: 0, behavior: "instant" });
        const done = await run(async (signal) => {
            const body = new FormData();
            body.append("file", f);
            const answer = await ask("/qr/decode", { method: "POST", body, signal });
            if (!answer.success) throw new Error(answer.error ?? "No QR code was found in this picture");
            return answer;
        });
        if (done) markCheckUsed("qr");
    }
    useHandoff("/qrscanner", (value) => { if (typeof value !== "string") { setFile(value); check(value); } });

    if (data) {
        const head = HEAD[data.overall_verdict] ?? HEAD.UNKNOWN;
        return (
            <>
                <VerdictHead verdict={head.verdict} title={head.title}>
                    <p>{head.words}</p>
                    <div className="look-again"><button type="button" className="ns-btn" data-quiet="" onClick={() => { reset(); setFile(null); }}>Check another code</button></div>
                </VerdictHead>
                <div className="ns-work">
                    {data.results.map((item, i) => (
                        <div className="ns-two" key={i}>
                            <div className="ns-lit">
                                <div className="ns-cap"><span>What the code holds</span><span>{data.results.length > 1 && `Code ${i + 1} of ${data.results.length}`}</span></div>
                                {i === 0 && <FilePicture file={file} />}
                                <p className="qr-value">{item.value}</p>
                            </div>
                            <Item item={item} onNavigate={onNavigate} />
                        </div>
                    ))}
                    <Steps items={advice(data.overall_verdict)} />
                </div>
            </>
        );
    }
    if (loading) {
        return (
            <>
                <VerdictHead title="Reading the code" />
                <div className="ns-work"><div className="ns-two"><div className="ns-lit"><div className="ns-cap">{file?.name}</div><FilePicture file={file} /><p className="qr-value">Sent. What it holds appears here.</p></div><Waiting since={startedAt} onCancel={() => reset()}>A link is then checked with outside services.</Waiting></div></div>
            </>
        );
    }
    return (
        <>
            <VerdictHead title="See where a QR code leads before you open it">
                <p>Add a photo or screenshot of the code. Sentinel reads it and checks the link, so your phone never has to open it.</p>
            </VerdictHead>
            <div className="ns-work">
                <div className="ns-two">
                    <div>
                        {error && <div className="look-error" role="alert"><h2>The check did not finish</h2><p>{error}. Your picture is still here.</p></div>}
                        <ScanInput kinds={[SCAN_TYPES.QR]} scanType={SCAN_TYPES.QR} onScanTypeChange={() => {}} onSubmit={check} text="" onText={() => {}} file={file} onFile={setFile} />
                    </div>
                    <Steps title="Codes worth checking" items={["Payment codes on stickers, menus and parking meters.", "Codes in emails or letters you did not expect.", "A code that someone says you must scan to receive money. Scanning is for paying."]} />
                </div>
                <p className="ns-faint tool-limits">The picture goes to Sentinel’s server to be read. Web links in it are then sent to VirusTotal and Google Safe Browsing, if this server has keys for them.</p>
            </div>
        </>
    );
}
