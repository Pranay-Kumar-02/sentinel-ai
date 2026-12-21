# Look-alike detector evaluation

Generated 2026-12-21T10:20:25+00:00 by `backend/eval/evaluate_lookalike.py`. Rerun with the same arguments to reproduce.

| Data | Pinned to | Size |
|---|---|---|
| Legitimate: [Tranco](https://tranco-list.eu/list/LGNZ4) | list `LGNZ4` | ranks 100,001–200,000 |
| Phishing: [Phishing.Database](https://github.com/Phishing-Database/Phishing.Database) ACTIVE domains (MIT) | commit `d2d168aa5681` | 393,352 total; 183,372 excluded (also in Tranco); 20,000 sampled, seed 1234 |

## Results

| Metric | Value |
|---|---|
| False positives, Tranco ranks 100,001–200,000 | 0.09% (92 / 100,000; 95% CI 0.08–0.11%) |
| Flagged, all sampled phishing domains | 5.50% (1,100 / 20,000; 95% CI 5.19–5.82%) |
| Flagged, phishing domains containing a tracked brand name | 93.70% (1,041 / 1,111; 95% CI 92.11–94.98%) |
| Speed | 3,212.6 domains/s (single process) |

## How to read this

- **False positives** are popular sites the detector flags. Popular is not proof of legitimate, so each is listed below for review; the true rate is at most this.
- **Flag rate on all phishing** is not recall. Most phishing uses compromised or random domains, which a look-alike detector is not designed to catch. It shows what share of real phishing this one signal covers.
- **Brand-name subset** is the detector's target: phishing domains whose text contains one of the 32 tracked brands. Misses here are the actionable errors.
- Phishing labels come from a community list and contain some errors; domains also in Tranco were excluded for that reason.

## Flagged legitimate domains (first 30)

| Rank | Domain | Brand | Technique |
|---|---|---|---|
| 101,100 | twitterviewer.net | twitter | Brand name combined with other words |
| 101,158 | googletogoogle.com | google | Brand name combined with other words |
| 101,433 | mlcrosoft.vip | microsoft | Look-alike characters (homoglyph or digit substitution) |
| 101,616 | amazonaws-us-gov.com | amazon | Brand name combined with other words |
| 102,542 | amazonpmi.com | amazon | Brand name combined with other words |
| 103,328 | amazone-s3.com | amazon | Brand name combined with other words |
| 103,701 | amazonvision.com | amazon | Brand name combined with other words |
| 105,361 | intagram.com | instagram | Character substitution/addition (typo of the brand) |
| 105,412 | facebookmail.com | facebook | Brand name combined with other words |
| 106,498 | killedbygoogle.com | google | Brand name combined with other words |
| 110,356 | youtubetoolkit.com | youtube | Brand name combined with other words |
| 110,640 | googleartproject.com | google | Brand name combined with other words |
| 110,819 | googleadservices-cn.com | google | Brand name combined with other words |
| 111,063 | googlefiber.net | google | Brand name combined with other words |
| 112,045 | vxtwitter.com | twitter | Brand name combined with other words |
| 112,501 | googlewatchblog.de | google | Brand name combined with other words |
| 114,590 | withyoutube.com | youtube | Brand name combined with other words |
| 115,029 | googlecloudpresscorner.com | google | Brand name combined with other words |
| 115,464 | inkedin.com | linkedin | Character substitution/addition (typo of the brand) |
| 117,611 | aboutamazon.de | amazon | Brand name combined with other words |
| 120,446 | facebok.com | facebook | Character substitution/addition (typo of the brand) |
| 121,482 | googleghs.com | google | Brand name combined with other words |
| 122,034 | amaron.com | amazon | Character substitution/addition (typo of the brand) |
| 122,289 | goog1e3111.com | google | Brand name combined with other words |
| 124,254 | aboutamazon.co.uk | amazon | Brand name combined with other words |
| 125,148 | googiehost.com | google | Brand name combined with other words |
| 127,584 | googlebook.google | google | Brand name combined with other words |
| 128,040 | amazonmgmstudios.com | amazon | Brand name combined with other words |
| 129,937 | telegram-store.com | telegram | Brand name embedded in domain |
| 130,065 | twitterapi.io | twitter | Brand name combined with other words |

## Techniques among flagged phishing domains

- Brand used as a subdomain of an unrelated domain: 632
- Brand name embedded in domain: 248
- Brand name combined with other words: 191
- Character substitution/addition: 27
- Look-alike characters: 2

## Brand-name phishing domains the detector missed (sample, defanged)

- `information[.]needamazonprovide[.]buzz`
- `join-grup-mabar-para-youtuber[.]gq`
- `apples[.]tskle[.]co`
- `bounce[.]increaseamazoncardyour[.]buzz`
- `51apples[.]com`
- `appletwq[.]top`
- `applesstors-ykbl3pzpnxtqgybm[.]builder-preview[.]com`
- `applepoem[.]com`
- `againforcreating[.]youamazoncardchange[.]cyou`
- `flordelamazonas[.]com`
- `fitness[.]applekandy[.]com`
- `hotelpraxis[.]com`
- `appletest[.]com-ic[.]info`
- `madeatthe[.]useramazonexperience[.]top`
- `axisbankioclbenefits[.]com`
- `au-paypalverify[.]com`
- `jimmukjujlkkjlgmail[.]info`
- `appleefg[.]com`
- `icicibankb[.]top`
- `appleld-accountsecuresld[.]feedbackldo1jniqqe[.]com`
- `chikakugrub[.]indo-youtube62[.]tk`
- `icloud-appleoficial[.]com`
- `joingrupytuberff[.]kent28[.]net`
- `about[.]effortsamazoncardto[.]top`
- `abouttheinformation[.]atnewamazoncard[.]icu`
