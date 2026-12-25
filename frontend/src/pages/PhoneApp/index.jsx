// Phone app: how to put Sentinel on a phone, how to share a message to it, and what it cannot do.

import { useState, useSyncExternalStore } from "react";
import VerdictHead from "../../components/Evidence/VerdictHead";
import PageLink from "../../components/Shell/PageLink";
import { install, installState, phoneKind, subscribeInstall } from "../../utils/install";
import "../About/about.css";
import "./phone.css";
import code from "./code.svg";

const ADDRESS = "sentinel-ai-frontend-pts4.onrender.com/app";
const PHONES = [{ id: "android", label: "Android" }, { id: "iphone", label: "iPhone or iPad" }];
const ADD = {
    android: ["Open this page in Chrome.", "Tap Install the app above. If it is not there, open Chrome’s menu and tap Add to Home screen.", "Confirm. Sentinel now has its own icon."],
    iphone: ["Open this page in Safari.", "Tap the Share button, then Add to Home Screen.", "Tap Add. Sentinel now has its own icon."],
};
const USE = {
    android: ["Press and hold the message, screenshot or file.", "Tap Share. In WhatsApp it can be in the menu with three dots.", "Choose Sentinel. The check starts by itself."],
    iphone: ["Press and hold the message and tap Copy. For a picture, take a screenshot.", "Open Sentinel and tap Paste, or choose the screenshot.", "Tap Check if this is safe."],
};
const FACTS = [
    ["It sees only what you give it", "Sentinel cannot read your messages, contacts or photos. It asks for no permission to do so."],
    ["A check needs the internet", "Without a connection the app still opens, and a failed check starts again when you are back."],
    ["Sharing works on Android", "Apple does not let web apps receive shares, so on an iPhone you copy and paste."],
    ["It cannot stop an attack", "It is not an antivirus. It answers when you ask, and it can be wrong."],
    ["Easy to remove", "Delete it like any other app. Earlier checks are kept on your phone only, and go with it."],
];

const Numbered = ({ title, items }) => (
    <section className="phone-steps">
        <h2>{title}</h2>
        <ol>{items.map((x) => <li key={x}>{x}</li>)}</ol>
    </section>
);

export default function PhoneApp({ onNavigate }) {
    const state = useSyncExternalStore(subscribeInstall, installState);
    const [phone, setPhone] = useState(phoneKind);
    return (
        <>
            <VerdictHead scale={false} title="Sentinel on your phone">
                <p>Got a message you don’t trust? Hand it to Sentinel and read a plain answer, without opening anything in it. Free, and no account.</p>
                <div className="look-again">
                    {state === "ready" && <button type="button" className="ns-btn" onClick={install}>Install the app</button>}
                    <PageLink to="/easy" onNavigate={onNavigate} className="ns-btn" data-quiet={state === "ready" ? "" : undefined}>Check a message now</PageLink>
                </div>
                {state === "installed" && <p role="status" className="ns-quiet">Sentinel is on this device.</p>}
            </VerdictHead>
            <div className="ns-work">
                <div className="phone-pick ns-chips" role="group" aria-label="Your phone">
                    {PHONES.map((p) => <button key={p.id} type="button" aria-pressed={p.id === phone} onClick={() => setPhone(p.id)}>{p.label}</button>)}
                </div>
                <div className="ns-two">
                    <Numbered title="Put it on your phone" items={ADD[phone]} />
                    <Numbered title="Check a message" items={USE[phone]} />
                </div>
                <div className="ns-two">
                    <section>
                        <h2>Good to know</h2>
                        <dl className="about-list">{FACTS.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
                        <p className="look-hint"><PageLink to="/privacy" onNavigate={onNavigate} className="ns-link">What happens to what you check</PageLink></p>
                    </section>
                    <section className="phone-code">
                        <h2>Reading this on a computer?</h2>
                        <div>
                            <img src={code} width="196" height="196" alt={`QR code that opens ${ADDRESS}`} />
                            <p>Point your phone’s camera at the code, or type this address on your phone: <b>{ADDRESS}</b></p>
                        </div>
                    </section>
                </div>
            </div>
        </>
    );
}
