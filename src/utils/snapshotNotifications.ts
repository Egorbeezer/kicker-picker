import type { TournamentSnapshot } from '../types';

export interface SnapshotToast {
  message: string;
  variant: 'default' | 'success';
  haptic: 'success' | 'light' | 'warning';
  target: 'match' | 'players' | 'table';
}

export interface UnreadDots {
  match: boolean;
  players: boolean;
  table: boolean;
}

export interface SnapshotDiffResult {
  toasts: SnapshotToast[];
  dots: Partial<UnreadDots>;
}

function formatNamesList(names: string[], singleVerb: string, pluralVerb: string): string {
  if (names.length === 1) return `${names[0]} ${singleVerb}`;
  if (names.length === 2) return `${names[0]} и ${names[1]} ${pluralVerb}`;
  return `${names.length} участн. ${pluralVerb}`;
}

/**
 * Сравнивает предыдущий и новый снимок одного турнира (полученный при фоновом опросе)
 * и возвращает внутренние тосты + флаги непрочитанных уведомлений для иконок меню.
 */
export function detectSnapshotNotifications(
  prev: TournamentSnapshot,
  next: TournamentSnapshot,
  currentUserId?: number | null
): SnapshotDiffResult {
  if (prev.tournament.id !== next.tournament.id) {
    return { toasts: [], dots: {} };
  }

  const toasts: SnapshotToast[] = [];
  const dots: Partial<UnreadDots> = {};

  // 1. Новый матч или отправка счёта соперником
  const prevMatch = prev.myCurrentMatch;
  const nextMatch = next.myCurrentMatch;
  if (nextMatch && (nextMatch.status === 'PLAYING' || nextMatch.status === 'WAITING_CONFIRM')) {
    if (!prevMatch || prevMatch.id !== nextMatch.id) {
      toasts.push({
        message: `Новый матч на столе ${nextMatch.tableNumber}!`,
        variant: 'success',
        haptic: 'success',
        target: 'match',
      });
      dots.match = true;
    } else if (
      prevMatch.id === nextMatch.id &&
      nextMatch.status === 'WAITING_CONFIRM' &&
      prevMatch.status !== 'WAITING_CONFIRM' &&
      nextMatch.submittedByTgId !== currentUserId
    ) {
      toasts.push({
        message: `Соперник отправил счёт (Стол ${nextMatch.tableNumber})`,
        variant: 'default',
        haptic: 'warning',
        target: 'match',
      });
      dots.match = true;
    }
  }

  // 2. Участники зашли по ссылке или выписались
  const prevById = new Map(prev.players.map((p) => [p.id, p]));
  const nextById = new Map(next.players.map((p) => [p.id, p]));

  const joinedNames = next.players
    .filter((p) => !prevById.has(p.id))
    .map((p) => p.name);

  const leftNames = prev.players
    .filter((p) => {
      const np = nextById.get(p.id);
      if (!np) return true;
      return p.tgId != null && np.tgId == null && !np.isActive;
    })
    .map((p) => p.name);

  if (joinedNames.length > 0) {
    toasts.push({
      message: formatNamesList(joinedNames, 'зашёл в турнир', 'зашли в турнир'),
      variant: 'default',
      haptic: 'light',
      target: 'players',
    });
    dots.players = true;
  }

  if (leftNames.length > 0) {
    toasts.push({
      message: formatNamesList(leftNames, 'выписался из турнира', 'выписались из турнира'),
      variant: 'default',
      haptic: 'light',
      target: 'players',
    });
    dots.players = true;
  }

  // 3. Смена этапа турнира
  if (prev.tournament.status !== 'PLAYOFF' && next.tournament.status === 'PLAYOFF') {
    toasts.push({
      message: 'Начался плей-офф!',
      variant: 'success',
      haptic: 'success',
      target: 'table',
    });
    dots.table = true;
  } else if (prev.tournament.status !== 'FINISHED' && next.tournament.status === 'FINISHED') {
    toasts.push({
      message: 'Турнир завершён!',
      variant: 'success',
      haptic: 'success',
      target: 'table',
    });
    dots.table = true;
  }

  return { toasts, dots };
}
