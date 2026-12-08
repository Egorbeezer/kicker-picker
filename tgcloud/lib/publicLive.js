import { db, fetch } from 'sdk';
import { and, desc, eq, inArray, isNotNull } from 'sdk/db';
import { apiUsage, tournamentPlayers, tournaments, venues } from '../schema.js';
import { getTournamentSnapshot } from './helpers.js';
import { getCityUtcOffsetMin } from './cityTimezone.js';

const LIVE_STORE_BASE = 'https://textdb.dev/api/data';
export const ARCHIVE_STORE_PATH = 'kp_tournaments_archive_v1';
const ARCHIVE_SEED_SERVICE = 'archive_sync';
const ARCHIVE_SEED_KEY = 'v3';
const LIVE_FETCH_TIMEOUT_MS = 6000;

async function fetchWithTimeout(url, init, timeoutMs = LIVE_FETCH_TIMEOUT_MS) {
  const AbortCtrl = typeof globalThis !== 'undefined' ? globalThis.AbortController : undefined;
  const setTimer = typeof globalThis !== 'undefined' ? globalThis.setTimeout : undefined;
  const clearTimer = typeof globalThis !== 'undefined' ? globalThis.clearTimeout : undefined;
  const controller = typeof AbortCtrl === 'function' ? new AbortCtrl() : null;

  let timerId = null;
  const reqPromise = fetch(url, controller ? { ...init, signal: controller.signal } : init);

  if (typeof setTimer !== 'function') {
    return await reqPromise;
  }

  const timeoutPromise = new Promise((_, reject) => {
    timerId = setTimer(() => {
      try {
        controller?.abort();
      } catch {
        // ignore abort failure
      }
      reject(new Error(`Live request timeout (${timeoutMs}ms)`));
    }, timeoutMs);
  });

  try {
    return await Promise.race([reqPromise, timeoutPromise]);
  } finally {
    if (timerId !== null && typeof clearTimer === 'function') {
      clearTimer(timerId);
    }
  }
}

function toEpochMs(val) {
  if (!val) return null;
  if (val instanceof Date) return val.getTime();
  if (typeof val === 'number' && Number.isFinite(val)) {
    return val < 1e12 ? val * 1000 : val;
  }
  return null;
}

function compactPlayer(p) {
  return {
    id: p.id,
    name: p.name,
    initials: p.initials,
    dypRole: p.dypRole || null,
  };
}

function compactMatch(m) {
  return {
    id: m.id,
    stage: m.stage,
    roundNumber: m.roundNumber,
    bracketSlot: m.bracketSlot || null,
    tableNumber: m.tableNumber,
    status: m.status,
    score1: m.score1,
    score2: m.score2,
    setsWon1: m.setsWon1,
    setsWon2: m.setsWon2,
    setsHistory: Array.isArray(m.setsHistory) ? m.setsHistory : null,
    team1Label: m.team1Label,
    team2Label: m.team2Label,
    team1Players: (m.team1Players || []).map(compactPlayer),
    team2Players: (m.team2Players || []).map(compactPlayer),
    createdAt: toEpochMs(m.createdAt),
    finishedAt: toEpochMs(m.finishedAt),
  };
}

export function buildPublicLivePayload(snapshot) {
  const t = snapshot.tournament;
  return {
    v: 1,
    updatedAt: Date.now(),
    tournament: {
      id: t.id,
      name: t.name,
      status: t.status,
      currentRound: t.currentRound,
      tablesCount: t.tablesCount,
      disabledTables: Array.isArray(t.disabledTables) ? t.disabledTables : [],
      dypMode: t.dypMode || 'monster',
      useBuckets: Boolean(t.useBuckets),
      targetScore: t.targetScore,
      winByTwo: Boolean(t.winByTwo),
      maxScore: t.maxScore,
      playoffSize: t.playoffSize,
      thirdPlaceMatch: Boolean(t.thirdPlaceMatch),
      playoffFormat: t.playoffFormat,
      tableConfig: t.tableConfig || null,
      publicPath: t.publicPath || null,
      tzOffsetMin: Number.isFinite(Number(t.tzOffsetMin)) ? Number(t.tzOffsetMin) : 180,
      scheduledAt: toEpochMs(t.scheduledAt),
      startedAt: toEpochMs(t.startedAt),
      finishedAt: toEpochMs(t.finishedAt),
      createdAt: toEpochMs(t.createdAt),
    },
    timings: snapshot.timings || null,
    leaderboard: (snapshot.leaderboard || []).map((row) => ({
      rank: row.rank,
      playerId: row.playerId,
      name: row.name,
      initials: row.initials,
      dypRole: row.dypRole || null,
      games: row.games,
      wins: row.wins,
      losses: row.losses,
      points: row.points,
      diff: row.diff,
      goalsFor: row.goalsFor,
      goalsAgainst: row.goalsAgainst,
      ppm: row.ppm,
      fairPpm: row.fairPpm,
      winRate: row.winRate,
      byesCount: row.byesCount,
      isBelowGameThreshold: Boolean(row.isBelowGameThreshold),
      isActive: Boolean(row.isActive),
    })),
    currentRoundMatches: (snapshot.currentRoundMatches || []).map(compactMatch),
    playoffMatches: (snapshot.playoffMatches || []).map(compactMatch),
    finishedMatches: (snapshot.allMatches || [])
      .filter((m) => m && m.status === 'FINISHED')
      .sort((a, b) => {
        const aPlayoff = a.stage === 'PLAYOFF' ? 1 : 0;
        const bPlayoff = b.stage === 'PLAYOFF' ? 1 : 0;
        if (aPlayoff !== bPlayoff) return bPlayoff - aPlayoff;
        if (a.roundNumber !== b.roundNumber) return b.roundNumber - a.roundNumber;
        return (toEpochMs(b.finishedAt) || b.id) - (toEpochMs(a.finishedAt) || a.id);
      })
      .map(compactMatch),
  };
}

function generateLivePath(tournamentId) {
  let rand;
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const buf = new Uint8Array(16);
    crypto.getRandomValues(buf);
    rand = Array.from(buf, (b) => b.toString(16).padStart(2, '0')).join('');
  } else {
    rand =
      Math.random().toString(36).slice(2, 10) +
      Date.now().toString(36) +
      Math.random().toString(36).slice(2, 10);
  }
  return `kp_${tournamentId}_${rand}`;
}

/** Записывает (или очищает пустой строкой) Live-страницу в textdb.dev с одним повтором при сбое. */
async function writeTextdbPage(path, bodyStr) {
  let lastErr;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetchWithTimeout(`${LIVE_STORE_BASE}/${encodeURIComponent(path)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain' },
        body: bodyStr,
      });
      await res.text();
      if (res.ok) return;
      lastErr = new Error(`Live store error HTTP ${res.status}`);
      if (res.status >= 400 && res.status < 500) break;
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr || new Error('Live store error');
}

export async function deletePublicLivePage(publicPath, publicToken = null) {
  if (!publicPath) return;
  try {
    const pathStr = String(publicPath);
    if (pathStr.startsWith('kp_')) {
      await writeTextdbPage(pathStr, '');
      return;
    }
    // Старые страницы Telegraph: платформа до них больше не достаёт, чистим по возможности
    if (publicToken && publicToken !== 'textdb') {
      await fetchWithTimeout('https://api.telegra.ph/editPage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          access_token: publicToken,
          path: pathStr,
          title: 'Live-трансляция удалена',
          content: [{ tag: 'p', children: [''] }],
        }),
      });
    }
  } catch (err) {
    console.warn('deletePublicLivePage failed:', err?.message || err);
  }
}

export async function publishPublicLivePage(tournamentId, { createIfMissing = false } = {}) {
  const row = await db
    .select()
    .from(tournaments)
    .where(eq(tournaments.id, tournamentId))
    .get();
  if (!row) return null;

  if (!row.publicPath && !createIfMissing) {
    return null;
  }

  const snapshot = await getTournamentSnapshot(tournamentId, 0);
  if (!snapshot) return null;

  // Существующий kp_* путь сохраняем; страницы Telegraph и новые трансляции получают новый непредсказуемый путь
  const existingPath = row.publicPath ? String(row.publicPath) : null;
  const path = existingPath && existingPath.startsWith('kp_') ? existingPath : generateLivePath(tournamentId);

  await writeTextdbPage(
    path,
    JSON.stringify(
      buildPublicLivePayload({
        ...snapshot,
        tournament: { ...snapshot.tournament, publicPath: path },
      })
    )
  );

  if (row.publicPath !== path || row.publicToken !== 'textdb') {
    await db
      .update(tournaments)
      .set({ publicToken: 'textdb', publicPath: path })
      .where(eq(tournaments.id, tournamentId));
  }

  return path;
}

export async function syncPublicLiveIfEnabled(tournamentId) {
  try {
    const row = await db
      .select({ publicToken: tournaments.publicToken, publicPath: tournaments.publicPath })
      .from(tournaments)
      .where(eq(tournaments.id, tournamentId))
      .get();
    if (!row?.publicPath) return;
    await publishPublicLivePage(tournamentId, { createIfMissing: false });
  } catch (err) {
    console.warn('syncPublicLiveIfEnabled failed:', err?.message || err);
  }
}

const DYP_MODE_LABELS = {
  monster: 'Monster DYP',
  whist: 'Whist',
  classic: 'Classic DYP',
  swiss: 'Швейцарка (Swiss)',
  round_robin: 'Круговой (Round Robin)',
  random_dyp: 'Random DYP',
  last_one_standing: 'Last One Standing',
  elimination: 'Сразу Плей-офф',
};

function toIsoDate(val, offsetMin = 180) {
  const ms = toEpochMs(val);
  if (!ms) return '';
  return new Date(ms + offsetMin * 60000).toISOString().slice(0, 10);
}

export async function buildFinishedArchivePayload() {
  const rows = await db
    .select({
      id: tournaments.id,
      name: tournaments.name,
      dypMode: tournaments.dypMode,
      publicPath: tournaments.publicPath,
      venueId: tournaments.venueId,
      status: tournaments.status,
      scheduledAt: tournaments.scheduledAt,
      startedAt: tournaments.startedAt,
      finishedAt: tournaments.finishedAt,
      createdAt: tournaments.createdAt,
    })
    .from(tournaments)
    .where(isNotNull(tournaments.publicPath))
    .orderBy(desc(tournaments.finishedAt), desc(tournaments.id))
    .all();

  const publishedRows = rows.filter((r) => typeof r.publicPath === 'string' && r.publicPath.startsWith('kp_'));
  if (publishedRows.length === 0) {
    return { v: 1, updatedAt: Date.now(), tournaments: [] };
  }

  const venueIds = Array.from(
    new Set(publishedRows.map((r) => Number(r.venueId)).filter((id) => Number.isFinite(id) && id > 0))
  );
  const tournamentIds = publishedRows.map((r) => r.id);

  const [venueRows, playerRows] = await Promise.all([
    venueIds.length > 0
      ? db
          .select({ id: venues.id, city: venues.city, name: venues.name, address: venues.address })
          .from(venues)
          .where(inArray(venues.id, venueIds))
          .all()
      : [],
    db
      .select({ tournamentId: tournamentPlayers.tournamentId })
      .from(tournamentPlayers)
      .where(inArray(tournamentPlayers.tournamentId, tournamentIds))
      .all(),
  ]);

  const venueById = new Map(venueRows.map((v) => [Number(v.id), v]));
  const playersCountByTid = new Map();
  for (const p of playerRows) {
    const tid = Number(p.tournamentId);
    playersCountByTid.set(tid, (playersCountByTid.get(tid) || 0) + 1);
  }

  return {
    v: 1,
    updatedAt: Date.now(),
    tournaments: publishedRows.map((t) => {
      const venue = t.venueId ? venueById.get(Number(t.venueId)) : null;
      const tzOffsetMin = getCityUtcOffsetMin(venue?.city);
      const finishedMs = toEpochMs(t.finishedAt || t.scheduledAt || t.startedAt || t.createdAt);
      return {
        id: t.id,
        title: t.name,
        status: t.status || 'FINISHED',
        scheduledAt: toEpochMs(t.scheduledAt),
        tzOffsetMin,
        date: toIsoDate(t.scheduledAt || t.startedAt || t.finishedAt || t.createdAt, tzOffsetMin),
        finishedAt: finishedMs,
        city: venue?.city || 'Без города',
        venue: venue?.name || 'Без площадки',
        address: venue?.address || null,
        format: DYP_MODE_LABELS[t.dypMode] || 'Monster DYP',
        playersCount: playersCountByTid.get(t.id) || 0,
        liveUrl: `https://live.xn--e1aahbhbc2bie.xn--p1ai/?live=${encodeURIComponent(t.publicPath)}`,
      };
    }),
  };
}

export async function syncFinishedTournamentsArchive() {
  try {
    const payload = await buildFinishedArchivePayload();
    await writeTextdbPage(ARCHIVE_STORE_PATH, JSON.stringify(payload));
    return payload;
  } catch (err) {
    console.warn('syncFinishedTournamentsArchive failed:', err?.message || err);
    return null;
  }
}

export async function ensureArchiveSeeded() {
  try {
    const existing = await db
      .select({ id: apiUsage.id })
      .from(apiUsage)
      .where(and(eq(apiUsage.service, ARCHIVE_SEED_SERVICE), eq(apiUsage.dayKey, ARCHIVE_SEED_KEY)))
      .get();
    if (existing) return;

    const finishedPublished = await db
      .select({ id: tournaments.id, publicPath: tournaments.publicPath })
      .from(tournaments)
      .where(isNotNull(tournaments.publicPath))
      .all();

    const hasPublished = finishedPublished.some(
      (r) => typeof r.publicPath === 'string' && r.publicPath.startsWith('kp_')
    );
    if (!hasPublished) {
      return;
    }

    const synced = await syncFinishedTournamentsArchive();
    if (!synced) return;

    await db
      .insert(apiUsage)
      .values({ service: ARCHIVE_SEED_SERVICE, dayKey: ARCHIVE_SEED_KEY, count: 1 })
      .onConflictDoNothing();
  } catch (err) {
    console.warn('ensureArchiveSeeded failed:', err?.message || err);
  }
}
