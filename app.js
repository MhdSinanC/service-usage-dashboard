const number = new Intl.NumberFormat('en-US');
const currency = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
const exactCurrency = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const percent = value => `${(value * 100).toFixed(2)}%`;
const $ = id => document.getElementById(id);
const controls = { service: $('service-filter'), from: $('from-filter'), to: $('to-filter'), q: $('search-filter') };
let initialWindow = { from: '', to: '' };

function queryString() {
  const params = new URLSearchParams();
  for (const [key, control] of Object.entries(controls)) {
    const value = control.value.trim();
    if (value && !(key === 'service' && value === 'all')) params.set(key, value);
  }
  return params.toString();
}

async function refresh() {
  const query = queryString();
  $('status').textContent = 'Updating dashboard…';
  $('status').className = 'status';
  try {
    const response = await fetch(`/api/usage${query ? `?${query}` : ''}`);
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Could not load usage data.');

    if (!controls.service.dataset.ready) {
      for (const service of data.services) {
        const option = document.createElement('option');
        option.value = service;
        option.textContent = service;
        controls.service.append(option);
      }
      controls.service.dataset.ready = 'true';
      initialWindow = { from: data.daily[0]?.date || '', to: data.daily.at(-1)?.date || '' };
      controls.from.value = initialWindow.from;
      controls.to.value = initialWindow.to;
      refresh();
      return;
    }

    render(data);
    const notes = [];
    if (data.dataQuality.duplicateRowsRemoved) notes.push(`${data.dataQuality.duplicateRowsRemoved} exact duplicate removed from source`);
    if (data.dataQuality.missingLatencyRows) notes.push(`${data.dataQuality.missingLatencyRows} missing p95 value${data.dataQuality.missingLatencyRows === 1 ? '' : 's'}`);
    if (data.dataQuality.negativeCostEntries.length) {
      const entries = data.dataQuality.negativeCostEntries.map(row =>
        `${row.service} · ${formatDate(row.date)} · ${exactCurrency.format(row.costUsd)}`
      );
      notes.push(`Negative cost retained: ${entries.join('; ')}`);
    }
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
