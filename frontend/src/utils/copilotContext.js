import { reportView } from "./reportView";

/** What the last checks found, as plain lines the AI can use. The server holds its own instructions. */
export function copilotContext({ scanResult, emailResult, forensicsResult }) {
    const parts = [];
    for (const [name, result] of [["message", scanResult], ["email", emailResult], ["file", forensicsResult]]) {
        if (!result) continue;
        const view = reportView(result);
        parts.push(`Last ${name} check: ${view.verdict}${view.attackType ? `, ${view.attackType}` : ""}. ${view.explanation}`.trim());
    }
    const auth = emailResult?.email_forensics?.authentication;
    if (auth) parts.push(`Email authentication: ${["spf", "dkim", "dmarc"].map((k) => `${k.toUpperCase()} ${auth[k]?.status ?? "unknown"}`).join(", ")}`);
    return parts.join("\n").slice(0, 3000);
}
