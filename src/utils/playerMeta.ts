import type { AppStateResponse, PlayerPosition, PlayerRank, Tournament } from '../types';

export const PLAYER_RANK_OPTIONS: Array<{
  value: PlayerRank;
  label: string;
  shortLabel: string;
}> = [
  { value: 'none', label: 'Без ранга', shortLabel: 'Без ранга' },
  { value: 'beginner', label: 'Beginner', shortLabel: 'Beg' },
  { value: 'novice', label: 'Novice', shortLabel: 'Nov' },
  { value: 'amateur', label: 'Amateur', shortLabel: 'Am' },
  { value: 'semipro', label: 'Semi-Pro', shortLabel: 'Semi-Pro' },
  { value: 'pro', label: 'Pro', shortLabel: 'Pro' },
  { value: 'master', label: 'Master', shortLabel: 'Master' },
];

export const PLAYER_POSITION_OPTIONS: Array<{
  value: PlayerPosition;
  label: string;
  shortLabel: string;
  emoji: string;
}> = [
  { value: 'forward', label: 'Нападающий', shortLabel: 'Нап', emoji: '⚡' },
  { value: 'defender', label: 'Защитник', shortLabel: 'Защ', emoji: '🛡️' },
  { value: 'universal', label: 'Универсал', shortLabel: 'Уни', emoji: '🔄' },
];

export function getRankLabel(rank?: PlayerRank | null, short = false): string {
  if (!rank) return 'Не указан';
  const found = PLAYER_RANK_OPTIONS.find((r) => r.value === rank);
  if (!found) return 'Не указан';
  return short ? found.shortLabel : found.label;
}

export function getPositionLabel(position?: PlayerPosition | null, short = false): string {
  if (!position) return 'Не указана';
  const found = PLAYER_POSITION_OPTIONS.find((p) => p.value === position);
  if (!found) return 'Не указана';
  return short ? found.shortLabel : found.label;
}

export function needsProfileOnboarding(
  tournament?: Tournament | null,
  user?: AppStateResponse['user'] | null
): { needRank: boolean; needPosition: boolean; needed: boolean } {
  if (!tournament || !user) {
    return { needRank: false, needPosition: false, needed: false };
  }
  const needRank = Boolean(tournament.useRank) && !user.playerRank;
  const needPosition = Boolean(tournament.usePosition) && !user.playerPosition;
  return {
    needRank,
    needPosition,
    needed: needRank || needPosition,
  };
}
