import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { installTestDom } from './helpers/dom';
import { generateDypRound } from '../tgcloud/lib/dyp.js';
import { needsProfileOnboarding } from '../src/utils/playerMeta';
import { ProfileSetupModal } from '../src/components/ProfileSetupModal';
import { WiseAdminDashboardView } from '../src/components/wise/WiseAdminDashboardView';
import type { Tournament, TournamentSnapshot } from '../src/types';

const cleanups: Array<() => void> = [];

afterEach(() => {
  while (cleanups.length) {
    const fn = cleanups.pop();
    fn?.();
  }
  vi.restoreAllMocks();
});

function makePlayer(id: number, overrides: Record<string, unknown> = {}) {
  return {
    id,
    name: `Игрок ${id}`,
    isActive: true,
    byesCount: 0,
    sortOrder: id,
    ...overrides,
  };
}

describe('Rank and Position pairing algorithms', () => {
  it('pairs forward + defender when usePosition is enabled in Monster DYP', () => {
    const players = [
      makePlayer(1, { playerPosition: 'forward' }),
      makePlayer(2, { playerPosition: 'forward' }),
      makePlayer(3, { playerPosition: 'forward' }),
      makePlayer(4, { playerPosition: 'forward' }),
      makePlayer(5, { playerPosition: 'defender' }),
      makePlayer(6, { playerPosition: 'defender' }),
      makePlayer(7, { playerPosition: 'defender' }),
      makePlayer(8, { playerPosition: 'defender' }),
    ];

    const res = generateDypRound({
      players,
      tablesCount: 2,
      dypMode: 'monster',
      usePosition: true,
      randomFn: () => 0.42,
    });

    const posById = new Map(players.map((p) => [p.id, p.playerPosition]));
    for (const m of res.pairings) {
      const t1 = [posById.get(m.team1[0]), posById.get(m.team1[1])].sort();
      const t2 = [posById.get(m.team2[0]), posById.get(m.team2[1])].sort();
      expect(t1).toEqual(['defender', 'forward']);
      expect(t2).toEqual(['defender', 'forward']);
    }
  });

  it('balances match strength when useRank is enabled in Monster DYP', () => {
    const players = [
      makePlayer(1, { playerRank: 'master' }), // 6
      makePlayer(2, { playerRank: 'master' }), // 6
      makePlayer(3, { playerRank: 'pro' }), // 5
      makePlayer(4, { playerRank: 'pro' }), // 5
      makePlayer(5, { playerRank: 'beginner' }), // 1
      makePlayer(6, { playerRank: 'beginner' }), // 1
      makePlayer(7, { playerRank: 'novice' }), // 2
      makePlayer(8, { playerRank: 'novice' }), // 2
    ];
    const lvl: Record<string, number> = {
      beginner: 1,
      novice: 2,
      amateur: 3,
      semipro: 4,
      pro: 5,
      master: 6,
    };
    const lvlById = new Map(players.map((p) => [p.id, lvl[p.playerRank as string]]));

    const res = generateDypRound({
      players,
      tablesCount: 2,
      dypMode: 'monster',
      useRank: true,
      randomFn: () => 0.3,
    });

    for (const m of res.pairings) {
      const sum1 = (lvlById.get(m.team1[0]) || 0) + (lvlById.get(m.team1[1]) || 0);
      const sum2 = (lvlById.get(m.team2[0]) || 0) + (lvlById.get(m.team2[1]) || 0);
      expect(Math.abs(sum1 - sum2)).toBeLessThanOrEqual(1);
    }
  });

  it('pairs forward + defender and balances ranks in Classic DYP', () => {
    const players = [
      makePlayer(1, { playerPosition: 'forward', playerRank: 'master' }),
      makePlayer(2, { playerPosition: 'forward', playerRank: 'beginner' }),
      makePlayer(3, { playerPosition: 'defender', playerRank: 'master' }),
      makePlayer(4, { playerPosition: 'defender', playerRank: 'beginner' }),
    ];

    const res = generateDypRound({
      players,
      tablesCount: 1,
      dypMode: 'classic',
      useRank: true,
      usePosition: true,
      randomFn: () => 0.5,
    });

    expect(res.pairings).toHaveLength(1);
    const [m] = res.pairings;
    const posById = new Map(players.map((p) => [p.id, p.playerPosition]));
    expect([posById.get(m.team1[0]), posById.get(m.team1[1])].sort()).toEqual([
      'defender',
      'forward',
    ]);
    expect([posById.get(m.team2[0]), posById.get(m.team2[1])].sort()).toEqual([
      'defender',
      'forward',
    ]);
  });
});

describe('Profile onboarding and ProfileSetupModal', () => {
  const baseTournament = {
    id: 1,
    name: 'Вечерний DYP',
    creatorTgId: 1,
    status: 'REGISTRATION',
    currentRound: 0,
    tablesCount: 2,
    autoRounds: true,
    pendingPlayoff: false,
    targetScore: 7,
    winByTwo: false,
    maxScore: 9,
    playoffSize: 8,
    thirdPlaceMatch: true,
    playoffFormat: 'best_of_3',
    playoffTargetScore: 5,
    playoffWinByTwo: false,
    playoffMaxScore: 7,
  } as Tournament;

  it('does not require onboarding when tournament has useRank=false and usePosition=false', () => {
    const res = needsProfileOnboarding(
      { ...baseTournament, useRank: false, usePosition: false },
      { id: 10, first_name: 'Иван', playerRank: null, playerPosition: null }
    );
    expect(res.needed).toBe(false);
  });

  it('requires onboarding when tournament enables useRank/usePosition and user has not configured them', () => {
    const res = needsProfileOnboarding(
      { ...baseTournament, useRank: true, usePosition: true },
      { id: 10, first_name: 'Иван', playerRank: null, playerPosition: null }
    );
    expect(res).toEqual({ needRank: true, needPosition: true, needed: true });

    const done = needsProfileOnboarding(
      { ...baseTournament, useRank: true, usePosition: true },
      { id: 10, first_name: 'Иван', playerRank: 'none', playerPosition: 'universal' }
    );
    expect(done.needed).toBe(false);
  });

  it('renders all Russian ranks and 3 positions and enforces required fields in onboarding mode', async () => {
    const { cleanup } = installTestDom();
    cleanups.push(cleanup);

    const onSave = vi.fn().mockResolvedValue(undefined);
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    cleanups.push(() => {
      act(() => root.unmount());
      container.remove();
    });

    await act(async () => {
      root.render(
        <ProfileSetupModal
          open
          mode="onboarding"
          tournamentName="Барный DYP"
          requireRank
          requirePosition
          onSave={onSave}
        />
      );
    });

    const buttons = Array.from(document.querySelectorAll('button'));
    const findBtn = (re: RegExp) =>
      buttons.find((b) => re.test(b.textContent || '')) as HTMLButtonElement | undefined;

    const submitBtn = findBtn(/Сохранить и продолжить/)!;
    expect(submitBtn).toBeTruthy();
    expect(submitBtn.disabled).toBe(true);

    for (const label of ['Без ранга', 'Beginner', 'Novice', 'Amateur', 'Semi-Pro', 'Pro', 'Master']) {
      expect(findBtn(new RegExp(`^${label}$`))).toBeTruthy();
    }
    for (const pos of ['Нападающий', 'Защитник', 'Универсал']) {
      expect(findBtn(new RegExp(pos))).toBeTruthy();
    }

    await act(async () => {
      findBtn(/^Semi-Pro$/)!.click();
    });
    expect(submitBtn.disabled).toBe(true);

    await act(async () => {
      findBtn(/Нападающий/)!.click();
    });
    expect(submitBtn.disabled).toBe(false);

    await act(async () => {
      const form = document.getElementById('profile-setup-form') as HTMLFormElement;
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
    expect(onSave).toHaveBeenCalledWith({
      playerRank: 'semipro',
      playerPosition: 'forward',
    });
  });

  it('apiClient.getState retries transient network Load failed errors before failing or reporting', async () => {
    const { cleanup } = installTestDom();
    cleanups.push(cleanup);

    let calls = 0;
    const callMock = vi.fn((name: string, _input: unknown, cb: (err: unknown, res: unknown) => void) => {
      if (name === 'getState') {
        calls += 1;
        if (calls === 1) {
          cb({ message: 'Network error calling endpoint getState: Load failed' }, null);
          return;
        }
        cb(null, { user: { id: 1, first_name: 'Тест' }, tournaments: [] });
        return;
      }
      cb(null, { ok: true });
    });

    (window as any).Telegram = {
      WebApp: {
        initData: 'mock_init_data',
        Serverless: { call: callMock },
      },
    };

    const { apiClient } = await import('../src/api/client');
    const res = await apiClient.getState();
    expect(res.user.id).toBe(1);
    expect(calls).toBe(2);

    calls = 0;
    const lightRes = await apiClient.getState({ tournamentId: 1, light: true });
    expect(lightRes.user.id).toBe(1);
    expect(calls).toBe(2);
    expect(callMock).not.toHaveBeenCalledWith('reportClientError', expect.anything(), expect.anything());
  });

  it('WiseAdminDashboardView shows past tournament matches from snapshot.allMatches when expanded', async () => {
    const { cleanup } = installTestDom();
    cleanups.push(cleanup);

    const baseMatch = {
      tournamentId: 1,
      stage: 'QUALIFICATION' as const,
      roundNumber: 2,
      bracketSlot: null,
      tableNumber: 1,
      team1Ids: [1, 2],
      team2Ids: [3, 4],
      team1Label: 'Иван / Петр',
      team2Label: 'Олег / Дима',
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

    const pastMatch = {
      ...baseMatch,
      id: 10,
      roundNumber: 1,
      tableNumber: 2,
      team1Label: 'Антон / Борис',
      team2Label: 'Сергей / Влад',
      score1: 5,
      score2: 3,
      status: 'FINISHED' as const,
      winnerTeam: 1 as const,
    };

    const currentMatch = {
      ...baseMatch,
      id: 20,
      roundNumber: 2,
      tableNumber: 1,
    };

    const snapshot: TournamentSnapshot = {
      tournament: {
        id: 1,
        name: 'Вечерний DYP',
        inviteCode: 'ABC123',
        status: 'QUALIFICATION',
        dypMode: 'RANDOM_DYP',
        tableCount: 2,
        disabledTables: [],
        qualRounds: 4,
        qualPointsToWin: 5,
        playoffPointsToWin: 5,
        playoffBestOf: 1,
        playoffSize: 4,
        thirdPlaceMatch: false,
        playoffPairingMode: 'CLASSIC',
        currentRound: 2,
        liveToken: 'live1',
        liveEnabled: true,
        autoRounds: true,
        pointsWin: 3,
        pointsDraw: 1,
        pointsLoss: 0,
        bucketMode: false,
        requireRank: false,
        requirePosition: false,
        longMatchAlertMin: 15,
        createdBy: 1,
        createdAt: new Date().toISOString(),
        finishedAt: null,
      },
      myPlayerId: null,
      isAdmin: true,
      players: [],
      currentRoundMatches: [currentMatch],
      allMatches: [currentMatch, pastMatch],
      playoffMatches: [],
      standings: [],
      podium: [],
      timings: {
        avgMatchMin: null,
        avgRoundMin: null,
        estimatedPlayoffRemainingMin: null,
        estimatedFinishAt: null,
        activePlayingCount: 1,
      },
      byePlayers: [],
      unreadFeedbackCount: 0,
      openFeedbackCount: 0,
    };

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    cleanups.push(() => {
      act(() => root.unmount());
      container.remove();
    });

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
          onToggleDisabledTable={async () => {}}
          onToggleLive={async () => {}}
          onOpenSettings={() => {}}
          onRefresh={async () => {}}
          busy={false}
        />
      );
    });

    expect(container.textContent).toContain('Все (2)');
    expect(container.textContent).toContain('Иван / Петр');
    expect(container.textContent).toContain('Прошедшие раунды (1)');
    expect(container.textContent).toContain('Антон / Борис');
    expect(container.textContent).toContain('Раунд 1');

    const finishedBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.trim() === 'Готово'
    ) as HTMLButtonElement;
    expect(finishedBtn).toBeTruthy();

    await act(async () => {
      finishedBtn.click();
    });

    expect(container.textContent).not.toContain('Иван / Петр');
    expect(container.textContent).toContain('Антон / Борис');
  });
});
