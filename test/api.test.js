const test = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('../server');

async function withServer(run) {
  const app = createApp();
  const server = await new Promise(resolve => {
    const listeningServer = app.listen(0, '127.0.0.1', () => resolve(listeningServer));
  });
  const address = server.address();
  try {
    await run(`http://127.0.0.1:${address.port}`);
  } finally {
    server.closeAllConnections();
    await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
}

test('web server serves the dashboard page', async () => {
  await withServer(async base => {
    const response = await fetch(base);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type'), /text\/html/);
    assert.match(await response.text(), /Service usage/);
  });
});

test('usage API normalizes service casing and removes the exact duplicate', async () => {
  await withServer(async base => {
    const response = await fetch(`${base}/api/usage`);
    assert.equal(response.status, 200);
    const data = await response.json();
    assert.equal(data.services.length, 8);
    assert.equal(data.dataQuality.duplicateRowsRemoved, 1);
    assert.equal(data.rows.length, 240);
    assert.ok(data.services.includes('payments-api'));
  });
});

test('usage API filters by service and date and rejects reversed dates', async () => {
  await withServer(async base => {
    const response = await fetch(`${base}/api/usage?service=SEARCH&from=2026-10-01&to=2026-10-02`);
    const data = await response.json();
    assert.equal(response.status, 200);
    assert.equal(data.rows.length, 2);
    assert.ok(data.rows.every(row => row.service === 'search'));

    const invalid = await fetch(`${base}/api/usage?from=2026-10-20&to=2026-10-01`);
    assert.equal(invalid.status, 400);
    assert.match((await invalid.json()).error, /on or before/);
  });
});

test('usage API returns the negative cost entry details for the selected date', async () => {
  await withServer(async base => {
    const response = await fetch(`${base}/api/usage?service=search&from=2026-10-09&to=2026-10-09`);
    const data = await response.json();
    assert.equal(response.status, 200);
    assert.deepEqual(data.dataQuality.negativeCostEntries, [
      { date: '2026-10-09', service: 'search', costUsd: -130.28 },
    ]);
  });
});
