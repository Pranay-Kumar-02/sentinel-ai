// Forensics Lab: what in this file is a warning.

import CheckPage from "../ThreatScanner/CheckPage";

const READS = [
    ["Picture", "The text in it. If it holds a QR code, what the code says instead."],
    ["PDF", "Text, links, page count, and the title, author and program fields."],
    ["Word file", "Text, links, author and dates. Only .docx, not the older .doc."],
];

function WhatIsRead() {
    return (
        <section>
            <h2>What is read from each file</h2>
            <dl className="scan-how">{READS.map(([kind, what]) => <div key={kind}><dt>{kind}</dt><dd>{what}</dd></div>)}</dl>
            <p className="ns-quiet">The words and links are checked. This is not a virus scan: it does not look for harmful code inside the file.</p>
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
            title="See what a file is asking you to do"
            intro="Choose a screenshot, QR code, PDF or Word file. You don’t need to open it first."
            aside={<WhatIsRead />}
        />
    );
}
