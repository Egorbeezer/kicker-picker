import { db } from 'sdk';
import { eq } from 'sdk/db';
import { tournamentAdmins } from '../../schema.js';

export async function syncTournamentAdminIndex(tournamentId, creatorTgId, coAdminTgIds = []) {
  if (!tournamentId || typeof db.delete !== 'function' || typeof db.insert !== 'function') return;
  const adminIds = [
    ...new Set(
      [Number(creatorTgId), ...(Array.isArray(coAdminTgIds) ? coAdminTgIds.map(Number) : [])].filter(
        (id) => Number.isFinite(id) && id > 0
      )
    ),
  ];
  await db.delete(tournamentAdmins).where(eq(tournamentAdmins.tournamentId, tournamentId));
  for (const tgId of adminIds) {
    await db
      .insert(tournamentAdmins)
      .values({
        tournamentId,
        tgId,
        role: tgId === Number(creatorTgId) ? 'creator' : 'coadmin',
      })
      .onConflictDoNothing();
  }
}

export function getActiveTablesList(tournament) {
  const count = Math.max(1, Number(tournament?.tablesCount) || 1);
  const disabledSet = new Set(
    Array.isArray(tournament?.disabledTables)
      ? tournament.disabledTables.map((n) => Number(n)).filter((n) => n >= 1 && n <= count)
      : []
  );
  const active = [];
  for (let i = 1; i <= count; i++) {
    if (!disabledSet.has(i)) active.push(i);
  }
  return active.length > 0 ? active : [1];
}

export const VALID_DYP_MODES = [
  'monster',
  'classic',
  'random_dyp',
  'swiss',
  'round_robin',
  'last_one_standing',
  'whist',
  'elimination',
];

export function isTournamentAdmin(tournament, tgId) {
  if (!tournament || !tgId) return false;
  const numericId = Number(tgId);
  if (Number(tournament.creatorTgId) === numericId) return true;
  if (Array.isArray(tournament.coAdminTgIds)) {
    return tournament.coAdminTgIds.map(Number).includes(numericId);
  }
  return false;
}

/**
 * Преобразует Date / unix-секунды / unix-миллисекунды / ISO-строку в epoch ms (число) или null.
 * Числовые timestamp гарантированно корректно сериализуются мостом tgcloud (в отличие от сырых Date).
 * @param {unknown} val
 * @returns {number | null}
 */
export function toTimestampMs(val) {
  if (val === null || val === undefined || val === '') return null;
  if (val instanceof Date) {
    const ms = val.getTime();
    return Number.isNaN(ms) ? null : ms;
  }
  if (typeof val === 'number' && Number.isFinite(val)) {
    return val < 1e12 ? val * 1000 : val;
  }
  const s = String(val).trim();
  if (!s) return null;
  if (/^\d+$/.test(s)) {
    const n = Number(s);
    return Number.isFinite(n) ? (n < 1e12 ? n * 1000 : n) : null;
  }
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d.getTime();
}

export function sanitizeTournament(t, tzOffsetMin = 180) {
  if (!t) return null;
  const { publicToken: _omit, ...rest } = t;
  const count = Math.max(1, Number(t.tablesCount) || 1);
  const disabledTables = Array.isArray(t.disabledTables)
    ? [...new Set(t.disabledTables.map(Number).filter((n) => Number.isInteger(n) && n >= 1 && n <= count))].sort(
        (a, b) => a - b
      )
    : [];
  const coAdminTgIds = Array.isArray(t.coAdminTgIds)
    ? [...new Set(t.coAdminTgIds.map(Number).filter((n) => Number.isFinite(n) && n > 0 && n !== Number(t.creatorTgId)))]
    : [];
  return {
    ...rest,
    disabledTables,
    coAdminTgIds,
    dypMode: VALID_DYP_MODES.includes(t.dypMode) ? t.dypMode : 'monster',
    teamFormat: t.teamFormat === 'single' ? 'single' : 'pairs',
    roundRobinLoops: Math.max(1, Math.min(2, Number(t.roundRobinLoops) || 1)),
    losLives: Math.max(1, Math.min(10, Number(t.losLives) || 3)),
    skipQualification: Boolean(t.skipQualification || t.dypMode === 'elimination'),
    longMatchAlertMin: Math.max(1, Math.min(180, Number(t.longMatchAlertMin) || 15)),
    scoreReminderMin: Math.max(1, Math.min(60, Number(t.scoreReminderMin) || 3)),
    useBuckets: Boolean(t.useBuckets),
    useRank: Boolean(t.useRank),
    usePosition: Boolean(t.usePosition),
    publicPath: t.publicPath || null,
    venueId: t.venueId ?? null,
    tzOffsetMin: Number.isFinite(Number(tzOffsetMin)) ? Number(tzOffsetMin) : 180,
    scheduledAt: toTimestampMs(t.scheduledAt),
    startedAt: toTimestampMs(t.startedAt),
    finishedAt: toTimestampMs(t.finishedAt),
    createdAt: toTimestampMs(t.createdAt),
  };
}

/**
 * @param {unknown} value
 * @param {Date | null} [fallback=null]
 * @returns {Date | null}
 */
export function parseScheduledAt(value, fallback = null) {
  const ms = toTimestampMs(value);
  return ms !== null ? new Date(ms) : fallback;
}

export function isPlayoffDecidingSet(tournament, match) {
  if (!match) return true;
  const format = tournament?.playoffFormat || 'best_of_1';
  const neededSets = getSetsNeededToWin(format);
  if (neededSets <= 1) return true;
  if (match.status === 'FINISHED') {
    const setsCount =
      Array.isArray(match.setsHistory) && match.setsHistory.length > 0
        ? match.setsHistory.length
        : (Number(match.setsWon1) || 0) + (Number(match.setsWon2) || 0);
    return setsCount === 2 * neededSets - 1;
  }
  return (
    (Number(match.setsWon1) || 0) === neededSets - 1 &&
    (Number(match.setsWon2) || 0) === neededSets - 1
  );
}

export function getMatchRules(tournament, stage, match = null) {
  if (stage === 'PLAYOFF') {
    const winByTwo = Boolean(tournament.playoffWinByTwo) && isPlayoffDecidingSet(tournament, match);
    return {
      targetScore: tournament.playoffTargetScore,
      winByTwo,
      maxScore: tournament.playoffMaxScore,
      format: tournament.playoffFormat,
    };
  }
  return {
    targetScore: tournament.targetScore,
    winByTwo: tournament.winByTwo,
    maxScore: tournament.maxScore,
    format: 'best_of_1',
  };
}

export function getSetsNeededToWin(format) {
  if (format === 'best_of_5') return 3;
  if (format === 'best_of_3') return 2;
  return 1;
}

export function parseBoundedInt(value, fallback, min, max) {
  if (value === undefined || value === null || value === '') return fallback;
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, Math.trunc(num)));
}
