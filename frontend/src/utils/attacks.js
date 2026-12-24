// The live attacks in words and numbers, and the clock that plays them. Every attack comes from
// the server's answer; nothing here makes one up. See backend/engines/live_attacks.py.

import { countryName } from "./watch";

const WORDS = {
    connect: "Connection probe",
    sslvpn_login_attempt: "VPN login attempt",
    vnc_auth_attempt: "Screen sharing login attempt", vnc_connect: "Screen sharing probe",
    rdp_ntlm_capture: "Remote desktop login attempt", rdp_connect: "Remote desktop probe",
    smtp_auth: "Mail server login attempt", smtp_auth_user: "Mail server login attempt", smtp_auth_login: "Mail server login attempt", smtp_ehlo: "Mail server probe", smtp_command: "Mail server command",
    sip_auth: "Phone system login attempt", sip_register: "Phone system login attempt", sip_invite: "Attempt to place phone calls", sip_noise: "Phone system probe",
    ssh_login_attempt: "SSH login attempt", ssh_client_ident: "SSH probe",
    http_request: "Web request", http_login_page: "Web login page opened", http_login_attempt: "Web login attempt",
    secret_file_probe: "Search for secret files", dotenv_probe: "Search for stored passwords", path_traversal: "Attempt to read server files", api_discovery: "Search for open interfaces",
    mssql_login_attempt: "Database login attempt", postgres_login_attempt: "Database login attempt", mysql_login_attempt: "Database login attempt", redis_info: "Database probe",
    smtp_message: "Mail sent through the decoy", imap_command: "Mailbox probe", tcp_probe: "Connection probe", llm_http_request: "Request to an AI server", rate_limited: "Many tries in a row",
};
const SERVICES = {
    https: "Web and VPN (HTTPS)", http: "Web (HTTP)", vnc: "Screen sharing (VNC)", smtp: "Mail (SMTP)", rdp: "Remote desktop (RDP)", ssh: "SSH", sip: "Phone systems (SIP)", telnet: "Telnet",
    smb: "File sharing (SMB)", ftp: "File transfer (FTP)", redis: "Redis", mysql: "MySQL", mssql: "SQL Server", postgres: "PostgreSQL", postgresql: "PostgreSQL", mongodb: "MongoDB", imap: "Mail (IMAP)", pop3: "Mail (POP3)", modbus: "Industrial control (Modbus)", mqtt: "Smart devices (MQTT)", docker: "Docker", elasticsearch: "Elasticsearch", dns: "DNS", snmp: "Network devices (SNMP)", ldap: "Directory (LDAP)",
};
const plain = (slug) => { const s = String(slug ?? "").replace(/_/g, " ").trim(); return s ? s[0].toUpperCase() + s.slice(1) : ""; };

export const serviceName = (key) => SERVICES[key] ?? (String(key ?? "").length <= 5 ? String(key ?? "").toUpperCase() : plain(key));
/** What was tried, in plain words. A kind without an entry is shown as the source names it. */
export const attackWords = (kind) => WORDS[kind] ?? (plain(kind) || "Attack");

/** Three bands, so colour stays readable: 2 serious, 1 medium, 0 low. */
export const BANDS = [["Low", "low and informational"], ["Medium", "medium"], ["High", "high and critical"]];
export const bandOf = (level) => (level === "critical" || level === "high" ? 2 : level === "medium" ? 1 : 0);

export const number = (n) => (Number.isFinite(n) ? n.toLocaleString("en-US") : "–");
export const routeWords = (a) => (a.from === a.to ? `Inside ${countryName(a.from)}` : `${countryName(a.from)} to ${countryName(a.to)}`);
export const clockTime = (t) => new Date(t * 1000).toISOString().slice(11, 19);

const MINUTE = 60, KEEP = 180;

/**
 * Plays the attacks in the order and with the pauses in which they happened, a fixed time later.
 * The delay is what the source and the server need to deliver without gaps.
 */
export class AttackPlayer {
    constructor(delay = 45) { this.delay = delay; this.clear(); }

    clear() { this.waiting = []; this.played = []; this.seen = new Map(); this.places = {}; this.ahead = 0; this.last = 0; this.answered = false; }

    /** Takes one answer of the server. `local`: this computer's clock, in seconds. */
    add(answer, local) {
        // The server's clock counts; this computer's may be wrong.
        this.ahead = answer.now - local;
        this.answered = true;
        Object.assign(this.places, answer.places);
        const oldest = answer.now - this.delay - 5;
        for (const a of answer.attacks) {
            if (this.seen.has(a.id)) continue;
            this.seen.set(a.id, a.t);
            if (!this.places[a.from] || !this.places[a.to]) continue;
            // Already past when it was learned of: counted, but not shown as if it came now.
            (a.t < oldest ? this.played : this.waiting).push(a);
        }
        this.waiting.sort((a, b) => a.t - b.t);
        this.played.sort((a, b) => a.t - b.t);
        for (const [id, t] of this.seen) if (t < answer.now - KEEP * 4) this.seen.delete(id);
    }

    /** The moment that is being shown. */
    at(local) { return local + this.ahead - this.delay; }

    /** The attacks whose moment has come since the last call. */
    take(local) {
        const now = this.at(local), due = [];
        while (this.waiting.length && this.waiting[0].t <= now) due.push(this.waiting.shift());
        if (due.length) { this.played.push(...due); this.last = local; }
        const old = now - KEEP;
        let n = 0;
        while (n < this.played.length && this.played[n].t < old) n++;
        if (n) this.played.splice(0, n);
        // After a pause (a hidden page) the backlog is history, not something that lands now.
        return due.filter((a) => a.t > now - 3);
    }

    /** The attacks of the last minute that is shown. */
    minute(local, seconds = MINUTE) { const from = this.at(local) - seconds; return this.played.filter((a) => a.t > from); }

    /** How many of the last sixty seconds are known. Right after the start it is fewer. */
    span(local) { const first = this.played[0]?.t; return first === undefined ? 0 : Math.max(1, Math.min(MINUTE, Math.round(this.at(local) - first))); }

    /** True when the stream has run dry: nothing is waiting and nothing came for a while. */
    dry(local) { return this.answered && this.waiting.length === 0 && local - this.last > 12; }
}

const tally = (list, key) => {
    const m = new Map();
    for (const x of list) { const k = key(x); if (k) m.set(k, (m.get(k) ?? 0) + 1); }
    return [...m].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0])));
};

/** One minute in numbers: [code, count] for origins and targets, counts for the three bands. */
export function minuteView(list) {
    const bands = [0, 0, 0];
    for (const a of list) bands[bandOf(a.level)] += 1;
    return { count: list.length, bands, from: tally(list, (a) => a.from), to: tally(list, (a) => a.to), kinds: tally(list, (a) => attackWords(a.kind)), networks: tally(list, (a) => a.network) };
}

const RANK = { info: 0, low: 1, medium: 2, high: 3, critical: 4 };
/** The one worth a line in the log: the most serious, then the one that names a flaw, then the newest. */
export const worst = (list) => list.reduce((a, b) => (!a || (RANK[b.level] ?? 0) + (b.kev ? 0.5 : 0) >= (RANK[a.level] ?? 0) + (a.kev ? 0.5 : 0) ? b : a), null);

export const matches = (a, { place = null, band = null } = {}) => (!place || a.from === place || a.to === place) && (band === null || bandOf(a.level) === band);
