// Email Analyzer: who really sent it.

import CheckPage from "../ThreatScanner/CheckPage";
import { SAMPLES } from "../ThreatScanner/samples";

const HOW = [
    ["Gmail", "Open the email, then More (three dots), Show original, Copy to clipboard."],
    ["Outlook.com", "Open the email, then More actions (three dots), View, View message source."],
    ["Yahoo Mail", "Open the email, then More, View raw message."],
    ["Apple Mail", "On a Mac: View, Message, Raw Source."],
    ["Thunderbird", "View, Message Source."],
];

function HowToCopy() {
    return (
        <section>
            <h2>How to get the raw email</h2>
            <dl className="scan-how">{HOW.map(([app, steps]) => <div key={app}><dt>{app}</dt><dd>{steps}</dd></div>)}</dl>
            <p className="ns-quiet">A forwarded copy will not work: it carries your headers, not the sender’s.</p>
        </section>
    );
}

export default function EmailAnalyzer(props) {
    return (
        <CheckPage
            {...props}
            path="/email"
            kinds={["email"]}
            first="email"
            title="Find out who really sent an email"
            intro="Paste the raw email. Sentinel traces its route and checks whether the sender was proved."
            samples={SAMPLES.filter((s) => s.type === "email")}
            aside={<HowToCopy />}
        />
    );
}
