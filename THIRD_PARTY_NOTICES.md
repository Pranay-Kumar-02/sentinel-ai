# Third-party notices

The code in this repository is under the [MIT licence](LICENSE). It uses the
work of others, which keeps its own licence. Read on the projects' own pages on
25 December 2026. This list is not legal advice.

## Please read this one: PyMuPDF

The server reads PDF files with [PyMuPDF](https://github.com/pymupdf/PyMuPDF),
which is under the **GNU AGPL 3.0** or a commercial licence from Artifex. Whoever
runs this server for others must offer them the source code of what they run. The
public website does that by linking to this repository. If you change the server
and keep your changes private, replace PyMuPDF or buy a licence.

## Website

The full licence texts of every package in the website are written to
`/licenses.md` by each build.

| Package | Licence |
|---|---|
| React, React DOM, Three.js, Lenis | MIT |
| Lucide icons | ISC |
| GSAP, @gsap/react | [GSAP standard licence](https://gsap.com/standard-license), free of charge |
| Archivo, B612, B612 Mono (Fontsource) | SIL Open Font License 1.1 |

## Server

| Package | Licence |
|---|---|
| PyMuPDF | AGPL 3.0, or commercial |
| FastAPI, Pydantic, h11, anyio, urllib3, PyYAML, python-docx, filelock, charset-normalizer, annotated-types, annotated-doc, typing-inspection, pyzbar | MIT |
| Starlette, Uvicorn, HTTPX, httpcore, Click, idna, lxml, tldextract, python-dotenv, NumPy, dkimpy | BSD or similar |
| Requests, requests-file, pytesseract, python-multipart, packaging, OpenCV | Apache 2.0 |
| typing_extensions | PSF 2.0 |
| Pillow | MIT-CMU |
| dnspython | ISC |
| certifi | MPL 2.0 |
| Tesseract OCR (installed in the container) | Apache 2.0 |
| ZBar (installed in the container) | LGPL 2.1 |

## Pictures and data

| Work | Rights |
|---|---|
| Light and materials of the 3D scenes | [Poly Haven](https://polyhaven.com), CC0 |
| Earth, clouds and city lights | NASA, not copyrighted. NASA does not endorse Sentinel |
| Heights of the land | Terrain Tiles on AWS; credits in [`frontend/src/assets/earth/README.md`](frontend/src/assets/earth/README.md) |
| Coasts and borders | Natural Earth, public domain |
| Stars | Yale Bright Star Catalogue, by way of [YaleBrightStarCatalog](https://github.com/brettonw/YaleBrightStarCatalog), MIT |
| Attack methods in `backend/core/data/attack_techniques.json` | MITRE ATT&CK. © 2026 The MITRE Corporation. This work is reproduced and distributed with the permission of The MITRE Corporation |
| Objects on the pages, Sentinel mark and app icons | Made for this project, MIT |
| Code of conduct | [Contributor Covenant 2.1](https://www.contributor-covenant.org), CC BY 4.0 |
| Test sets under `backend/eval` | See the documents in `docs/eval`. They are downloaded when needed and not part of this repository |

## Services

The services Sentinel asks, and their terms, are listed on the page **Privacy and
terms** of the website. VirusTotal's public API and Google Safe Browsing allow
**non-commercial use only**. Do not run a paid or advertising-funded copy with
those keys.
