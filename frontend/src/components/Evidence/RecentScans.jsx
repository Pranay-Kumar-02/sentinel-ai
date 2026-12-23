// Scans kept in this browser, newest first.

import { useScanHistory } from "../../hooks/useLocalStorage";
import { timeAgo } from "../../utils/helpers";
import { normalizeVerdict } from "../../utils/riskCalculator";
import PageLink from "../Shell/PageLink";
import VerdictMark from "./VerdictMark";
import { VERDICT } from "./verdicts";
import "./evidence.css";

const KIND = { message: "Message", url: "Link", domain: "Domain", email: "Email", screenshot: "Screenshot", qr: "QR code", pdf: "PDF", docx: "Word file" };

export default function RecentScans({ limit = 5, onNavigate }) {
    const { history } = useScanHistory();
    if (history.length === 0) return <p className="ns-quiet ns-recent-none">Nothing yet. Checks stay in this browser and are listed here.</p>;
    return (
        <>
            <ul className="ns-recent">
                {history.slice(0, limit).map((s) => {
                    const v = normalizeVerdict(s.verdict);
                    return (
                        <li key={s.id}>
                            <span><VerdictMark verdict={v} />{VERDICT[v].word}</span>
                            <span>{s.input || "No text kept"}</span>
                            <span>{KIND[s.scanType] ?? s.scanType}, {timeAgo(s.timestamp)}</span>
                        </li>
                    );
                })}
            </ul>
            <PageLink to="/history" onNavigate={onNavigate} className="ns-link">Open Scan History</PageLink>
        </>
    );
}
