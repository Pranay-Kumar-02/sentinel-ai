# CT watch: ownership triage evaluation

Run 2026-12-21T11:56:11+00:00 with `python -m eval.evaluate_ct_triage`. Live DNS and RDAP, so results drift.

| Set | Domains | Marked likely brand-owned | Investigate | Inactive (no DNS) |
|---|---|---|---|---|
| Phishing (Phishing.Database `d2d168aa5681`, ≤40 per brand) | 536 | 0.2% (95% CI 0.0%–1.0%) | 234 | 301 |
| Brand-owned (RDAP-verified list, allowlist off) | 95 | 91.6% (95% CI 84.3%–95.7%) | 8 | 0 |

Brand-owned recall from DNS evidence alone (excluding the RDAP registrar signal, which built the list): 41.1% (95% CI 31.7%–51.1%).

Evidence used for brand-owned domains: brand-protection registrar (RDAP) 48, same name servers 36, brand's own name servers 3.

## Phishing domains marked brand-owned

- `microsoft.design`: Registered through a brand-protection registrar (CSC Corporate Domains, Inc.)

## Brand-owned domains not recognised

`amazon-adsystem.com`, `amazon-corp.com`, `amazon-dss.com`, `amazonmusic.com`, `amazonvideo.com`, `amazonwebservices.com`, `apple-studies.com`, `ssl-images-amazon.com`

## Limits

- Phishing domains are those still listed ACTIVE at the pinned commit; many have since been taken down ("inactive") or transferred to the brand after a dispute, which then counts as brand-owned correctly.
- The brand-owned list contains only domains held by brand-protection registrars, so it measures that kind of ownership; brands that self-register defensive domains are not represented.
- RDAP lookups are capped per brand (rate limits), so some domains are decided on DNS alone.
