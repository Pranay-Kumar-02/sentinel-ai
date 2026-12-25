// Who really sent an email: the route drawn to time, the three domains, and
// whether the sender was proved.

import VerdictMark from "../../components/Evidence/VerdictMark";
import { useSize } from "../../hooks/useSize";
import { authKind, summarizeAuth } from "../../utils/emailAuth";
import { duration, emailParties, emailRoute, placeStops } from "../../utils/emailRoute";
import "./email.css";

const clock = (ms) => new Date(ms).toLocaleTimeString("en-GB", { timeZone: "UTC" });
const day = (ms) => new Date(ms).toLocaleDateString("en-GB", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" });

const PAD = 14;
const LINE = 74;

function RouteLine({ route }) {
    const [ref, { width }] = useSize();
    const { stops, longest, total } = route;
    const places = width ? placeStops(route, width - PAD * 2, 32).map((p) => ({ at: p.at + PAD, x: p.x + PAD })) : [];
    const i = longest ? longest.n - 1 : -1;
    const words = longest ? `${duration(longest.wait)} wait before step ${longest.n}` : "";
    const [a, b] = longest && places.length ? [places[i - 1].at, places[i].at] : [0, 0];
    const wide = words.length * 10.4;
    const mid = Math.min(Math.max((a + b) / 2, wide / 2), Math.max(width - wide / 2, wide / 2));
    return (
        <div className="mail-line" ref={ref}>
            {places.length > 0 && (
                <svg width={width} height={LINE + 60} aria-hidden="true">
                    {places.slice(1).map((p, k) => (
                        <line key={k} x1={places[k].at} x2={p.at} y1={LINE} y2={LINE} data-own={stops[k].own} data-long={k + 1 === i && total > 0} />
                    ))}
                    {longest && wide < width && <text className="mail-wait" x={mid} y={LINE - 24} textAnchor="middle">{words}</text>}
                    {places.map((p, k) => (
                        <g key={k}>
                            <path d={`M${p.at} ${LINE - 9}V${LINE + 9}L${p.x} ${LINE + 22}`} />
                            <circle cx={p.x} cy={LINE + 36} r="13" data-own={stops[k].own} />
                            <text className="mail-n" x={p.x} y={LINE + 40.5} textAnchor="middle" data-own={stops[k].own}>{k + 1}</text>
                        </g>
                    ))}
                </svg>
            )}
        </div>
    );
}

function Route({ email }) {
    const route = emailRoute(email);
    const { stops, toScale, total, receivedAt } = route;
    if (stops.length === 0) {
        return (
            <section className="mail-none">
                <h2>No route in this email</h2>
                <p>The text has no Received lines, so the servers it passed through are unknown. Use your mail app’s “Show original” to get them.</p>
            </section>
        );
    }
    const first = stops.find((s) => s.at !== null);
    const back = stops.find((s) => s.wait < 0);
    const ownName = receivedAt > -1 ? stops[receivedAt].host : null;
    return (
        <section className="ns-lit" aria-label="The route it took">
            <div className="ns-cap">
                <span>The route it took{toScale && total > 0 ? ", drawn to time" : ""}</span>
                <span>{stops.length} server{stops.length === 1 ? "" : "s"}{toScale ? `, ${duration(total)}` : ""}</span>
            </div>
            <div className="mail-route">
                {stops.length > 1 && <RouteLine route={route} />}
                <ol className="mail-stops">
                    {stops.map((s) => (
                        <li key={s.n} data-own={s.own}>
                            <span className="mail-dot">{s.n}</span>
                            <div>
                                <b>{s.host ?? "Unnamed server"}</b>
                                <span>{s.at !== null ? `${clock(s.at)} UTC` : "No readable time"}{s.wait !== null && `, ${s.wait < 0 ? `${duration(s.wait)} before the last step` : `${duration(s.wait)} later`}`}</span>
                                {s.from && <span>From {s.from}{s.ip && ` (${s.ip})`}</span>}
                                {!s.from && s.ip && <span>{s.ip}</span>}
                                {s.protocol && <span>{s.protocol}</span>}
                            </div>
                        </li>
                    ))}
                </ol>
                <p className="mail-note">
                    {first && `${day(first.at)}. `}
                    {receivedAt > 0 && `Your mail server is ${ownName}. The steps before it, drawn as a dashed line, were reported by other servers and can be faked. `}
                    {receivedAt === -1 && "Which of these servers is yours is not stated, so any step could be faked. "}
                    {!toScale && stops.length > 1 && "Not to scale, because at least one step has no readable time. "}
                    {back && `Step ${back.n} has an earlier time than the step before it: a clock is wrong, or a line was faked. `}
                    {route.longest?.wait > 60000 && "A long wait is not a warning by itself."}
                </p>
                <details>
                    <summary>The original Received lines</summary>
                    <ol className="mail-raw">{stops.map((s) => <li key={s.n}>{s.raw}</li>)}</ol>
                </details>
            </div>
        </section>
    );
}

const MEANS = {
    pass: "passed", fail: "failed", weak: "proved nothing", error: "could not be completed", unchecked: "was not checked",
};

function Parties({ email }) {
    const p = emailParties(email);
    const auth = email.authentication ?? {};
    const spf = authKind(auth.spf?.status);
    const dmarc = authKind(auth.dmarc?.status);
    const policy = { reject: "Its owner asks for such mail to be rejected.", quarantine: "Its owner asks for such mail to go to spam." }[p.dmarcPolicy];
    return (
        <dl className="mail-parties">
            <div>
                <dt>It says it is from</dt>
                <dd>{p.from ?? "No address"}</dd>
                <dd>{p.name && <>“{p.name}”, </>}{p.address}. DMARC {MEANS[dmarc]}.{dmarc === "fail" && policy ? ` ${policy}` : ""}</dd>
            </div>
            <div>
                <dt>It was sent through</dt>
                <dd>{p.sentThrough ?? "Not stated"}</dd>
                <dd>{p.sentThrough ? `SPF ${MEANS[spf]}${spf === "fail" ? ": the server may not send for this domain" : ""}.` : "The text does not name the sending domain."}</dd>
            </div>
            <div data-differs={p.replyDiffers}>
                <dt>Your reply would go to</dt>
                <dd>{p.reply ?? "No address"}</dd>
                <dd>{p.replyDiffers ? `${p.replyAddress}. Not the domain it says it is from.` : p.replyAddress ?? "The sender’s own address."}</dd>
            </div>
        </dl>
    );
}

export default function EmailDetails({ email }) {
    return (
        <div>
            <Route email={email} />
            <Parties email={email} />
        </div>
    );
}

const CHECKS = [
    ["spf", "SPF", "Sender Policy Framework", "May this server send mail for the domain?"],
    ["dkim", "DKIM", "DomainKeys Identified Mail", "Is it signed by the domain, and unchanged since?"],
    ["dmarc", "DMARC", "Domain-based Message Authentication", "Does either proof match the address you see?"],
];
const SHAPE = { pass: "SAFE", fail: "DANGEROUS", weak: "SUSPICIOUS", error: "SUSPICIOUS", unchecked: "UNKNOWN" };
const WORD = { pass: "Pass", fail: "Fail", error: "Error", unchecked: "Not checked" };

function published(policy) {
    if (!policy?.domain) return null;
    if (policy.status === "missing") return `${policy.domain} publishes no record.`;
    if (policy.status !== "present") return `The record of ${policy.domain} could not be looked up.`;
    return policy.record;
}

/** SPF, DKIM and DMARC with where each result came from, then the headers. */
export function EmailProof({ email }) {
    const auth = email.authentication ?? {};
    const h = email.parsed_headers ?? {};
    const geo = email.geo_location ?? {};
    const facts = [
        ["Subject", h.subject], ["To", h.to], ["Written", h.date], ["Message ID", h.message_id], ["Mail program", h.x_mailer],
        ["Attached files", email.attachments?.join(", ")],
        ["First address in the route", email.originating_ip],
        ["That address is in", [geo.city, geo.country].filter((x) => x && x !== "Unknown").join(", ")],
        ["Run by", geo.isp !== "Unknown" ? geo.isp : null],
        ["Kind of address", geo.is_tor ? "Tor exit" : geo.is_proxy ? "Proxy or VPN" : geo.is_hosting ? "Hosting company" : null],
        ["Sender check score", email.risk_score !== undefined ? `${email.risk_score} of 100 risk` : null],
    ].filter(([, v]) => v);
    return (
        <>
            <section>
                <h2>Was the sender proved?</h2>
                <p className="ns-quiet scan-notice">{summarizeAuth(CHECKS.map(([id]) => auth[id]?.status)).text}.</p>
                <ul className="mail-proof">
                    {CHECKS.map(([id, short, name, question]) => {
                        const r = auth[id] ?? {};
                        const kind = authKind(r.status);
                        const status = String(r.status ?? "");
                        const record = id === "dkim" ? null : published(auth.domain_policy?.[id]);
                        return (
                            <li key={id}>
                                <h3><VerdictMark verdict={SHAPE[kind]} size={15} /> {short}: {WORD[kind] ?? (status ? status[0].toUpperCase() + status.slice(1) : "None")}</h3>
                                <p>{question}</p>
                                {r.detail && <p>{r.detail}</p>}
                                <details>
                                    <summary>Where this comes from</summary>
                                    <p>{name}. {r.source ? `Result from ${r.source}.` : "No result was found in the text."}</p>
                                    {r.signatures?.map((s, i) => <p key={i}>Signature by {s.domain ?? "an unnamed domain"}, selector {s.selector ?? "missing"}: {s.status}{s.error ? `, ${s.error}` : ""}</p>)}
                                    {record && <p>Published record: {record}</p>}
                                </details>
                            </li>
                        );
                    })}
                </ul>
            </section>
            {facts.length > 0 && (
                <section>
                    <h2>About this email</h2>
                    <dl className="scan-facts">{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
                </section>
            )}
        </>
    );
}
