// What a phone does with the text in a QR code. Read from the text alone: nothing is opened.

const params = (s) => new URLSearchParams(s.split("?")[1] ?? "");
const field = (text, name) => text.match(new RegExp(`(?:^|[:;])${name}:((?:\\\\.|[^;\\\\])*)`, "i"))?.[1].replace(/\\(.)/g, "$1");

function link(value) {
    try {
        const u = new URL(/^www\./i.test(value) ? `https://${value}` : value);
        const facts = [["Site", u.hostname]];
        if (u.hostname.includes("xn--")) facts.push(["Watch out", "The name uses letters from another alphabet, which can imitate a known site"]);
        if (u.protocol === "http:") facts.push(["Connection", "Not encrypted"]);
        if (u.username) facts.push(["Watch out", `Everything before the @ is decoration. The real site is ${u.hostname}`]);
        return { kind: "link", what: "Opens a website", facts };
    } catch {
        return { kind: "text", what: "Shows text", facts: [] };
    }
}

/** { kind, what, facts: [[name, value]], advice } */
export function describeQr(raw) {
    const value = String(raw ?? "").trim();
    const scheme = value.match(/^([a-z][a-z0-9+.-]*):/i)?.[1].toLowerCase();
    const rest = value.slice((scheme?.length ?? -1) + 1);
    const p = params(value);
    if (scheme === "http" || scheme === "https" || /^www\./i.test(value)) return link(value);
    if (scheme === "upi") {
        const facts = [["Pays", p.get("pn")], ["UPI ID", p.get("pa")], ["Amount", p.get("am") && `${p.get("am")} ${p.get("cu") ?? "INR"}`], ["Note", p.get("tn")]];
        return { kind: "payment", what: "Starts a UPI payment from your account", facts: facts.filter(([, v]) => v), advice: "Scanning and entering your PIN always sends money. You never need to do that to receive it." };
    }
    if (["bitcoin", "ethereum", "litecoin", "lightning"].includes(scheme)) return { kind: "payment", what: `Starts a ${scheme[0].toUpperCase()}${scheme.slice(1)} payment`, facts: [["To", rest.split("?")[0]], ["Amount", p.get("amount")]].filter(([, v]) => v), advice: "Payments like this cannot be taken back." };
    if (scheme === "wifi") {
        const type = field(rest, "T");
        return { kind: "wifi", what: "Joins a Wi-Fi network", facts: [["Network", field(rest, "S")], ["Security", !type || type.toLowerCase() === "nopass" ? "None, others can listen in" : type]].filter(([, v]) => v), advice: "Join only if you know who runs this network." };
    }
    if (scheme === "tel") return { kind: "call", what: "Calls a phone number", facts: [["Number", rest]], advice: "Look the number up yourself before you call it." };
    if (scheme === "sms" || scheme === "smsto") {
        const [to, ...body] = rest.split(/[:?]/);
        return { kind: "message", what: "Writes a text message for you to send", facts: [["To", to], ["Text", p.get("body") ?? body.join(":")]].filter(([, v]) => v), advice: "Some numbers charge for each message." };
    }
    if (scheme === "mailto") return { kind: "message", what: "Writes an email for you to send", facts: [["To", rest.split("?")[0]], ["Subject", p.get("subject")]].filter(([, v]) => v) };
    if (scheme === "otpauth") return { kind: "secret", what: "Adds a sign-in code to an authenticator app", facts: [["Account", decodeURIComponent(rest.split("?")[0].replace(/^\/\/[^/]*\//, ""))]], advice: "Anyone with this picture can make your sign-in codes. Do not share it." };
    if (scheme === "geo") return { kind: "place", what: "Opens a place on a map", facts: [["Position", rest.split("?")[0]]] };
    if (/^(begin:vcard|mecard:)/i.test(value)) return { kind: "contact", what: "Adds a contact to your phone", facts: [["Name", (value.match(/^FN[^:]*:(.+)$/im)?.[1] ?? field(value, "N"))?.trim()]].filter(([, v]) => v), advice: "A saved name makes later calls look trustworthy. Add it only if you know the person." };
    if (scheme && rest && !/^\s/.test(rest) && !/\s/.test(value)) return { kind: "app", what: "Opens an app on your phone", facts: [["App link", `${scheme}:`]], advice: "Open it only if you expected this app." };
    return { kind: "text", what: "Shows text", facts: [] };
}
