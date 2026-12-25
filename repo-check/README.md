# Repo Check for pull requests

Some worms spread through settings files: opening a folder in an editor, starting an AI coding agent or installing packages is enough to run them. This GitHub Action reads every pull request before anyone opens it and fails the check when the change adds

- a command that starts by itself and looks like an attack, for example a script hidden in another tool's settings folder,
- a locked package version that [OSV.dev](https://osv.dev) lists as malware,
- hidden characters in the instructions for AI agents,
- or a settings file that cannot be read, so that a broken file is not a way past the check.

It uses the same rules as the [Repo Check page](https://sentinel-ai-frontend-pts4.onrender.com/repo). How well they work, and where they fail: [measurements](../docs/eval/repocheck.md).

## Add it

Save this as `.github/workflows/repo-check.yml`:

```yaml
name: Repo Check
on:
  pull_request:
  workflow_dispatch:

permissions:
  contents: read

jobs:
  repo-check:
    name: Repo Check
    runs-on: ubuntu-latest
    timeout-minutes: 5
    steps:
      - uses: Pranay-Kumar-02/sentinel-ai/repo-check@COMMIT
```

Replace `COMMIT` with the full ID of a commit from [this list](https://github.com/Pranay-Kumar-02/sentinel-ai/commits/main). A fixed commit cannot be changed later by anyone, including the owner of this repository. Then make "Repo Check" a required status check for your main branch, otherwise a failed check does not stop a merge.

Started by hand (`workflow_dispatch`), it judges the whole repository instead of a change.

| Input | Default | Meaning |
|---|---|---|
| `fail-on` | `high` | `high`, `medium` or `never`. With `never` it only reports |
| `token` | the workflow's token | Only reading is needed: `contents: read` |

The output `verdict` is `DO_NOT_OPEN`, `LOOK_FIRST`, `INCOMPLETE`, `NOTHING_SUSPICIOUS` or `NOTHING_TO_READ`.

## Why it is safe to run on a stranger's pull request

- The files are read through GitHub's API as text. Nothing is checked out, installed or run.
- It needs no secret and only a token that can read.
- Its own packages are fixed by version and hash, and are installed before it reads the pull request.
- Everything it prints is treated as written by an attacker, so a file name cannot give orders to GitHub's log or change the report.
- Names and versions of new packages go to OSV.dev. Nothing goes to the server of Sentinel AI.

## Limits

- With `pull_request`, GitHub takes the workflow file from the pull request itself, so a change can remove this check. Look closely at every change in `.github/workflows`. GitHub asks for approval before it runs workflows of first-time contributors.
- `pull_request_target` would take the workflow from your default branch, and this action is made so that it can be used there. GitHub [blocks that event by default](https://github.blog/changelog/2026-11-02-pull_request_target-blocked-by-default-december-2) in public repositories since December 2026. Allow it only for this one workflow.
- GitHub does not start `pull_request` workflows while there is a merge conflict.
- The scripts that would start are listed, not read. When a change touches a script that already starts by itself, the check points it out and leaves the reading to you.
- Submodules, other kinds of settings and the rest of the code are not checked. A pass is not proof that a change is safe.
- If OSV.dev does not answer, the report says so, and the check does not fail because of it.
- Runs on Linux, macOS and Windows runners with Python 3.11 or later. It is tested on GitHub's Ubuntu runner only.

## If it was already opened

The order matters.

1. **Take the computer off the network.**
2. **Remove what starts by itself, before you change any password or token.** Some worms watch the stolen GitHub token and delete your files when it stops working. Look for `gh-token-monitor`, `update-monitor`, `net-health-checker` and `pkg-runtime`: on Linux in `~/.config/systemd/user`, on macOS in `~/Library/LaunchAgents`, and in `~/.local/bin` on both. Names change, so check everything else there that you do not know.
3. **Change every secret from a different, clean computer:** GitHub, npm and PyPI tokens, cloud keys, SSH keys, keys for AI services, and everything in `.env` files.
4. **Look for traces in your accounts:** commits, branches and workflows you did not make, and package versions you did not publish.
5. **Reinstall the computer.**

Sources: [SafeDep](https://safedep.io/blog/testmetest-npm-worm-miasma-variant), [StepSecurity](https://www.stepsecurity.io/blog/chaindrop-npm-worm), [Ossprey](https://www.ossprey.com/blog/miasma-anatomy-of-an-open-source-supply-chain-worm).
