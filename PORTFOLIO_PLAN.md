# Portfolio plan

Phase 1 (audit, fix and map), Phase 2 (space visuals, navigation, portrait, lightbox, gallery) and Phase 3 (projects) finished 2026-12-22.

## Stack

One static `index.html` with inline CSS and JS. No `package.json`, framework or build step.
Local server: `python3 -m http.server 8765 --bind 127.0.0.1`

## Asset-to-section mapping (confirmed)

| File | Section |
|---|---|
| `jaydev-portrait.jpg` | Hero Portrait |
| `nyaylink-field-research.jpg` | NyayLink, Exhibit A |
| `nyaylink-advocate-chamber.jpg` | NyayLink, Exhibit B |
| `nyaylink-team-call.jpg` | NyayLink, Exhibit C |
| `construct-2-result.jpg` | CONSTRUCT 2.0 hackathon; NyayLink, Exhibit D |
| *none yet* | Personal Media |
| *none yet* | Hack Day Sonipat |

There are no video files. `portrait.html` is a standalone WebGL portrait that uses `jaydev-portrait.jpg`; nothing links to it yet.

## Hosted URLs and iframe headers

Checked 2026-12-22. Each site was also loaded in a real iframe.

| Project | URL | `X-Frame-Options` | `Content-Security-Policy` | Iframe | Note |
|---|---|---|---|---|---|
| FasalNiti | https://fasalniti-seva.web.app | none | none | Allowed | Titled "FasalSathi × FasalNiti", the SEVA FIRST 2026 entry |
| DocsDrive | https://www.docsdrive.tech/ | none | none | Allowed | Opens on a "Start" screen |
| AIRIS newsletter | https://airis-chronicle.vercel.app | none | none | Allowed | Only the login screen is public |
| SelfCheckGPT reproduction | none | – | – | – | Link to GitHub |
| NyayLink | https://www.nyay.link/ | none | none | Allowed | Recheck its live status before embedding |

GitHub pages cannot be embedded (`X-Frame-Options: deny`).

## Repos

| Repo | Stack |
|---|---|
| [FasalNiti](https://github.com/jaydevLamror11/FasalNiti) | Next.js 16, TypeScript, Supabase, Sarvam AI |
| [docs-drive](https://github.com/jaydevLamror11/docs-drive) | Python, FastAPI, Ollama, Next.js |
| [SelfCheckGPT reproduction](https://github.com/jaydevLamror11/Airis-Research-Paper-Reproduction--SelfCheckGpt) | Python, requests, Qwen3 models |
| [newletter_service](https://github.com/jaydevLamror11/newletter_service) | Next.js, Express, Prisma, Tiptap |

## Phase 1 decisions

- Fixed: the NyayLink card never appearing on short screens, the DocsDrive card clipped at 320px, a stale nav highlight at the top of the page, and a 404 for `arthakram-logo.png` (reference removed).
- Jaydev's NyayLink role is **CFO**. It is shown in the About text and under Roles.
- No new dependencies. Playwright and Puppeteer are not installed, and we are not adding them.
- Previews: see Phase 3.

## Phase 2 building blocks

- `space.js`: WebGL backdrop, no dependencies. Pauses on the `lightbox` event and in hidden tabs.
- `lightbox.js`: `MediaLightbox.open(items, index)` for images and videos. Phase 4 reuses it.
- `gallery.js`: list personal media in `PERSONAL_MEDIA`. The section stays hidden while the list is empty.
- Section order: Home, About (with the gallery), Projects, NyayLink & Hackathons, Contact.

## Phase 3 decisions

- Four project cards: FasalNiti, Docs-Drive, Reproducing SelfCheckGPT, Newton School of Technology AI Newsletter Service.
- Screenshots of the live sites are in `previews/`, **not** `public/previews/`. Vercel serves a `public/` folder as the whole site when one exists, which would take `index.html` offline.
- FasalNiti links to and embeds https://fasalniti-seva.web.app. Never deploy to it from this project.
- Live sites load in an iframe only after "Launch Live Interactive UI", one at a time.
- AGMARKNET prices are described as "updated daily": the FasalNiti README says they are not live.
- SelfCheckGPT and the newsletter use summary UIs built in HTML, labelled as not being screenshots.

## Open before Phase 4

- [ ] SelfCheckGPT: the logs are only in the upstream repo (`heywinterbell`), which has 6 JSONLs with 893 calls. The site says 7 JSONLs and 899 calls.
- [ ] SelfCheckGPT: confirm the spelling of "Ananyanandinii Kaul Tiwarin"
- [ ] Docs-Drive: the hosted terminal's `demo` command reports 0 findings for scenarios 01, 02 and 03, where drift is expected
- [ ] Newsletter: the repo does not mention the campuses or the 3,000+ figure
- [ ] Photos or videos for Personal Media and Hack Day Sonipat
