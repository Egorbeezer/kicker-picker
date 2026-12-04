import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { installTestDom } from './helpers/dom';
import { getUnfinishedPastTournamentInfo } from '../src/utils/date';
import { TournamentHistoryCard } from '../src/components/TournamentHistoryCard';
import { WiseAdminDashboardView } from '../src/components/wise/WiseAdminDashboardView';
import type { TournamentHistoryItem, TournamentSnapshot } from '../src/types';

function makeTournamentItem(overrides: Partial<TournamentHistoryItem> = {}): TournamentHistoryItem {
  return {
    id: 77,
    name: 'Вчерашний DYP',
    creatorTgId: 42,
    status: 'QUALIFICATION',
    currentRound: 2,
    tablesCount: 2,
    autoRounds: true,
    pendingPlayoff: false,
    dypMode: 'monster',
    targetScore: 5,
    winByTwo: false,
    maxScore: 5,
    playoffSize: 4,
    thirdPlaceMatch: true,
    playoffFormat: 'best_of_1',
    playoffTargetScore: 5,
    playoffWinByTwo: false,
    playoffMaxScore: 5,
    participantsCount: 8,
    myStats: null,
    ...overrides,
  };
}

function makeAdminSnapshot(overrides: Partial<TournamentSnapshot> = {}): TournamentSnapshot {
  const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  return {
    tournament: makeTournamentItem({ startedAt: yesterday, createdAt: yesterday }),
    isAdmin: true,
    isCreator: true,
    myPlayerId: 1,
    players: [
      { id: 1, tournamentId: 77, tgId: 42, name: 'Егор', initials: 'Е', isActive: true, isGuest: false, byesCount: 0 },
      { id: 2, tournamentId: 77, tgId: 43, name: 'Анна', initials: 'А', isActive: true, isGuest: false, byesCount: 0 },
      { id: 3, tournamentId: 77, tgId: 44, name: 'Иван', initials: 'И', isActive: true, isGuest: false, byesCount: 0 },
      { id: 4, tournamentId: 77, tgId: 45, name: 'Олег', initials: 'О', isActive: true, isGuest: false, byesCount: 0 },
    ],
    leaderboard: [],
    currentRoundMatches: [
      {
        id: 10,
        stage: 'QUALIFICATION',
        roundNumber: 2,
        bracketSlot: null,
        tableNumber: 1,
        team1Players: [],
        team2Players: [],
        team1Label: 'Егор & Анна',
        team2Label: 'Иван & Олег',
        status: 'FINISHED',
        score1: 5,
        score2: 3,
        setsWon1: 0,
        setsWon2: 0,
        setsHistory: null,
      },
    ],
    playoffMatches: [],
    myCurrentMatch: null,
    myHistory: [],
    ...overrides,
  };
}

describe('getUnfinishedPastTournamentInfo', () => {
  it('detects yesterday and older unfinished tournaments, ignoring today and finished', () => {
    const now = new Date(2026, 11, 3, 12, 0, 0); // 03.12.2026 12:00
    const yesterday = new Date(2026, 11, 2, 20, 30, 0);
    const threeDaysAgo = new Date(2026, 10, 30, 19, 0, 0);
    const today = new Date(2026, 11, 3, 9, 0, 0);

    expect(
      getUnfinishedPastTournamentInfo({ status: 'QUALIFICATION', startedAt: yesterday }, now)
    ).toEqual({
      isPastUnfinished: true,
      isYesterday: true,
      dateLabel: '02.12.2026',
    });

    expect(
      getUnfinishedPastTournamentInfo({ status: 'PLAYOFF', createdAt: threeDaysAgo }, now)
    ).toEqual({
      isPastUnfinished: true,
      isYesterday: false,
      dateLabel: '30.11.2026',
    });

    expect(
      getUnfinishedPastTournamentInfo({ status: 'QUALIFICATION', startedAt: today }, now).isPastUnfinished
    ).toBe(false);

    expect(
      getUnfinishedPastTournamentInfo({ status: 'FINISHED', startedAt: yesterday }, now).isPastUnfinished
    ).toBe(false);
  });
});

describe('Past unfinished tournament UI highlights', () => {
  let cleanupDom: (() => void) | null = null;

  afterEach(() => {
    cleanupDom?.();
    cleanupDom = null;
    vi.restoreAllMocks();
  });

  it('highlights yesterday unfinished TournamentHistoryCard for admin and player', () => {
    const dom = installTestDom();
    cleanupDom = dom.cleanup;
    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    act(() => {
      root.render(
        <div>
          <TournamentHistoryCard
            item={makeTournamentItem({ id: 1, startedAt: yesterday })}
            isAdmin
            onClick={() => {}}
          />
          <TournamentHistoryCard
            item={makeTournamentItem({ id: 2, startedAt: yesterday })}
            isAdmin={false}
            onClick={() => {}}
          />
          <TournamentHistoryCard
            item={makeTournamentItem({ id: 3, startedAt: new Date().toISOString() })}
            isAdmin
            onClick={() => {}}
          />
        </div>
      );
    });

    const badges = container.querySelectorAll('[data-testid="past-unfinished-badge"]');
    expect(badges).toHaveLength(2);
    expect(badges[0].textContent).toContain('Вчерашний турнир · нужно завершить');
    expect(badges[1].textContent).toContain('Вчерашний турнир · ещё не завершён');

    const cards = container.querySelectorAll('button');
    expect(cards[0].getAttribute('data-past-unfinished')).toBe('true');
    expect(cards[2].getAttribute('data-past-unfinished')).toBeNull();

    act(() => root.unmount());
  });

  it('renders warning banner with quick finish button in WiseAdminDashboardView', () => {
    const dom = installTestDom();
    cleanupDom = dom.cleanup;

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    const snap = makeAdminSnapshot();

    act(() => {
      root.render(
        <WiseAdminDashboardView
          snapshot={snap}
          onStartRound={async () => {}}
          onStartPlayoff={async () => {}}
          onCancelPendingPlayoff={async () => {}}
          onFinishTournament={async () => {}}
          onDeleteLastRound={async () => {}}
          onAdminSaveMatch={async () => {}}
          onAdminManageMatch={async () => {}}
          onToggleLive={async () => {}}
          busy={false}
        />
      );
    });

    const banner = container.querySelector('[data-testid="past-unfinished-banner"]');
    expect(banner).not.toBeNull();
    expect(banner?.textContent).toContain('Турнир со вчерашнего дня не завершён');
    expect(banner?.textContent).toContain('Завершить турнир');
    expect(container.textContent).toContain('Удалить раунд');

    act(() => {
      root.render(
        <WiseAdminDashboardView
          snapshot={makeAdminSnapshot({
            tournament: makeTournamentItem({ status: 'FINISHED', currentRound: 2 }),
          })}
          onStartRound={async () => {}}
          onStartPlayoff={async () => {}}
          onCancelPendingPlayoff={async () => {}}
          onFinishTournament={async () => {}}
          onDeleteLastRound={async () => {}}
          onAdminSaveMatch={async () => {}}
          onAdminManageMatch={async () => {}}
          onToggleLive={async () => {}}
          busy={false}
        />
      );
    });
    expect(container.textContent).not.toContain('Удалить раунд');

    act(() => root.unmount());
  });

  it('PublicLiveView stops 4s polling once tournament status is FINISHED', async () => {
    const dom = installTestDom();
    cleanupDom = dom.cleanup;
    vi.useFakeTimers();

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      text: async () =>
        JSON.stringify({
          v: 1,
          updatedAt: Date.now(),
          tournament: makeTournamentItem({ status: 'FINISHED', publicPath: 'kp_77_done' }),
          leaderboard: [],
          currentRoundMatches: [],
          playoffMatches: [],
          finishedMatches: [],
        }),
    });
    vi.stubGlobal('fetch', fetchMock);
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });

    const { PublicLiveView } = await import('../src/components/PublicLiveView');
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    await act(async () => {
      root.render(
        <PublicLiveView publicPath="kp_77_done" theme="dark" onToggleTheme={() => {}} />
      );
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);

    await act(async () => {
      vi.advanceTimersByTime(12_000);
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);

    act(() => root.unmount());
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
});
