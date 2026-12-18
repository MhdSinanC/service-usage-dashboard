# Service Usage Dashboard

A lightweight operations dashboard and JSON API for the supplied 30-day service usage data. It uses Node.js built-ins and needs no external packages.

## Run locally

```sh
npm start
```

Open <http://localhost:3000>. The API is available at <http://localhost:3000/api/usage>.

## How it works

1. `server.js` reads `service-usage.json` when the process starts, normalizes service names, and removes exact duplicate rows.
2. The browser loads the page and requests `GET /api/usage` from the same server.
3. Filter changes send `service`, `from`, `to`, and `q` query parameters. The API filters the daily records, calculates summaries, and groups them by day and service.
4. The page renders the returned metrics, traffic chart, service table, and data-quality notes.

Example request: `/api/usage?service=search&from=2026-10-01&to=2026-10-15`.

## Deploy on Render

Create a **Web Service** connected to this GitHub repository. Use:

- Runtime: **Node**
- Build command: `npm install`
- Start command: `npm start`

The server reads Render's `PORT` environment variable and binds to `0.0.0.0` for public web traffic.

## Data handling

- Service labels are lowercased for consistent filtering (`Payments-API` becomes `payments-api`).
- Exact duplicate rows are removed. Rows that differ are retained.
- Missing p95 latency stays missing and is shown as unavailable, not as zero.
- Negative cost entries are included in the cost total and shown with their date, service, and amount in the dashboard's data notes.
- The dashboard shows the latest available p95 value within the selected range; it does not average daily p95 values.

## One thing to improve

For a production dashboard, I would add explicit validation and a documented rule for the missing service-day record and negative cost adjustment at data ingestion.
