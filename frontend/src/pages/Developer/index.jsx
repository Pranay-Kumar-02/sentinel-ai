// The developer of Sentinel: work, other projects and ways to get in touch.

import { useState } from "react";
import VerdictHead from "../../components/Evidence/VerdictHead";
import "../About/about.css";
import "./developer.css";
import photo from "./pranay.jpg";

const EMAIL = "vonamala.pranay@gmail.com";
const GITHUB = "https://github.com/Pranay-Kumar-02";
const Out = ({ href, children, ...rest }) => <a href={href} target="_blank" rel="noopener noreferrer" {...rest}>{children}</a>;

const WORK = [
    ["Infosys Springboard", "AI intern"],
    ["10X Technologies", "AI/ML, model training and full-stack engineering intern"],
    ["VIT Vellore", "B.Tech in Computer Science, Information Security, 2024 to 2028"],
    ["Open source", <>Fixes merged into <Out href="https://github.com/secdev/scapy/pull/5368">Scapy</Out> and <Out href="https://github.com/ogx-ai/ogx/pull/7264">OGX</Out></>],
    ["Based in", "Hyderabad, India"],
];
const PROJECTS = [
    ["Textora", "Turns video into text you can read, search and export, on your own computer", "textora-engine"],
    ["FluxV2X", "Finds unusual traffic in networks, including those between vehicles", "flux-v2x"],
    ["Trafiora", "Diagnoses slow and unreliable database workloads", "trafiora"],
    ["Veyra", "Shows each step a compiler takes, as you type", "veyra-visual-compiler"],
    ["SupportFlow AI", "Answers customer support questions, and asks a person to approve when needed", "supportflow-ai"],
    ["Spendly", "Tracks spending, budgets and savings goals", "spendly"],
].map(([name, about, repository]) => [<Out key={name} href={`${GITHUB}/${repository}`}>{name}</Out>, about]);
const LINKS = [
    ["Email", <a key="email" href={`mailto:${EMAIL}`}>{EMAIL}</a>],
    ["LinkedIn", <Out key="linkedin" href="https://www.linkedin.com/in/pranay-kumar-vonamala/">pranay-kumar-vonamala</Out>],
    ["GitHub", <Out key="github" href={GITHUB}>Pranay-Kumar-02</Out>],
    ["LeetCode", <Out key="leetcode" href="https://leetcode.com/u/Pranayyy_/">Pranayyy_</Out>],
];

const List = ({ rows }) => <dl className="about-list dev-list">{rows.map(([k, v], i) => <div key={i}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>;

export default function Developer() {
    const [opened, setOpened] = useState(false);
    const write = (e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        const part = (name) => encodeURIComponent(String(data.get(name)).trim());
        window.location.href = `mailto:${EMAIL}?subject=${part("subject")}&body=${part("message")}`;
        setOpened(true);
    };
    return (
        <>
            <VerdictHead scale={false} title="Pranay Kumar Vonamala">
                <div className="dev-who">
                    <div className="dev-photo"><img src={photo} width="460" height="460" alt="Pranay holding up a motorcycle helmet" /></div>
                    <p>I made Sentinel AI. I study computer science at VIT Vellore, specializing in information security, and I build software where AI and security meet.</p>
                </div>
                <div className="look-again">
                    <button type="button" className="ns-btn" onClick={() => document.getElementById("contact").scrollIntoView()}>Get in touch</button>
                    <Out className="ns-btn" data-quiet="" href="https://pranay-kumar-vonamala.vercel.app/">See my portfolio</Out>
                </div>
            </VerdictHead>
            <div className="ns-work">
                <div className="ns-two">
                    <section><h2>What I do</h2><List rows={WORK} /></section>
                    <section><h2>Other things I&apos;ve built</h2><List rows={PROJECTS} /></section>
                </div>
                <div className="ns-two dev-contact" id="contact">
                    <section>
                        <h2>Get in touch</h2>
                        <p className="ns-quiet">Write to me about an internship, working together, or a problem in Sentinel AI.</p>
                        <List rows={LINKS} />
                    </section>
                    <form className="dev-form" onSubmit={write}>
                        <label htmlFor="dev-subject">Subject</label>
                        <input id="dev-subject" name="subject" autoComplete="off" required maxLength={150} />
                        <label htmlFor="dev-message">Message</label>
                        <textarea id="dev-message" name="message" rows={6} required maxLength={1500} />
                        <button type="submit" className="ns-btn">Open in your email app</button>
                        <p className="ns-quiet" role="status">{opened ? `If no email app opened, write to ${EMAIL}.` : "You send it yourself from there. This page doesn't keep what you write."}</p>
                    </form>
                </div>
            </div>
        </>
    );
}
