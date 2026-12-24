// Fixed answers for the Copilot, used when the server has no AI chat or cannot
// be reached. They are written guidance, not AI output, and the panel says so.

const ANSWERS = [
    {
        match: /clicked|opened (a|the|this) (bad|suspicious|link)|entered my|gave (them|him|her|my)|already (paid|sent)/,
        text: "Act on what you may have given away, in this order:",
        steps: ["Close the page and type nothing more into it.", "If you entered a password, change it now, and everywhere else you use it.", "If you shared a card, a UPI PIN or a code, call your bank on the number printed on the card.", "In India, report money loss at once: call 1930 or use cybercrime.gov.in.", "Check the link here to see what it was."],
        tool: ["/scanner", "Threat Scanner"], lesson: "phishing",
    },
    {
        match: /mitre|att&ck|attack framework/,
        text: "MITRE ATT&CK is a public list of the ways attackers work, sorted by goal. A goal is called a tactic, such as getting in or stealing passwords. Each way to reach it is a technique with a number. A phishing link, for example, is T1566.002, under Initial Access. Teams use the numbers so that everyone means the same thing.",
        lesson: "phishing",
    },
    {
        match: /breach|leaked|pwned|hacked/,
        text: "Breach Monitor lists the known breaches that include an email address, and what each one exposed. If yours is there, change the password for that service and anywhere you reused it, then turn on two-step sign-in.",
        tool: ["/breach", "Breach Monitor"], lesson: "breaches",
    },
    {
        match: /spf|dkim|dmarc|header/,
        text: "Three checks say whether an email really comes from its domain:",
        steps: ["SPF: was the sending server allowed to send for this domain?", "DKIM: does the signature match, so the email was not changed?", "DMARC: does either of them match the address you see, and what should happen if not?", "Look also for a Reply-To address that differs from the sender.", "If all three fail, treat the email as fake until the sender confirms it another way."],
        tool: ["/email", "Email Analyzer"], lesson: "email-bec",
    },
    {
        match: /upi|otp|kyc|sbi|hdfc|icici|bank|courier|parcel|sms/,
        text: "No bank asks for your OTP, PIN or password. To tell a real message or call in India:",
        steps: ["A bank SMS comes from a short name in letters, such as HDFCBK, not from a mobile number. The name alone is not proof.", "Banks make service calls from numbers that start with 1600.", "Bank websites end in .bank.in.", "You never scan a code or enter a UPI PIN to receive money.", "When in doubt, open the bank's own app or call the number on your card."],
        tool: ["/scanner", "Threat Scanner"], lesson: "smishing",
    },
    {
        match: /deepfake|voice|video call|cloned|digital arrest|phone call|caller/,
        text: "A voice or a face on a call proves nothing: both can be copied. Hang up and call the person back on a number you already had. Agree on a family code word for emergencies. No police or court arrests anyone over a video call.",
        lesson: "deepfakes",
    },
    {
        match: /password|2fa|two.?(factor|step)|passkey|authenticator/,
        text: "Use a different, long password for every account and let a password manager remember them. Turn on two-step sign-in, best with an app, a security key or a passkey, because SMS codes can be stolen. The dashboard can tell you whether a password has already leaked.",
        tool: ["/dashboard", "Personal Dashboard"], lesson: "passwords",
    },
    {
        match: /\bqr\b|scan a code/,
        text: "A QR code hides where it leads. Take a picture of it and check it here before you open it. Look for a sticker placed over the real code, and never scan a code to receive money.",
        tool: ["/qrscanner", "QR Safe Scanner"], lesson: "qr-codes",
    },
    {
        match: /\bcve\b|vulnerab|patch|update/,
        text: "A CVE is the public number of a known software flaw. Severity alone does not say what is urgent: patch first what attackers already use. CVE Pulse shows that, with the source for each flaw.",
        tool: ["/cve", "CVE Pulse"], lesson: "cve",
    },
    {
        match: /command|powershell|terminal|captcha|paste/,
        text: "No real website asks you to prove you are human by pasting a command into Run, PowerShell or a terminal. Do not run it. Paste it into Command Check to see what it would do.",
        tool: ["/cmdcheck", "Command Check"], lesson: "phishing",
    },
    {
        match: /api key|secret|token|github action|workflow/,
        text: "If a key or a password was in shared code, revoke it first. Deleting the file is not enough, because copies and Git history keep it. Secret Scanner finds them without uploading anything.",
        tool: ["/secrets", "Secret Scanner"],
    },
    {
        match: /url|link|website|site|domain|fake shop/,
        text: "Before you open a link:",
        steps: ["Read the address from the right: the part just before the first single slash is the real domain.", "Look for swapped letters, extra words and unusual endings.", "A padlock only means the connection is encrypted, not that the site is honest.", "Check the link here. Nothing is opened on your device.", "When it claims to be your bank, open the bank's app yourself instead."],
        tool: ["/scanner", "Threat Scanner"], lesson: "typosquatting",
    },
    {
        match: /phish|scam|fraud|suspicious|red flag/,
        text: "The usual signs of phishing:",
        steps: ["It rushes you: an account closing, a parcel, a prize.", "The sender's domain is not the real one, such as amaz0n.com.", "It asks for a password, a code or a payment.", "The link text and the real address differ.", "Good spelling proves nothing any more."],
        tool: ["/scanner", "Threat Scanner"], lesson: "phishing",
    },
];

/** { text, steps?, tool?, lesson? }. `found` is false when nothing fits the question. */
export function builtInAnswer(question) {
    const q = question.toLowerCase();
    const hit = ANSWERS.find((a) => a.match.test(q));
    if (hit) return { found: true, text: hit.text, steps: hit.steps, tool: hit.tool, lesson: hit.lesson };
    return { found: false, text: "There is no built-in answer for that. Try words such as link, password, breach, UPI, QR code or CVE, or read the lessons.", tool: ["/learn", "Learn"] };
}

export const QUESTIONS = [
    "What are the top phishing indicators I should know?",
    "How do I check if a URL is safe before clicking?",
    "What makes an email header suspicious?",
    "Explain MITRE ATT&CK simply",
    "What should I do if I clicked a suspicious link?",
    "How do I check if my email was breached?",
];
