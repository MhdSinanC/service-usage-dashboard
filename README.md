# Service Usage Dashboard

A lightweight operations dashboard for the supplied 30-day service usage data. The page reads the JSON file directly, so the dashboard can run on static hosting such as GitHub Pages. A small Node.js API is also included for local development and API use.

## Run locally

```sh
npm start
```

Open <http://localhost:3000>.

## How it works

- `app.js` loads `service-usage.json` in the browser, cleans and filters the records, calculates summary metrics, and renders the chart and service table.
- `server.js` serves the page and also exposes `GET /api/usage` for JSON API use. GitHub Pages does not run this Node.js server; the hosted page reads the JSON file directly.
- The filters include service, date range, and text search across service and region.

Example API request when running locally: `/api/usage?service=search&from=2026-10-01&to=2026-10-15`.

## Data handling

- Service labels are lowercased for consistent filtering (`Payments-API` becomes `payments-api`).
- Exact duplicate rows are removed; rows that differ are retained.
- Missing p95 latency stays missing and is shown as unavailable, not as zero.
- Negative cost entries are included in recorded cost and called out as data notes because they may represent an adjustment.
- The dashboard shows the latest available p95 value within the selected range; it does not average daily p95 values.

## One thing to improve

For a production dashboard, I would add explicit validation and a documented rule for the missing service-day record and negative cost adjustment at data ingestion.
