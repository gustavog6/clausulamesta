import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import {
  buildMatchStartedMessage,
  getDueReminders,
  runAlerts
} from '../scripts/alerta_jornada_telegram.mjs';

const MINUTE_MS = 60 * 1000;

async function createFixture(matches) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'clausulamesta-alerts-'));
  const dataPath = path.join(directory, 'laliga.json');
  const statePath = path.join(directory, 'estado_alertas.json');
  await fs.writeFile(dataPath, JSON.stringify({ matchday: { matches } }), 'utf8');
  return { directory, dataPath, statePath };
}

function makeMatch(id, date, state = 'pre') {
  return {
    id,
    date: new Date(date).toISOString(),
    state,
    home: { team: `Home ${id}` },
    away: { team: `Away ${id}` }
  };
}

test('detects each of the four reminder thresholds and expires them after ten minutes', () => {
  const kickoff = Date.parse('2026-12-07T20:00:00Z');
  for (const minutes of [60, 30, 15, 5]) {
    assert.deepEqual(getDueReminders(kickoff, kickoff - minutes * MINUTE_MS), [minutes]);
    const afterGrace = getDueReminders(kickoff, kickoff - minutes * MINUTE_MS + 10 * MINUTE_MS);
    assert.ok(!afterGrace.includes(minutes));
  }
  assert.deepEqual(getDueReminders(kickoff, kickoff - 5 * MINUTE_MS), [5]);
  assert.deepEqual(getDueReminders(kickoff, kickoff), []);
});

test('marks a reminder sent only once, even when the workflow runs again', async () => {
  const nowMs = Date.parse('2026-12-07T19:56:00Z');
  const fixture = await createFixture([makeMatch('match-1', nowMs + 4 * MINUTE_MS)]);
  const sentMessages = [];
  const fetchImpl = async (_url, init) => {
    sentMessages.push(JSON.parse(init.body).text);
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  };

  try {
    const options = {
      nowMs,
      dataPath: fixture.dataPath,
      statePath: fixture.statePath,
      token: 'test-token',
      chatId: '@test-channel',
      fetchImpl,
      log: () => {}
    };
    await runAlerts(options);
    await runAlerts(options);

    assert.equal(sentMessages.length, 1);
    assert.match(sentMessages[0], /Faltan 5 minutos/);
    const state = JSON.parse(await fs.readFile(fixture.statePath, 'utf8'));
    assert.ok(state.notifications['matchday:match-1:reminder:5']);
  } finally {
    await fs.rm(fixture.directory, { recursive: true, force: true });
  }
});

test('announces an ESPN-confirmed start once and deduplicates the next run', async () => {
  const nowMs = Date.parse('2026-12-07T20:02:00Z');
  const fixture = await createFixture([makeMatch('match-2', nowMs - 2 * MINUTE_MS)]);
  const sentMessages = [];
  const calls = [];
  const fetchImpl = async (url, init = {}) => {
    calls.push(url);
    if (url.includes('/scoreboard?')) {
      return new Response(JSON.stringify({
        events: [{
          id: 'match-2',
          competitions: [{ status: { type: { state: 'in' } } }]
        }]
      }), { status: 200 });
    }
    sentMessages.push(JSON.parse(init.body).text);
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  };

  try {
    const options = {
      nowMs,
      dataPath: fixture.dataPath,
      statePath: fixture.statePath,
      token: 'test-token',
      chatId: '@test-channel',
      fetchImpl,
      log: () => {}
    };
    await runAlerts(options);
    await runAlerts(options);

    assert.equal(calls.filter((url) => url.includes('/scoreboard?')).length, 1);
    assert.equal(sentMessages.length, 1);
    assert.match(sentMessages[0], /Ha comenzado la jornada/);
    const state = JSON.parse(await fs.readFile(fixture.statePath, 'utf8'));
    assert.ok(state.notifications['match:match-2:started']);
  } finally {
    await fs.rm(fixture.directory, { recursive: true, force: true });
  }
});

test('dry-run reports a confirmed start without sending or persisting state', async () => {
  const nowMs = Date.parse('2026-12-07T20:02:00Z');
  const fixture = await createFixture([makeMatch('match-3', nowMs - 2 * MINUTE_MS)]);
  const logs = [];
  const fetchImpl = async (url) => {
    assert.match(url, /scoreboard\?/);
    return new Response(JSON.stringify({
      events: [{
        id: 'match-3',
        competitions: [{ status: { type: { state: 'in' } } }]
      }]
    }), { status: 200 });
  };

  try {
    await runAlerts({
      nowMs,
      dataPath: fixture.dataPath,
      statePath: fixture.statePath,
      dryRun: true,
      fetchImpl,
      log: (message) => logs.push(message)
    });

    assert.match(logs.join('\n'), /dry-run.*Ha comenzado la jornada/s);
    await assert.rejects(fs.access(fixture.statePath), { code: 'ENOENT' });
  } finally {
    await fs.rm(fixture.directory, { recursive: true, force: true });
  }
});

test('does not mark a failed Telegram delivery as sent', async () => {
  const nowMs = Date.parse('2026-12-07T19:56:00Z');
  const fixture = await createFixture([makeMatch('match-4', nowMs + 4 * MINUTE_MS)]);
  const fetchImpl = async () => new Response(JSON.stringify({
    ok: false,
    description: 'temporary failure'
  }), { status: 500 });

  try {
    await assert.rejects(runAlerts({
      nowMs,
      dataPath: fixture.dataPath,
      statePath: fixture.statePath,
      token: 'test-token',
      chatId: '@test-channel',
      fetchImpl,
      log: () => {},
      errorLog: () => {}
    }), /Telegram rechazó el mensaje/);
    await assert.rejects(fs.access(fixture.statePath), { code: 'ENOENT' });
  } finally {
    await fs.rm(fixture.directory, { recursive: true, force: true });
  }
});

test('escapes team names in start messages', () => {
  const text = buildMatchStartedMessage({
    date: '2026-12-07T20:00:00Z',
    home: { team: '<Equipo>' },
    away: { team: 'A & B' }
  }, false);
  assert.match(text, /&lt;Equipo&gt; vs A &amp; B/);
});
