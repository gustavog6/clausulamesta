#!/usr/bin/env node

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const LALIGA_PATH = path.resolve(__dirname, '..', 'data', 'laliga.json');
const STATE_PATH = path.resolve(__dirname, '..', 'data', 'estado_alertas.json');
const ESPN_SCOREBOARD_URL = 'https://site.api.espn.com/apis/site/v2/sports/soccer/esp.1/scoreboard';
const SITE_URL = (process.env.SITE_URL || 'https://clausulamesta.club/').replace(/\/?$/, '/');
const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const REMINDER_MINUTES = [60, 30, 15, 5];
const REMINDER_GRACE_MS = 10 * MINUTE_MS;
const START_LOOKBACK_MS = 6 * HOUR_MS;
const MATCHDAY_FINISHED_LOOKBACK_MS = 36 * HOUR_MS;
const MAX_SAVED_NOTIFICATIONS = 250;
const MAX_SAVED_MATCHDAYS = 4;

function escHtml(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatEspnDate(isoDate) {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return '';
  return [
    date.getUTCFullYear(),
    String(date.getUTCMonth() + 1).padStart(2, '0'),
    String(date.getUTCDate()).padStart(2, '0')
  ].join('');
}

function formatMadridTime(isoDate) {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString('es-ES', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Madrid'
  });
}

function formatMadridDate(isoDate) {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('es-ES', {
    weekday: 'long',
    day: '2-digit',
    month: 'long',
    timeZone: 'Europe/Madrid'
  });
}

export function getDueReminders(firstKickoffMs, nowMs, sentNotifications = {}) {
  if (nowMs >= firstKickoffMs) return [];

  return REMINDER_MINUTES.filter((minutes) => {
    const key = `reminder:${minutes}`;
    const dueAt = firstKickoffMs - minutes * MINUTE_MS;
    const delay = nowMs - dueAt;
    return !sentNotifications[key] && delay >= 0 && delay < REMINDER_GRACE_MS;
  });
}

export function buildReminderMessage(firstMatch, minutes, matchCount) {
  const kickoffTime = formatMadridTime(firstMatch.date);
  const kickoffDate = formatMadridDate(firstMatch.date);
  const eventLabel = matchCount === 1 ? 'partido' : 'jornada';
  return [
    `⏰ <b>¡Faltan ${minutes} minutos para iniciar la ${eventLabel} de LaLiga!</b>`,
    '',
    `🏟️ <b>Primer partido:</b> ${escHtml(firstMatch.home.team)} vs ${escHtml(firstMatch.away.team)}`,
    `📅 ${escHtml(kickoffDate)}${kickoffTime ? ` · ${escHtml(kickoffTime)} h (España)` : ''}`,
    '',
    '✅ Revisa tu alineación, capitán, banquillo y saldo antes del cierre.',
    '',
    `🔴 <a href="${SITE_URL}?view=laliga&amp;tab=jornada">Ver jornada en Clausulamesta</a>`
  ].join('\n');
}

export function buildMatchStartedMessage(match, isMatchdayStart) {
  const title = isMatchdayStart
    ? '⚽ <b>¡Ha comenzado la jornada de LaLiga!</b>'
    : '⚽ <b>¡Ha comenzado un partido de LaLiga!</b>';
  const kickoffTime = formatMadridTime(match.date);

  return [
    title,
    '',
    `🏟️ <b>${escHtml(match.home.team)} vs ${escHtml(match.away.team)}</b>`,
    kickoffTime ? `🕒 Inicio: ${escHtml(kickoffTime)} h (España)` : '',
    '',
    `🔴 <a href="${SITE_URL}?view=laliga&amp;tab=jornada">Seguir la jornada en Clausulamesta</a>`
  ].filter(Boolean).join('\n');
}

export function buildMatchdayFinishedMessage() {
  return [
    '🏁 <b>¡Jornada finalizada!</b>',
    '',
    '¿Cómo te fue? ¿Tu capitán fue leyenda o se fue de paseo? 😅',
    'Si salió redonda, celébralo; si no, ya tienes revancha en la próxima.',
    '',
    `🔴 <a href="${SITE_URL}?view=laliga&amp;tab=jornada">Revisar la jornada en Clausulamesta</a>`,
    '',
    'Cualquier cosa, Clausulamesta... ¡que el banquillo no te quite el sueño! ⚽'
  ].join('\n');
}

async function readJson(filePath) {
  const raw = await fs.readFile(filePath, 'utf8');
  return JSON.parse(raw);
}

async function readState(filePath) {
  let state;
  try {
    state = await readJson(filePath);
  } catch (error) {
    if (error && error.code === 'ENOENT') return { notifications: {}, matchday_snapshots: [] };
    throw error;
  }

  if (!state || typeof state !== 'object' || Array.isArray(state)) {
    throw new Error('El estado de alertas debe ser un objeto JSON.');
  }
  if (!state.notifications || typeof state.notifications !== 'object' || Array.isArray(state.notifications)) {
    throw new Error('El estado de alertas no contiene un mapa válido de notificaciones.');
  }
  if (state.matchday_snapshots === undefined) state.matchday_snapshots = [];
  if (!Array.isArray(state.matchday_snapshots)) {
    throw new Error('El estado de alertas no contiene una lista válida de jornadas.');
  }
  return state;
}

async function writeState(filePath, state) {
  const notifications = Object.entries(state.notifications)
    .sort((a, b) => String(a[1]).localeCompare(String(b[1])))
    .slice(-MAX_SAVED_NOTIFICATIONS);
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  const snapshots = (state.matchday_snapshots || [])
    .sort((a, b) => String(a.captured_at).localeCompare(String(b.captured_at)))
    .slice(-MAX_SAVED_MATCHDAYS);
  await fs.writeFile(filePath, JSON.stringify({
    notifications: Object.fromEntries(notifications),
    matchday_snapshots: snapshots
  }, null, 2) + '\n', 'utf8');
}

function validateMatches(matchday) {
  if (!matchday || !Array.isArray(matchday.matches)) {
    throw new Error('data/laliga.json no contiene matchday.matches.');
  }

  const matches = matchday.matches.map((match) => {
    if (!match || !match.id || !match.date || !match.home?.team || !match.away?.team || !Number.isFinite(Date.parse(match.date))) {
      throw new Error('Hay un partido incompleto o con una fecha inválida en matchday.matches.');
    }
    return { ...match, id: String(match.id) };
  });

  return matches.sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
}

function rememberMatchday(state, firstMatch, matches, nowMs) {
  const snapshot = {
    id: firstMatch.id,
    captured_at: new Date(nowMs).toISOString(),
    matches: matches.map((match) => ({
      id: match.id,
      date: match.date,
      state: match.state,
      home: { team: match.home.team },
      away: { team: match.away.team }
    }))
  };
  state.matchday_snapshots = (state.matchday_snapshots || [])
    .filter((item) => String(item.id) !== firstMatch.id)
    .concat(snapshot)
    .slice(-MAX_SAVED_MATCHDAYS);
}

async function fetchScoreboard(date, fetchImpl) {
  const dateParam = formatEspnDate(date);
  const url = `${ESPN_SCOREBOARD_URL}?dates=${dateParam}`;
  const response = await fetchImpl(url, { signal: AbortSignal.timeout(12000) });
  if (!response.ok) {
    throw new Error(`ESPN scoreboard respondió HTTP ${response.status} para ${dateParam}.`);
  }

  const payload = await response.json();
  if (!payload || !Array.isArray(payload.events)) {
    throw new Error(`ESPN scoreboard devolvió un formato inválido para ${dateParam}.`);
  }

  return new Map(payload.events.map((event) => {
    const competition = event.competitions?.[0];
    return [String(event.id || ''), competition?.status?.type?.state || ''];
  }).filter(([id]) => id));
}

async function sendTelegram(text, token, chatId, fetchImpl) {
  const response = await fetchImpl(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: chatId,
      text,
      parse_mode: 'HTML',
      disable_web_page_preview: true
    }),
    signal: AbortSignal.timeout(12000)
  });

  let payload;
  try {
    payload = await response.json();
  } catch {
    throw new Error(`Telegram devolvió una respuesta no JSON (HTTP ${response.status}).`);
  }
  if (!response.ok || !payload.ok) {
    throw new Error(`Telegram rechazó el mensaje (HTTP ${response.status}): ${payload.description || 'sin descripción'}.`);
  }
}

export async function runAlerts(options = {}) {
  const nowMs = options.nowMs ?? Date.now();
  const dataPath = options.dataPath || LALIGA_PATH;
  const statePath = options.statePath || STATE_PATH;
  const token = options.token ?? process.env.TELEGRAM_BOT_TOKEN;
  const chatId = options.chatId ?? process.env.TELEGRAM_CHAT_ID;
  const dryRun = options.dryRun ?? (process.argv.includes('--dry-run') || process.env.DRY_RUN === 'true');
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  const log = options.log || ((message) => process.stdout.write(`${message}\n`));
  const errorLog = options.errorLog || ((message) => process.stderr.write(`${message}\n`));

  const data = await readJson(dataPath);
  const matches = validateMatches(data?.matchday);
  if (matches.length === 0) {
    log('No hay partidos de jornada disponibles en data/laliga.json.');
    return;
  }

  const state = await readState(statePath);
  const notificationKeys = new Set(Object.keys(state.notifications));
  const errors = [];
  const firstMatch = matches[0];
  const matchdayKey = `matchday:${firstMatch.id}`;
  const matchdays = new Map();
  for (const snapshot of state.matchday_snapshots) {
    if (!snapshot || !snapshot.id) {
      throw new Error('El estado de alertas contiene una jornada sin ID.');
    }
    const snapshotMatches = validateMatches({ matches: snapshot.matches });
    if (snapshotMatches.length === 0) {
      throw new Error(`El estado de alertas contiene una jornada vacía (${snapshot.id}).`);
    }
    matchdays.set(String(snapshot.id), {
      id: String(snapshot.id),
      matches: snapshotMatches
    });
  }
  matchdays.set(firstMatch.id, { id: firstMatch.id, matches });
  const pendingFinishedMatchdays = Array.from(matchdays.values()).filter((matchday) => {
    const finishedKey = `matchday:${matchday.id}:finished`;
    const lastKickoffMs = Date.parse(matchday.matches[matchday.matches.length - 1].date);
    return !notificationKeys.has(finishedKey)
      && nowMs >= lastKickoffMs
      && nowMs - lastKickoffMs < MATCHDAY_FINISHED_LOOKBACK_MS;
  });
  const dueReminders = getDueReminders(
    Date.parse(firstMatch.date),
    nowMs,
    Object.fromEntries(REMINDER_MINUTES
      .filter((minutes) => notificationKeys.has(`${matchdayKey}:reminder:${minutes}`))
      .map((minutes) => [`reminder:${minutes}`, true]))
  );

  async function publish(key, text, rememberCurrentMatchday = false) {
    if (notificationKeys.has(key)) return;
    if (dryRun) {
      log(`[dry-run] ${text}`);
      return;
    }
    if (!token || !chatId) {
      errors.push(`${key}: TELEGRAM_BOT_TOKEN o TELEGRAM_CHAT_ID no están configurados.`);
      return;
    }

    try {
      await sendTelegram(text, token, chatId, fetchImpl);
      if (rememberCurrentMatchday) rememberMatchday(state, firstMatch, matches, nowMs);
      state.notifications[key] = new Date(nowMs).toISOString();
      notificationKeys.add(key);
      await writeState(statePath, state);
      log(`Alerta enviada: ${key}`);
    } catch (error) {
      const message = error && error.message ? error.message : String(error);
      errorLog(`Error enviando ${key}: ${message}`);
      errors.push(`${key}: ${message}`);
    }
  }

  for (const minutes of dueReminders) {
    const key = `${matchdayKey}:reminder:${minutes}`;
    await publish(key, buildReminderMessage(firstMatch, minutes, matches.length), true);
  }

  const recentUnsentMatches = matches.filter((match) => {
    const kickoff = Date.parse(match.date);
    return match.state !== 'post'
      && !notificationKeys.has(`match:${match.id}:closed`)
      && !notificationKeys.has(`match:${match.id}:started`)
      && kickoff <= nowMs
      && nowMs - kickoff < START_LOOKBACK_MS;
  });
  const scoreboardDates = new Map();
  for (const match of recentUnsentMatches) {
    scoreboardDates.set(formatEspnDate(match.date), match.date);
  }
  for (const matchday of pendingFinishedMatchdays) {
    matchday.matches.filter((match) => match.state !== 'post').forEach((match) => {
      scoreboardDates.set(formatEspnDate(match.date), match.date);
    });
  }

  const liveStates = new Map();
  for (const [dateParam, date] of scoreboardDates) {
    try {
      const dateStates = await fetchScoreboard(date, fetchImpl);
      dateStates.forEach((status, id) => liveStates.set(id, status));
    } catch (error) {
      const message = error && error.message ? error.message : String(error);
      errorLog(`Error consultando ESPN para ${dateParam}: ${message}`);
      errors.push(`ESPN ${dateParam}: ${message}`);
    }
  }

  for (const match of recentUnsentMatches) {
    const key = `match:${match.id}:started`;
    const liveState = liveStates.get(match.id);
    if (liveState === 'in') {
      const isMatchdayStart = match.id === firstMatch.id;
      await publish(key, buildMatchStartedMessage(match, isMatchdayStart), true);
    } else if (liveState === 'post') {
      state.notifications[`match:${match.id}:closed`] = new Date(nowMs).toISOString();
      notificationKeys.add(`match:${match.id}:closed`);
      rememberMatchday(state, firstMatch, matches, nowMs);
      if (!dryRun) await writeState(statePath, state);
      log(`ESPN indica que el partido ${match.id} ya finalizó; se omite el aviso de inicio.`);
    }
  }

  for (const matchday of pendingFinishedMatchdays) {
    const finishedKey = `matchday:${matchday.id}:finished`;
    const allMatchesFinished = matchday.matches.every((match) =>
      match.state === 'post' || liveStates.get(match.id) === 'post'
    );
    if (allMatchesFinished) {
      await publish(finishedKey, buildMatchdayFinishedMessage(), matchday.id === firstMatch.id);
    } else {
      log('La jornada aún tiene partidos sin finalizar según ESPN.');
    }
  }

  if (errors.length > 0) {
    throw new Error(errors.join('\n'));
  }
  if (dueReminders.length === 0 && recentUnsentMatches.length === 0 && pendingFinishedMatchdays.length === 0) {
    log('No hay avisos pendientes en esta ejecución.');
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  runAlerts().catch((error) => {
    process.stderr.write(`Error en alerta_jornada_telegram: ${error && error.message ? error.message : String(error)}\n`);
    process.exitCode = 1;
  });
}
