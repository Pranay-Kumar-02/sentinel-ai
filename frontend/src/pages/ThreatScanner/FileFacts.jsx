// What the server read about the file itself.

import { formatFileSize } from "../../utils/helpers";

const TYPE = { pdf: "PDF", docx: "Word file", image: "Picture", qr: "Picture with a code" };
const READ = 5000; // the server checks this much of a document's text

export default function FileFacts({ file }) {
    const m = file.metadata ?? {};
    const rows = [
        ["Type", TYPE[file.file_type] ?? file.file_type],
        ["Size", file.file_size_bytes ? formatFileSize(file.file_size_bytes) : null],
        ["Dimensions", file.dimensions?.replace("x", " × ").replace("px", " px")],
        ["Pages", file.page_count], ["Paragraphs", file.paragraph_count],
        ["Characters", file.char_count?.toLocaleString("en-US")],
        ["Code type", file.qr_type],
        ["Title", m.title], ["Author field", m.author], ["Made with", m.creator], ["Produced by", m.producer],
        ["Created", m.created], ["Changed", m.modified],
    ].filter(([, v]) => v !== undefined && v !== null && v !== "");
    const cut = ["pdf", "docx"].includes(file.file_type) && file.char_count > READ && file.extracted_text?.length >= READ - 200;
    return (
        <>
            {cut && <p className="scan-cut">Only the first {READ.toLocaleString("en-US")} of {file.char_count.toLocaleString("en-US")} characters were checked. Links were read from the whole file.</p>}
            {file.inspection?.limits?.map((l) => <p key={l} className="scan-cut">{l}</p>)}
            <dl className="scan-facts">{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
            {(m.title || m.author || m.creator) && <p className="ns-faint">Whoever made the file can write anything in the title, author and date fields.</p>}
        </>
    );
}
