// The opening picture: the shield, and around it six tools to start with. Each
// one is a link. The scene leans a little towards the pointer.

import { useRef } from "react";
import Object3D from "../../components/Object3D";
import PageLink from "../../components/Shell/PageLink";
import "./stage.css";

// Place on the stage in percent, width in percent, and how far it leans.
const AROUND = [
    { path: "/email", label: "Email", x: 24, y: 20, w: 18, z: 0.5 },
    { path: "/osint", label: "Domain or IP", x: 76, y: 20, w: 18, z: 0.5 },
    { path: "/scanner", label: "Message or link", x: 10, y: 50, w: 21, z: 0.9 },
    { path: "/qrscanner", label: "QR code", x: 90, y: 50, w: 21, z: 0.9 },
    { path: "/forensics", label: "File", x: 26, y: 82, w: 24, z: 1.4 },
    { path: "/cmdcheck", label: "Command", x: 74, y: 82, w: 24, z: 1.4 },
];

export default function Stage({ onNavigate }) {
    const stage = useRef(null);
    const frame = useRef(0);
    const lean = (e) => {
        if (e.pointerType !== "mouse") return;
        const { clientX, clientY } = e;
        cancelAnimationFrame(frame.current);
        frame.current = requestAnimationFrame(() => {
            const el = stage.current;
            if (!el) return;
            const r = el.getBoundingClientRect();
            el.style.setProperty("--lean-x", ((clientX - r.left) / r.width - 0.5).toFixed(3));
            el.style.setProperty("--lean-y", ((clientY - r.top) / r.height - 0.5).toFixed(3));
        });
    };
    const rest = () => {
        cancelAnimationFrame(frame.current);
        stage.current?.style.setProperty("--lean-x", "0");
        stage.current?.style.setProperty("--lean-y", "0");
    };
    return (
        <nav ref={stage} className="stage" aria-label="Start a check" onPointerMove={lean} onPointerLeave={rest}>
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
                <ellipse cx="50" cy="59" rx="41" ry="31" />
                {AROUND.map((t) => <path key={t.path} data-to={t.path} d={`M50 64L${t.x} ${t.y + t.w * 0.28}`} />)}
            </svg>
            <div className="stage-mid" style={{ "--z": 1 }}><Object3D name="shield" sizes="(max-width: 1000px) 46vw, 380px" eager /></div>
            <ul>
                {AROUND.map((t, i) => (
                    <li key={t.path} style={{ left: `${t.x}%`, top: `${t.y}%`, width: `${t.w}%`, "--z": t.z, "--i": i }}>
                        <PageLink to={t.path} onNavigate={onNavigate}><Object3D name={t.path.slice(1)} sizes="(max-width: 1000px) 24vw, 180px" eager /><span>{t.label}</span></PageLink>
                    </li>
                ))}
            </ul>
        </nav>
    );
}
