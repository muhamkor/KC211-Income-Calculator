# KC211 Income Calculator — JavaScript explained

This document describes the static JavaScript version of the calculator: how
the files fit together, what each function does, how the calculations work,
and how the browser page behaves.

## Files and how they fit together

There are two JS files and one HTML page:

- **`public/calculator.js`** — pure calculation logic, with no page/DOM
  knowledge. Ported 1:1 from the Python Flask code. It works in the browser
  (exposed as `window.KC211Calculator`) and in Node (via `module.exports`) —
  the UMD wrapper at the top is what lets the same code run in comparison
  tests.
- **`public/app.js`** — browser wiring: reads the form, calls
  `calculator.js`, fetches the JSON guideline files, and writes results back
  into the page.
- **`public/index.html`** — the form and result containers. Form submission
  is intercepted by JS, so the page never posts to a server.

## calculator.js — data and helpers

`DATA` holds the three loaded JSON structures (FPL, SMI, AMI), and `YEARS`
holds their years. `loadData(data)` stores them; `getYears()` is what app.js
uses to print the "last updated" tooltip and footer. The calculations assume
`loadData` has been called first.

Small helpers:

- `toNumber(value)` strips commas and whitespace and returns a finite number
  or `NaN`. `parseMoney` wraps it and returns `null` when invalid.
- `excelCeil(num)` returns `50 * ceil(num / 50)` — emulates Excel's CEILING to
  a 50 multiple. It is used only in the AMI calculation, to match the original
  Excel sheet's caps exactly.
- `pyRound(x)` rounds half to even, like Python's built-in `round()`. This
  matters because the Python version rounds the final AMI percentage with
  `round(adjusted_ami)`, and JS's `Math.round` differs on exact .5 values.

## The three income measures

### calculateFpl(annualIncome, householdSize)

Reads the 2026 FPL table for the contiguous 48 states. It takes the "each
additional member" rate (5680) and the 1-person figure (15960). Base =
15960 − 5680 = 10280. Then:

```
FPL% = ceil(annualIncome / (householdSize × 5680 + 10280) × 100) / 100
```

So it divides annual income by the poverty line for that household size,
rounds up to a whole percent, and returns a decimal (e.g. 1.82 = 182%).

### calculateSmi(annualIncome, householdSize)

Loads the WA State Median Income monthly chart. For sizes 1–6 it takes the
monthly figure directly and multiplies by 12. For 7+ it uses the 6-person
figure plus $352 for each extra person, also ×12. Then:

```
SMI% = ceil(annualIncome / smiLimit × 100) / 100
```

### calculateAmi(annualIncome, householdSize)

The big one — it reproduces the Excel formula:

- `base4` = HUD median family income ($164,400)
- `base80` = the 80% income limit for a family of 4 ($116,650)
- `base0` = 2 × the extremely-low limit for 4 ($98,600) — a theoretical
  "household of zero"
- increments and caps are derived from the low-income limits table
- it computes an **initial AMI percentage** using the household-size formula
  (under 5 vs 5+ branches)
- an **80% cap** (`ami80Cap`, rounded up to a $50 step)
- a **"massaged" 100% base** used to derive the 30% and 50% caps
- if the initial percentage lands between 71% and 81%, a **second adjusted
  calculation** is applied, again split by household size
- then three override checks: if income is above the 30% cap but the computed
  AMI is below 31, it clamps to 31; same idea at 50→51 and 80→81
- finally it rounds (Python-style) and returns a decimal

That cascade of caps and adjustment bands is why the port needed exact
transcription — it mirrors the Excel logic rather than a simple formula.

`calculatePercentages(client)` just calls all three and stores them on the
client object as `client.fpl`, `client.smi`, `client.ami`.

## Program eligibility

`checkEligibility(client)` returns an array of program name strings, in the
same order as the Flask app:

1. **Housing Stability Project** — only checked when a monthly rent was
   entered; requires AMI ≤ 50% and `(annualIncome / 12) / monthlyRent >= 1.5`.
2. **Apple Health** — FPL ≤ 138%
3. **Washington Basic Food Program** — FPL ≤ 200%
4. **LIHEAP** — FPL ≤ 150%
5. **PSE HELP - PSE Customers Only** — AMI ≤ 80%
6. **Emergency Low Income Assistance (ELIA) - SCL Customers Only** — SMI ≤ 70%

Each check is its own small function (`hspEligibility`,
`appleHealthEligibility`, etc.) so they can be changed independently.

## Age and household building

`calculateAge(dobString)` parses a `YYYY-MM-DD` date. It validates the date
actually exists (rejects Feb 30), computes years since then, and subtracts one
if the birthday hasn't happened yet this year. This fixes an old Python bug
where `0 < age > 120` meant no normal age ever came back.

`buildHousehold(input)` is the single entry point app.js calls. It:

- parses the income amount and multiplies by 12 if the type is Monthly
- validates household size is an integer 1–99
- creates a client object `{ annualIncome, householdSize, hasChildren,
  monthlyRent, age }`
- parses monthly rent if entered (allows blank, rejects invalid/negative)
- computes age if a DOB was supplied
- calls `calculatePercentages` and `checkEligibility`
- throws an `Error` with a user-friendly message for bad input

Note: `hasChildren` is stored but no eligibility rule currently uses it —
same as the Python version.

## app.js — page behaviour

On load, `loadYearData(CURRENT_YEAR)` runs. `CURRENT_YEAR` is 2026, set at
the top. It fetches three files in parallel with `Promise.all`:

- `data/median_income/FPL/poverty_guidelines_2026.json`
- `data/median_income/SMI/wa_smi_chart_2026.json`
- `data/median_income/AMI/seattle_bellevue_hud_ami_2026.json`

then calls `Calc.loadData(...)`, fills the "?" tooltip years and the footer
line. If fetch fails (e.g. the HTML is opened via `file://`), it shows an
error telling you to serve the folder over HTTP.

### Input handlers

- income and rent fields run through `formatMoneyInput`, which strips
  non-numeric characters, caps at 999,999,999, adds commas to the whole part,
  and keeps decimals.
- the DOB field has `input`/`change` listeners that call
  `Calc.calculateAge` and print the age (or "Invalid DOB") beside the field.

### Form submit

- `event.preventDefault()` stops a real navigation.
- `clearError()` hides any previous error.
- it checks income and household size are non-empty, then calls
  `Calc.buildHousehold(input)`.
- on success, `showResults(client)` writes percentages rounded to whole
  percent (e.g. 1.82 → "182%") into the FPL/SMI/AMI boxes, builds one green
  `.program` div per program (or a "No programs matched" line), and adds the
  `show` class to reveal the results card.
- on error, the result card is hidden and the message goes into the red
  `.error` box.

The Reset button restores the form defaults, clears the error/results/age.

## Why this can be hosted on Cloudflare Pages

Everything is file-based: no Flask, no server execution, no environment
variables. The entire calculation happens in the visitor's browser, and the
guideline data is three static JSON files fetched relatively. That means the
site can be served from Cloudflare Pages or Workers static assets, and the
client's income/DOB/rent never leaves the browser — a privacy plus for 2-1-1
work.

The only moving part each year is updating `CURRENT_YEAR` in
`public/app.js` and adding the new JSON files.
