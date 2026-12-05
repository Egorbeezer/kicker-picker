import type { MatchItem } from '../types';

function toValidDate(val?: string | number | Date | null): Date | null {
  if (val === null || val === undefined || val === '') return null;
  if (val instanceof Date) return Number.isNaN(val.getTime()) ? null : val;
  if (typeof val === 'number') {
    if (!Number.isFinite(val)) return null;
    const ms = val < 1e12 ? val * 1000 : val;
    const d = new Date(ms);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const s = String(val).trim();
  if (!s) return null;
  if (/^\d+$/.test(s)) {
    const n = Number(s);
    if (!Number.isFinite(n)) return null;
    const d = new Date(n < 1e12 ? n * 1000 : n);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const ymd = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (ymd) {
    return new Date(Number(ymd[1]), Number(ymd[2]) - 1, Number(ymd[3]));
  }
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}

interface DateParts {
  y: number;
  mo: number;
  d: number;
  h: number;
  mi: number;
}

/** Компоненты даты: в часовом поясе города (offsetMin от UTC) или, если смещение не задано, в локальном. */
function partsAt(d: Date, offsetMin?: number | null): DateParts {
  if (typeof offsetMin === 'number' && Number.isFinite(offsetMin)) {
    const s = new Date(d.getTime() + offsetMin * 60000);
    return {
      y: s.getUTCFullYear(),
      mo: s.getUTCMonth() + 1,
      d: s.getUTCDate(),
      h: s.getUTCHours(),
      mi: s.getUTCMinutes(),
    };
  }
  return { y: d.getFullYear(), mo: d.getMonth() + 1, d: d.getDate(), h: d.getHours(), mi: d.getMinutes() };
}

const pad2 = (n: number) => String(n).padStart(2, '0');

export function formatDateRu(val?: string | number | Date | null, offsetMin?: number | null): string {
  const d = toValidDate(val);
  if (!d) return '';
  const p = partsAt(d, offsetMin);
  return `${pad2(p.d)}.${pad2(p.mo)}.${p.y}`;
}

export function formatDateYmd(val?: string | number | Date | null, offsetMin?: number | null): string {
  const d = toValidDate(val);
  if (!d) return '';
  const p = partsAt(d, offsetMin);
  return `${p.y}-${pad2(p.mo)}-${pad2(p.d)}`;
}

export function formatDateTimeRu(val?: string | number | Date | null, offsetMin?: number | null): string {
  const d = toValidDate(val);
  if (!d) return '';
  const p = partsAt(d, offsetMin);
  return `${pad2(p.d)}.${pad2(p.mo)}.${p.y}, ${pad2(p.h)}:${pad2(p.mi)}`;
}

export function splitLocalDateAndTime(
  val?: string | number | Date | null,
  offsetMin?: number | null
): {
  date: string;
  time: string;
} {
  const d = toValidDate(val) ?? new Date();
  const p = partsAt(d, offsetMin);
  return {
    date: `${p.y}-${pad2(p.mo)}-${pad2(p.d)}`,
    time: `${pad2(p.h)}:${pad2(p.mi)}`,
  };
}

/** Собирает ISO-момент из даты/времени, введённых в часовом поясе города (или локальном, если смещение не задано). */
export function combineLocalDateAndTime(
  dateYmd: string,
  timeHm: string,
  offsetMin?: number | null
): string | null {
  const mDate = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateYmd || '').trim());
  if (!mDate) return null;
  const mTime = /^(\d{1,2}):(\d{2})$/.exec(String(timeHm || '').trim());
  const hh = mTime ? Math.max(0, Math.min(23, Number(mTime[1]))) : 0;
  const mm = mTime ? Math.max(0, Math.min(59, Number(mTime[2]))) : 0;
  const d =
    typeof offsetMin === 'number' && Number.isFinite(offsetMin)
      ? new Date(Date.UTC(Number(mDate[1]), Number(mDate[2]) - 1, Number(mDate[3]), hh, mm, 0, 0) - offsetMin * 60000)
      : new Date(Number(mDate[1]), Number(mDate[2]) - 1, Number(mDate[3]), hh, mm, 0, 0);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** Номер календарного дня (в часовом поясе offsetMin или локальном) для сравнения дней. */
function dayNumberAt(d: Date, offsetMin?: number | null): number {
  const p = partsAt(d, offsetMin);
  return Math.floor(Date.UTC(p.y, p.mo - 1, p.d) / 86400000);
}

export function isFutureScheduledTournament(
  tournament:
    | {
        status?: string | null;
        scheduledAt?: string | number | Date | null;
        tzOffsetMin?: number | null;
      }
    | null
    | undefined,
  now: Date = new Date()
): boolean {
  if (!tournament || tournament.status === 'FINISHED' || !tournament.scheduledAt) {
    return false;
  }
  const d = toValidDate(tournament.scheduledAt);
  if (!d) return false;
  return dayNumberAt(d, tournament.tzOffsetMin) > dayNumberAt(now, tournament.tzOffsetMin);
}

export interface UnfinishedPastTournamentInfo {
  isPastUnfinished: boolean;
  isYesterday: boolean;
  dateLabel: string;
}

/**
 * Проверяет, что турнир не завершён и был запланирован/запущен вчера или раньше (по локальной дате).
 */
export function getUnfinishedPastTournamentInfo(
  tournament:
    | {
        status?: string | null;
        scheduledAt?: string | number | Date | null;
        startedAt?: string | number | Date | null;
        createdAt?: string | number | Date | null;
        tzOffsetMin?: number | null;
      }
    | null
    | undefined,
  now: Date = new Date()
): UnfinishedPastTournamentInfo {
  if (!tournament || tournament.status === 'FINISHED') {
    return { isPastUnfinished: false, isYesterday: false, dateLabel: '' };
  }
  const d = toValidDate(tournament.startedAt || tournament.scheduledAt || tournament.createdAt);
  if (!d) {
    return { isPastUnfinished: false, isYesterday: false, dateLabel: '' };
  }
  const itemDay = dayNumberAt(d, tournament.tzOffsetMin);
  const today = dayNumberAt(now, tournament.tzOffsetMin);
  if (itemDay >= today) {
    return { isPastUnfinished: false, isYesterday: false, dateLabel: '' };
  }
  const diffDays = today - itemDay;
  return {
    isPastUnfinished: true,
    isYesterday: diffDays === 1,
    dateLabel: formatDateRu(d, tournament.tzOffsetMin),
  };
}

/** Извлекает часть названия турнира до даты (DD.MM.YYYY, DD.MM, YYYY-MM-DD и т.п.). */
export function extractTournamentNamePrefix(name: string): string {
  const trimmed = String(name || '').trim();
  if (!trimmed) return '';
  const dateMatch = /(?:^|\s)(?:\d{1,2}[./-]\d{1,2}(?:[./-]\d{2,4})?|\d{4}[./-]\d{1,2}[./-]\d{1,2})(?=\s|$)/.exec(
    trimmed
  );
  if (!dateMatch) return trimmed;
  return trimmed.slice(0, dateMatch.index).trim();
}

/** Подставляет текущую дату после сохранённого префикса названия турнира. */
export function buildTournamentNameWithDate(prefix: string, date: Date = new Date()): string {
  const cleanPrefix = String(prefix || '').trim();
  const dateStr = formatDateRu(date);
  if (!cleanPrefix) return dateStr;
  return dateStr ? `${cleanPrefix} ${dateStr}` : cleanPrefix;
}

export function formatTimeHm(val?: string | number | Date | null, offsetMin?: number | null): string {
  const d = toValidDate(val);
  if (!d) return '';
  const p = partsAt(d, offsetMin);
  return `${pad2(p.h)}:${pad2(p.mi)}`;
}

export function formatTimeHms(val?: string | number | Date | null, offsetMin?: number | null): string {
  const d = toValidDate(val);
  if (!d) return '';
  const p = partsAt(d, offsetMin);
  return `${pad2(p.h)}:${pad2(p.mi)}:${pad2(d.getUTCSeconds())}`;
}

export function formatDurationHm(totalMinutes?: number | null): string {
  const mins = Math.max(0, Math.round(Number(totalMinutes) || 0));
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h === 0) return `${m} мин`;
  if (m === 0) return `${h} ч`;
  return `${h} ч ${m} мин`;
}

export interface PodiumPlaces {
  first: string | null;
  second: string | null;
  third: string | null;
}

function getWinnerTeam(m: MatchItem): 1 | 2 {
  const t1Won =
    m.setsWon1 > m.setsWon2 || (m.setsWon1 === m.setsWon2 && m.score1 > m.score2);
  return t1Won ? 1 : 2;
}

export function getPlayoffPodium(playoffMatches: MatchItem[]): PodiumPlaces {
  const finalMatch = playoffMatches.find(
    (m) => m.bracketSlot === 'FINAL' && m.status === 'FINISHED'
  );
  const thirdMatch = playoffMatches.find(
    (m) => m.bracketSlot === 'THIRD_PLACE' && m.status === 'FINISHED'
  );

  let first: string | null = null;
  let second: string | null = null;
  let third: string | null = null;

  if (finalMatch) {
    const w = getWinnerTeam(finalMatch);
    first = w === 1 ? finalMatch.team1Label : finalMatch.team2Label;
    second = w === 1 ? finalMatch.team2Label : finalMatch.team1Label;
  }

  if (thirdMatch) {
    const w = getWinnerTeam(thirdMatch);
    third = w === 1 ? thirdMatch.team1Label : thirdMatch.team2Label;
  }

  return { first, second, third };
}

export interface PlayerPlayoffResult {
  participated: boolean;
  place: 1 | 2 | 3 | 4 | null;
  isPodium: boolean;
  headline: string;
  wins: number;
  losses: number;
}

function isMatchParticipant(m: MatchItem, playerId: number): boolean {
  if (m.myTeam === 1 || m.myTeam === 2) return true;
  return (
    m.team1Players.some((p) => p.id === playerId) ||
    m.team2Players.some((p) => p.id === playerId)
  );
}

function getPlayerMatchTeam(m: MatchItem, playerId: number): 1 | 2 | null {
  if (m.myTeam === 1 || m.myTeam === 2) return m.myTeam;
  if (m.team1Players.some((p) => p.id === playerId)) return 1;
  if (m.team2Players.some((p) => p.id === playerId)) return 2;
  return null;
}

function getPlayoffStageHeadline(slot: string | null): string {
  if (!slot) return 'Участие в плей-офф';
  if (slot.startsWith('SF')) return 'Дошли до полуфинала';
  if (slot.startsWith('QF')) return 'Дошли до четвертьфинала';
  if (slot.startsWith('EF')) return 'Дошли до 1/8 финала';
  if (slot.startsWith('R32_')) return 'Дошли до 1/16 финала';
  return 'Участие в плей-офф';
}

function getSlotDepthWeight(slot: string | null): number {
  if (!slot) return 0;
  if (slot === 'FINAL') return 6;
  if (slot === 'THIRD_PLACE') return 5;
  if (slot.startsWith('SF')) return 4;
  if (slot.startsWith('QF')) return 3;
  if (slot.startsWith('EF')) return 2;
  if (slot.startsWith('R32_')) return 1;
  return 0;
}

export function getPlayerPlayoffResult(
  playoffMatches: MatchItem[],
  myPlayerId: number | null
): PlayerPlayoffResult | null {
  if (myPlayerId == null || playoffMatches.length === 0) return null;

  const myMatches = playoffMatches.filter(
    (m) => m.status !== 'CANCELLED' && isMatchParticipant(m, myPlayerId)
  );

  if (myMatches.length === 0) {
    return {
      participated: false,
      place: null,
      isPodium: false,
      headline: 'Не прошли в плей-офф',
      wins: 0,
      losses: 0,
    };
  }

  let wins = 0;
  let losses = 0;
  for (const m of myMatches) {
    if (m.status !== 'FINISHED') continue;
    const team = getPlayerMatchTeam(m, myPlayerId);
    if (!team) continue;
    if (getWinnerTeam(m) === team) wins += 1;
    else losses += 1;
  }

  const finalMatch = myMatches.find(
    (m) => m.bracketSlot === 'FINAL' && m.status === 'FINISHED'
  );
  if (finalMatch) {
    const won = getWinnerTeam(finalMatch) === getPlayerMatchTeam(finalMatch, myPlayerId);
    const place = won ? 1 : 2;
    return {
      participated: true,
      place,
      isPodium: true,
      headline: `Вы заняли ${place} место в плей-офф`,
      wins,
      losses,
    };
  }

  const thirdMatch = myMatches.find(
    (m) => m.bracketSlot === 'THIRD_PLACE' && m.status === 'FINISHED'
  );
  if (thirdMatch) {
    const won = getWinnerTeam(thirdMatch) === getPlayerMatchTeam(thirdMatch, myPlayerId);
    if (won) {
      return {
        participated: true,
        place: 3,
        isPodium: true,
        headline: 'Вы заняли 3 место в плей-офф',
        wins,
        losses,
      };
    }
    return {
      participated: true,
      place: 4,
      isPodium: false,
      headline: 'Вы заняли 4 место в плей-офф',
      wins,
      losses,
    };
  }

  const deepestMatch = [...myMatches].sort(
    (a, b) => getSlotDepthWeight(b.bracketSlot) - getSlotDepthWeight(a.bracketSlot)
  )[0];

  return {
    participated: true,
    place: null,
    isPodium: false,
    headline: getPlayoffStageHeadline(deepestMatch?.bracketSlot ?? null),
    wins,
    losses,
  };
}
