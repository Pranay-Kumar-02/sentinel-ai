// Paste anything or add a file: Sentinel opens the right tool with it.

import { useRef, useState } from "react";
import { Paperclip, X } from "lucide-react";
import { detectFile, detectInput, handOff } from "../../utils/handoff";
import { formatFileSize } from "../../utils/helpers";

export default function QuickCheck({ onNavigate }) {
    const [text, setText] = useState("");
    const [file, setFile] = useState(null);
    const [empty, setEmpty] = useState(false);
    const picker = useRef(null);
    const input = useRef(null);
    const found = file ? detectFile(file) : detectInput(text);

    function submit(e) {
        e?.preventDefault();
        if (!found) {
            setEmpty(true);
            input.current?.focus();
            return;
        }
        handOff(found.path, file ?? text.trim(), found.type);
        onNavigate(found.path);
    }
    function pick(f) {
        if (!f) return;
        setFile(f);
        setEmpty(false);
    }

    return (
        <form className="quick" onSubmit={submit} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); pick(e.dataTransfer.files?.[0]); }}>
            <div className="ns-lit quick-box">
                {file ? (
                    <p>{file.name}, {formatFileSize(file.size)}<button type="button" className="quick-icon" aria-label="Remove file" onClick={() => setFile(null)}><X size={17} aria-hidden="true" /></button></p>
                ) : (
                    <textarea
                        ref={input}
                        value={text}
                        rows={text.length > 60 || text.includes("\n") ? 4 : 1}
                        maxLength={10000}
                        aria-label="What to check"
                        aria-describedby="quick-note"
                        placeholder="Paste anything to check"
                        onChange={(e) => { setText(e.target.value); setEmpty(false); }}
                        onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) submit(e); }}
                    />
                )}
                <button type="button" className="quick-icon" aria-label="Add a file or QR image" title="Add a file or QR image" onClick={() => picker.current?.click()}><Paperclip size={18} aria-hidden="true" /></button>
                <button type="submit" className="ns-btn">Check it</button>
                <input ref={picker} type="file" hidden aria-label="File to check" accept="image/*,.pdf" onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} />
            </div>
            <p id="quick-note" role="status">
                {empty ? "Paste something or add a file first." : found ? `Looks like ${file ? "a file" : found.what}. Opens ${found.tool}.` : "A message, link, email headers, command or CVE number. Files can be dropped here."}
            </p>
        </form>
    );
}
