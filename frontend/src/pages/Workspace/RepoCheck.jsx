// Repo Check: what a repository would start on your computer, before you open it.
// The browser reads settings files, lock files and the list of paths. Nothing in the
// repository is run, and the scripts it would start are not downloaded.

import { useMemo, useState } from "react";
import EvidencePair from "../../components/Evidence/EvidencePair";
import ExportPanel from "../../components/Export/ExportPanel";
import VerdictHead from "../../components/Evidence/VerdictHead";
import SourceForm from "../../components/Lookup/SourceForm";
import Steps from "../../components/Lookup/Steps";
import Waiting from "../../components/Lookup/Waiting";
import { ask, postJson, useTask } from "../../hooks/useLookup";
import { useHandoff } from "../../utils/handoff";
import { copyText } from "../../utils/clipboard";
import { VERDICT_META, byMoment, exampleProject, loadFolder, loadRepo, newestCommit, parseTarget, workflowFile } from "../../utils/repoCheck";
import { repoCase } from "../../utils/caseReport";
import { locationLabel } from "../../utils/workflowAudit";
import CodeSheet from "./CodeSheet";
import "./tools.css";

const TABS = [{ id: "repo", label: "Public repository" }, { id: "folder", label: "Folder on this computer" }];
const LOOKS_FOR = [
    ["Programs that start by themselves", "When you open the folder, start an AI coding agent, install packages or enter a terminal"],
    ["The marks of known worms", "Such as a script hidden in the settings folder of another tool"],
    ["Hijacked packages", "Locked versions that OSV.dev lists as malware"],
    ["Settings that trust too much", "MCP servers that approve themselves, and hidden text in the instructions for AI agents"],
];
const SAFER = [
    "VS Code: choose “No, I don’t trust the authors”. Restricted Mode then keeps tasks and many extensions off.",
    "npm: install with npm ci --ignore-scripts, so that install scripts are skipped.",
    "AI coding agents: do not accept the question about trust until you have read the settings listed here.",
];
const count = (n, one, many = `${one}s`) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

const GUIDE = "https://github.com/Pranay-Kumar-02/sentinel-ai/tree/main/repo-check";
const PULLS = [
    ["Nothing is run", "The check reads the pull request as text and needs only a token that can read."],
    ["Only new problems count", "What was in the repository before does not block anybody."],
    ["Make it required", "Choose “Repo Check” as a required status check for your main branch. Otherwise a failed check does not stop a merge."],
    ["What it cannot stop", "A pull request can change the workflow file itself, so look closely at every change in .github/workflows."],
];

/** The same check as a GitHub Action. The commit is asked for only when somebody wants the file. */
function PullRequests() {
    const { data: commit, error, loading, run } = useTask();
    const [copied, setCopied] = useState("");
    const file = commit && workflowFile(commit);
    return (
        <section className="repo-pulls">
            <div>
                <h2>Check every pull request</h2>
                <p className="ns-quiet tool-lead">Add this check to your repository on GitHub. It then reads each pull request before anyone opens it, and fails when the change would start an attack.</p>
                <ul className="tool-list">{PULLS.map(([name, words]) => <li key={name}><b>{name}</b><span>{words}</span></li>)}</ul>
            </div>
            <div className="repo-file">
                {file ? (
                    <>
                        <p>Save as <code>.github/workflows/repo-check.yml</code></p>
                        <pre className="ns-msg" tabIndex={0} aria-label="Workflow file">{file}</pre>
                        <div className="look-again">
                            <button type="button" className="ns-btn" data-quiet="" onClick={async () => setCopied(await copyText(file) ? "Copied" : "Your browser blocked copying. Select the text instead.")}>Copy the file</button>
                            <span role="status" className="ns-quiet">{copied || `Fixed to commit ${commit.slice(0, 7)}, so nobody can change later what it runs.`}</span>
                        </div>
                    </>
                ) : (
                    <>
                        <button type="button" className="ns-btn" data-quiet="" disabled={loading} onClick={() => run((signal) => newestCommit({ signal }))}>{loading ? "Asking GitHub" : "Show the workflow file"}</button>
                        <p className="ns-quiet">Your browser asks GitHub for the newest version.</p>
                        {error && <p role="alert">{error}</p>}
                    </>
                )}
                <p><a className="ns-link" href={GUIDE} target="_blank" rel="noopener noreferrer">Settings, safety and limits</a></p>
            </div>
        </section>
    );
}

function Runs({ data }) {
    const groups = byMoment(data);
    if (groups.length === 0) return null;
    return (
        <section>
            <h2>What starts by itself</h2>
            <p className="ns-quiet tool-lead">Many honest projects use these features, so being on this list is not a warning.</p>
            <div className="repo-runs">
                {groups.map((g) => (
                    <section key={g.id}>
                        <div><h3>{g.label}</h3><p>{g.consent}</p></div>
                        <ul>
                            {g.runs.map((r, i) => (
                                <li key={`${r.file}${r.line}${i}`}>
                                    <code>{r.command}</code>
                                    <span>{r.tool}, {r.name}. {r.file} line {r.line}.{r.note && ` ${r.note}`}</span>
                                </li>
                            ))}
                        </ul>
                    </section>
                ))}
            </div>
            {data.more_runs > 0 && <p className="ns-quiet">{count(data.more_runs, "more entry", "more entries")} not shown.</p>}
        </section>
    );
}

function Response({ data }) {
    return (
        <section>
            <h2>If you already opened or installed it</h2>
            <p className="ns-quiet tool-lead">The order matters.</p>
            <ol className="tool-order repo-order">{data.response.map((s) => <li key={s.title}><div><b>{s.title}</b><p>{s.text}</p></div></li>)}</ol>
            <p className="ns-quiet">Sources: {data.response_sources.map((s, i) => <span key={s.url}>{i > 0 && "; "}<a className="ns-link" href={s.url} target="_blank" rel="noopener noreferrer">{s.name}</a></span>)}.</p>
        </section>
    );
}

function Result({ data }) {
    const { source, packages } = data;
    const findings = useMemo(() => data.findings.map((f) => ({
        ...f, count: f.evidence.count,
        places: f.evidence.locations.map((l, i) => ({ key: `${l.file}${l.line}${i}`, at: locationLabel(l), code: l.code })),
    })), [data]);
    const report = useMemo(() => repoCase(data, VERDICT_META[data.verdict] ?? { title: "No result", verdict: null }), [data]);
    const texts = useMemo(() => source.files.map((f) => ({ name: f.path, content: f.content })), [source]);
    const notes = [
        ...(source.commit ? [`Checked at commit ${source.commit}. A later commit can be different.`] : []),
        ...(source.partial ? ["GitHub returned only a part of the file list, because the repository is very large."] : []),
        ...(source.left.length ? [`Not read, because of the size limits: ${source.left.slice(0, 5).join(", ")}${source.left.length > 5 ? ` and ${source.left.length - 5} more` : ""}.`] : []),
        ...data.errors.map((e) => `${e.file} was not checked. ${e.error}`),
        ...(packages ? [`${count(packages.checked, "locked package version")} compared with the malware records of ${packages.source}.`, ...packages.notes] : ["No lock file was found, so package versions could not be compared with known malware."]),
        data.limitations,
    ];
    return (
        <div className="ns-work">
            {findings.length > 0 && <EvidencePair body={<CodeSheet files={texts} findings={data.findings} />} label="The lines to look at" note={source.name} findings={findings} />}
            {data.response.length > 0 && <Response data={data} />}
            <Runs data={data} />
            {data.verdict !== "DO_NOT_OPEN" && data.runs.length > 0 && <Steps title="Open it without starting anything" items={SAFER} />}
            <section>
                <h2>How this was checked</h2>
                <ul className="tool-notes">{notes.map((n) => <li key={n}>{n}</li>)}</ul>
            </section>
            {data.files_read > 0 && <ExportPanel report={report} raw={data} kind="repository" />}
        </div>
    );
}

export default function RepoCheck() {
    const { data, error, loading, startedAt, run, reset } = useTask();
    const [tab, setTab] = useState("repo");
    const [link, setLink] = useState("");

    /** `load(signal)` returns the files and paths; every way in goes through here. */
    function check(load) {
        window.scrollTo({ top: 0, behavior: "instant" });
        run(async (signal) => {
            const source = await load(signal);
            if (!source.files.length) return { verdict: "NOTHING_TO_READ", findings: [], runs: [], moments: [], response: [], errors: [], files_read: 0, packages: null, more_runs: 0, limitations: "Only settings files, install scripts and lock files are read. The rest of the code is not checked.", source };
            const { files, paths } = source;
            return { ...await ask("/repo/check", { ...postJson({ files, paths }), signal }), source };
        });
    }
    function checkLink(value) {
        const target = parseTarget(value);
        if (!target) reset("Enter a repository as owner/name or a github.com link");
        else check((signal) => loadRepo(target, { signal }));
    }
    useHandoff("/repo", (value) => { setLink(value); checkLink(value); });

    if (data) {
        const { title, verdict } = VERDICT_META[data.verdict] ?? { title: "No result", verdict: null };
        const { source, packages } = data;
        const starts = data.runs.length + data.more_runs;
        return (
            <>
                <VerdictHead verdict={verdict} scale={Boolean(verdict)} title={title}>
                    <p>
                        {data.files_read ? count(data.files_read, "settings or lock file") + " read" : "No settings or lock files"} in {source.name}{source.commit && `, commit ${source.commit.slice(0, 7)}`}.
                        {" "}{starts === 0 ? data.files_read > 0 && "None of them starts a program by itself." : starts === 1 ? "One command would start without you typing it." : `${starts} commands would start without you typing them.`}
                        {packages?.checked > 0 && ` ${count(packages.checked, "package version")} compared with known malware.`}
                    </p>
                    {source.links?.length > 0 && <p>{source.links.slice(0, 3).join(", ")} {source.links.length === 1 ? "is a link to another place and was" : "are links to other places and were"} not read. Look there yourself before you open it.</p>}
                    {!verdict && <p>This does not prove that the code is safe. It covers what runs before you read it.</p>}
                    <div className="look-again"><button type="button" className="ns-btn" data-quiet="" onClick={() => reset()}>Check another repository</button></div>
                </VerdictHead>
                <Result data={data} />
            </>
        );
    }
    if (loading) {
        return (
            <>
                <VerdictHead scale={false} title="Reading the settings files" />
                <div className="ns-work"><Waiting since={startedAt} onCancel={() => reset()}>Large repositories take a few seconds.</Waiting></div>
            </>
        );
    }
    const folder = tab === "folder";
    return (
        <>
            <VerdictHead scale={false} title="See what a repository would run, before you open it">
                <p>Opening a folder in an editor or an AI coding agent can start programs. Worms now spread that way. Check the repository or the pull request here first.</p>
            </VerdictHead>
            <div className="ns-work">
                <div className="ns-two">
                    <SourceForm
                        key={tab} tabs={TABS} tab={tab} onTab={(t) => { setTab(t); if (error) reset(); }} error={error} mode={folder ? "files" : "line"}
                        label={folder ? "Choose a downloaded folder. Do not open it in an editor first." : "Repository or pull request on GitHub"} value={link} onChange={setLink} onSubmit={checkLink}
                        placeholder="owner/name or a github.com link" button="Check repository"
                        onFiles={folder ? (list) => check(() => loadFolder(list)) : undefined} picks={folder ? [{ label: "Choose a folder", folder: true }] : []}
                        sample={{ label: "Show a made-up infected project", onClick: () => check(async () => exampleProject()) }}
                        hint={`${folder ? "Your browser reads the files as text." : "Your browser reads public repositories straight from GitHub."} Only settings files, lock files and the names and sizes of scripts go to Sentinel’s server. They are not run or stored.`}
                    />
                    <section>
                        <h2>What it looks for</h2>
                        <ul className="tool-list">{LOOKS_FOR.map(([name, words]) => <li key={name}><b>{name}</b><span>{words}</span></li>)}</ul>
                    </section>
                </div>
                <PullRequests />
            </div>
        </>
    );
}
