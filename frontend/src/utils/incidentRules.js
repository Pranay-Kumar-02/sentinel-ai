// Which law asks for which report, by when. Written from the official texts on the day in
// CHECKED; every rule links to its source. Hours are counted from the minute itself, which is
// never later than the law's own way of counting.

export const CHECKED = "2026-12-25";

export const WHO = [
    ["india", "Company or public body in India", "Also a firm abroad that offers services to people in India"],
    ["maker", "We make software or devices sold in the EU", "Apps, firmware, connected products"],
    ["essential", "Essential or important entity in the EU", "Energy, transport, health, water, digital services and more (NIS2)"],
    ["finance", "Bank, insurer or other financial firm in the EU", "Everyone under DORA"],
    ["listed", "Company listed in the United States", "It files reports with the SEC"],
];
export const WHAT = [
    ["flaw", "Attackers use a flaw in our product", "You have reliable evidence of it"],
    ["product", "Our product or its updates were tampered with", "Or an attack that can put harmful code into it"],
    ["service", "Our systems were broken into or stopped", "Ransomware, break-in, outage by attack"],
    ["data", "Personal data was lost, changed or seen", "By someone who should not have it"],
];
export const WHERE = [
    ["eu", "EU or EEA", "Or your company is based there"],
    ["uk", "United Kingdom", "Or your company is based there"],
];

const NOTICED = ["When it was noticed", "aware"], KIND = ["What happened", "what"], CONTACT = ["Who can be asked for more", "contact"];
const EVIDENCE = ["Technical evidence", "evidence"], DONE = ["What was done against it"], CAUSE = ["Likely cause"], IMPACT = ["How severe it is and whom it affects"];
const hours = (n, from = "aware") => ({ hours: n, from });
const attack = (a) => ["product", "service", "data"].some((w) => a.what.includes(w));
const CRA = "https://eur-lex.europa.eu/eli/reg/2024/2847/oj";

/** `to`: who receives it. `only`: the test in the law that a person has to answer. Steps run in order. */
export const DUTIES = [
    {
        id: "certin", place: "India", to: "CERT-In", law: "CERT-In Directions of 28 April 2022, paragraph (ii)", url: "https://www.cert-in.org.in/Directions70B.jsp",
        applies: (a) => a.who.includes("india") && attack(a),
        only: "The incident is one of the 20 kinds in Annexure I, such as a data breach, ransomware, a break-in, a changed website, phishing or denial of service. For the six hours, CERT-In’s answers from May 2022 name severe incidents, data breaches and leaks, large or frequent ones, and danger to people.",
        how: "Email incident@cert-in.org.in, phone 1800-11-4949 or fax 1800-11-6969.",
        steps: [{ id: "report", name: "Report", due: hours(6), basis: "6 hours after you noticed it or were told", note: "Send what you know. More can follow within a reasonable time.", asks: [NOTICED, KIND, ["Systems affected"], EVIDENCE, DONE, CONTACT] }],
    },
    {
        id: "cra-flaw", place: "European Union", to: "the national CSIRT and ENISA", short: "CSIRT and ENISA", law: "Cyber Resilience Act, Article 14(1) and (2)", url: CRA, since: "2026-09-11",
        applies: (a) => a.who.includes("maker") && a.what.includes("flaw"),
        only: "The product is sold in the EU and there is reliable evidence that someone malicious used the flaw without permission. Tell the affected users as well.",
        how: "One report through the EU’s Single Reporting Platform reaches both.", link: ["Single Reporting Platform", "https://www.enisa.europa.eu/tools/cra-single-reporting-platform"],
        steps: [
            { id: "early", name: "Early warning", due: hours(24), basis: "24 hours after you learned of it", asks: [NOTICED, ["Product and versions"], ["EU countries where it is sold"], CONTACT] },
            { id: "notice", name: "Notification", due: hours(72), basis: "72 hours after you learned of it", asks: [["Product and versions"], ["Nature of the flaw and of the attack", "evidence"], DONE, ["What users can do now"], ["How sensitive this information is"]] },
            { id: "final", name: "Final report", due: { days: 14, from: "fix" }, basis: "14 days after a fix or workaround is available", needs: "fix", asks: [["The flaw, its severity and impact", "evidence"], ["Who used it, if known"], ["The update or other fix"]] },
        ],
    },
    {
        id: "cra-incident", place: "European Union", to: "the national CSIRT and ENISA", short: "CSIRT and ENISA", law: "Cyber Resilience Act, Article 14(3) and (4)", url: CRA, since: "2026-09-11",
        applies: (a) => a.who.includes("maker") && a.what.includes("product"),
        only: "The incident is severe: it can harm how the product protects important data or functions, or it can bring harmful code into the product or to its users. Tell the affected users as well.",
        how: "One report through the EU’s Single Reporting Platform reaches both.", link: ["Single Reporting Platform", "https://www.enisa.europa.eu/tools/cra-single-reporting-platform"],
        steps: [
            { id: "early", name: "Early warning", due: hours(24), basis: "24 hours after you learned of it", asks: [NOTICED, ["Is an unlawful or malicious act suspected?"], ["EU countries where the product is sold"], CONTACT] },
            { id: "notice", name: "Notification", due: hours(72), basis: "72 hours after you learned of it", asks: [KIND, ["First assessment"], EVIDENCE, DONE, ["What users can do now"]] },
            { id: "final", name: "Final report", due: { months: 1, from: "notice" }, basis: "one month after the notification was sent", asks: [IMPACT, CAUSE, DONE] },
        ],
    },
    {
        id: "nis2", place: "European Union", to: "your national CSIRT or authority", short: "national CSIRT", law: "NIS2 Directive, Article 23", url: "https://eur-lex.europa.eu/eli/dir/2022/2555/oj",
        applies: (a) => a.who.includes("essential") && !a.who.includes("finance") && attack(a),
        only: "The incident is significant: it caused or can cause severe disruption or financial loss, or considerable damage to others. Each country has its own law for this and can ask for more. Trust services have 24 hours for the notification too.",
        how: "Through the reporting point of your country.",
        steps: [
            { id: "early", name: "Early warning", due: hours(24), basis: "24 hours after you learned of it", asks: [NOTICED, ["Is an unlawful or malicious act suspected?"], ["Could other countries be affected?"], CONTACT] },
            { id: "notice", name: "Notification", due: hours(72), basis: "72 hours after you learned of it", asks: [KIND, IMPACT, ["Indicators of compromise", "evidence"]] },
            { id: "final", name: "Final report", due: { months: 1, from: "notice" }, basis: "one month after the notification was sent", asks: [IMPACT, CAUSE, DONE, ["Effect on other countries"]] },
        ],
    },
    {
        id: "dora", place: "European Union", to: "your financial supervisor", short: "financial supervisor", law: "DORA, Article 19, with Regulation 2025/301, Article 5", url: "https://eur-lex.europa.eu/eli/reg_del/2025/301/oj",
        applies: (a) => a.who.includes("finance") && attack(a),
        only: "You classified the incident as major. Do that quickly, because the four hours start there. DORA then takes the place of the NIS2 report. If you cannot keep a time limit, tell the supervisor before it ends and say why. Some smaller firms have until noon of the next working day when a limit ends on a weekend.",
        how: "On the official form of your supervisor.",
        steps: [
            { id: "early", name: "Initial notification", due: { dora: true }, basis: "4 hours after you classified it as major, at most 24 hours after you learned of it", needs: "major", asks: [NOTICED, ["When it was classified as major", "major"], KIND, CONTACT] },
            { id: "notice", name: "Intermediate report", due: hours(72, "early"), basis: "72 hours after the initial notification was sent", asks: [IMPACT, EVIDENCE, DONE] },
            { id: "final", name: "Final report", due: { months: 1, from: "notice" }, basis: "one month after the intermediate report was sent", asks: [CAUSE, IMPACT, DONE] },
        ],
    },
    {
        id: "gdpr", place: "European Union", to: "your data protection authority", short: "data protection authority", law: "GDPR, Articles 33 and 34", url: "https://eur-lex.europa.eu/eli/reg/2016/679/oj",
        applies: (a) => a.what.includes("data") && a.where.includes("eu"),
        only: "You decide why and how the data is used. No report is needed when a risk to people is unlikely; write down why. If you only process the data for someone else, tell them without delay instead.",
        how: "Through the form of the authority in your country. Information can follow in parts.",
        steps: [
            { id: "notice", name: "Notification", due: hours(72), basis: "72 hours after you learned of it", note: "A later report must say why it is late.", asks: [KIND, ["How many people and records, and which kinds"], ["Likely consequences for them"], DONE, ["Data protection officer or other contact", "contact"]] },
            { id: "people", name: "Tell the people", due: null, basis: "Without undue delay when the risk to them is high", asks: [["What happened, in plain words", "what"], ["Likely consequences for you"], ["What we did and what you can do"], ["Data protection officer or other contact", "contact"]] },
        ],
    },
    {
        id: "ukgdpr", place: "United Kingdom", to: "the ICO", short: "ICO", law: "UK GDPR, Articles 33 and 34", url: "https://ico.org.uk/for-organisations/report-a-breach/personal-data-breach/",
        applies: (a) => a.what.includes("data") && a.where.includes("uk"),
        only: "You decide why and how the data is used. No report is needed when a risk to people is unlikely; write down why.",
        how: "Through the ICO’s own report page.",
        steps: [
            { id: "notice", name: "Notification", due: hours(72), basis: "72 hours after you learned of it", note: "A later report must say why it is late.", asks: [KIND, ["How many people and records, and which kinds"], ["Likely consequences for them"], DONE, ["Data protection officer or other contact", "contact"]] },
            { id: "people", name: "Tell the people", due: null, basis: "Without undue delay when the risk to them is high", asks: [["What happened, in plain words", "what"], ["Likely consequences for you"], ["What we did and what you can do"], ["Data protection officer or other contact", "contact"]] },
        ],
    },
    {
        id: "sec", place: "United States", to: "the SEC", short: "SEC", law: "Form 8-K, Item 1.05", url: "https://www.sec.gov/files/form8-k.pdf",
        applies: (a) => a.who.includes("listed") && a.what.length > 0,
        only: "The incident is material for investors. You must decide that without unreasonable delay after discovery. Companies from outside the United States use Form 6-K. The Attorney General can allow a delay for national security.",
        how: "Form 8-K through EDGAR. The report is public, so leave out details that would help the attacker.",
        steps: [{ id: "report", name: "Form 8-K", due: { businessDays: 4, from: "material" }, basis: "four business days after you decided that it is material", needs: "material", asks: [["Nature, scope and timing of the incident", "what"], ["Material effect on the company, its finances and results"], ["What is not known yet"]] }],
    },
];

/** Moments that only the company knows. They start or shorten a clock. */
export const MOMENTS = {
    major: "Classified as major on",
    fix: "Fix or workaround available since",
    material: "Decided that it is material on",
};

export const COMING = [
    ["India", "Personal data breach: tell the people and the Data Protection Board without delay, with details within 72 hours", "Rule 7 of the DPDP Rules 2025, expected to start in May 2027", "https://dpdprules.org/rules/7"],
    ["United States", "Critical infrastructure: 72 hours for an incident, 24 hours for a ransom payment", "CIRCIA. The final rule is not published yet, so nothing is due", "https://www.cisa.gov/circia"],
    ["United Kingdom", "Essential and managed services: 24 hours, then 72 hours", "Cyber Security and Resilience Bill. Its duties have not started", "https://www.gov.uk/government/collections/cyber-security-and-resilience-bill"],
    ["European Union", "GDPR reports only for a high risk, within 96 hours instead of 72", "Digital Omnibus, a proposal. The 72 hours still apply", "https://digital-strategy.ec.europa.eu/en/faqs/digital-package"],
];
