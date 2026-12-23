// Where the found techniques sit in the order an attack unfolds (MITRE ATT&CK tactics).

const TACTICS = ["Reconnaissance", "Resource Development", "Initial Access", "Execution", "Persistence", "Privilege Escalation", "Defense Evasion", "Credential Access", "Discovery", "Lateral Movement", "Collection", "Command and Control", "Exfiltration", "Impact"];

const page = (id) => `https://attack.mitre.org/techniques/${id.replace(".", "/")}/`;

export default function MitreMatrix({ detectedTechniques = [] }) {
    const named = [...new Set(detectedTechniques.flatMap((t) => t.tactics ?? []))];
    // A tactic this list does not know yet is added at the end, so nothing found is left out.
    const tactics = [...TACTICS, ...named.filter((n) => !TACTICS.includes(n))].map((name) => ({ name, found: detectedTechniques.filter((t) => t.tactics?.includes(name)) }));
    const loose = detectedTechniques.filter((t) => !t.tactics?.length);
    const groups = [...tactics.filter((t) => t.found.length), ...(loose.length ? [{ name: "Other", found: loose }] : [])];
    return (
        <>
            <ol className="mitre" aria-label="Tactics in the order of an attack" style={{ "--n": tactics.length }}>
                {tactics.map((t) => <li key={t.name} data-on={t.found.length > 0}>{t.name}<span className="sr-only">{t.found.length ? `, ${t.found.length} found` : ", none found"}</span></li>)}
            </ol>
            <dl className="mitre-found">
                {groups.map((g) => (
                    <div key={g.name}>
                        <dt>{g.name}</dt>
                        <dd>{g.found.map((t) => <a key={t.id} className="ns-link" href={page(t.id)} target="_blank" rel="noopener noreferrer">{t.id} {t.name}</a>)}</dd>
                    </div>
                ))}
            </dl>
        </>
    );
}
