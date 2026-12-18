# Service Usage Dashboard

A React dashboard backed by a small Express JSON API for the supplied 30-day service usage data. The JSON file is the data source; no database is needed.

## Run locally

```sh
npm install
npm run dev
```

Open <http://localhost:5173>. The Vite development server proxies API requests to Express on port 3000.

For a production-style local run, `npm start` builds the React app and starts Express at <http://localhost:3000>.

## API

`GET /api/usage` accepts optional `service`, `from`, `to`, and `q` query parameters.

Example: `/api/usage?service=search&from=2026-10-01&to=2026-10-15`.

The API returns summary metrics, per-day and per-service aggregates, the filtered records, and data-quality notes. Negative cost entries include their date, service, and exact amount.

## Deploy on Render

Create a **Web Service** connected to this GitHub repository. Use:

- Runtime: **Node**
- Build command: `npm install`
- Start command: `npm start`

`npm start` builds the React frontend before the Express server starts. The server reads Render's `PORT` environment variable and binds to `0.0.0.0`.

## Data handling

- Service labels are lowercased for consistent filtering (`Payments-API` becomes `payments-api`).
- Exact duplicate rows are removed. Rows that differ are retained.
- Missing p95 latency stays missing and is shown as unavailable, not as zero.
- Negative cost entries are included in the total and explicitly flagged with date, service, and amount.
- The dashboard shows the latest available p95 value within the selected range; it does not average daily p95 values.

## One thing to improve

For a production dashboard, I would add explicit validation and a documented rule for the missing service-day record and negative cost adjustment at data ingestion.
