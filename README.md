# heritage — `family.akkerman.ai`

AVG-safe, Dutch-language, unlisted (`noindex` / `robots.txt`) static family tree website published from **`site/`** via GitHub Pages.

> **Privacy note**: Only deceased ancestors are published in `site/`. All local research notes (`vault/`), private denylist terms (`.private/`), datasets (`site-data/`), and helper scripts (`scripts/`) are excluded via `.gitignore` and never committed to this public repository.

## Going Live on `family.akkerman.ai`

1. Commit and push the tracked files (`site/`, `.github/workflows/pages.yml`, `.gitignore`, `README.md`) to `main`.
2. In GitHub: **Settings → Pages → Source: GitHub Actions**.
3. At your `akkerman.ai` DNS provider, add a **`CNAME`** record:
   - **Host / Name**: `family`
   - **Target / Value**: `StephanAkkerman.github.io`
4. Enable **Enforce HTTPS** in **Settings → Pages** once DNS propagates.

## Local Workflow (Private)

```powershell
# Rebuild site/ and run the mandatory AVG privacy denylist check
python scripts/build_site.py

# Preview locally
python -m http.server 8000 --directory site
```
