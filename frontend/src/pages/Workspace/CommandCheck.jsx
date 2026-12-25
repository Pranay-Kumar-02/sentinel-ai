// Command Check: what a command would do, before anyone runs it. The command is
// read as text only: it is never run and nothing it names is fetched.

import { useMemo, useState } from "react";
import EvidencePair from "../../components/Evidence/EvidencePair";
import ExportPanel from "../../components/Export/ExportPanel";
import VerdictHead from "../../components/Evidence/VerdictHead";
import SourceForm from "../../components/Lookup/SourceForm";
import Steps from "../../components/Lookup/Steps";
import Waiting from "../../components/Lookup/Waiting";
import { postJson, useLookup } from "../../hooks/useLookup";
import { CONTEXT_OPTIONS, EXAMPLE_COMMAND, MAX_COMMAND_CHARS, VERDICT_META, defangText, describeSteps } from "../../utils/cmdCheck";
import { commandCase } from "../../utils/caseReport";
import { useHandoff } from "../../utils/handoff";
import "./tools.css";

const RAN_IT = [
    "Disconnect the computer from the internet: Wi-Fi off, or cable out.",
    "On a work computer, tell your IT or security team now and give them the addresses found.",
    "Run a full scan with your antivirus. In Microsoft Defender: Virus & threat protection, Scan options, Full scan.",
    "From a different, clean device, change the passwords for email, banking and any saved browser logins, and sign out other sessions.",
];
const ABOUT = "Read as text only. Sentinel never runs the command and never opens the links in it.";

function Result({ data, command }) {
    const steps = describeSteps(data.steps);
    const { urls = [], hosts = [], ips = [] } = data.indicators ?? {};
    const contacts = [...urls, ...hosts.filter((h) => !urls.some((u) => u.includes(h))), ...ips];
    const known = data.verdict !== "UNKNOWN";
    const report = useMemo(() => commandCase(data, command, VERDICT_META[data.verdict]?.label ?? "No verdict", known ? RAN_IT : []), [data, command]);
    return (
        <div className="ns-work">
            <EvidencePair
                text={defangText(command)} code label="The command you pasted" note={data.truncated ? `Only the first ${MAX_COMMAND_CHARS.toLocaleString("en-US")} characters were checked` : "Links are made unclickable"}
                findings={data.findings.map((f) => ({ ...f, entity: defangText(f.entity) }))}
                empty={<section><h2>Nothing matched</h2><p className="ns-quiet look-hint">{data.advice}</p></section>}
            />
            {(steps.length > 0 || known) && (
                <div className="ns-two">
                    {steps.length > 0 && <section><h2>What it would do</h2><ol className="tool-order">{steps.map((s) => <li key={s}>{s}</li>)}</ol></section>}
                    {known && <Steps title="If you already ran it" items={RAN_IT} />}
                </div>
            )}
            {data.decoded_layers.length > 0 && (
                <section>
                    <h2>Hidden instructions, decoded</h2>
                    <div className="tool-layers">{data.decoded_layers.map((l, i) => <details key={i} open={i === 0}><summary>Layer {i + 1}: {l.kind}</summary><pre className="ns-lit">{defangText(l.decoded)}</pre></details>)}</div>
                </section>
            )}
            {contacts.length > 0 && (
                <section>
                    <h2>Addresses it contacts</h2>
                    <p className="ns-quiet look-hint">Written with [.] so that they cannot be clicked. Useful for your IT or security team.</p>
                    <ul className="tool-codes">{contacts.map((x) => <li key={x}><code>{x}</code></li>)}</ul>
                </section>
            )}
            <p className="ns-faint tool-limits">{data.limitations}</p>
            <ExportPanel report={report} raw={data} kind="command" />
        </div>
    );
}

export default function CommandCheck() {
    const { data, error, loading, startedAt, run, reset } = useLookup();
    const [command, setCommand] = useState("");
    const [context, setContext] = useState("told_by_page");

    function check(value) {
        window.scrollTo({ top: 0, behavior: "instant" });
        run("/cmd/check", postJson({ command: value.trim(), context }));
    }
    useHandoff("/cmdcheck", (value) => { setCommand(value.slice(0, MAX_COMMAND_CHARS)); check(value.slice(0, MAX_COMMAND_CHARS)); });

    if (data) {
        return (
            <>
                <VerdictHead verdict={data.verdict} title={VERDICT_META[data.verdict]?.label ?? "No verdict"}>
                    <p>{data.summary}</p>
                    {data.findings.length > 0 && <p>{data.advice}</p>}
                    <div className="look-again"><button type="button" className="ns-btn" data-quiet="" onClick={() => { reset(); setCommand(""); }}>Check another command</button></div>
                </VerdictHead>
                <Result data={data} command={command.trim()} />
            </>
        );
    }
    if (loading) {
        return (
            <>
                <VerdictHead title="Reading the command" />
                <div className="ns-work"><EvidencePair text={defangText(command)} code label="The command you pasted" empty={<Waiting since={startedAt} onCancel={reset}>This usually takes a second.</Waiting>} /></div>
            </>
        );
    }
    return (
        <>
            <VerdictHead title="Told to paste a command? Check it here first">
                <p>A web page, a “verification” box or a support call may ask you to paste something into Run, PowerShell or Terminal. See what it would really do.</p>
            </VerdictHead>
            <div className="ns-work">
                <div className="ns-two">
                    <SourceForm
                        label="The command you were asked to run" value={command} onChange={(v) => setCommand(v.slice(0, MAX_COMMAND_CHARS))} onSubmit={check} rows={5} button="Check command" error={error} hint={ABOUT}
                        placeholder="Paste it here with Ctrl+V. Do not press Enter in the Run box."
                        sample={{ label: "Try a harmless example", onClick: () => { setCommand(EXAMPLE_COMMAND); setContext("told_by_page"); } }}
                    >
                        <fieldset className="look-ask">
                            <legend>Where did it come from?</legend>
                            {CONTEXT_OPTIONS.map((o) => <label key={o.value}><input type="radio" name="cmd-context" value={o.value} checked={context === o.value} onChange={() => setContext(o.value)} />{o.label}</label>)}
                        </fieldset>
                    </SourceForm>
                    <Steps title="Before you paste anything" items={["No real CAPTCHA, video call or browser update asks you to run a command.", "Close the page or end the call. Nothing has happened as long as you did not press Enter.", "If you want to install something, copy the command from the project’s own site."]} />
                </div>
            </div>
        </>
    );
}
