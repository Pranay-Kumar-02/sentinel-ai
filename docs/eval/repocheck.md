# Repo Check on infected and clean public repositories

Measured in December 2026 with `python -m eval.repocheck_eval`. Only settings files and path lists were read. The scripts of infected repositories were never downloaded. Their names are not published here, because the owners are victims.

| Set | Repositories | Infected, flagged | Clean, "do not open" | Clean, "look first" |
|---|---|---|---|---|
| Held-out, **first pass** | 57 | 27 of 27 | **7 of 30** | 1 of 30 |
| Third set, untouched, **first pass** after the rules changed | 129 | none in it | **1 of 129** | 0 |

The rules were changed after each first pass, so the numbers below are not independent any more:

| Set | Infected, flagged | Clean, "do not open" | Clean, "look first" |
|---|---|---|---|
| Search hits for worm marks (development) | 10 of 10 | 0 of 48 | 0 |
| Popular repositories | – | 0 of 144 | 0 |
| Repositories with agent or editor settings | – | 0 of 170 | 0 |
| Held-out | 27 of 27 | 0 of 30 | 4 |
| Third set | – | 0 of 129 | 1 |

- The 27 infected held-out repositories belong to only 7 owners, 20 of them to one. They are variants of a few worms, so 27 of 27 says little about new attacks.
- "Clean" means that no sign of infection was seen in the settings. Nobody reviewed the whole code.
- The one false alarm in the third set was a 674 KB hook, presumed honest and not read. Large hooks in the tool's own `hooks/` folder are now "look first".
- Four more repositories of the third set could not be read and are not counted.
- On 2026-12-25 the rules learned capital letters, detours in paths and `cd` before a script. All five sets gave the same results as before.
- The comparison with OSV malware records is not part of these numbers.
- The slowest check took under 150 ms without the package lookup. The lookup of 3,896 packages (next.js, one lock file) took 3.1 s.
