import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { installTestDom } from './helpers/dom';
import { getStartTarget, getStartTournamentId } from '../src/api/client';
import { WiseAdminDashboardView } from '../src/components/wise/WiseAdminDashboardView';
import type { TournamentSnapshot } from '../src/types';

describe('Long match deep link', () => {
  const cleanups: Array<() => void> = [];

  afterEach(() => {
    while (cleanups.length > 0) {
      cleanups.pop()?.();
    }
    vi.restoreAllMocks();
  });

  it('parses tournament-only and match deep links in getStartTarget and getStartTournamentId', () => {
    const { cleanup } = installTestDom();
    cleanups.push(cleanup);

    window.history.replaceState({}, '', '/?startapp=42_match_90');
    expect(getStartTarget()).toEqual({ tournamentId: 42, matchId: 90 });
    expect(getStartTournamentId()).toBe(42);

    window.history.replaceState({}, '', '/?startapp=77');
    expect(getStartTarget()).toEqual({ tournamentId: 77, matchId: null });
    expect(getStartTournamentId()).toBe(77);

    window.Telegram = {
      WebApp: {
        initDataUnsafe: { start_param: '15_match_301' },
      } as NonNullable<Window['Telegram']>['WebApp'],
    };
    window.history.replaceState({}, '', '/');
    expect(getStartTarget()).toEqual({ tournamentId: 15, matchId: 301 });
    expect(getStartTournamentId()).toBe(15);

    window.Telegram = undefined;
    window.history.replaceState({}, '', '/?startapp=invalid');
    expect(getStartTarget()).toBeNull();
    expect(getStartTournamentId()).toBeNull();
  });

  it('opens editingMatch modal automatically in WiseAdminDashboardView when initialMatchId is passed', async () => {
    const { cleanup } = installTestDom();
    cleanups.push(cleanup);

    const match = {
      id: 90,
      tournamentId: 42,
      stage: 'QUALIFICATION' as const,
      roundNumber: 1,
      bracketSlot: null,
      tableNumber: 1,
      team1Ids: [1, 2],
      team2Ids: [3, 4],
      team1Label: 'Шаль · Оаоаллашкшле',
      team2Label: 'Неплохо · Гоголь',
      team1Players: [],
      team2Players: [],
      score1: 0,
      score2: 0,
      setsWon1: 0,
      setsWon2: 0,
      setsHistory: [],
      status: 'PLAYING' as const,
      submittedByTeam: null,
      submittedScore1: null,
      submittedScore2: null,
      winnerTeam: null,
      myTeam: null,
      createdAt: null,
      finishedAt: null,
    };

    const snapshot: TournamentSnapshot = {
      tournament: {
        id: 42,
        name: 'Дружба DYP 04.12.2026',
        inviteCode: 'DRUZHBA',
        status: 'QUALIFICATION',
        dypMode: 'RANDOM_DYP',
        tableCount: 2,
        tablesCount: 2,
        disabledTables: [],
        qualRounds: 4,
        currentRound: 1,
        playoffSize: 8,
        playoffFormat: 'single_elim',
        targetScore: 5,
        bo3Playoff: false,
        bo3FinalOnly: false,
        thirdPlaceMatch: false,
        autoRounds: false,
        losLives: 3,
        isLive: false,
        liveUrl: null,
        creatorTgId: 500,
        coAdminTgIds: [],
        longMatchAlertMin: 15,
        scoreReminderMin: 3,
        createdAt: null,
        startedAt: null,
        finishedAt: null,
      },
      players: [],
      currentRoundMatches: [match],
      playoffMatches: [],
      allMatches: [match],
      leaderboard: [],
      myPlayer: null,
      myCurrentMatch: null,
      isAdmin: true,
      pendingPlayoff: null,
      snapshotVersion: 'v1',
    } as unknown as TournamentSnapshot;

    const onInitialMatchHandled = vi.fn();
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    await act(async () => {
      root.render(
        <WiseAdminDashboardView
          snapshot={snapshot}
          onStartRound={async () => {}}
          onStartPlayoff={async () => {}}
          onCancelPendingPlayoff={async () => {}}
          onFinishTournament={async () => {}}
          onDeleteLastRound={async () => {}}
          onAdminSaveMatch={async () => {}}
          onAdminManageMatch={async () => {}}
          onToggleLive={async () => {}}
          initialMatchId={90}
          onInitialMatchHandled={onInitialMatchHandled}
          busy={false}
        />
      );
    });

    expect(onInitialMatchHandled).toHaveBeenCalledTimes(1);
    expect(document.body.textContent).toContain('Редактирование матча (Стол 1)');
    expect(document.body.textContent).toContain('Шаль · Оаоаллашкшле');
    expect(document.body.textContent).toContain('Неплохо · Гоголь');

    await act(async () => {
      root.unmount();
    });
  });
});
