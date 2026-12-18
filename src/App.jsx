import React, { useEffect, useRef, useState } from 'react';

const number = new Intl.NumberFormat('en-US');
const currency = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
const exactCurrency = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const percent = value => `${(value * 100).toFixed(2)}%`;

function formatDate(value) {
  return new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric' }).format(new Date(`${value}T00:00:00`));
}

export default function App() {
  const [service, setService] = useState('all');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [data, setData] = useState(null);
  const [status, setStatus] = useState('Loading usage data…');
  const [error, setError] = useState(false);
  const initialWindow = useRef(null);

  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(searchInput.trim()), 180);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams();
    if (service !== 'all') params.set('service', service);
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    if (search) params.set('q', search);
    const query = params.toString();

    setStatus('Updating dashboard…');
    setError(false);
    fetch(`/api/usage${query ? `?${query}` : ''}`, { signal: controller.signal })
      .then(async response => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || 'Could not load usage data.');
        return result;
      })
      .then(result => {
        setData(result);
        if (!initialWindow.current) {
          initialWindow.current = { from: result.daily[0]?.date || '', to: result.daily.at(-1)?.date || '' };
          setFrom(initialWindow.current.from);
          setTo(initialWindow.current.to);
        }

        const notes = [];
        if (result.dataQuality.duplicateRowsRemoved) notes.push(`${result.dataQuality.duplicateRowsRemoved} exact duplicate removed from source`);
        if (result.dataQuality.missingLatencyRows) notes.push(`${result.dataQuality.missingLatencyRows} missing p95 value${result.dataQuality.missingLatencyRows === 1 ? '' : 's'}`);
        setStatus(notes.length ? `Data notes: ${notes.join(' · ')}.` : '');
      })
      .catch(loadError => {
        if (loadError.name === 'AbortError') return;
        setStatus(loadError.message);
        setError(true);
      });

    return () => controller.abort();
  }, [service, from, to, search]);

  function resetFilters() {
    setService('all');
    setFrom(initialWindow.current?.from || '');
    setTo(initialWindow.current?.to || '');
    setSearchInput('');
    setSearch('');
  }

  const daily = data?.daily || [];
  const negativeEntries = data?.dataQuality.negativeCostEntries || [];
  const insight = data?.insight;

  return (
    <main className="shell">
      <header className="topbar">
        <a className="brand" href="/" aria-label="Operations overview">
          <span className="brand-mark" aria-hidden="true">O</span>
          <span>Operations<span className="brand-separator">/</span><span className="brand-muted">Usage</span></span>
        </a>
        <div className="topbar-right"><span className="live-dot" /><span>30-day service overview</span></div>
      </header>

      <section className="intro">
        <div>
          <p className="eyebrow">DAILY OPERATIONS</p>
          <h1>Service usage</h1>
          <p className="intro-copy">A clear read on traffic, reliability, and spend across your services.</p>
        </div>
        <div className="updated"><span className="updated-label">DATA WINDOW</span><strong>{daily.length ? `${formatDate(daily[0].date)} — ${formatDate(daily.at(-1).date)}` : 'No matching dates'}</strong></div>
      </section>

      <section className="filters panel" aria-label="Dashboard filters">
        <label className="filter-field service-field">Service
          <select value={service} onChange={event => setService(event.target.value)}>
            <option value="all">All services</option>
            {(data?.services || []).map(name => <option value={name} key={name}>{name}</option>)}
          </select>
        </label>
        <label className="filter-field">From<input type="date" value={from} onChange={event => setFrom(event.target.value)} /></label>
        <label className="filter-field">To<input type="date" value={to} onChange={event => setTo(event.target.value)} /></label>
        <label className="filter-field search-field">Search
          <span className="search-wrap"><span aria-hidden="true">⌕</span><input type="search" placeholder="Service or region" value={searchInput} onChange={event => setSearchInput(event.target.value)} /></span>
        </label>
        <button className="reset-button" type="button" onClick={resetFilters}>Reset</button>
      </section>

      <div className={`status${error ? ' error' : ''}`} role="status" aria-live="polite">{status}</div>
      {negativeEntries.length > 0 && (
        <div className="quality-note" role="note">
          <strong>Negative cost retained:</strong>{' '}
          {negativeEntries.map((entry, index) => (
            <span key={`${entry.date}-${entry.service}-${index}`}>
              {entry.service} · {formatDate(entry.date)} · {exactCurrency.format(entry.costUsd)}{index < negativeEntries.length - 1 ? '; ' : ''}
            </span>
          ))}
        </div>
      )}
      {insight && <div className="insight">Highest error rate in this selection: <strong>{insight.service}</strong> at <strong>{percent(insight.errorRate)}</strong>.</div>}

      <section className="metrics" aria-label="Usage summary">
        <article className="metric-card panel"><div className="metric-heading"><span>Total requests</span><span className="metric-icon icon-blue">↗</span></div><strong className="metric-value">{data ? number.format(data.summary.requests) : '—'}</strong><p>Across the selected period</p></article>
        <article className="metric-card panel"><div className="metric-heading"><span>Error rate</span><span className="metric-icon icon-amber">!</span></div><strong className="metric-value">{data ? percent(data.summary.errorRate) : '—'}</strong><p>{data ? `${number.format(data.summary.errors)} errors recorded` : '— errors recorded'}</p></article>
        <article className="metric-card panel"><div className="metric-heading"><span>Recorded cost</span><span className="metric-icon icon-green">$</span></div><strong className="metric-value">{data ? currency.format(data.summary.cost) : '—'}</strong><p>Sum of daily cost entries</p></article>
      </section>

      <section className="panel trend-panel">
        <div className="section-heading"><div><p className="eyebrow">OVER TIME</p><h2>Daily traffic</h2></div><div className="chart-legend"><span className="legend-dot" /> Requests</div></div>
        <div className="chart" role="img" aria-label="Daily requests chart">
          {daily.length ? daily.map(row => (
            <div className="chart-bar" key={row.date} style={{ height: `${Math.max(3, row.requests / Math.max(...daily.map(day => day.requests), 1) * 100)}%` }} title={`${formatDate(row.date)} · ${number.format(row.requests)} requests · ${percent(row.errorRate)} errors`} />
          )) : <div className="chart-empty">{data ? 'No data matches these filters.' : 'Loading chart…'}</div>}
        </div>
        <div className="chart-axis"><span>{daily[0] ? formatDate(daily[0].date) : '—'}</span><span>Requests per day</span><span>{daily.at(-1) ? formatDate(daily.at(-1).date) : '—'}</span></div>
      </section>

      <section className="panel service-panel">
        <div className="section-heading table-heading"><div><p className="eyebrow">SERVICE HEALTH</p><h2>Services</h2></div><span className="count-pill">{data ? `${data.serviceSummary.length} service${data.serviceSummary.length === 1 ? '' : 's'}` : '— services'}</span></div>
        <div className="table-scroll">
          <table>
            <thead><tr><th>Service</th><th>Requests</th><th>Error rate</th><th>Latest p95</th><th>Cost</th><th>Period errors</th></tr></thead>
            <tbody>
              {!data ? <tr><td colSpan="6" className="empty-cell">Loading…</td></tr> : data.serviceSummary.length === 0 ? <tr><td colSpan="6" className="empty-cell">No services match these filters.</td></tr> : data.serviceSummary.map(row => {
                const dotClass = row.errorRate >= 0.01 ? 'bad' : row.errorRate >= 0.005 ? 'warn' : '';
                return <tr key={row.service}><td className="service-name">{row.service}</td><td>{number.format(row.requests)}</td><td><span className="rate"><span className={`rate-dot ${dotClass}`} />{percent(row.errorRate)}</span></td><td>{row.latestP95 == null ? <span className="latency-missing">Unavailable</span> : `${number.format(row.latestP95)} ms`}</td><td>{currency.format(row.cost)}</td><td>{number.format(row.errors)}</td></tr>;
              })}
            </tbody>
          </table>
        </div>
        <p className="table-note">Latest p95 uses the most recent available daily value in the selected range.</p>
      </section>

      <footer><span>Service Usage Dashboard</span><span>Usage data is aggregated from daily service records.</span></footer>
    </main>
  );
}
