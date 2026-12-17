const number = new Intl.NumberFormat('en-US');
const currency = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
const percent = value => `${(value * 100).toFixed(2)}%`;
const $ = id => document.getElementById(id);
const controls = { service: $('service-filter'), from: $('from-filter'), to: $('to-filter'), q: $('search-filter') };
let initialWindow = { from: '', to: '' };
let cleanRowsPromise;

async function loadRows() {
  if (!cleanRowsPromise) {
    cleanRowsPromise = fetch('./service-usage.json')
      .then(response => {
        if (!response.ok) throw new Error('Could not load service-usage.json.');
        return response.json();
      })
      .then(input => {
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
      });
  }
  return cleanRowsPromise;
}

function summarize(rows, sourceDuplicates) {
  const requests = rows.reduce((sum, row) => sum + Number(row.requests || 0), 0);
  const errors = rows.reduce((sum, row) => sum + Number(row.errors || 0), 0);
  const cost = rows.reduce((sum, row) => sum + Number(row.cost_usd || 0), 0);
  const days = new Map();
  const services = new Map();

  for (const row of rows) {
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

  const serviceSummary = [...services.values()].map(row => ({
    ...row,
    errorRate: row.requests ? row.errors / row.requests : 0,
  })).sort((a, b) => b.errorRate - a.errorRate);
  const daily = [...days.values()].sort((a, b) => a.date.localeCompare(b.date)).map(row => ({
    ...row,
    errorRate: row.requests ? row.errors / row.requests : 0,
  }));

  return {
    services: [...services.keys()].sort(),
    serviceSummary,
    daily,
    summary: { requests, errors, errorRate: requests ? errors / requests : 0, cost },
    insight: serviceSummary[0] ? { service: serviceSummary[0].service, errorRate: serviceSummary[0].errorRate } : null,
    dataQuality: {
      duplicateRowsRemoved: sourceDuplicates,
      missingLatencyRows: rows.filter(row => row.p95_ms == null).length,
      negativeCostRows: rows.filter(row => Number(row.cost_usd) < 0).length,
    },
  };
}

async function refresh() {
  $('status').textContent = 'Updating dashboard…';
  $('status').className = 'status';
  try {
    const source = await loadRows();
    if (!controls.service.dataset.ready) {
      for (const service of [...new Set(source.rows.map(row => row.service))].sort()) {
        const option = document.createElement('option');
        option.value = service;
        option.textContent = service;
        controls.service.append(option);
      }
      controls.service.dataset.ready = 'true';
      initialWindow = {
        from: source.rows[0]?.date || '',
        to: source.rows.at(-1)?.date || '',
      };
      controls.from.value = initialWindow.from;
      controls.to.value = initialWindow.to;
    }

    const serviceFilter = controls.service.value.toLowerCase();
    const from = controls.from.value;
    const to = controls.to.value;
    const search = controls.q.value.trim().toLowerCase();
    const rows = source.rows.filter(row =>
      (!from || row.date >= from) &&
      (!to || row.date <= to) &&
      (serviceFilter === 'all' || row.service === serviceFilter) &&
      (!search || `${row.service} ${row.region}`.toLowerCase().includes(search))
    );
    const data = summarize(rows, source.duplicateRowsRemoved);
    render(data);

    const notes = [];
    if (data.dataQuality.duplicateRowsRemoved) notes.push(`${data.dataQuality.duplicateRowsRemoved} exact duplicate removed from source`);
    if (data.dataQuality.missingLatencyRows) notes.push(`${data.dataQuality.missingLatencyRows} missing p95 value${data.dataQuality.missingLatencyRows === 1 ? '' : 's'}`);
    if (data.dataQuality.negativeCostRows) notes.push(`${data.dataQuality.negativeCostRows} negative cost entr${data.dataQuality.negativeCostRows === 1 ? 'y' : 'ies'} retained`);
    $('status').textContent = notes.length ? `Data notes: ${notes.join(' · ')}.` : '';
  } catch (error) {
    $('status').textContent = error.message;
    $('status').className = 'status error';
  }
}

function render(data) {
  const from = data.daily[0]?.date;
  const to = data.daily.at(-1)?.date;
  $('window-label').textContent = from && to ? `${formatDate(from)} — ${formatDate(to)}` : 'No matching dates';
  $('metric-requests').textContent = number.format(data.summary.requests);
  $('metric-errors').textContent = percent(data.summary.errorRate);
  $('metric-error-count').textContent = `${number.format(data.summary.errors)} errors recorded`;
  $('metric-cost').textContent = currency.format(data.summary.cost);
  const insight = $('insight');
  if (data.insight) {
    insight.hidden = false;
    insight.innerHTML = `Highest error rate in this selection: <strong>${escapeHtml(data.insight.service)}</strong> at <strong>${percent(data.insight.errorRate)}</strong>.`;
  } else {
    insight.hidden = true;
    insight.textContent = '';
  }
  renderChart(data.daily);
  renderServices(data.serviceSummary);
  $('service-count').textContent = `${data.serviceSummary.length} service${data.serviceSummary.length === 1 ? '' : 's'}`;
}

function formatDate(value) {
  return new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric' }).format(new Date(`${value}T00:00:00`));
}

function renderChart(daily) {
  const chart = $('chart');
  chart.replaceChildren();
  if (!daily.length) {
    chart.innerHTML = '<div class="chart-empty">No data matches these filters.</div>';
    $('chart-start').textContent = '—';
    $('chart-end').textContent = '—';
    return;
  }
  const max = Math.max(...daily.map(row => row.requests), 1);
  for (const row of daily) {
    const bar = document.createElement('div');
    bar.className = 'chart-bar';
    bar.style.height = `${Math.max(3, row.requests / max * 100)}%`;
    bar.title = `${formatDate(row.date)} · ${number.format(row.requests)} requests · ${percent(row.errorRate)} errors`;
    bar.setAttribute('aria-label', bar.title);
    chart.append(bar);
  }
  $('chart-start').textContent = formatDate(daily[0].date);
  $('chart-end').textContent = formatDate(daily.at(-1).date);
}

function renderServices(rows) {
  const body = $('service-table');
  body.replaceChildren();
  if (!rows.length) {
    body.innerHTML = '<tr><td colspan="6" class="empty-cell">No services match these filters.</td></tr>';
    return;
  }
  for (const row of rows) {
    const tr = document.createElement('tr');
    const dotClass = row.errorRate >= 0.01 ? 'bad' : row.errorRate >= 0.005 ? 'warn' : '';
    const latency = row.latestP95 == null ? '<span class="latency-missing">Unavailable</span>' : `${number.format(row.latestP95)} ms`;
    tr.innerHTML = `<td class="service-name">${escapeHtml(row.service)}</td><td>${number.format(row.requests)}</td><td><span class="rate"><span class="rate-dot ${dotClass}"></span>${percent(row.errorRate)}</span></td><td>${latency}</td><td>${currency.format(row.cost)}</td><td>${number.format(row.errors)}</td>`;
    body.append(tr);
  }
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));
}

let searchTimer;
controls.service.addEventListener('change', refresh);
controls.from.addEventListener('change', refresh);
controls.to.addEventListener('change', refresh);
controls.q.addEventListener('input', () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(refresh, 180);
});
$('reset-filter').addEventListener('click', () => {
  controls.service.value = 'all';
  controls.from.value = initialWindow.from;
  controls.to.value = initialWindow.to;
  controls.q.value = '';
  refresh();
});

refresh();
