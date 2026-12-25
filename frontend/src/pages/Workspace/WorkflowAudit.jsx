// Workflow Audit: script injection, unsafe use of fork code, unpinned actions
// and excess permissions in GitHub Actions. Public repositories are read from
// GitHub by the browser; the text is parsed by the server and never run.

import { useMemo, useState } from "react";
import EvidencePair from "../../components/Evidence/EvidencePair";
import ExportPanel from "../../components/Export/ExportPanel";
import VerdictHead from "../../components/Evidence/VerdictHead";
import SourceForm from "../../components/Lookup/SourceForm";
import Waiting from "../../components/Lookup/Waiting";
import { ask, postJson, useTask } from "../../hooks/useLookup";
import { EXAMPLE_WORKFLOW, MAX_FILES, MAX_FILE_BYTES, MAX_TOTAL_BYTES, VERDICT_META, isWorkflowFile, loadRepoWorkflows, locationLabel, parseRepo } from "../../utils/workflowAudit";
import { workflowCase } from "../../utils/caseReport";
import CodeSheet from "./CodeSheet";
import "./tools.css";

const TABS = [{ id: "repo", label: "Public repository" }, { id: "text", label: "Paste or upload" }];
const LOOKS_FOR = [
    ["Script injection", "Titles, comments or branch names that end up inside a script"],
    ["Fork code with your secrets", "Workflows that run a stranger’s code with access to your tokens"],
    ["Actions that can change", "Other people’s actions that are not fixed to one exact version"],
    ["Too many permissions", "Tokens that can do more than the job needs"],
];
const files = (n) => `${n} ${n === 1 ? "workflow" : "workflows"}`;

function Result({ data }) {
    const findings = useMemo(() => data.findings.map((f) => ({
        ...f, count: f.evidence.count,
        places: f.evidence.locations.map((l, i) => ({ key: `${l.file}${l.line}${i}`, at: locationLabel(l), code: l.code })),
    })), [data]);
    const report = useMemo(() => workflowCase(data, VERDICT_META[data.verdict]?.label ?? "No result"), [data]);
    const notes = [
        ...(data.skipped > 0 ? [`${data.skipped} ${data.skipped === 1 ? "file was" : "files were"} skipped because of the size and count limits.`] : []),
        ...data.errors.map((e) => `${e.file} was not checked: ${e.error}`),
        ...data.files.filter((f) => f.triggers?.length).map((f) => `${f.file} runs on ${f.triggers.join(", ")}`),
        ...data.files.flatMap((f) => f.notes.map((n) => `${f.file}: ${n}`)),
    ];
    return (
        <div className="ns-work">
            {findings.length > 0 && <EvidencePair body={<CodeSheet files={data.sent} findings={data.findings} />} label="The lines to look at" note={data.label} findings={findings} />}
            <section>
                <h2>How this was checked</h2>
                <ul className="tool-notes">{notes.map((n) => <li key={n}>{n}</li>)}<li>{data.limitations}</li></ul>
            </section>
            <ExportPanel report={report} raw={data} kind="workflows" />
        </div>
    );
}

export default function WorkflowAudit() {
    const { data, error, loading, startedAt, run, reset } = useTask();
    const [tab, setTab] = useState("repo");
    const [repo, setRepo] = useState("");
    const [content, setContent] = useState("");

    /** `load` returns {label, files, skipped}; every way of adding files goes through here. */
    function audit(load) {
        window.scrollTo({ top: 0, behavior: "instant" });
        run(async (signal) => {
            const { label, files: sent, skipped = 0 } = await load();
            return { ...await ask("/workflow/audit", { ...postJson({ files: sent }), signal }), label, skipped, sent };
        });
    }
    function checkRepo(value) {
        const name = parseRepo(value);
        if (!name) reset("Enter a repository as owner/name or a github.com link");
        else audit(async () => ({ label: name, ...(await loadRepoWorkflows(name)) }));
    }
    function pick(list) {
        const chosen = list.filter((f) => isWorkflowFile(f.name));
        if (!chosen.length) reset("Choose .yml or .yaml files from .github/workflows");
        else if (chosen.length > MAX_FILES || chosen.some((f) => f.size > MAX_FILE_BYTES) || chosen.reduce((n, f) => n + f.size, 0) > MAX_TOTAL_BYTES) reset(`Choose up to ${MAX_FILES} files, 512 KB each and 1 MB in total`);
        else audit(async () => ({ label: chosen.length === 1 ? chosen[0].name : `${chosen.length} files`, files: await Promise.all(chosen.map(async (f) => ({ name: f.name, content: await f.text() }))) }));
    }

    if (data) {
        const { high, medium, low } = data.counts;
        return (
            <>
                <VerdictHead scale={false} title={VERDICT_META[data.verdict]?.label ?? "No result"}>
                    <p>{files(data.files.length)} checked in {data.label}. {high + medium + low > 0 && `Problems: ${[[high, "serious"], [medium, "medium"], [low, "minor"]].filter(([n]) => n).map(([n, w]) => `${n} ${w}`).join(", ")}.`}</p>
                    <div className="look-again"><button type="button" className="ns-btn" data-quiet="" onClick={() => reset()}>Check another workflow</button></div>
                </VerdictHead>
                <Result data={data} />
            </>
        );
    }
    if (loading) {
        return (
            <>
                <VerdictHead scale={false} title="Reading the workflows" />
                <div className="ns-work"><Waiting since={startedAt} onCancel={() => reset()}>A repository is first read from GitHub.</Waiting></div>
            </>
        );
    }
    const text = tab === "text";
    return (
        <>
            <VerdictHead scale={false} title="Can a stranger run code in your GitHub Actions?">
                <p>Check your workflows for the mistakes attackers look for, ranked by who can use them.</p>
            </VerdictHead>
            <div className="ns-work">
                <div className="ns-two">
                    <SourceForm
                        key={tab} tabs={TABS} tab={tab} onTab={(t) => { setTab(t); if (error) reset(); }} error={error} mode={text ? "text" : "line"}
                        label={text ? "Workflow file" : "Repository on GitHub"} value={text ? content : repo} onChange={text ? setContent : setRepo}
                        onSubmit={text ? () => audit(async () => ({ label: "the text you pasted", files: [{ name: "workflow.yml", content }] })) : checkRepo}
                        placeholder={text ? "on: push\njobs:\n  build: ..." : "owner/name"} button={text ? "Check workflow" : "Check repository"}
                        onFiles={text ? pick : undefined} picks={text ? [{ label: "Choose files", accept: ".yml,.yaml", multiple: true }] : []}
                        sample={text ? { label: "Load an example", onClick: () => setContent(EXAMPLE_WORKFLOW) } : undefined}
                        hint="Your browser reads public repositories straight from GitHub. The workflow text goes to Sentinel’s server to be checked. It is never run or stored."
                    />
                    <section>
                        <h2>What it looks for</h2>
                        <ul className="tool-list">{LOOKS_FOR.map(([name, words]) => <li key={name}><b>{name}</b><span>{words}</span></li>)}</ul>
                    </section>
                </div>
            </div>
        </>
    );
}
