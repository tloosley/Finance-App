# Trading Projections

An installable phone app that projects a Tesla (TSLA) and SpaceX (SPCX) portfolio under different scenarios. It works offline. Holdings, plans and settings stay on the device: there is no account, analytics or backend.

It shows scenario output, not a forecast or financial advice. The app opens with a made-up demo portfolio.

## Install it on a phone

1. Open the site: `https://tloosley.github.io/Finance-App/`
2. **iPhone:** use Safari, tap Share, then **Add to Home Screen**. **Android:** use Chrome's menu, then **Install app**.
3. Open the app from the Home Screen. Only then import or enter your data, because on iPhone the installed app keeps separate storage from Safari.
4. Save a backup now and again from **More, Backup and import**.

## Run it locally

Needs Node 22.12 or later.

```sh
npm ci
npm run dev        # development server
npm test           # engine, data and price-script tests (fictional data)
npm run build      # type check and production build
npx playwright install chromium && npm run e2e   # phone and desktop browser tests, after a build
```

## Private data

This repository is public. `*.xlsx` and `/private/` are ignored and must stay that way.

```sh
pip install openpyxl
# put the workbook in /private/, then:
npm run setup:extract   # writes private/my-setup.json to import in the app
npm run test:private    # checks the engine against the workbook, if you have the private tests
npm run hooks           # turns on the pre-push privacy scan, once per clone
npm run privacy         # runs the scan by hand: files, history and dist/
```

The scan stops a push if any private figure appears. It reads the figures from `/private/`, so it needs `setup:extract` first. To check the live site: `node scripts/privacy-scan.mjs --url https://tloosley.github.io/Finance-App/`.

## How the calculation works

The engine is in `src/engine/`. It is pure functions with no rounding, React or storage.

- **Time.** Columns are today, then each year-end. Months to the end of year Y are `(Y − current year) × 12 + (12 − current month)`. In December the first column is next year.
- **Between anchors** prices move geometrically: `v0 × (v1 ÷ v0)^fraction`.
- **Driver scenarios** price each stock at anchor years as `revenue × net margin ÷ company shares × P/E`. After the last anchor the price grows at the scenario's rate and the share count at its dilution rate.
- **Company value scenarios** use `whole-company value ÷ today's share count`, with a flat share count.
- **Purchases.** A period buys `contributions in $ ÷ average(opening price, closing price)` shares. The exchange rate is constant unless you set a future one.
- **Merger.** SpaceX holders get share `h` of the merged company: a fixed split, or the ratio of the two market values. Merged price = combined value ÷ merged shares.
- **Paid in** is today's value plus contributions since. **Gain** is value minus paid in, so it measures change from today, not profit on cost.

**Spreadsheet mode** repeats the original workbook, fixed to late 2026. **Live mode**, the default, works from today's date. It drops anchors that have passed, keeps company share counts on their original timeline, and moves company value scenarios to their curve by a date you choose. Every other extra is off by default.

## Versions

The app shows `v.major.minor`, taken from `package.json`. Every pull request raises it (`npm version minor --no-git-tag-version`), and CI fails on a branch that changes the app without doing so. **More, Check for updates** looks for a newer version.

## Prices

`.github/workflows/app.yml` runs at 21:47 UTC on weekdays. It fetches prices with `scripts/fetch-prices.mjs`, commits `public/prices.json`, then builds and deploys. There are no API keys.

- Share prices come from Yahoo Finance, then Nasdaq. GBPUSD comes from Frankfurter (ECB rates), then Yahoo Finance.
- The script checks the company name behind the ticker. It rejects missing, zero, future-dated or implausible values, and keeps the last good price. A jump of more than 35% needs a second source to agree. One close to a whole-number stock split is held back, because the share counts in the app would no longer match: to accept it, run the workflow by hand with **Accept large price moves** ticked, then update your shares.
- To update prices now: **Actions, App, Run workflow**. In the app, any price can be typed over under **More, Prices**.

## Add a scenario

In the app: **Scenarios, New scenario**, or open one and tap **Duplicate**. It stays on your device.

To ship one with the app, add an entry to `BUILTIN_SCENARIOS` in `src/data/builtin.ts` with a new `id`, one value per anchor year in each list, and optional `notes`. `npm test` and the type check will catch a wrong shape. Never add figures you do not have the right to publish.

## Change the stored data

`src/data/schema.ts` defines the format. If you change it, raise `DATA_VERSION`, add a step to `src/data/migrate.ts` and a test. Never edit a step that has been released.
