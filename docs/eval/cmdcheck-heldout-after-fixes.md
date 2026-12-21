# Paste-command checker: held-out split after fixes it informed (NOT an independent test)

Paste-command checker (`core/cmdcheck.py`). Split: **heldout**. Run 2026-12-21T15:17:39+00:00 with `python -m eval.evaluate_cmdcheck`.

| Commands | Rated DANGEROUS | Flagged (DANGEROUS or SUSPICIOUS) | DANGEROUS when the user says a web page told them to run it |
|---|---|---|---|
| ClickFix commands (ClickGrab live pages and Unit 42 write-ups), n=11, 11 families | 72.7% (8/11; 95% CI 43.4%–90.2%) | 100.0% (11/11; 95% CI 74.1%–100.0%) | 100.0% (11/11; 95% CI 74.1%–100.0%) |
| Everyday commands (tldr-pages), n=16532 | 0.0% (0/16532; 95% CI 0.0%–0.0%) | 0.0% (4/16532; 95% CI 0.0%–0.1%) | 0.0% (4/16532; 95% CI 0.0%–0.1%) |
| Official one-line installers, n=32 (same list in every split) | 0.0% (0/32; 95% CI 0.0%–10.7%) | 96.9% (31/32; 95% CI 84.3%–99.5%) | 96.9% (31/32; 95% CI 84.3%–99.5%) |

For ClickFix commands the target is DANGEROUS; for everyday commands, no flag; installers really download and run code, so a SUSPICIOUS warning is expected and DANGEROUS is an error.

## Data

- ClickFix, live pages: [MHaggis/ClickGrab](https://github.com/MHaggis/ClickGrab) (Apache-2.0) at `e1ecb5004f4a`: all 372 daily command exports and every 20th of the full nightly reports (19); 1392 commands before de-duplication.
- ClickFix, campaign write-ups: [Unit 42 timely threat intel](https://github.com/PaloAltoNetworks/Unit42-timely-threat-intel) at `ed07b1623fab`, 22 ClickFix files, 11 command lines (refanged). GPL-3.0; used to measure, not redistributed.
- Malicious commands are never committed; locally they are cached base64-encoded so they stay inert on disk.
- Everyday: [tldr-pages](https://github.com/tldr-pages/tldr) (CC BY 4.0) at `1f0a6b75b5e8`, pages for common, Linux, macOS and Windows; `{{placeholders}}` replaced by their text.
- Split by command family (URLs, hosts, numbers and strings masked), so one campaign's variants stay on one side.

## Limits

- ClickGrab finds commands with its own patterns, so commands it cannot extract are missing here too.
- tldr examples are short and tidy; real admin scripts are longer and may trip more rules.
- Commands are judged as text. The checker never runs them and cannot see what a downloaded file does.
