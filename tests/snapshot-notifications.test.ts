import { describe, expect, it } from 'vitest';
import type { MatchItem, TournamentPlayer, TournamentSnapshot } from '../src/types';
import { detectSnapshotNotifications } from '../src/utils/snapshotNotifications';

function makePlayer(overrides: Partial<TournamentPlayer> = {}): TournamentPlayer {
  return {
    id: 1,
    tournamentId: 10,
    tgId: 1001,
    name: 'Иван',
    initials: 'И',
    isActive: true,
    isGuest: false,
    byesCount: 0,
    seedingOrder: 0,
    ...overrides,
  };
}

function makeMatch(overrides: Partial<MatchItem> = {}): MatchItem {
  return {
    id: 50,
    roundNumber: 1,
    stage: 'QUALIFICATION',
    tableNumber: 2,
    team1Players: [],
    team2Players: [],
    team1Label: 'А + Б',
    team2Label: 'В + Г',
    status: 'PLAYING',
    score1: 0,
    score2: 0,
    setsWon1: 0,
    setsWon2: 0,
    setsHistory: null,
    ...overrides,
  };
}

function makeSnapshot(overrides: Partial<TournamentSnapshot> = {}): TournamentSnapshot {
  return {
    tournament: {
      id: 10,
      name: 'Кубок',
      creatorTgId: 1001,
      status: 'QUALIFICATION',
      tablesCount: 2,
      currentRound: 1,
      autoRounds: true,
      targetScore: 7,
      winByTwo: false,
      maxScore: 7,
      playoffSize: 8,
      thirdPlaceMatch: true,
      playoffFormat: 'best_of_3',
      playoffTargetScore: 5,
      playoffWinByTwo: true,
      playoffMaxScore: 10,
    },
    isAdmin: false,
    myPlayerId: 1,
    players: [makePlayer()],
    leaderboard: [],
    currentRoundMatches: [],
    playoffMatches: [],
    myCurrentMatch: null,
    myHistory: [],
    ...overrides,
  };
}

describe('detectSnapshotNotifications', () => {
  it('notifies with toast and match dot when a new match appears', () => {
    const prev = makeSnapshot({ myCurrentMatch: null });
    const next = makeSnapshot({ myCurrentMatch: makeMatch({ id: 51, tableNumber: 3 }) });

    const res = detectSnapshotNotifications(prev, next, 1001);
    expect(res.dots.match).toBe(true);
    expect(res.toasts).toHaveLength(1);
    expect(res.toasts[0]).toMatchObject({
      message: 'Новый матч на столе 3!',
      variant: 'success',
      haptic: 'success',
    });
  });

  it('notifies when opponent submits score for confirmation', () => {
    const prev = makeSnapshot({
      myCurrentMatch: makeMatch({ id: 51, tableNumber: 2, status: 'PLAYING' }),
    });
    const next = makeSnapshot({
      myCurrentMatch: makeMatch({
        id: 51,
        tableNumber: 2,
        status: 'WAITING_CONFIRM',
        submittedByTgId: 2002,
      }),
    });

    const res = detectSnapshotNotifications(prev, next, 1001);
    expect(res.dots.match).toBe(true);
    expect(res.toasts[0].message).toContain('Соперник отправил счёт');
  });

  it('notifies with toast and players dot when someone joins via link', () => {
    const prev = makeSnapshot({ players: [makePlayer({ id: 1, name: 'Иван' })] });
    const next = makeSnapshot({
      players: [
        makePlayer({ id: 1, name: 'Иван' }),
        makePlayer({ id: 2, tgId: 1002, name: 'Алексей' }),
      ],
    });

    const res = detectSnapshotNotifications(prev, next, 1001);
    expect(res.dots.players).toBe(true);
    expect(res.toasts[0].message).toBe('Алексей зашёл в турнир');
  });

  it('notifies with toast and players dot when someone leaves (deleted or soft-paused)', () => {
    const prev = makeSnapshot({
      players: [
        makePlayer({ id: 1, name: 'Иван' }),
        makePlayer({ id: 2, tgId: 1002, name: 'Пётр', isActive: true }),
        makePlayer({ id: 3, tgId: 1003, name: 'Сергей', isActive: true }),
      ],
    });
    const next = makeSnapshot({
      players: [
        makePlayer({ id: 1, name: 'Иван' }),
        makePlayer({ id: 3, tgId: null, name: 'Сергей', isActive: false, isGuest: true }),
      ],
    });

    const res = detectSnapshotNotifications(prev, next, 1001);
    expect(res.dots.players).toBe(true);
    expect(res.toasts[0].message).toBe('Пётр и Сергей выписались из турнира');
  });

  it('ignores snapshots from different tournaments', () => {
    const prev = makeSnapshot({ tournament: { ...makeSnapshot().tournament, id: 10 } });
    const next = makeSnapshot({
      tournament: { ...makeSnapshot().tournament, id: 11 },
      myCurrentMatch: makeMatch(),
    });

    const res = detectSnapshotNotifications(prev, next, 1001);
    expect(res.toasts).toHaveLength(0);
    expect(res.dots).toEqual({});
  });
});
