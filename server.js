const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { URL } = require('node:url');

const ROOT = __dirname;
const PORT = Number(process.env.PORT) || 3000;
const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
};

function loadUsage() {
  const input = JSON.parse(fs.readFileSync(path.join(ROOT, 'service-usage.json'), 'utf8'));
  const seen = new Set();
  let duplicateRowsRemoved = 0;
  const rows = [];

  for (const source of input) {
    // Service names are labels, so normalize casing before filtering/grouping.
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

function json(res, status, value) {
  res.writeHead(status, { 'Content-Type': MIME_TYPES['.json'], 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(value));
}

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
  const rowsMissingLatency = filtered.filter(row => row.p95_ms == null).length;
  const negativeCostRows = filtered.filter(row => Number(row.cost_usd) < 0).length;

  return {
    filters: { service: serviceFilter, from, to, q: search },
    summary: { requests, errors, errorRate: requests ? errors / requests : 0, cost },
    services: allServices,
    serviceSummary: serviceRows,
    daily: [...days.values()].sort((a, b) => a.date.localeCompare(b.date)).map(row => ({ ...row, errorRate: row.requests ? row.errors / row.requests : 0 })),
    insight: worst ? { type: 'highest-error-rate', service: worst.service, errorRate: worst.errorRate } : null,
    dataQuality: {
      duplicateRowsRemoved: dataset.duplicateRowsRemoved,
      missingLatencyRows: rowsMissingLatency,
      negativeCostRows,
      negativeCostEntries: filtered
        .filter(row => Number(row.cost_usd) < 0)
        .map(row => ({ date: row.date, service: row.service, costUsd: Number(row.cost_usd) })),
    },
    rows: filtered,
  };
}

function createServer() {
  return http.createServer((req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);

  if (url.pathname === '/api/usage') {
    const result = getUsage(url.searchParams);
    if (result.error) return json(res, 400, { error: result.error });
    return json(res, 200, result);
  }

  const requestedPath = url.pathname === '/' ? '/index.html' : decodeURIComponent(url.pathname);
  const filePath = path.resolve(ROOT, `.${requestedPath}`);
  if (!filePath.startsWith(`${ROOT}${path.sep}`)) return json(res, 403, { error: 'Forbidden.' });

  fs.readFile(filePath, (error, contents) => {
    if (error) return json(res, 404, { error: 'Not found.' });
    res.writeHead(200, { 'Content-Type': MIME_TYPES[path.extname(filePath)] || 'application/octet-stream' });
    res.end(contents);
  });
  });
}

if (require.main === module) {
  createServer().listen(PORT, '0.0.0.0', () => console.log(`Service Usage Dashboard running at http://localhost:${PORT}`));
}

module.exports = { createServer, getUsage };
