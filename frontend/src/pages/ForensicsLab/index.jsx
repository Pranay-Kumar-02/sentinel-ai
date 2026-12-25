// Forensics Lab: what in this file is a warning.

import CheckPage from "../ThreatScanner/CheckPage";

const READS = [
    ["Picture", "The text in it. If it holds a QR code, what the code says instead."],
    ["PDF", "Text, links and details. Also actions that start a program, scripts, hidden files, and links that show one address and open another."],
    ["Word file", "Text, links and details. Also macros, packed programs, and anything it loads from the internet. Not the older .doc."],
];

function WhatIsRead() {
    return (
        <section>
            <h2>What is read from each file</h2>
            <dl className="scan-how">{READS.map(([kind, what]) => <div key={kind}><dt>{kind}</dt><dd>{what}</dd></div>)}</dl>
            <p className="ns-quiet">Nothing in the file is run. This is not a virus scan: it shows what a file is able to do, not whether its code is a known virus.</p>
        </section>
    );
}

export default function ForensicsLab(props) {
    return (
        <CheckPage
            {...props}
            path="/forensics"
            kinds={["file"]}
            first="file"
            title="See what a file says, and what it can do"
            intro="Choose a screenshot, QR code, PDF or Word file. You don’t need to open it first."
            aside={<WhatIsRead />}
        />
    );
}
