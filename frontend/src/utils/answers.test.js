import { expect, it } from "vitest";
import { TOPICS } from "../pages/Learn/learnContent";
import { TOOL_GROUPS } from "../pages/Workspace/tools";
import { QUESTIONS, builtInAnswer } from "./answers";

const about = (q) => { const a = builtInAnswer(q); return [a.found, a.tool?.[0], a.lesson]; };

it("answers each suggested question with its own subject", () => {
    expect(QUESTIONS.map(about)).toEqual([
        [true, "/scanner", "phishing"], [true, "/scanner", "typosquatting"], [true, "/email", "email-bec"],
        [true, undefined, "phishing"], [true, "/scanner", "phishing"], [true, "/breach", "breaches"],
    ]);
    expect(new Set(QUESTIONS.map((q) => builtInAnswer(q).text)).size).toBe(QUESTIONS.length);
    expect(builtInAnswer(QUESTIONS[1]).text).toMatch(/before you open/i);
});
it("only points to lessons and tools that exist", () => {
    const paths = TOOL_GROUPS.flatMap((g) => g.tools.map((t) => t.path));
    for (const q of [...QUESTIONS, "upi", "deepfake", "password", "qr", "cve", "paste a command", "api key"]) {
        const a = builtInAnswer(q);
        if (a.tool) expect(paths).toContain(a.tool[0]);
        if (a.lesson) expect(TOPICS.map((t) => t.id)).toContain(a.lesson);
    }
});
it("says so when it has no answer", () => {
    expect(builtInAnswer("what is the weather").found).toBe(false);
});
