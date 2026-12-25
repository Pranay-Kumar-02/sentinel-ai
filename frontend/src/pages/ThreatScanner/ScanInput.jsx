// Where something is handed over for checking: a kind, then text or a file.

import { useRef, useState } from "react";
import { X } from "lucide-react";
import FilePicture from "./FilePicture";
import { FILE_TYPES, SCAN_TYPES } from "../../hooks/useAnalysis";
import { detectInput } from "../../utils/handoff";
import { fileScanType, formatFileSize } from "../../utils/helpers";

const WORD = ".docx,.docm,.dotx,.dotm";
const KINDS = [
    { id: SCAN_TYPES.MESSAGE, label: "Message", hint: "Paste the whole message, including any links" },
    { id: SCAN_TYPES.URL, label: "Link", hint: "Paste the link. Sentinel does not need you to open it" },
    { id: SCAN_TYPES.EMAIL, label: "Email", long: true, accept: ".eml,.txt", hint: "Paste the raw email: all headers, then the text" },
    { id: SCAN_TYPES.SCREENSHOT, label: "Screenshot", file: true, accept: "image/*", hint: "PNG, JPG or WEBP. Sentinel reads the text in it" },
    { id: SCAN_TYPES.QR, label: "QR code", file: true, accept: "image/*", hint: "A photo or screenshot of the code" },
    { id: SCAN_TYPES.PDF, also: SCAN_TYPES.DOCX, label: "PDF or Word", file: true, accept: `.pdf,${WORD}`, hint: "Its text and links are read, and what the file can do" },
    { id: "file", label: "File", file: true, accept: `image/*,.pdf,${WORD}`, hint: "Picture, PDF or Word file, up to 10 MB" },
];
const MAX_FILE = 10 * 1024 * 1024; // the server's own limits
const MAX_EMAIL = 50000;

/** A better kind for this text, or null when the chosen one fits. */
function betterKind(text, kind) {
    const seen = detectInput(text);
    if (!seen) return null;
    if (seen.path === "/email" && kind !== SCAN_TYPES.EMAIL) return { id: SCAN_TYPES.EMAIL, words: "This looks like a raw email." };
    if (seen.type === SCAN_TYPES.URL && kind === SCAN_TYPES.MESSAGE) return { id: SCAN_TYPES.URL, words: "This looks like a link on its own." };
    return null;
}

export default function ScanInput({ kinds, scanType, onScanTypeChange, onSubmit, text, onText, file, onFile }) {
    const [dragging, setDragging] = useState(false);
    const [problem, setProblem] = useState(null);
    const picker = useRef(null);
    const field = useRef(null);

    const offered = KINDS.filter((k) => kinds.includes(k.id));
    const kind = offered.find((k) => k.id === scanType || k.also === scanType) ?? offered[0];
    const better = kind.file || offered.length === 1 ? null : betterKind(text, scanType);

    function take(f) {
        if (!f) return;
        setProblem(null);
        // A saved email is text: put it in the box, where it can be read first.
        if (/\.eml$/i.test(f.name) || kind.long) {
            f.text().then((t) => { onText(t); onScanTypeChange(SCAN_TYPES.EMAIL); }, () => setProblem("That file could not be opened."));
            return;
        }
        onFile(f);
        // A QR code is an image too, so keep that choice when it was made.
        const found = fileScanType(f.name);
        onScanTypeChange(scanType === SCAN_TYPES.QR && found === SCAN_TYPES.SCREENSHOT ? SCAN_TYPES.QR : found);
    }

    function submit(e) {
        e?.preventDefault();
        const value = kind.file ? file : text.trim();
        const wrong = !value ? (kind.file ? "Choose a file first." : "Paste something first.")
            : kind.file && value.size > MAX_FILE ? "This file is larger than 10 MB, the most the server reads."
            : kind.long && value.length > MAX_EMAIL ? `This email is ${value.length.toLocaleString("en-US")} characters long and the server reads up to 50,000. Delete the attachment part at the end and try again.`
            : null;
        setProblem(wrong);
        if (wrong) {
            if (!kind.file) field.current?.focus();
            return;
        }
        onSubmit(value, kind.file && !FILE_TYPES.includes(scanType) ? fileScanType(value.name) : scanType);
    }

    return (
        <form
            className="ns-lit scan-form"
            data-dragging={dragging}
            onSubmit={submit}
            onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => { e.preventDefault(); setDragging(false); take(e.dataTransfer.files?.[0]); }}
        >
            {offered.length > 1 ? (
                <div className="scan-kinds" role="group" aria-label="What to check">
                    {offered.map((k) => (
                        <button key={k.id} type="button" aria-pressed={k === kind} onClick={() => { onScanTypeChange(k.id); setProblem(null); }}>{k.label}</button>
                    ))}
                </div>
            ) : <div className="ns-cap"><span>{kind.long ? "Raw email" : kind.label}</span><span>{kind.long && text ? `${text.length.toLocaleString("en-US")} characters` : ""}</span></div>}

            {kind.file ? (
                <div className="scan-file">
                    {file && <FilePicture file={file} />}
                    {file ? (
                        <p><b>{file.name}</b> {formatFileSize(file.size)}
                            <button type="button" className="scan-remove" aria-label="Remove file" onClick={() => onFile(null)}><X size={17} aria-hidden="true" /></button>
                        </p>
                    ) : (
                        <p>Drop the file here, or <button type="button" className="ns-link" onClick={() => picker.current?.click()}>choose one</button>.</p>
                    )}
                    <p className="scan-hint">{kind.hint}</p>
                </div>
            ) : (
                <textarea
                    ref={field}
                    value={text}
                    rows={scanType === SCAN_TYPES.URL ? 2 : kind.long ? 12 : 6}
                    data-long={kind.long}
                    spellCheck={!kind.long}
                    aria-label={kind.label}
                    aria-describedby="scan-note"
                    placeholder={kind.hint}
                    onChange={(e) => { onText(e.target.value); setProblem(null); }}
                    onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) submit(e); }}
                />
            )}
            <input ref={picker} type="file" hidden aria-label="File to check" accept={kind.accept ?? `image/*,.pdf,${WORD},.eml`} onChange={(e) => { take(e.target.files?.[0]); e.target.value = ""; }} />

            <div className="scan-go">
                <span id="scan-note" role="status">
                    {problem}
                    {!problem && better && <>{better.words} <button type="button" className="ns-link" onClick={() => onScanTypeChange(better.id)}>Check it that way</button></>}
                </span>
                {!kind.file && <button type="button" className="ns-link scan-pick" onClick={() => picker.current?.click()}>{kind.long ? "Open a saved .eml file" : "Choose a file"}</button>}
                <button type="submit" className="ns-btn">Check it</button>
            </div>
        </form>
    );
}
