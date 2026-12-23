# Sentinel: external design research

22 December 2026. Input to [SENTINEL_VISUAL_DIRECTION.md](SENTINEL_VISUAL_DIRECTION.md). Replaces the research behind the rejected redesign.

## Conclusions

1. **The strongest security screens let one data picture carry the page.** Cortex XSIAM and CrowdStrike do this. The weaker ones are rows of number cards and donuts.
2. **Dribbble's security category is full of clichés.** Purple or teal glow on black, padlocks, robots, tilted laptops, a glowing planet edge. The best work there uses one signal colour and a real point of view.
3. **Almost nobody shows where a finding came from.** Products list findings beside the evidence, not joined to it. That is Sentinel's opening, because its findings already carry the matching text.
4. **Globes are usually wallpaper.** Published research says analysts often see threat maps as eye candy. A globe is only worth having if it carries counts and answers a click.

## How this was done

| Source | What was actually looked at |
|---|---|
| Security products | Public documentation, product pages and vendor screenshots. **No product console was logged into.** |
| Product design | Public sites, changelogs and design articles |
| Dribbble | [cyber-security-website](https://dribbble.com/tags/cyber-security-website): 99 of its 122 designs. [cyber-security-dashboard](https://dribbble.com/tags/cyber-security-dashboard): 33. [soc-dashboard](https://dribbble.com/tags/soc-dashboard): 24. [threat-intelligence](https://dribbble.com/tags/threat-intelligence): 30 of 50. [network-security](https://dribbble.com/tags/network-security): 30 of 74 |

### Limits

- **Individual Dribbble pages could not be opened.** After the listing pages, Dribbble asked for a human check, which was not bypassed. The designs below were studied as enlarged listing images, so extra slides, videos, descriptions and small text were not seen.
- Splunk's threat topology page was read, but had no image. The CrowdStrike UX article showed only illustrations.
- Reference images belong to their owners and are linked, not copied into this repository.

## Security products

| Product | What is exceptional | What Sentinel should take | What to leave |
|---|---|---|---|
| [Cortex XSIAM Command Center](https://cortex-docs.paloaltonetworks.com/cortex-xsiam/detect-investigate-and-respond-to-threats/monitor-dashboards-and-reports/dashboard-reference/command-center-reference/xsiam-command-center) | One full-width flow from sources to resolved cases, with four quiet figures under it | One picture carries the page | The ring and particle funnel; teal on navy |
| [CrowdStrike Falcon](https://www.crowdstrike.com/en-us/platform/next-gen-siem/) | Neutral charcoal, a single hero figure, triage drawn as a flow | Neutral base, so colour means something | Sparkline in every tile |
| [SentinelOne Singularity](https://www.sentinelone.com/blog/unify-the-analyst-experience-with-singularity-operations-center/) | Queue, side drawer and graph stay on one screen | Keep context while opening detail | The four-card and donut overview |
| [Microsoft Defender XDR](https://learn.microsoft.com/en-us/defender-xdr/investigate-incidents) (page marked legacy) | Alert timeline, incident graph and a panel that explains the selection | Severity as shape plus word | Three dense columns |
| [Elastic event analyzer](https://www.elastic.co/docs/solutions/security/investigate/visual-event-analyzer) | Elapsed time is written on the line joining two processes | Time on the connector, used in the email route | Its generic [detection dashboard](https://www.elastic.co/docs/solutions/security/dashboards/detection-response-dashboard) |
| [Wiz security graph](https://www.wiz.io/lp/wiz-security-graph) | An attack path as one annotated line | One line that tells the story | Marketing funnel figures |
| [Datadog Cloud SIEM](https://docs.datadoghq.com/security/cloud_siem/) | Severity tiles with a small histogram; map paired with a table | Map and table show the same rows | Donut-heavy summary |
| [Splunk ES threat topology](https://help.splunk.com/en/splunk-enterprise-security-8/administer/8.3/risk-based-alerting/review-findings-using-the-threat-topology-visualization-in-splunk-enterprise-security) (read only) | Links an entity to related risk | Relationships as a view of their own | Not judged: no image available |

## Product and spatial references

| Reference | Lesson |
|---|---|
| [Linear's refresh](https://linear.app/now/behind-the-latest-design-refresh) | Navigation recedes, borders soften, a theme is built from a few variables |
| [Vercel navigation](https://vercel.com/changelog/new-dashboard-navigation-available) | A bottom bar on phones |
| [Raycast](https://www.raycast.com) | One art-directed light source beats many small glows |
| [Stripe's globe](https://stripe.com/blog/globe) | Evenly spaced dots from a sunflower pattern, with a performance limit set first |
| [NASA Open MCT](https://nasa.github.io/openmct/about-open-mct) | Dense dark plots, activities lined up on a shared clock |
| [B612 typeface](https://fontsource.org/fonts/b612/about) | Open-source type drawn for Airbus cockpit screens |
| [FAA rule 25.1322](https://www.law.cornell.edu/cfr/text/14/25.1322) | Red means warning, amber means caution, and both are kept scarce elsewhere |
| [VizSec evaluation research](https://www.ll.mit.edu/sites/default/files/publication/doc/2018-04/2014-Staheli-Cyber-Visualization-Evaluation-VizSec.pdf) and [design methods](https://sci.utah.edu/~vdl/papers/2015_vizsec_design-methods.pdf) | Security visuals are rarely tested with analysts |

## Dribbble catalogue, ranked by use to Sentinel

| # | Design and creator | What makes it strong | What Sentinel adapts | What does not suit |
|---|---|---|---|---|
| 1 | [Security App: Live Activity UI, Bastion](https://dribbble.com/shots/27700918-Security-App-Live-Activity-UI-Bastion), Luke Pyrzynski | One event with its facts, history, suggested action and path in one view | Scanner: evidence, reasons and next step together | Very small type; orange everywhere |
| 2 | [Cybersecurity Dashboard, CyFocus](https://dribbble.com/shots/26652336-Cybersecurity-Dashboard-CyFocus), Phenomenon Studio | Graphite plus one signal colour, so heat stands out at once | Red and amber only for alarms | Four gauge tiles across the top |
| 3 | [Cyber Security Investigation, AI Analytics](https://dribbble.com/shots/27618149-Cyber-Security-Investigation-AI-Analytics-Dashboard), Md Mostafizur* | The investigation reads left to right as a flow | OSINT: domain, address, host as a chain | Monochrome hides severity |
| 4 | [Data security website, Ziga](https://dribbble.com/shots/24858054-data-security-website-Ziga), Fantik Studio | A halftone map and confident type; memorable without glow | Dot-built land as the map style | Tilted mockup; decorative data |
| 5 | [Alert Details UI](https://dribbble.com/shots/27600909), Yeasin Islam | Plain summary first, file properties under it, list still visible | Forensics: verdict sentence, then file facts | Close to an existing vendor's look |
| 6 | [Cybersecurity Analytics Dashboard](https://dribbble.com/shots/27632830-Cybersecurity-Analytics-Dashboard), Juice Lab | Network topology is the main picture, with the bad branch in red | A path as the page's main object | Teal haze; health gauge |
| 7 | [Quantra website](https://dribbble.com/shots/27364876-Quantra-Cyber-Security-Website), Emon | Terrain made only of dots; wide, sure headline | Depth from data points, not photographs | All-red page would exhaust the alarm colour |
| 8 | [Cyber Defense Dashboard](https://dribbble.com/shots/27622883-Cyber-Defense-Dashboard-Design), Juice Lab | The globe gives instant scale and focus | Command Center globe | Network lines that mean nothing; nine competing tiles |
| 9 | [FYNSEC website](https://dribbble.com/shots/24071825-FYNSEC-Web-Design-for-Cyber-Security-Website), Phenomenon Studio | One bright object on a calm field | The lit evidence sheet | Its 3D object is decoration |
| 10 | [Cyvance platform website](https://dribbble.com/shots/27104174-Cyvance-Cybersecurity-Platform-Website-UI-UX-Design), creator name not read | A strong horizon that also works on a phone | The horizon, turned into the verdict scale | Aurora glow used as backdrop |
| 11 | [Social Engineering website](https://dribbble.com/shots/27336278-Social-Engineering-Website-Design), Fintora | Atmosphere and a headline that names a real harm | Headlines that state the consequence | Portrait imagery inside a tool |
| 12 | [Monitoring: Intelligence and Alerts UI](https://dribbble.com/shots/27206565-Cybersecurity-Monitoring-Dashboard-Intelligence-Alerts-UI), Luke Dalton | Austere, dense and calm; reads as a professional instrument | Quiet tables and rules instead of boxes | Type far too small and faint |
| 13 | [Cybersecurity Website Design](https://dribbble.com/shots/26845763-Cybersecurity-Website-Design), VALMAX | A fingerprint built from fine lines, tied to the subject | Drawing the evidence itself | Mono capitals and neon green |
| 14 | [3D video for a security ecosystem](https://dribbble.com/shots/26973886-3d-video-for-a-Cyber-Security-Ecosystem), Zajno | Light comes from inside the object, giving real depth | One light source with a reason | Heavy 3D in a daily tool |

\* Name comes from a search listing of the designer's profile. The others were read on Dribbble's listing pages.

**Why this order.** 1 to 6 change how a workflow reads. 7 to 10 shape the look. 11 to 14 offer one useful idea each.

## Patterns

**Use:** one data picture per page; neutral base with scarce alarm colours; evidence and reason on one screen; a sentence before a number; map and table as the same rows.

**Avoid:** purple or teal glow; planet edge as decoration; padlocks, shields, robots; donut rows; gauge scores without reasons; moving lines between countries; tiny grey type.

**Open to Sentinel:** joining each finding to its exact source; showing which checks did *not* run; drawing time to scale in email and domain records.
