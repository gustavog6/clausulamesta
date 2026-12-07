import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import {
  buildMatchdayFinishedMessage,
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

    assert.equal(calls.filter((url) => url.includes('/scoreboard?')).length, 2);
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

test('announces the jornada finish once after ESPN confirms every match is over', async () => {
  const nowMs = Date.parse('2026-12-07T23:00:00Z');
  const matches = [
    makeMatch('finished-1', nowMs - 4 * 60 * MINUTE_MS),
    makeMatch('finished-2', nowMs - 2 * 60 * MINUTE_MS)
  ];
  const fixture = await createFixture(matches);
  const sentMessages = [];
  const scoreboardCalls = [];
  const fetchImpl = async (url, init = {}) => {
    if (url.includes('/scoreboard?')) {
      scoreboardCalls.push(url);
      return new Response(JSON.stringify({
        events: matches.map((match) => ({
          id: match.id,
          competitions: [{ status: { type: { state: 'post' } } }]
        }))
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

    const finishMessages = sentMessages.filter((message) => message.includes('¡Jornada finalizada!'));
    assert.equal(finishMessages.length, 1);
    assert.match(finishMessages[0], /Cualquier cosa, Clausulamesta/);
    assert.equal(scoreboardCalls.length, 1);
    const state = JSON.parse(await fs.readFile(fixture.statePath, 'utf8'));
    assert.ok(state.notifications['matchday:finished-1:finished']);
  } finally {
    await fs.rm(fixture.directory, { recursive: true, force: true });
  }
});

test('does not announce jornada finish while ESPN reports a match in progress', async () => {
  const nowMs = Date.parse('2026-12-07T23:00:00Z');
  const matches = [
    makeMatch('done-1', nowMs - 4 * 60 * MINUTE_MS, 'post'),
    makeMatch('live-2', nowMs - 2 * 60 * MINUTE_MS)
  ];
  const fixture = await createFixture(matches);
  const sentMessages = [];
  await fs.writeFile(fixture.statePath, JSON.stringify({
    notifications: { 'match:live-2:started': new Date(nowMs - MINUTE_MS).toISOString() }
  }), 'utf8');

  try {
    await runAlerts({
      nowMs,
      dataPath: fixture.dataPath,
      statePath: fixture.statePath,
      token: 'test-token',
      chatId: '@test-channel',
      fetchImpl: async (url) => {
        assert.match(url, /scoreboard\?/);
        return new Response(JSON.stringify({
          events: [{
            id: 'live-2',
            competitions: [{ status: { type: { state: 'in' } } }]
          }]
        }), { status: 200 });
      },
      log: () => {}
    });

    assert.equal(sentMessages.length, 0);
    const state = JSON.parse(await fs.readFile(fixture.statePath, 'utf8'));
    assert.equal(state.notifications['matchday:done-1:finished'], undefined);
  } finally {
    await fs.rm(fixture.directory, { recursive: true, force: true });
  }
});

test('keeps the active matchday snapshot so it can announce the finish after the feed advances', async () => {
  const firstKickoff = Date.parse('2026-12-07T20:00:00Z');
  const matchdayMatches = [
    makeMatch('saved-1', firstKickoff),
    makeMatch('saved-2', firstKickoff + 90 * MINUTE_MS)
  ];
  const fixture = await createFixture(matchdayMatches);
  const sentMessages = [];
  const scoreboardCalls = [];
  const token = 'test-token';
  const chatId = '@test-channel';
  const sendAndFetch = async (url, init = {}) => {
    if (url.includes('/scoreboard?')) {
      scoreboardCalls.push(url);
      return new Response(JSON.stringify({
        events: matchdayMatches.map((match) => ({
          id: match.id,
          competitions: [{ status: { type: { state: 'post' } } }]
        }))
      }), { status: 200 });
    }
    sentMessages.push(JSON.parse(init.body).text);
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  };

  try {
    await runAlerts({
      nowMs: firstKickoff - 60 * MINUTE_MS,
      dataPath: fixture.dataPath,
      statePath: fixture.statePath,
      token,
      chatId,
      fetchImpl: sendAndFetch,
      log: () => {}
    });

    const nextMatchday = [makeMatch('next-1', firstKickoff + 7 * 86400000)];
    await fs.writeFile(fixture.dataPath, JSON.stringify({
      matchday: { matches: nextMatchday }
    }), 'utf8');

    const finishCheckTime = firstKickoff + 3 * 60 * MINUTE_MS;
    await runAlerts({
      nowMs: finishCheckTime,
      dataPath: fixture.dataPath,
      statePath: fixture.statePath,
      token,
      chatId,
      fetchImpl: sendAndFetch,
      log: () => {}
    });
    await runAlerts({
      nowMs: finishCheckTime,
      dataPath: fixture.dataPath,
      statePath: fixture.statePath,
      token,
      chatId,
      fetchImpl: sendAndFetch,
      log: () => {}
    });

    const finishMessages = sentMessages.filter((message) => message.includes('¡Jornada finalizada!'));
    assert.equal(finishMessages.length, 1);
    assert.equal(scoreboardCalls.length, 1);
    const state = JSON.parse(await fs.readFile(fixture.statePath, 'utf8'));
    assert.ok(state.notifications['matchday:saved-1:finished']);
    assert.ok(state.matchday_snapshots.some((snapshot) => snapshot.id === 'saved-1'));
  } finally {
    await fs.rm(fixture.directory, { recursive: true, force: true });
  }
});
