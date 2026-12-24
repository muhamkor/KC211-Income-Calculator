# Deploying to Cloudflare Pages

This repo now includes a fully static version of the calculator in **public/**.
All calculations (FPL, SMI, AMI, program eligibility, age from DOB) run in the
browser; no Python/Flask server is needed.

## Files

- public/index.html      - the form and results page
- public/style.css       - styling
- public/calculator.js   - pure calculation logic (ported 1:1 from the Python modules)
- public/app.js          - browser wiring / data loading
- public/data/median_income/... - FPL, SMI and AMI guideline JSON files

## Deploy with Wrangler (fastest)

    npx wrangler pages deploy public --project-name kc211-income-calculator

No build command and no build output step are required; publish directory is
public.

## Deploy from Git (Cloudflare dashboard)

1. Push this repo to GitHub (or a fork).
2. Cloudflare dashboard -> Workers & Pages -> Create -> Pages -> Connect to Git.
3. Select the repository.
4. Framework preset: None.
5. Build command: (leave blank).
6. Build output directory: public.
7. Save and Deploy. Every push redeploys and pull requests get preview URLs.

## Local test

    python3 -m http.server 8000 --directory public

Open http://localhost:8000.

## Updating guideline data each year

1. Add the new JSON files under public/data/median_income/{FPL,SMI,AMI}/.
2. Update CURRENT_YEAR in public/app.js (currently 2026).

The calculation logic is in public/calculator.js; it reads the JSON files
through the fetch calls in public/app.js.
