# Look-alike detector evaluation

Generated 2026-12-21T10:20:25+00:00 by `backend/eval/evaluate_lookalike.py`. Rerun with the same arguments to reproduce.

| Data | Pinned to | Size |
|---|---|---|
| Legitimate: [Tranco](https://tranco-list.eu/list/LGNZ4) | list `LGNZ4` | ranks 1–100,000 |
| Phishing: [Phishing.Database](https://github.com/Phishing-Database/Phishing.Database) ACTIVE domains (MIT) | commit `d2d168aa5681` | 393,352 total; 175,856 excluded (also in Tranco); 20,000 sampled, seed 7 |

## Results

| Metric | Value |
|---|---|
| False positives, Tranco ranks 1–100,000 | 0.07% (71 / 100,000; 95% CI 0.06–0.09%) |
| False positives, Tranco top 10,000 | 0.14% (14 / 10,000; 95% CI 0.08–0.23%) |
| Flagged, all sampled phishing domains | 5.57% (1,114 / 20,000; 95% CI 5.26–5.90%) |
| Flagged, phishing domains containing a tracked brand name | 93.72% (1,044 / 1,114; 95% CI 92.14–95.00%) |
| Speed | 3,222.3 domains/s (single process) |

## How to read this

- **False positives** are popular sites the detector flags. Popular is not proof of legitimate, so each is listed below for review; the true rate is at most this.
- **Flag rate on all phishing** is not recall. Most phishing uses compromised or random domains, which a look-alike detector is not designed to catch. It shows what share of real phishing this one signal covers.
- **Brand-name subset** is the detector's target: phishing domains whose text contains one of the 32 tracked brands. Misses here are the actionable errors.
- Phishing labels come from a community list and contain some errors; domains also in Tranco were excluded for that reason.

## Flagged legitimate domains (first 30)

| Rank | Domain | Brand | Technique |
|---|---|---|---|
| 315 | googleadservices.com | google | Brand name combined with other words |
| 1,992 | amazonaws.com.cn | amazon | Brand name combined with other words |
| 2,496 | googll.store | google | Character substitution/addition (typo of the brand) |
| 2,879 | googleapis.cn | google | Brand name combined with other words |
| 2,882 | apple-dns.cn | apple | Brand name embedded in domain |
| 5,581 | facebook-hardware.com | facebook | Brand name embedded in domain |
| 5,831 | thinkwithgoogle.com | google | Brand name combined with other words |
| 6,125 | letelegramme.fr | telegram | Brand name combined with other words |
| 7,460 | axis-marketplace.com | axis | Brand name embedded in domain |
| 8,388 | tawitter.com | twitter | Character substitution/addition (typo of the brand) |
| 8,585 | twister.porn | twitter | Character substitution/addition (typo of the brand) |
| 8,784 | ssstwitter.com | twitter | Brand name combined with other words |
| 8,904 | twittervideodownloader.com | twitter | Brand name combined with other words |
| 9,164 | sssinstagram.com | instagram | Brand name combined with other words |
| 10,336 | 9to5google.com | google | Brand name combined with other words |
| 10,597 | microsoftonline.us | microsoft | Brand name combined with other words |
| 10,755 | telegraf.rs | telegram | Character substitution/addition (typo of the brand) |
| 13,412 | googleoptimize.com | google | Brand name combined with other words |
| 13,968 | microsoftonline.cn | microsoft | Brand name combined with other words |
| 15,060 | amazonaws.eu | amazon | Brand name combined with other words |
| 15,840 | microsoft-int.com | microsoft | Brand name embedded in domain |
| 17,890 | whatsappbusiness.com | whatsapp | Brand name combined with other words |
| 17,924 | youtubers.me | youtube | Brand name combined with other words |
| 19,518 | rbl.ms | rbi | Look-alike characters (homoglyph or digit substitution) |
| 21,062 | paypay.ne.jp | paypal | Character substitution/addition (typo of the brand) |
| 21,321 | amazonlogistics.eu | amazon | Brand name combined with other words |
| 22,090 | x2twitter.com | twitter | Brand name combined with other words |
| 22,372 | grupostelegram.net | telegram | Brand name combined with other words |
| 25,729 | instagr.am | instagram | Character substitution/addition (typo of the brand) |
| 26,464 | amazonaws.cn | amazon | Brand name combined with other words |

## Techniques among flagged phishing domains

- Brand used as a subdomain of an unrelated domain: 632
- Brand name embedded in domain: 233
- Brand name combined with other words: 223
- Character substitution/addition: 23
- Look-alike characters: 3

## Brand-name phishing domains the detector missed (sample, defanged)

- `applehdl[.]cc`
- `axisrewardsclaim[.]com`
- `id-apples[.]com`
- `appleyyforhypesquad[.]com`
- `applegfd[.]top`
- `applescustomercare24x7helps1800[.]shreeguru[.]online`
- `applei[.]com[.]mx`
- `icicibanksecondchannel[.]com[.]cheissinc[.]com`
- `page-apizappleaccount-auth[.]info[.]iotetwar[.]org`
- `appleld-accountsecuresld[.]feedback[.]gedomen[.]com`
- `login[.]microsoft`
- `appleld-mysecureacc[.]servequake[.]com`
- `about[.]fromnewamazoninformation[.]work`
- `huberwills[.]com`
- `appleaunlock[.]com`
- `asamazonsellercentral[.]com`
- `appless-icloudd1[.]us`
- `pineapple7285218[.]brizy[.]site`
- `bewareofleaking[.]safeamazonweb[.]xyz`
- `aamazon-55[.]com`
- `checkapple[.]net`
- `02i8g[.]applesafecausit[.]com`
- `hostyoutube[.]byethost14[.]com`
- `abouttheupdate[.]upyouramazononline[.]club`
- `maps-appleid[.]com`
