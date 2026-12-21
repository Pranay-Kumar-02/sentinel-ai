import { describe, expect, it, vi } from "vitest";
import { MAX_FILES, isWorkflowFile, loadRepoWorkflows, parseRepo } from "./workflowAudit";

describe("parseRepo", () => {
    it.each([
        ["octo/hello", "octo/hello"], ["https://github.com/octo/hello.git", "octo/hello"],
        ["github.com/octo/hello/tree/main?x=1", "octo/hello"], ["git@github.com:octo/hello.git", "octo/hello"],
    ])("%s", (input, repo) => expect(parseRepo(input)).toBe(repo));
    it.each(["", "octo", "octo/..", "https://evil.example/octo/hello", "oc to/x", null])("rejects %s", (v) => {
        expect(parseRepo(v)).toBeNull();
    });
});

const raw = "https://raw.githubusercontent.com/o/r/main/.github/workflows/";
const entry = (name, extra) => ({ type: "file", name, size: 10, download_url: raw + name, ...extra });
const reply = (body, status = 200, headers = {}) => ({
    ok: status < 400, status, headers: { get: (h) => headers[h] ?? null }, json: async () => body, text: async () => body,
});

describe("loadRepoWorkflows", () => {
    it("reads only workflow files hosted by GitHub", async () => {
        const f = vi.fn(async (url) => (url.includes("api.github.com")
            ? reply([entry("ci.yml"), entry("README.md"), entry("x.yml", { download_url: "https://evil.example/x.yml" }), entry("big.yaml", { size: 9e6 })])
            : reply("on: push")));
        expect(await loadRepoWorkflows("o/r", f)).toEqual({ files: [{ name: "ci.yml", content: "on: push" }], skipped: 2 });
        expect(f).toHaveBeenCalledTimes(2);
    });
    it("caps the number of files", async () => {
        const many = Array.from({ length: MAX_FILES + 5 }, (_, i) => entry(`w${i}.yml`));
        const res = await loadRepoWorkflows("o/r", async (u) => reply(u.includes("api.") ? many : "x"));
        expect([res.files.length, res.skipped]).toEqual([MAX_FILES, 5]);
    });
    it("explains missing repositories and rate limits", async () => {
        await expect(loadRepoWorkflows("o/r", async () => reply({}, 404))).rejects.toThrow(/private/);
        await expect(loadRepoWorkflows("o/r", async () => reply({}, 403, { "x-ratelimit-remaining": "0" }))).rejects.toThrow(/limit/);
        await expect(loadRepoWorkflows("o/r", async () => reply([]))).rejects.toThrow(/no workflow files/);
    });
});

it("recognises workflow file names", () => {
    expect([isWorkflowFile("a.yml"), isWorkflowFile("a.YAML"), isWorkflowFile("a.json"), isWorkflowFile()]).toEqual([true, true, false, false]);
});
