// Secret Scanner: passwords, API keys and private keys in text, files or a
// public repository. Everything runs in this browser tab (utils/secretScan.js):
// there is no server call, and results only ever hold a masked preview.

import { useMemo, useState } from "react";
import EvidencePair, { FindingList } from "../../components/Evidence/EvidencePair";
import VerdictHead from "../../components/Evidence/VerdictHead";
import SourceForm from "../../components/Lookup/SourceForm";
import Steps from "../../components/Lookup/Steps";
import Waiting from "../../components/Lookup/Waiting";
import { useTask } from "../../hooks/useLookup";
import { copyText } from "../../utils/clipboard";
import { RULES } from "../../utils/secretRules";
import { MAX_TEXT, redact, scanText } from "../../utils/secretScan";
import { MAX_FILES, MAX_REPO_FILES, exampleText, groupFindings, loadRepoFiles, readLocalFiles, summarise } from "../../utils/secretSources";
import { parseRepo } from "../../utils/workflowAudit";
import "./tools.css";

const TABS = [{ id: "text", label: "Text" }, { id: "files", label: "Files or a folder" }, { id: "repo", label: "Public repository" }];
const MAX_PLACES = 200;
const MAX_SHOWN = 20000;
const SHARED = [
    "Revoke or change the secret first. Deleting the file is not enough: copies and Git history keep it.",
    "Check the account for activity you do not recognise.",
    "Put the new secret somewhere outside the code, such as an environment variable or a secret manager.",
];
const LIMITS = "Sentinel does not test whether a secret still works. Git history and private repositories are not checked. On labelled public code it found about two in three real credentials, so treat a clean result as a good sign, not proof.";

const asFinding = (g) => ({
    id: g.key, severity: g.severity, title: g.name, explanation: g.revoke.text, link: g.revoke.url ? { url: g.revoke.url, label: `Open ${new URL(g.revoke.url).hostname}` } : null,
    recommendation: g.note, count: g.places.length,
    places: g.places.slice(0, MAX_PLACES).map((f) => ({ key: `${f.file}:${f.start}`, at: f.file ? `${f.file}, line ${f.line}` : `Line ${f.line}`, code: f.preview, note: f.reason })),
});

/** The pasted text with each secret replaced by its name. The secrets are cut out before anything is drawn. */
function SafeText({ pieces, long }) {
    return (
        <div className="ns-msg" data-code="true" data-long={long} tabIndex={long ? 0 : undefined}>
            {pieces.map((p, i) => (typeof p === "string" ? p : <mark key={i} data-tone={p.severity} data-ends={p.n}>{p.name} removed<sup>{p.n}</sup></mark>))}
        </div>
    );
}

function cut(text, findings, groups) {
    const pieces = [];
    let pos = 0;
    for (const f of [...findings].sort((a, b) => a.start - b.start)) {
        pieces.push(text.slice(pos, f.start), { name: f.name, severity: f.severity, n: groups.findIndex((g) => g.places.includes(f)) + 1 });
        pos = f.end;
    }
    pieces.push(text.slice(pos));
    let left = MAX_SHOWN;
    return pieces.map((p) => { if (typeof p !== "string") return p; const s = p.slice(0, Math.max(0, left)); left -= p.length; return s; });
}

function Result({ data }) {
    const [copied, setCopied] = useState("");
    const list = useMemo(() => data.groups.map(asFinding), [data]);
    const urgent = data.findings.some((f) => f.severity !== "low");
    const notes = [
        ...(data.skipped > 0 ? [`${data.skipped} ${data.skipped === 1 ? "file was" : "files were"} not checked: images, installed packages, lock files, files over 2 MB, and anything past the limit (${MAX_REPO_FILES} for a repository, ${MAX_FILES} from your computer).`] : []),
        ...(data.partial ? ["GitHub returned only part of this repository’s file list, so some files were not considered."] : []),
        LIMITS,
    ];
    const copy = async () => setCopied(await copyText(data.safe) ? "Copied. Read it through before you share it." : "Your browser blocked copying. Select the text instead.");
    return (
        <div className="ns-work">
            {data.safe && (
                <EvidencePair
                    body={<SafeText pieces={data.pieces} long={data.safe.length > 700} />} label="Your text with the secrets removed" note={data.safe.length > MAX_SHOWN ? "The start of it" : ""} findings={list}
                    after={<div className="look-again"><button type="button" className="ns-btn" data-quiet="" onClick={copy}>Copy the safe version</button><span role="status" className="ns-quiet">{copied || "Only what was found is removed."}</span></div>}
                />
            )}
            {(urgent || (!data.safe && list.length > 0)) && (
                <div className={data.safe ? "" : "ns-two"}>
                    {!data.safe && <section><h2>What was found</h2><FindingList findings={list} /></section>}
                    {urgent && <Steps title="If any of this was shared or published" items={SHARED} />}
                </div>
            )}
            <section>
                <h2>How this was checked</h2>
                <ul className="tool-notes">{notes.map((n) => <li key={n}>{n}</li>)}</ul>
            </section>
        </div>
    );
}

export default function SecretScanner() {
    const { data, error, loading, startedAt, run, reset } = useTask();
    const [tab, setTab] = useState("text");
    const [content, setContent] = useState("");
    const [repo, setRepo] = useState("");

    /** `load` returns {label, files, skipped, partial}; every source goes through here. */
    function scan(load) {
        window.scrollTo({ top: 0, behavior: "instant" });
        run(async (signal) => {
            const { label, files, skipped = 0, partial = false, pasted = false } = await load();
            if (!files.length) throw new Error("There are no text files to check there");
            const findings = [];
            for (let i = 0; i < files.length && !signal.aborted; i++) {
                findings.push(...scanText(files[i].text, files[i].name));
                if (i % 20 === 19) await new Promise((r) => setTimeout(r)); // keep the page responsive
            }
            const groups = groupFindings(findings);
            const show = pasted && findings.length > 0;
            return { label, findings, groups, checked: files.length, skipped, partial, safe: show ? redact(files[0].text, findings) : null, pieces: show ? cut(files[0].text, findings, groups) : null };
        });
    }
    function checkText() {
        if (content.length > MAX_TEXT) reset("That is more than 2 MB of text. Save it as smaller files and choose those instead");
        else scan(async () => ({ label: "Your text", files: [{ name: "", text: content }], pasted: true }));
    }
    function checkRepo(value) {
        const name = parseRepo(value);
        if (!name) reset("Enter a repository as owner/name or a github.com link");
        else scan(async () => ({ label: name, ...(await loadRepoFiles(name)) }));
    }
    const pick = (list) => scan(async () => ({ label: list.length === 1 ? list[0].name : "Your files", ...(await readLocalFiles(list)) }));

    if (data) {
        return (
            <>
                <VerdictHead scale={false} title={summarise(data.findings).label}>
                    <p>{data.findings.length > 0 && `${data.findings.length} ${data.findings.length === 1 ? "place" : "places"} in total. `}{data.checked === 1 ? `Checked: ${data.label === "Your text" ? "the text you pasted" : data.label}.` : `Checked: ${data.checked} files, ${data.label}.`}{data.findings.length === 0 && " This does not prove there are none. A password with no label next to it cannot be recognised."}</p>
                    <div className="look-again"><button type="button" className="ns-btn" data-quiet="" onClick={() => { reset(); setContent(""); }}>Check something else</button></div>
                </VerdictHead>
                <Result data={data} />
            </>
        );
    }
    if (loading) {
        return (
            <>
                <VerdictHead scale={false} title="Looking for secrets" />
                <div className="ns-work"><Waiting since={startedAt} onCancel={() => reset()} local>Large folders and repositories take a few seconds.</Waiting></div>
            </>
        );
    }
    const mode = { text: "text", files: "files", repo: "line" }[tab];
    return (
        <>
            <VerdictHead scale={false} title="Find leaked keys before someone else does">
                <p>Check a file, a log or your code for passwords, API keys and private keys before you share it. See how to revoke what already leaked.</p>
            </VerdictHead>
            <div className="ns-work">
                <div className="ns-two">
                    <SourceForm
                        key={tab} tabs={TABS} tab={tab} onTab={(t) => { setTab(t); if (error) reset(); }} mode={mode} error={error}
                        label={{ text: "Text, code or a log", files: "Drop files here, or choose them.", repo: "Repository on GitHub" }[tab]}
                        value={tab === "repo" ? repo : content} onChange={tab === "repo" ? setRepo : setContent} onSubmit={tab === "repo" ? checkRepo : checkText}
                        placeholder={tab === "repo" ? "owner/name" : "Paste it here"} button={tab === "repo" ? "Check repository" : "Check text"}
                        onFiles={tab === "repo" ? undefined : pick} picks={tab === "files" ? [{ label: "Choose files", multiple: true }, { label: "Choose a folder", folder: true }] : []}
                        sample={tab === "text" ? { label: "Load an example", onClick: () => setContent(exampleText()) } : undefined}
                        hint={tab === "repo" ? `Read straight from GitHub by your browser, up to ${MAX_REPO_FILES} files.` : "Checked inside this browser tab. Nothing is sent to Sentinel or anyone else."}
                    />
                    <section>
                        <h2>What it knows</h2>
                        <ul className="tool-list">
                            <li><b>{RULES.length} kinds of key</b><span>From GitHub, AWS, Google, Slack, Stripe and others, by their exact format</span></li>
                            <li><b>Private keys and signed tokens</b><span>With a note when a token has already expired</span></li>
                            <li><b>Passwords in settings, addresses and commands</b><span>Placeholders and examples are left out</span></li>
                        </ul>
                    </section>
                </div>
            </div>
        </>
    );
}
