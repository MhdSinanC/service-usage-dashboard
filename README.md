# Service Usage Dashboard

A lightweight operations dashboard for the supplied 30-day service usage data. It uses Node's built-in HTTP server, so no packages need to be installed.

## Run it

```sh
npm start
```

Open <http://localhost:3000>.

## How it works

1. `server.js` reads `service-usage.json` when the process starts and normalizes service names to lowercase.
2. The browser loads `index.html`, `styles.css`, and `app.js` from the same server.
3. `app.js` sends `GET /api/usage` with optional `service`, `from`, `to`, and `q` query parameters whenever a filter changes.
4. The API filters the daily records, calculates request, error-rate, and cost summaries, and groups records by date and service.
5. The browser renders the summary cards, daily request chart, and service table.

Example: `/api/usage?service=search&from=2026-10-01&to=2026-10-15` returns filtered rows, summaries, and quality notes as JSON.

## Data handling

- Service labels are lowercased for consistent filtering (`Payments-API` becomes `payments-api`).
- Exact duplicate rows are removed once at server startup. Rows that differ are retained.
- Missing p95 latency stays missing and is shown as unavailable; it is not treated as zero.
- Negative cost entries are included in recorded cost and called out as data notes because they may represent an adjustment.
- The dashboard shows the latest available p95 value within the selected range; it does not average daily p95 values.

## One thing to improve

For a production dashboard, I would add explicit validation and a documented rule for the missing service-day record and negative cost adjustment, ideally at the data ingestion point.
