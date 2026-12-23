// All tools on one page, with what each one checks and where its data comes from.

import Glyph from "../../components/Common/Glyph";
import { LIVE_TOOLS, TOOLS } from "./tools";
import "./workspace.css";

export default function Workspace({ onNavigate }) {
    const soon = TOOLS.filter((t) => t.status === "soon");
    return (
        <div className="tools-page">
            <h1>All tools</h1>
            <p className="tools-lead">
                Each tool answers one question and names the source it used. Press <kbd>Ctrl K</kbd> to open any of them from anywhere.
            </p>
            <ul className="tools-grid">
                {LIVE_TOOLS.map((tool) => (
                    <li key={tool.id}>
                        <button type="button" className="tool-card" onClick={() => onNavigate(tool.path)}>
                            <Details tool={tool} />
                        </button>
                    </li>
                ))}
            </ul>
            {soon.length > 0 && (
                <>
                    <h2>In development</h2>
                    <ul className="tools-grid">
                        {soon.map((tool) => <li key={tool.id} className="tool-card" data-soon="true"><Details tool={tool} /></li>)}
                    </ul>
                </>
            )}
        </div>
    );
}

function Details({ tool }) {
    return (
        <>
            <span className="tool-name"><Glyph e={tool.icon} size={20} /> {tool.name}</span>
            <span className="tool-desc">{tool.desc}</span>
            <span className="tool-source">{tool.source}</span>
        </>
    );
}
