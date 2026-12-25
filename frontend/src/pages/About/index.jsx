// About: what Sentinel is for, how it reaches a verdict, its limits and who made it.

import VerdictHead from "../../components/Evidence/VerdictHead";
import Steps from "../../components/Lookup/Steps";
import PageLink from "../../components/Shell/PageLink";
import { LIVE_TOOLS } from "../Workspace/tools";
import "../../components/Lookup/lookup.css";
import "./about.css";

const REPO = "https://github.com/Pranay-Kumar-02/sentinel-ai";
const PRINCIPLES = [
    ["Free to use", "No account and no payment. The source code is on GitHub."],
    ["Explained", "Each verdict lists its evidence, its sources and what could not be checked."],
    ["Made for India too", "It knows UPI scams, KYC messages and calls that claim to be from TRAI."],
    ["For everyone", "No expertise needed and nothing you must install. Plain English results."],
];
const HOW = [
    "Rules look for known scam patterns and point to the exact words.",
    "Public sources are asked about the links, domains and files.",
    "An AI model weighs the text, when the server has one set up.",
    "The verdict shows every finding, its source and the checks that did not run.",
];
const LIMITS = [
    ["It can be wrong", "A safe result means nothing known was found. It is not a promise."],
    ["Sources can be down", "Public services have limits and outages. The page says so when one did not answer."],
    ["It never acts for you", "Sentinel does not delete, block, report or run anything."],
];
const STACK = [
    ["In your browser", "React and Vite"],
    ["On the server", "Python with FastAPI"],
    ["AI", "Free open-weight models on Groq, Cloudflare and OpenRouter"],
    ["Public sources", "VirusTotal, Safe Browsing, URLhaus, RDAP, crt.sh, NVD, CISA KEV, EPSS, OSV.dev, Have I Been Pwned"],
];

const List = ({ rows }) => <dl className="about-list">{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>;

export default function About({ onNavigate }) {
    return (
        <>
            <VerdictHead scale={false} title="Security checks for everyone">
                <p>Sentinel AI checks suspicious messages, links, files, emails and domains, and shows the evidence behind every result. It is free, and built for individuals, students and small businesses.</p>
                <div className="look-again">
                    <PageLink to="/scanner" onNavigate={onNavigate} className="ns-btn">Check something</PageLink>
                    <PageLink to="/workspace" onNavigate={onNavigate} className="ns-btn" data-quiet="">See all {LIVE_TOOLS.length} tools</PageLink>
                </div>
            </VerdictHead>
            <div className="ns-work">
                <div className="ns-two">
                    <section><h2>Why it exists</h2><List rows={PRINCIPLES} /></section>
                    <Steps title="How it reaches a verdict" items={HOW} />
                </div>
                <div className="ns-two">
                    <section><h2>What it cannot do</h2><List rows={LIMITS} /></section>
                    <section><h2>What it is made with</h2><List rows={STACK} /></section>
                </div>
                <section className="ns-lit about-who">
                    <div><h2>Pranay Kumar Vonamala</h2><p>Creator and architect. B.Tech CSE, VIT Vellore.</p></div>
                    <div className="look-again">
                        <PageLink to="/developer" onNavigate={onNavigate} className="ns-btn">About the developer</PageLink>
                        <PageLink to="/privacy" onNavigate={onNavigate} className="ns-btn">Privacy and terms</PageLink>
                        <a className="ns-btn" href={REPO} target="_blank" rel="noopener noreferrer">Source code on GitHub</a>
                    </div>
                </section>
            </div>
        </>
    );
}
