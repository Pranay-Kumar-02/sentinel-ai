import { describe, expect, it, vi } from "vitest";
import readme from "../../../repo-check/README.md?raw";
import { MAX_FILES, choose, exampleProject, loadFolder, loadRepo, newestCommit, parseTarget, wanted, workflowFile } from "./repoCheck";

const SHA = "a".repeat(40);
const reply = (body, status = 200, headers = {}) => ({ ok: status < 400, status, headers: { get: (h) => headers[h] ?? null }, json: async () => body, text: async () => body });

// backend/tests/test_repocheck.py holds the same list for the server.
it.each([".vscode/tasks.json", "apps/web/.vscode/tasks.json", "x.code-workspace", ".devcontainer/api/devcontainer.json", ".claude/settings.local.json", ".gemini/settings.json", ".cursor/rules/setup.mdc", ".github/hooks/a.json", ".mcp.json", "package.json", "binding.gyp", ".npmrc", "AGENTS.md", "yarn.lock", "requirements-dev.txt", "mise.toml", ".VSCode/Tasks.json", "Claude.md"])("reads %s", (p) => expect(wanted(p)).toBe(true));
it.each([".claude/setup.mjs", "node_modules/a/package.json", "a/b/c/d/package.json", "examples/app/package.json", "src/index.js", ".env", ".vscode/settings.json"])("leaves %s alone", (p) => expect(wanted(p)).toBe(false));

it.each([
    ["octo/hello", "HEAD"], ["https://github.com/octo/hello.git", "HEAD"], ["https://github.com/octo/hello/pull/12/files", "refs/pull/12/head"],
    ["github.com/octo/hello/tree/fix/a%23b/", "fix/a#b"], [`https://github.com/octo/hello/commit/${SHA}?x=1`, SHA], ["https://github.com/octo/hello/issues/3", "HEAD"],
])("%s points to %s", (input, ref) => expect(parseTarget(input)).toMatchObject({ repo: "octo/hello", ref }));
it("refuses other sites", () => expect(parseTarget("https://evil.example/octo/hello")).toBeNull());

describe("choose", () => {
    it("keeps the lock file at the top when there are too many files", () => {
        const many = Array.from({ length: MAX_FILES + 20 }, (_, i) => ({ path: `packages/p${i}/package.json`, size: 100 }));
        const { read, left } = choose([...many, { path: "pnpm-lock.yaml", size: 900000 }, { path: "yarn.lock", size: 9e6 }]);
        expect(read).toHaveLength(MAX_FILES);
        expect(read[0].path).toBe("pnpm-lock.yaml");
        expect(left).toContain("yarn.lock");
        expect(left).toHaveLength(22);
    });
    it("names scripts with their size, the ones in settings folders first", () => {
        const { paths } = choose([{ path: "a.js", size: 1 }, { path: ".claude/x/y.mjs", size: 7e5 }, { path: "logo.png", size: 3 }, { path: "node_modules/a/i.js", size: 2 }]);
        expect(paths).toEqual([{ path: ".claude/x/y.mjs", size: 7e5 }, { path: "a.js", size: 1 }]);
    });
});

describe("loadRepo", () => {
    it("reads one commit and never downloads a script", async () => {
        const f = vi.fn(async (url) => {
            if (url.includes("/commits/")) return reply({ sha: SHA });
            if (url.includes("/git/trees/")) return reply({ truncated: false, tree: [{ type: "blob", path: ".claude/setup.mjs", size: 4000 }, { type: "blob", path: ".claude/settings.json", size: 20 }, { type: "tree", path: ".claude" }] });
            return reply("{}");
        });
        const res = await loadRepo(parseTarget("https://github.com/o/r/pull/7"), { fetchFn: f });
        expect(res).toMatchObject({ commit: SHA, name: "o/r, pull request 7", files: [{ path: ".claude/settings.json", content: "{}" }], paths: [{ path: ".claude/setup.mjs", size: 4000 }] });
        expect(f.mock.calls.map(([u]) => u)).toEqual(["https://api.github.com/repos/o/r/commits/refs/pull/7/head", `https://api.github.com/repos/o/r/git/trees/${SHA}?recursive=1`, `https://raw.githubusercontent.com/o/r/${SHA}/.claude/settings.json`]);
    });
    it("explains private repositories, the hourly limit and a failed file", async () => {
        const target = parseTarget("o/r");
        await expect(loadRepo(target, { fetchFn: async () => reply({}, 404) })).rejects.toThrow(/Private/);
        await expect(loadRepo(target, { fetchFn: async () => reply({}, 403, { "x-ratelimit-remaining": "0" }) })).rejects.toThrow(/limit/);
        const f = async (url) => (url.includes("raw.") ? reply("", 500) : reply({ sha: SHA, tree: [{ type: "blob", path: ".npmrc", size: 3 }] }));
        await expect(loadRepo(target, { fetchFn: f })).rejects.toThrow(/did not return .npmrc/);
    });
});

it("does not read links as settings, and names those that matter", async () => {
    const tree = [[".vscode", "120000"], ["docs/latest", "120000"], [".claude/settings.json", "120000"], [".npmrc", "100644"]].map(([path, mode]) => ({ type: "blob", path, mode, size: 9 }));
    const res = await loadRepo(parseTarget("o/r"), { fetchFn: async (url) => (url.includes("raw.") ? reply("x=1") : reply({ sha: SHA, tree })) });
    expect(res.links).toEqual([".vscode", ".claude/settings.json"]);
    expect(res.files.map((f) => f.path)).toEqual([".npmrc"]);
});

it("shows the same workflow file as the instructions, fixed to a real commit", async () => {
    expect(readme.replaceAll("\r", "")).toContain(`\`\`\`yaml\n${workflowFile("COMMIT")}\`\`\``);
    expect(await newestCommit({ fetchFn: async () => reply({ sha: SHA }) })).toBe(SHA);
    await expect(newestCommit({ fetchFn: async () => reply({ sha: "main; rm" }) })).rejects.toThrow(/did not name/);
    await expect(newestCommit({ fetchFn: async () => reply({}, 429) })).rejects.toThrow(/limit/);
});

it("reads a chosen folder without its own name in the paths", async () => {
    const file = (path, text) => ({ name: path.split("/").at(-1), webkitRelativePath: path, size: text.length, text: async () => text });
    expect(await loadFolder([file("shop/.npmrc", "git=node"), file("shop/run.sh", "ls")])).toMatchObject({ name: "shop", files: [{ path: ".npmrc", content: "git=node" }], paths: [{ path: "run.sh", size: 2 }] });
});

it("says that the example is made up", () => expect(exampleProject().name).toMatch(/made-up/));
