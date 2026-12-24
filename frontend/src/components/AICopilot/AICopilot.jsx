// The Copilot: ask about a threat or a result. It uses the server's AI chat when
// there is one, and says plainly when an answer is built in instead.

import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { useKeyboard } from "../../hooks/useKeyboard";
import { BASE_URL } from "../../utils/api";
import { QUESTIONS, builtInAnswer } from "../../utils/answers";
import { copilotContext } from "../../utils/copilotContext";
import PageLink from "../Shell/PageLink";
import "./copilot.css";

function Answer({ m, onNavigate }) {
    if (m.role === "user") return <li data-mine=""><p>{m.content}</p></li>;
    return (
        <li>
            <p>{m.content}</p>
            {m.steps && <ol>{m.steps.map((s) => <li key={s}>{s}</li>)}</ol>}
            {(m.tool || m.lesson) && (
                <p className="cop-links">
                    {m.tool && <PageLink to={m.tool[0]} onNavigate={onNavigate} className="ns-link">Open {m.tool[1]}</PageLink>}
                    {m.lesson && <a className="ns-link" href={`/learn#${m.lesson}`} onClick={(e) => { if (e.ctrlKey || e.metaKey || e.shiftKey) return; e.preventDefault(); onNavigate("/learn", m.lesson); }}>Read the lesson</a>}
                </p>
            )}
            {m.why && <p className="cop-why">{m.why}</p>}
        </li>
    );
}

export default function AICopilot({ isOpen, onToggle, onClose, onNavigate, ...results }) {
    const [messages, setMessages] = useState([]);
    const [input, setInput] = useState("");
    const [asking, setAsking] = useState(false);
    const [noChat, setNoChat] = useState(false); // the server said it has no chat, so it is not asked again
    const field = useRef(null);
    const log = useRef(null);
    const abort = useRef(null);
    const opener = useRef(null);

    useKeyboard({ "ctrl+shift+a": onToggle, "esc": () => { if (isOpen) onClose(); } });
    useEffect(() => {
        if (isOpen) {
            opener.current = document.activeElement;
            field.current?.focus();
        } else if (opener.current?.isConnected) {
            opener.current.focus();
            opener.current = null;
        }
    }, [isOpen]);
    useEffect(() => () => abort.current?.abort(), []);
    useEffect(() => { log.current?.lastElementChild?.scrollIntoView({ block: "nearest" }); }, [messages, asking]);

    async function chat(text) {
        abort.current = new AbortController();
        const res = await fetch(`${BASE_URL}/chat`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ message: text.slice(0, 2000), context: copilotContext(results), history: messages.slice(-6).map(({ role, content }) => ({ role, content: content.slice(0, 4000) })) }),
            signal: abort.current.signal,
        });
        if (res.status === 404) setNoChat(true);
        if (!res.ok) throw new Error(`Server answered ${res.status}`);
        const data = await res.json();
        const reply = data.response ?? data.message ?? data.content;
        if (!reply) throw new Error("Empty answer");
        return { content: reply, why: "Written by an AI model. It can be wrong." };
    }

    async function send(raw) {
        const text = raw.trim();
        if (!text || asking) return;
        setInput("");
        setMessages((m) => [...m, { role: "user", content: text }]);
        setAsking(true);
        let answer;
        try {
            if (noChat) throw new Error("No chat");
            answer = await chat(text);
        } catch (err) {
            if (err.name === "AbortError") return;
            const { text: content, ...rest } = builtInAnswer(text);
            answer = { ...rest, content, why: "Built-in guidance, not an AI answer." };
        }
        setMessages((m) => [...m, { role: "assistant", ...answer }]);
        setAsking(false);
    }

    if (!isOpen) return null;
    return (
        <section className="cop" role="dialog" aria-label="Copilot">
            <div className="cop-head">
                <h2>Copilot</h2>
                {messages.length > 0 && <button type="button" className="ns-link" onClick={() => { abort.current?.abort(); setAsking(false); setMessages([]); }}>Clear</button>}
                <button type="button" className="ns-icon" aria-label="Close" onClick={onClose}><X size={19} aria-hidden="true" /></button>
            </div>
            <div className="cop-log" tabIndex={0} role="log" aria-label="Conversation">
                {messages.length === 0 ? (
                    <>
                        <p>Ask about a threat, a result or what to do next.</p>
                        <ul className="cop-ask">{QUESTIONS.map((q) => <li key={q}><button type="button" onClick={() => send(q)}>{q}</button></li>)}</ul>
                    </>
                ) : (
                    <ul className="cop-talk" ref={log}>
                        {messages.map((m, i) => <Answer key={i} m={m} onNavigate={(p, lesson) => { onClose(); onNavigate(p, lesson); }} />)}
                        {asking && <li className="cop-why">Asking the server</li>}
                    </ul>
                )}
            </div>
            <form onSubmit={(e) => { e.preventDefault(); send(input); }}>
                <textarea ref={field} rows={2} value={input} aria-label="Your question" placeholder="Type a question" onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(input); } }} />
                <button type="submit" className="ns-btn" disabled={!input.trim() || asking}>Ask</button>
            </form>
            {noChat && <p className="cop-foot">This server has no AI chat, so answers are built in.</p>}
        </section>
    );
}
