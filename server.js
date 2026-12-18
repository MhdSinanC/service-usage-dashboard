const express = require('express');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = __dirname;
const DIST = path.join(ROOT, 'dist');
const PORT = Number(process.env.PORT) || 3000;

function loadUsage() {
  const input = JSON.parse(fs.readFileSync(path.join(ROOT, 'service-usage.json'), 'utf8'));
  const seen = new Set();
  let duplicateRowsRemoved = 0;
  const rows = [];

  for (const source of input) {
    const row = { ...source, service: String(source.service).trim().toLowerCase() };
    const key = JSON.stringify(row);
    if (seen.has(key)) {
      duplicateRowsRemoved += 1;
      continue;
    }
    seen.add(key);
    rows.push(row);
  }

  rows.sort((a, b) => a.date.localeCompare(b.date) || a.service.localeCompare(b.service));
  return { rows, duplicateRowsRemoved };
}

const dataset = loadUsage();

function getUsage(params) {
  const serviceFilter = (params.get('service') || 'all').trim().toLowerCase();
  const from = params.get('from') || '';
  const to = params.get('to') || '';
  const search = (params.get('q') || '').trim().toLowerCase();
  const validDate = value => !value || /^\d{4}-\d{2}-\d{2}$/.test(value);

  if (!validDate(from) || !validDate(to)) return { error: 'Dates must use YYYY-MM-DD format.' };
  if (from && to && from > to) return { error: 'Start date must be on or before end date.' };

  const allServices = [...new Set(dataset.rows.map(row => row.service))].sort();
  const filtered = dataset.rows.filter(row =>
    (!from || row.date >= from) &&
    (!to || row.date <= to) &&
    (serviceFilter === 'all' || row.service === serviceFilter) &&
    (!search || `${row.service} ${row.region}`.toLowerCase().includes(search))
  );

  const requests = filtered.reduce((sum, row) => sum + Number(row.requests || 0), 0);
  const errors = filtered.reduce((sum, row) => sum + Number(row.errors || 0), 0);
  const cost = filtered.reduce((sum, row) => sum + Number(row.cost_usd || 0), 0);
  const days = new Map();
  const services = new Map();

  for (const row of filtered) {
    const day = days.get(row.date) || { date: row.date, requests: 0, errors: 0, cost: 0 };
    day.requests += Number(row.requests || 0);
    day.errors += Number(row.errors || 0);
    day.cost += Number(row.cost_usd || 0);
    days.set(row.date, day);

    const service = services.get(row.service) || { service: row.service, requests: 0, errors: 0, cost: 0, latestP95: null, latestP95Date: '' };
    service.requests += Number(row.requests || 0);
    service.errors += Number(row.errors || 0);
    service.cost += Number(row.cost_usd || 0);
    if (row.p95_ms != null && (!service.latestP95Date || row.date >= service.latestP95Date)) {
      service.latestP95 = Number(row.p95_ms);
      service.latestP95Date = row.date;
    }
    services.set(row.service, service);
  }

  const serviceRows = [...services.values()].map(row => ({
    ...row,
    errorRate: row.requests ? row.errors / row.requests : 0,
  })).sort((a, b) => b.errorRate - a.errorRate);
  const worst = serviceRows[0] || null;

  return {
    filters: { service: serviceFilter, from, to, q: search },
    summary: { requests, errors, errorRate: requests ? errors / requests : 0, cost },
    services: allServices,
    serviceSummary: serviceRows,
    daily: [...days.values()].sort((a, b) => a.date.localeCompare(b.date)).map(row => ({
      ...row,
      errorRate: row.requests ? row.errors / row.requests : 0,
    })),
    insight: worst ? { type: 'highest-error-rate', service: worst.service, errorRate: worst.errorRate } : null,
    dataQuality: {
      duplicateRowsRemoved: dataset.duplicateRowsRemoved,
      missingLatencyRows: filtered.filter(row => row.p95_ms == null).length,
      negativeCostEntries: filtered
        .filter(row => Number(row.cost_usd) < 0)
        .map(row => ({ date: row.date, service: row.service, costUsd: Number(row.cost_usd) })),
    },
    rows: filtered,
  };
}

function createApp() {
  const app = express();
  app.disable('x-powered-by');

  app.get('/api/usage', (req, res) => {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(req.query)) {
      if (typeof value === 'string') params.set(key, value);
    }
    const result = getUsage(params);
    if (result.error) return res.status(400).json({ error: result.error });
    res.set('Cache-Control', 'no-store').json(result);
  });

  app.use(express.static(DIST));
  app.use((req, res, next) => {
    if (req.method === 'GET' && req.accepts('html')) {
      const entry = fs.existsSync(path.join(DIST, 'index.html')) ? DIST : ROOT;
      return res.sendFile(path.join(entry, 'index.html'));
    }
    next();
  });

  return app;
}

if (require.main === module) {
  createApp().listen(PORT, '0.0.0.0', () => console.log(`Service Usage Dashboard running at http://localhost:${PORT}`));
}

module.exports = { createApp, getUsage };
