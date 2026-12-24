# heritage — `family.akkerman.ai`

AVG-safe, Dutch-language, unlisted (`noindex` / `robots.txt`) static family tree website published from **`site/`** via GitHub Pages.

> **Privacy note**: Only deceased ancestors are published in `site/`. All local research notes (`vault/`), private denylist terms (`.private/`), datasets (`site-data/`), and helper scripts (`scripts/`) are excluded via `.gitignore` and never committed to this public repository.

---

## Going Live on `family.akkerman.ai`

1. In GitHub: **Settings → Pages → Build and deployment → Source: GitHub Actions**.
2. Push changes to `main` (or trigger **Actions → Deploy family.akkerman.ai to GitHub Pages → Run workflow**).
3. At your `akkerman.ai` DNS provider, add a **`CNAME`** record:
   - **Host / Name**: `family`
   - **Target / Value**: `StephanAkkerman.github.io`
4. Enable **Enforce HTTPS** in **Settings → Pages** once DNS propagates.

---

## How We Did It — Step-by-Step Dutch Genealogy Workflow (For Friends)

Want to build a source-verified Dutch family tree and publish it safely for your own family? Here is the exact workflow we used — almost entirely using **free public archives and APIs**.

### 1. Start Safely (Dutch Privacy Cutoffs & AVG)
Dutch civil records (*Burgerlijke Stand*) are released under fixed privacy windows:
- **Births:** public after **100 years**
- **Marriages:** public after **75 years**
- **Deaths:** public after **50 years**

Start by writing down your parents, grandparents, and (if known) **great-grandparents** privately. That bridges you past the privacy cutoff into public archives. Create a `.private/living_denylist.txt` containing living relatives' names, exact birthdates, and sensitive phrases, and **never** commit your research vault or denylist to a public GitHub repo.

### 2. Free Toolkit & APIs
- **Obsidian-compatible Markdown vault** (e.g., inspired by [`mattprusak/autoresearch-genealogy`](https://github.com/mattprusak/autoresearch-genealogy)) to keep one profile per ancestor, a chronological timeline, open questions, and a research log.
- **OpenArchieven JSON API v1.1** (`https://api.openarchieven.nl/1.1/`) — aggregates free CC0 records from Dutch regional archives (births, marriages, deaths, DTB church books, population registers, militia registers, notarial deeds, and Nationaal Archief military/VOC indexes). *Tip: space requests politely (at least `0.35s` apart; limit is 4 req/s).*
- **OpenArchieven MCP Server** (`https://mcp.openarchieven.nl/`) — connects AI assistants directly to the same public OpenArchieven dataset with zero setup.
- **KB Delpher SRU API** (`https://jsru.kb.nl/sru/sru`, collection `DDD_artikel`) — searches millions of historical Dutch newspaper articles, ads, obituaries, and birth/marriage notices. Each hit returns a permanent `resolver.kb.nl` link and full `:ocr` XML.

### 3. Recommended Archive Priority Order
1. **Burgerlijke Stand (1811–present)** — builds the proven parent-child spine from your great-grandparents back to ~1811. Check *all* of a couple's children's records too: occupations often change across decades!
2. **Delpher historical newspapers** — finds obituaries (bridging the post-1950 civil cutoff!), addresses, phone numbers, shop ads, jubilees, inventions, exhibitions, and notable siblings. Always scrub living children/grandchildren names from excerpts.
3. **Bevolkingsregisters (1850–1939)** — tracks every address change, boarding school, move date, and family household.
4. **Militieregisters (Nationale Militie)** — often confirms exact birthdates; original scans frequently include physical descriptions (height, eyes, hair).
5. **Pre-1811 DTB (*Doop-, Trouw- en Begraafboeken*)** — pushes lines back into the 1700s/1600s. Tip: *ondertrouwregisters* list occupations far more often than *doopboeken*.
6. **Notariële archieven & *Memories van Successie*** — estates, business deeds, and family networks across cities.
7. **Nationaal Archief (`ghn`): Militaire Stamboeken / KNIL / Marine / VOC Opvarenden** — great for military and maritime history (always verify exact birthdate and birthplace!).
8. **German & Cross-Border Church Books** — if a line crosses into Germany, **[Matricula Online](https://data.matricula-online.eu/)** hosts free digitized Catholic parish books (e.g., Diocese of Osnabrück).
9. **Regional Extras (if needed):**
   - **Online-Begraafplaatsen.nl** for 20th-century gravestones and burial dates.
   - Regional newspaper viewers not fully in Delpher (e.g., *De Krant van Toen*, *nha.courant.nu*, *schiedam.courant.nu*).
   - Regional *Beeldbanken* for historic street/shop photos of ancestors' addresses.
   - **CBG *Persoonskaarten*** (`cbg.nl`, ~€5–€7 per deceased person) — the best source for 20th-century Dutch death dates, addresses, and full careers.
   - **FamilySearch** (free login) for microfilmed Dutch *Huwelijksbijlagen* (marriage supplements).

### 4. Disambiguation Rules (Avoid False Matches!)
- Never link a record by **name alone** — require at least **two matching signals** (e.g., exact birthdate, birthplace, parents' names, spouse, or address).
- Watch out for same-surname cousins born in the same decade, especially in small towns or big cities (`Gen 5–6`) and pre-1811 patronymics (`Jan Jans`, `Wilte Jans`, etc.).
- Keep a **negative-results / disambiguation list** in your private `Research_Log.md` so you never waste time re-checking dead ends.
- Label secondary sources (WikiTree, kwartierstaten, gravestone transcriptions) explicitly until verified against a primary civil or church certificate.

### 5. Publishing Safely on GitHub Pages
- Use a **strict allowlist `.gitignore`** (`/*` then re-include only `/.gitignore`, `/README.md`, `/.github/workflows/pages.yml`, and `/site/`).
- Add `<meta name="robots" content="noindex, nofollow, noarchive">` and `site/robots.txt` (`Disallow: /`) to keep the site unlisted from search engines.
- Run an automated **privacy audit gate** inside your build script that scans every generated file in `site/` against `.private/living_denylist.txt` and fails the build on any match.
- Build zero-dependency static HTML/CSS/SVG/JS (no external fonts, CDNs, or analytics) so family visitors are never tracked.

---

## Local Workflow (Private)

```powershell
# Rebuild site/ and run the mandatory AVG privacy denylist check
python scripts/build_site.py

# Preview locally
python -m http.server 8000 --directory site
```
