import React, { act } from 'react';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { installTestDom } from './helpers/dom';

const bootDom = installTestDom();
const { createRoot } = await import('react-dom/client');
bootDom.cleanup();
import { CreateTournamentView } from '../src/components/CreateTournamentView';
import { HomeView } from '../src/components/HomeView';
import { LeaderboardView } from '../src/components/LeaderboardView';
import { PlayoffBracketView } from '../src/components/PlayoffBracketView';
import { AdminDashboardView } from '../src/components/AdminDashboardView';
import { AdminPlayersView } from '../src/components/AdminPlayersView';
import { ProfileView } from '../src/components/ProfileView';
import { TournamentSettingsFields } from '../src/components/TournamentSettingsFields';
import { getMatchMaxPickerScore } from '../src/utils/matchRules';
import type {
  ClubPlayer,
  PlayerGlobalProfile,
  TournamentHistoryItem,
  TournamentSnapshot,
} from '../src/types';

function makeSnapshot(overrides: Partial<TournamentSnapshot> = {}): TournamentSnapshot {
  const base: TournamentSnapshot = {
    tournament: {
      id: 101,
      name: 'Кубок пятницы 14.11.2026',
      creatorTgId: 10,
      coAdminTgIds: [],
      status: 'QUALIFICATION',
      currentRound: 1,
      tablesCount: 2,
      disabledTables: [],
      autoRounds: true,
      pendingPlayoff: false,
      dypMode: 'monster',
      teamFormat: 'pairs',
      roundRobinLoops: 1,
      losLives: 3,
      skipQualification: false,
      longMatchAlertMin: 15,
      scoreReminderMin: 3,
      useBuckets: false,
      targetScore: 5,
      winByTwo: false,
      maxScore: 7,
      playoffSize: 8,
      thirdPlaceMatch: true,
      playoffFormat: 'best_of_1',
      playoffTargetScore: 5,
      playoffWinByTwo: false,
      playoffMaxScore: 7,
      publicPath: null,
      tableConfig: [
        { key: 'points', sort: true, visible: true },
        { key: 'buchholz', sort: true, visible: true },
        { key: 'avgBuchholz', sort: true, visible: true },
        { key: 'sonnebornBerger', sort: true, visible: true },
      ],
    },
    isAdmin: true,
    isCreator: true,
    myPlayerId: 1,
    players: [
      { id: 1, tournamentId: 101, tgId: 10, name: 'Egor B.', initials: 'EB', isActive: true, isGuest: false, byesCount: 0, sortOrder: 1, livesLeft: 3 },
      { id: 2, tournamentId: 101, tgId: 11, name: 'Маша', initials: 'МА', isActive: true, isGuest: false, byesCount: 0, sortOrder: 2, livesLeft: 3 },
      { id: 3, tournamentId: 101, tgId: 12, name: 'Костя', initials: 'КО', isActive: true, isGuest: false, byesCount: 0, sortOrder: 3, livesLeft: 3 },
      { id: 4, tournamentId: 101, tgId: 13, name: 'Юля', initials: 'ЮЛ', isActive: true, isGuest: false, byesCount: 0, sortOrder: 4, livesLeft: 3 },
    ],
    leaderboard: [
      { rank: 1, playerId: 1, name: 'Egor B.', initials: 'EB', isActive: true, byesCount: 0, games: 2, wins: 2, points: 4, goalsFor: 10, goalsAgainst: 4, diff: 6, ppm: 2, buchholz: 3, avgBuchholz: 1.5, sonnebornBerger: 3 },
      { rank: 2, playerId: 2, name: 'Маша', initials: 'МА', isActive: true, isGuest: false, byesCount: 0, games: 2, wins: 1, points: 2, goalsFor: 7, goalsAgainst: 7, diff: 0, ppm: 1, buchholz: 4, avgBuchholz: 2, sonnebornBerger: 2 } as any,
    ],
    currentRoundMatches: [
      {
        id: 501,
        stage: 'QUALIFICATION',
        roundNumber: 1,
        tableNumber: 1,
        team1Players: [
          { id: 1, name: 'Egor B.', initials: 'EB' },
          { id: 2, name: 'Маша', initials: 'МА' },
        ],
        team2Players: [
          { id: 3, name: 'Костя', initials: 'КО' },
          { id: 4, name: 'Юля', initials: 'ЮЛ' },
        ],
        team1Label: 'Egor B. & Маша',
        team2Label: 'Костя & Юля',
        score1: 0,
        score2: 0,
        bestOf: 1,
        setsWon1: 0,
        setsWon2: 0,
        status: 'PLAYING',
        submittedByTgId: null,
      },
      {
        id: 502,
        stage: 'QUALIFICATION',
        roundNumber: 1,
        tableNumber: 2,
        team1Players: [{ id: 3, name: 'Костя', initials: 'КО' }],
        team2Players: [{ id: 4, name: 'Юля', initials: 'ЮЛ' }],
        team1Label: 'Костя',
        team2Label: 'Юля',
        score1: 5,
        score2: 2,
        bestOf: 1,
        setsWon1: 1,
        setsWon2: 0,
        status: 'FINISHED',
        submittedByTgId: 10,
      },
    ],
    playoffMatches: [
      {
        id: 601,
        stage: 'PLAYOFF',
        roundNumber: 1,
        bracketSlot: 'SF1',
        tableNumber: 1,
        team1Players: [
          { id: 1, name: 'Egor B.', initials: 'EB' },
          { id: 2, name: 'Маша', initials: 'МА' },
        ],
        team2Players: [
          { id: 3, name: 'Костя', initials: 'КО' },
          { id: 4, name: 'Юля', initials: 'ЮЛ' },
        ],
        team1Label: 'Egor B. & Маша',
        team2Label: 'Костя & Юля',
        score1: 5,
        score2: 3,
        bestOf: 1,
        setsWon1: 1,
        setsWon2: 0,
        status: 'FINISHED',
        submittedByTgId: 10,
      },
      {
        id: 602,
        stage: 'PLAYOFF',
        roundNumber: 2,
        bracketSlot: 'FINAL',
        tableNumber: 1,
        team1Players: [
          { id: 1, name: 'Egor B.', initials: 'EB' },
          { id: 2, name: 'Маша', initials: 'МА' },
        ],
        team2Players: [],
        team1Label: 'Egor B. & Маша',
        team2Label: 'Ожидает победителя',
        score1: 0,
        score2: 0,
        bestOf: 1,
        setsWon1: 0,
        setsWon2: 0,
        status: 'PENDING',
        submittedByTgId: null,
      },
    ],
    myCurrentMatch: null,
    myHistory: [],
  };

  return {
    ...base,
    ...overrides,
    tournament: { ...base.tournament, ...(overrides.tournament || {}) },
  };
}

let cleanupDom: (() => void) | null = null;
afterEach(() => {
  cleanupDom?.();
  cleanupDom = null;
  vi.restoreAllMocks();
});

function setReactInputValue(el: HTMLInputElement, value: string) {
  const proto = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value');
  proto?.set?.call(el, value);
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
}

describe('P1 + P2 + Home Profile backlog UI features', () => {
  it('CreateTournamentView renders 8 mode cards, kid-friendly tooltip, and mode-specific options', async () => {
    const dom = installTestDom();
    cleanupDom = dom.cleanup;
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    const onSubmit = vi.fn().mockResolvedValue(undefined);

    await act(async () => {
      root.render(
        <CreateTournamentView
          defaultName="Пятница 14.11.2026"
          busy={false}
          onSubmit={onSubmit}
        />
      );
    });

    // Mode cards visible
    expect(container.textContent).toContain('Monster DYP');
    expect(container.textContent).toContain('Classic DYP');
    expect(container.textContent).toContain('Швейцарка');
    expect(container.textContent).toContain('Круговой');
    expect(container.textContent).not.toContain('Random DYP');
    expect(container.textContent).toContain('Last One Standing');
    expect(container.textContent).toContain('Whist');
    expect(container.textContent).toContain('Сразу Плей-офф');

    // Open tooltip on Швейцарка card (button "Подробнее про Швейцарка (Swiss)")
    const swissInfoBtn = container.querySelector('[aria-label="Подробнее про Швейцарка (Swiss)"]') as HTMLButtonElement;
    expect(swissInfoBtn).not.toBeNull();
    await act(async () => {
      swissInfoBtn.click();
    });
    expect(document.body.textContent).toContain('Простой пример');

    // Close tooltip modal
    const closeBtn = Array.from(document.body.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Понятно!') || b.textContent?.includes('Закрыть')
    ) as HTMLButtonElement;
    if (closeBtn) {
      await act(async () => {
        closeBtn.click();
      });
    }

    // Select Круговой (Round Robin), toggle 1×1 & 2 круга, walk wizard to launch step, enable Live, and submit
    const rrCard = Array.from(container.querySelectorAll('[role="button"]')).find((el) =>
      el.textContent?.includes('Круговой')
    ) as HTMLElement;
    await act(async () => {
      rrCard.click();
    });
    expect(container.textContent).toContain('2 круга');

    const singleBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Одиночный (1×1)')
    ) as HTMLButtonElement;
    const twoLoopsBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('2 круга')
    ) as HTMLButtonElement;
    await act(async () => {
      singleBtn.click();
      twoLoopsBtn.click();
    });

    // Advance wizard: Step 1 -> 2 -> 3 -> 4
    for (let step = 0; step < 3; step += 1) {
      const nextBtn = Array.from(container.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Далее')
      ) as HTMLButtonElement;
      expect(nextBtn).toBeTruthy();
      await act(async () => {
        nextBtn.click();
      });
    }

    const liveSwitch = container.querySelector('[role="switch"][aria-label="Включить Live-трансляцию"]') as HTMLButtonElement;
    expect(liveSwitch).not.toBeNull();
    expect(liveSwitch.getAttribute('aria-checked')).toBe('true');

    await act(async () => {
      liveSwitch.click();
    });
    expect(liveSwitch.getAttribute('aria-checked')).toBe('false');

    await act(async () => {
      liveSwitch.click();
    });
    expect(liveSwitch.getAttribute('aria-checked')).toBe('true');

    const dateInput = container.querySelector('[data-testid="launch-date-input"]') as HTMLInputElement;
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(dateInput), 'value')?.set;
      setter?.call(dateInput, '2026-12-20');
      const tracker = (dateInput as unknown as { _valueTracker?: { setValue: (v: string) => void } })._valueTracker;
      tracker?.setValue('');
      dateInput.dispatchEvent(new window.Event('input', { bubbles: true }));
      dateInput.dispatchEvent(new window.Event('change', { bubbles: true }));
    });

    const submitBtn = Array.from(container.querySelectorAll('button[type="submit"]'))[0] as HTMLButtonElement;
    await act(async () => {
      submitBtn.click();
    });

    expect(onSubmit).toHaveBeenCalledTimes(1);
    const payload = onSubmit.mock.calls[0][0];
    expect(payload.dypMode).toBe('round_robin');
    expect(payload.teamFormat).toBe('single');
    expect(payload.roundRobinLoops).toBe(2);
    expect(payload.liveEnabled).toBe(true);

    await act(async () => {
      root.unmount();
    });
  });

  it('HomeView renders player global profile, partners, H2H, chart with DD.MM.YYYY and badges', async () => {
    const dom = installTestDom();
    cleanupDom = dom.cleanup;
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    const profile: PlayerGlobalProfile = {
      tournamentsPlayed: 6,
      finishedTournaments: 5,
      championCount: 2,
      podiumCount: 4,
      totalMatches: 24,
      totalWins: 18,
      winRate: 75,
      avgGoalsPerMatch: 4.5,
      mostFrequentPartner: { name: 'Маша', tgId: 11, games: 10, wins: 8, winRate: 80 },
      bestPartner: { name: 'Петя', tgId: 12, games: 5, wins: 5, winRate: 100 },
      toughestOpponent: { name: 'Костя', tgId: 13, games: 6, wins: 1, losses: 5, lossRate: 83 },
      timeline: [
        { tournamentId: 1, tournamentName: 'T1', dateLabel: '01.11.2026', avgPoints: 1.4, wins: 3, games: 5, rank: 3 },
        { tournamentId: 2, tournamentName: 'T2', dateLabel: '14.11.2026', avgPoints: 1.9, wins: 5, games: 5, rank: 1 },
      ],
      badges: [
        { id: 'champ', emoji: '🏆', title: 'Победитель турнира', description: '1-е место', count: 2 },
        { id: 'comeback', emoji: '⚡', title: 'Камбэк дня', description: 'Выиграл с 0:4', count: 1 },
      ],
    };

    const history: TournamentHistoryItem[] = [
      { ...makeSnapshot().tournament, participantsCount: 8, myStats: null },
    ];

    await act(async () => {
      root.render(
        <HomeView
          tournaments={history}
          currentTournamentId={101}
          playerProfile={profile}
          userName="Егор Балагуров"
          userAvatarUrl="https://example.com/avatar.jpg"
          onSelectTournament={() => {}}
          onCreateTournament={() => {}}
        />
      );
    });

    // Collapsed by default: shows profile card with avatar + stats card with details accordion collapsed cleanly
    const profileCard = container.querySelector('[data-testid="home-profile-card"]') as HTMLElement | null;
    expect(profileCard).not.toBeNull();
    const avatarImg = profileCard?.querySelector('img[alt="Егор Балагуров"]') as HTMLImageElement | null;
    expect(avatarImg?.getAttribute('src')).toBe('https://example.com/avatar.jpg');

    const statsCard = container.querySelector('[data-testid="home-stats-card"]') as HTMLElement | null;
    expect(statsCard).not.toBeNull();
    expect(statsCard?.getAttribute('aria-expanded')).toBe('false');
    expect(container.textContent).toContain('Твой винрейт по всем турнирам');
    expect(container.textContent).toContain('75%');
    expect(container.textContent).toContain('18');
    expect(container.textContent).toContain('Победы');
    expect(container.textContent).toContain('6');
    expect(container.textContent).toContain('Поражения');
    expect(container.textContent).toContain('4.5');
    expect(container.textContent).toContain('Ср. гол');
    expect(container.textContent).toContain('Турниры');
    expect(container.textContent).toContain('Создать турнир');
    expect(container.textContent).not.toContain('Активный');
    const detailsEl = container.querySelector('[data-testid="home-profile-details"]') as HTMLElement | null;
    expect(detailsEl).not.toBeNull();
    expect(detailsEl?.getAttribute('aria-hidden')).toBe('true');
    expect(detailsEl?.className).toContain('grid-rows-[0fr]');
    expect(detailsEl?.className).toContain('transition-[grid-template-rows,opacity]');

    // First tap expands full stats smoothly
    await act(async () => {
      statsCard!.click();
    });
    expect(statsCard?.getAttribute('aria-expanded')).toBe('true');
    expect(detailsEl?.getAttribute('aria-hidden')).toBe('false');
    expect(detailsEl?.className).toContain('grid-rows-[1fr]');
    expect(container.textContent).toContain('Маша');
    expect(container.textContent).toContain('Петя');
    expect(container.textContent).toContain('Костя');
    expect(container.textContent).toContain('01.11.2026');
    expect(container.textContent).toContain('14.11.2026');
    expect(container.textContent).toContain('Победитель турнира');
    expect(container.textContent).toContain('Камбэк дня');

    // Second tap collapses back smoothly
    await act(async () => {
      statsCard!.click();
    });
    expect(statsCard?.getAttribute('aria-expanded')).toBe('false');
    expect(detailsEl?.getAttribute('aria-hidden')).toBe('true');
    expect(detailsEl?.className).toContain('grid-rows-[0fr]');

    await act(async () => {
      root.unmount();
    });
  });

  it('LeaderboardView displays BH₁/ØBH/SB columns and supports drag reordering in Table Config modal', async () => {
    const dom = installTestDom();
    cleanupDom = dom.cleanup;
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    const onSaveTableConfig = vi.fn().mockResolvedValue(undefined);

    await act(async () => {
      root.render(
        <LeaderboardView
          snapshot={makeSnapshot({ playoffMatches: [] })}
          onSaveTableConfig={onSaveTableConfig}
        />
      );
    });

    expect(container.textContent).toContain('BH₁');
    expect(container.textContent).toContain('ØBH');
    expect(container.textContent).toContain('SB');

    const configBtn = container.querySelector('[title="Настроить таблицу"]') as HTMLButtonElement;
    expect(configBtn).not.toBeNull();
    await act(async () => {
      configBtn.click();
    });

    // Modal rendered via portal or inside body
    const handlePoints = document.body.querySelector('[data-testid="col-row-points"]') as HTMLElement;
    const targetSb = document.body.querySelector('[data-testid="col-row-sonnebornBerger"]') as HTMLElement;
    expect(handlePoints).not.toBeNull();
    expect(targetSb).not.toBeNull();

    await act(async () => {
      handlePoints.dispatchEvent(new Event('dragstart', { bubbles: true }));
    });
    await act(async () => {
      targetSb.dispatchEvent(new Event('dragover', { bubbles: true }));
      targetSb.dispatchEvent(new Event('drop', { bubbles: true }));
    });

    const saveBtn = Array.from(document.body.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Сохранить'
    ) as HTMLButtonElement;
    await act(async () => {
      saveBtn.click();
    });

    expect(onSaveTableConfig).toHaveBeenCalledTimes(1);
    const saved = onSaveTableConfig.mock.calls[0][0];
    // Points moved from index 0 to index 3 (where sonnebornBerger was)
    expect(saved[3].key).toBe('points');

    await act(async () => {
      root.unmount();
    });
  });

  it('TableConfigModal moves dragged row with pointer (translate3d) and reorders on vertical drag', async () => {
    const dom = installTestDom();
    cleanupDom = dom.cleanup;
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    const onSaveTableConfig = vi.fn().mockResolvedValue(undefined);

    await act(async () => {
      root.render(
        <LeaderboardView
          snapshot={makeSnapshot({ playoffMatches: [] })}
          onSaveTableConfig={onSaveTableConfig}
        />
      );
    });

    const configBtn = container.querySelector('[title="Настроить таблицу"]') as HTMLButtonElement;
    await act(async () => {
      configBtn.click();
    });

    const handlePoints = document.body.querySelector('[data-testid="col-drag-handle-points"]') as HTMLElement;
    const rowPoints = document.body.querySelector('[data-testid="col-row-points"]') as HTMLElement;
    expect(handlePoints).not.toBeNull();
    expect(rowPoints.getAttribute('data-col-idx')).toBe('0');

    const makePointerEvent = (type: string, clientY: number) =>
      Object.assign(new Event(type, { bubbles: true }), { clientY, pointerId: 1 });

    await act(async () => {
      handlePoints.dispatchEvent(makePointerEvent('pointerdown', 100));
    });
    expect(rowPoints.style.transform).toContain('scale(1.02)');

    // Fallback step in jsdom is 52px; moving +70px swaps index 0 -> 1 and leaves +18px offset
    await act(async () => {
      handlePoints.dispatchEvent(makePointerEvent('pointermove', 170));
    });
    const movedRowPoints = document.body.querySelector('[data-testid="col-row-points"]') as HTMLElement;
    expect(movedRowPoints.getAttribute('data-col-idx')).toBe('1');
    expect(movedRowPoints.style.transform).toContain('translate3d(0, 18px, 0)');

    await act(async () => {
      handlePoints.dispatchEvent(makePointerEvent('pointerup', 170));
    });
    expect(movedRowPoints.style.transform).toBe('');

    const saveBtn = Array.from(document.body.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Сохранить'
    ) as HTMLButtonElement;
    await act(async () => {
      saveBtn.click();
    });
    expect(onSaveTableConfig.mock.calls[0][0][1].key).toBe('points');

    await act(async () => {
      root.unmount();
    });
  });

  it('LeaderboardView keeps omitted ppm hidden in rolling config and resets to rolling defaults', async () => {
    const dom = installTestDom();
    cleanupDom = dom.cleanup;
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    const onSaveTableConfig = vi.fn().mockResolvedValue(undefined);
    const base = makeSnapshot({ playoffMatches: [] });
    const rollingSnap = {
      ...base,
      tournament: {
        ...base.tournament,
        rollingTables: true,
        tableConfig: [
          { key: 'fairPpm', sort: true, visible: true },
          { key: 'diff', sort: true, visible: true },
          { key: 'avgBuchholz', sort: true, visible: true },
          { key: 'wins', sort: false, visible: true },
          { key: 'games', sort: false, visible: true },
        ],
      },
    };

    await act(async () => {
      root.render(<LeaderboardView snapshot={rollingSnap} onSaveTableConfig={onSaveTableConfig} />);
    });

    expect(container.textContent).toContain('Приоритет: Ч.очк → +/- → ØBH');
    expect(container.textContent).not.toContain('Ср.очк');

    const configBtn = container.querySelector('[title="Настроить таблицу"]') as HTMLButtonElement;
    await act(async () => {
      configBtn.click();
    });
    const resetBtn = Array.from(document.body.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'По умолчанию'
    ) as HTMLButtonElement;
    await act(async () => {
      resetBtn.click();
    });
    const saveBtn = Array.from(document.body.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Сохранить'
    ) as HTMLButtonElement;
    await act(async () => {
      saveBtn.click();
    });

    const saved = onSaveTableConfig.mock.calls[0][0];
    expect(saved.filter((c: { sort: boolean }) => c.sort).map((c: { key: string }) => c.key)).toEqual([
      'fairPpm',
      'diff',
      'avgBuchholz',
    ]);
    expect(saved.find((c: { key: string }) => c.key === 'ppm')).toMatchObject({
      sort: false,
      visible: false,
    });

    await act(async () => {
      root.unmount();
    });
  });

  it('PlayoffBracketView switches between Сетка and Список and adjusts zoom slider', async () => {
    const dom = installTestDom();
    cleanupDom = dom.cleanup;
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    const snap = makeSnapshot({ tournament: { ...makeSnapshot().tournament, status: 'PLAYOFF', playoffSize: 4 } });

    await act(async () => {
      root.render(
        <PlayoffBracketView
          matches={snap.playoffMatches}
          playoffSize={4}
          thirdPlaceMatch={true}
          myPlayerId={1}
        />
      );
    });

    const zoomSlider = container.querySelector('[aria-label="Масштаб сетки"]') as HTMLInputElement;
    expect(zoomSlider).not.toBeNull();
    await act(async () => {
      setReactInputValue(zoomSlider, '70');
    });
    expect(container.textContent).toContain('70%');

    const listBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Список')
    ) as HTMLButtonElement;
    await act(async () => {
      listBtn.click();
    });

    expect(container.textContent).toContain('Полуфинал');
    expect(container.textContent).toContain('Финал');

    await act(async () => {
      root.unmount();
    });
  });

  it('AdminDashboardView filters matches, saves inline score, and opens customizable Start Playoff modal', async () => {
    const dom = installTestDom();
    cleanupDom = dom.cleanup;
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    const onAdminSaveMatch = vi.fn().mockResolvedValue(undefined);
    const onStartPlayoff = vi.fn().mockResolvedValue(undefined);

    await act(async () => {
      root.render(
        <AdminDashboardView
          snapshot={makeSnapshot()}
          busy={false}
          onStartRound={async () => {}}
          onStartPlayoff={onStartPlayoff}
          onCancelPendingPlayoff={async () => {}}
          onFinishTournament={async () => {}}
          onDeleteLastRound={async () => {}}
          onAdminSaveMatch={onAdminSaveMatch}
          onAdminManageMatch={async () => {}}
          onToggleDisabledTable={async () => {}}
          onToggleLive={async () => {}}
          onOpenSettings={() => {}}
          onRefresh={async () => {}}
        />
      );
    });

    // Search filters out second match
    const searchInput = container.querySelector('[aria-label="Поиск матчей"]') as HTMLInputElement;
    await act(async () => {
      setReactInputValue(searchInput, 'Маша');
    });
    expect(container.textContent).toContain('Egor B. & Маша');
    expect(container.textContent).not.toContain('Стол 2');

    // Open inline score picker
    const quickScoreBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Быстрый счёт')
    ) as HTMLButtonElement;
    await act(async () => {
      quickScoreBtn.click();
    });

    const saveInlineBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Сохранить 0:0')
    ) as HTMLButtonElement;
    await act(async () => {
      saveInlineBtn.click();
    });
    expect(onAdminSaveMatch).toHaveBeenCalledWith(501, 0, 0);

    // Open playoff modal and change size to Топ-4 & toggle 3rd place off
    const toPlayoffBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('В плей-офф')
    ) as HTMLButtonElement;
    await act(async () => {
      toPlayoffBtn.click();
    });
    expect(document.body.textContent).toContain('Запуск плей-офф');

    const top4Btn = Array.from(document.body.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Топ-4'
    ) as HTMLButtonElement;
    const thirdPlaceCheckbox = document.body.querySelector('input[type="checkbox"]') as HTMLInputElement;
    await act(async () => {
      top4Btn.click();
      thirdPlaceCheckbox.click();
    });

    const launchBtn = Array.from(document.body.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Начать плей-офф')
    ) as HTMLButtonElement;
    await act(async () => {
      launchBtn.click();
    });

    expect(onStartPlayoff).toHaveBeenCalledWith({ playoffSize: 4, thirdPlaceMatch: false });

    await act(async () => {
      root.unmount();
    });
  });

  it('AdminPlayersView supports search, club roster, delete/substitute/co-admin, and Round 0 seeding', async () => {
    const dom = installTestDom();
    cleanupDom = dom.cleanup;
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    const onAddGuest = vi.fn().mockResolvedValue(undefined);
    const onManagePlayer = vi.fn().mockResolvedValue(undefined);
    const onStartRound = vi.fn().mockResolvedValue(undefined);

    const regSnap = makeSnapshot({
      tournament: { ...makeSnapshot().tournament, status: 'REGISTRATION', currentRound: 0 },
    });
    const clubPlayers: ClubPlayer[] = [
      { id: 70, ownerTgId: 10, name: 'Антон Клубный', tgId: 55, dypRole: null },
    ];

    await act(async () => {
      root.render(
        <AdminPlayersView
          snapshot={regSnap}
          clubPlayers={clubPlayers}
          onAddGuest={onAddGuest}
          onManagePlayer={onManagePlayer}
          onToggleActive={async () => {}}
          onManageClubPlayer={async () => {}}
          onStartRound={onStartRound}
          busy={false}
        />
      );
    });

    // Pre-round-1 shuffle seeding button works
    const shuffleBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Перемешать посев')
    ) as HTMLButtonElement;
    await act(async () => {
      shuffleBtn.click();
    });
    expect(onManagePlayer).toHaveBeenCalledWith({ action: 'shuffle_seeding' });

    // Co-admin shield button for Маша
    const coAdminBtn = container.querySelector('[aria-label="Со-админ для Маша"]') as HTMLButtonElement;
    await act(async () => {
      coAdminBtn.click();
    });
    expect(onManagePlayer).toHaveBeenCalledWith({ playerId: 2, action: 'toggle_coadmin' });

    // Search filter narrows list
    const searchInput = container.querySelector('[aria-label="Поиск участников"]') as HTMLInputElement;
    await act(async () => {
      setReactInputValue(searchInput, 'Маша');
    });
    expect(container.textContent).toContain('Маша');
    expect(container.textContent).not.toContain('Костя');

    // Open Substitute modal for Маша & submit
    const subBtn = container.querySelector('[aria-label="Заменить Маша"]') as HTMLButtonElement;
    await act(async () => {
      subBtn.click();
    });
    const subInput = document.body.querySelector('input[placeholder="Имя игрока на замену"]') as HTMLInputElement;
    expect(subInput).not.toBeNull();
    await act(async () => {
      setReactInputValue(subInput, 'Аня');
    });
    const confirmSubBtn = Array.from(document.body.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Заменить'
    ) as HTMLButtonElement;
    await act(async () => {
      confirmSubBtn.click();
    });
    expect(onManagePlayer).toHaveBeenCalledWith(
      expect.objectContaining({
        playerId: 2,
        action: 'substitute',
        replacementName: 'Аня',
      })
    );

    // Clear search and test club player selection in Add modal
    await act(async () => {
      setReactInputValue(searchInput, '');
    });
    const delBtn = container.querySelector('[aria-label="Удалить Костя"]') as HTMLButtonElement;
    expect(delBtn).not.toBeNull();
    onManagePlayer.mockClear();
    await act(async () => {
      delBtn.click();
    });
    expect(onManagePlayer).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain('Удалить участника?');
    expect(document.body.textContent).toContain('Костя');

    const confirmDelBtn = document.body.querySelector(
      '[data-testid="confirm-delete-player-btn"]'
    ) as HTMLButtonElement;
    expect(confirmDelBtn).not.toBeNull();
    await act(async () => {
      confirmDelBtn.click();
    });
    expect(onManagePlayer).toHaveBeenCalledWith({ playerId: 3, action: 'delete_player' });

    const addBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Добавить участников')
    ) as HTMLButtonElement;
    await act(async () => {
      addBtn.click();
    });
    const openClubPickerBtn = Array.from(document.body.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Выбрать из базы игроков')
    ) as HTMLButtonElement;
    expect(openClubPickerBtn).toBeTruthy();
    await act(async () => {
      openClubPickerBtn.click();
    });
    const clubChip = Array.from(document.body.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Антон Клубный')
    ) as HTMLButtonElement;
    expect(clubChip).toBeTruthy();
    await act(async () => {
      clubChip.click();
    });
    const doneClubBtn = Array.from(document.body.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Готово (1)')
    ) as HTMLButtonElement;
    expect(doneClubBtn).toBeTruthy();
    await act(async () => {
      doneClubBtn.click();
    });
    const saveAddBtn = Array.from(document.body.querySelectorAll('button')).find((b) =>
      b.getAttribute('form') === 'bulk-add-form'
    ) as HTMLButtonElement;
    await act(async () => {
      saveAddBtn.click();
    });
    expect(onAddGuest).toHaveBeenCalledWith(
      expect.objectContaining({
        clubPlayerIds: [70],
      })
    );

    await act(async () => {
      root.unmount();
    });
  });

  it('LeaderboardView allows leaving only in REGISTRATION/QUALIFICATION with confirmation and hides leave button in PLAYOFF/FINISHED', async () => {
    const dom = installTestDom();
    cleanupDom = dom.cleanup;
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    const onLeave = vi.fn().mockResolvedValue(undefined);
    const { LeaderboardView } = await import('../src/components/LeaderboardView');

    const qualSnapshot = makeSnapshot({
      tournament: {
        ...makeSnapshot().tournament,
        status: 'QUALIFICATION',
      },
      myPlayerId: 1,
    });

    await act(async () => {
      root.render(<LeaderboardView snapshot={qualSnapshot} onLeave={onLeave} busy={false} />);
    });

    const leaveBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Выписаться из турнира')
    ) as HTMLButtonElement | undefined;
    expect(leaveBtn).toBeDefined();
    await act(async () => {
      leaveBtn!.click();
    });

    expect(document.body.textContent).toContain('Точно уверен? Весь прогресс потеряется');
    expect(onLeave).not.toHaveBeenCalled();

    const cancelBtn = Array.from(document.body.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Отмена'
    ) as HTMLButtonElement | undefined;
    expect(cancelBtn).toBeDefined();
    await act(async () => {
      cancelBtn!.click();
    });
    expect(onLeave).not.toHaveBeenCalled();

    await act(async () => {
      leaveBtn!.click();
    });
    const confirmLeaveBtn = Array.from(document.body.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Выписаться'
    ) as HTMLButtonElement | undefined;
    expect(confirmLeaveBtn).toBeDefined();
    await act(async () => {
      confirmLeaveBtn!.click();
    });
    expect(onLeave).toHaveBeenCalledTimes(1);

    // In PLAYOFF and FINISHED, leave button must NOT be rendered
    for (const status of ['PLAYOFF', 'FINISHED'] as const) {
      await act(async () => {
        root.render(
          <LeaderboardView
            snapshot={makeSnapshot({
              tournament: { ...makeSnapshot().tournament, status },
              myPlayerId: 1,
            })}
            onLeave={onLeave}
            busy={false}
          />
        );
      });
      const hiddenBtn = Array.from(container.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Выписаться из турнира')
      );
      expect(hiddenBtn).toBeUndefined();
    }

    await act(async () => {
      root.unmount();
    });
  });

  it('ProfileView uses unified TournamentHistoryCard design and HomeView falls back to user initials without avatarUrl', async () => {
    const dom = installTestDom();
    cleanupDom = dom.cleanup;
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    const history: TournamentHistoryItem[] = [
      {
        id: 201,
        name: 'Friday Cup',
        status: 'QUALIFICATION',
        dypMode: 'monster',
        teamFormat: 'dyp',
        tables: 2,
        goalsToWin: 7,
        publicPath: 'live-201',
        createdAt: 1700000000,
        startedAt: 1700000000,
        finishedAt: null,
        participantsCount: 12,
        isAdmin: true,
        myStats: {
          rank: 2,
          wins: 5,
          losses: 1,
          games: 6,
          points: 11,
          ppm: 1.83,
          buchholz: 20,
          pointsDiff: 12,
          isEliminated: false,
        },
      },
      {
        id: 202,
        name: 'Singles Open',
        status: 'FINISHED',
        dypMode: 'swiss',
        teamFormat: 'single',
        tables: 2,
        goalsToWin: 7,
        publicPath: null,
        createdAt: 1699000000,
        startedAt: 1699000000,
        finishedAt: 1699005000,
        participantsCount: 8,
        isAdmin: true,
        myStats: null,
      },
    ];

    await act(async () => {
      root.render(
        <ProfileView
          snapshot={makeSnapshot()}
          tournamentHistory={history}
          theme="dark"
          onChangeTheme={() => {}}
          onSelectTournament={() => {}}
          onLeave={async () => {}}
          busy={false}
        />
      );
    });

    expect(container.textContent).toContain('Friday Cup');
    expect(container.textContent).toContain('LIVE');
    expect(container.textContent).toContain('Monster DYP');
    expect(container.textContent).toContain('#2');
    expect(container.textContent).toContain('Ср.очк: 1.83');
    expect(container.textContent).toContain('Швейцарка 1×1');
    expect(container.textContent).toContain('Вы организатор');
    expect(container.textContent).toContain('Открыть');

    await act(async () => {
      root.render(
        <HomeView
          tournaments={history}
          currentTournamentId={201}
          playerProfile={{
            tournamentsPlayed: 2,
            totalMatches: 6,
            totalWins: 5,
            winRate: 83,
            championCount: 0,
            avgGoalsPerMatch: 4.5,
            mostFrequentPartner: null,
            bestPartner: null,
            toughestOpponent: null,
            timeline: [],
            badges: [],
          }}
          userName="Егор Балагуров"
          onSelectTournament={() => {}}
          onCreateTournament={() => {}}
        />
      );
    });

    const profileCard = container.querySelector('[data-testid="home-profile-card"]');
    expect(profileCard?.textContent).toContain('ЕБ');

    await act(async () => {
      root.unmount();
    });
  });

  it('hydrateSnapshotAvatars restores deduplicated player avatars into leaderboard and matches', async () => {
    const { hydrateSnapshotAvatars } = await import('../src/utils/snapshotHydrate');
    const raw = makeSnapshot({
      players: [
        { id: 1, tournamentId: 1, tgId: 101, name: 'Егор', initials: 'ЕГ', avatarUrl: 'data:image/jpeg;base64,AV1', isActive: true, isGuest: false, byesCount: 0, points: 4 },
        { id: 2, tournamentId: 1, tgId: 102, name: 'Макс', initials: 'МК', avatarUrl: null, isActive: true, isGuest: false, byesCount: 0, points: 2 },
      ],
      leaderboard: [
        { rank: 1, playerId: 1, tgId: 101, name: 'Егор', initials: 'ЕГ', isActive: true, points: 4, games: 2, wins: 2, losses: 0, diff: 4, goalsFor: 10, goalsAgainst: 6, ppm: 2, byesCount: 0 },
      ],
      currentRoundMatches: [
        {
          id: 55,
          tournamentId: 1,
          stage: 'QUALIFICATION',
          roundNumber: 1,
          tableNumber: 1,
          status: 'PLAYING',
          score1: 0,
          score2: 0,
          setsWon1: 0,
          setsWon2: 0,
          team1Players: [{ id: 1, name: 'Егор', initials: 'ЕГ', isGuest: false }],
          team2Players: [{ id: 2, name: 'Макс', initials: 'МК', isGuest: false }],
          team1Label: 'Егор',
          team2Label: 'Макс',
          myTeam: 1,
        },
      ],
    });
    const hydrated = hydrateSnapshotAvatars(raw)!;
    expect(hydrated.leaderboard[0].avatarUrl).toBe('data:image/jpeg;base64,AV1');
    expect(hydrated.currentRoundMatches[0].team1Players[0].avatarUrl).toBe('data:image/jpeg;base64,AV1');
    expect(hydrated.currentRoundMatches[0].team2Players[0].avatarUrl).toBeNull();
  });

  it('callEndpoint times out hung WebView calls cleanly and clears inFlightMutations lock', async () => {
    const dom = installTestDom();
    cleanupDom = dom.cleanup;
    vi.useFakeTimers();
    try {
      const { callEndpoint, callMutatingEndpoint } = await import('../src/api/client');
      let callCount = 0;
      window.Telegram = {
        WebApp: {
          initData: 'user=%7B%22id%22%3A1%7D',
          Serverless: {
            call: (_name, _input, cb) => {
              callCount += 1;
              // Первый вызов "зависает", второй отвечает сразу
              if (callCount === 2) {
                cb(null, { ok: true });
              }
            },
          },
        },
      };

      const firstPromise = callEndpoint('getState', {}, { timeoutMs: 100 });
      vi.advanceTimersByTime(110);
      await expect(firstPromise).rejects.toThrow(/Превышено время ожидания ответа сервера/);

      // Дедуплицированная мутация после таймаута сбрасывает lock и повторяется успешно
      callCount = 0;
      const hungMutation = callMutatingEndpoint('submitScore', { matchId: 1 });
      vi.advanceTimersByTime(15_010);
      await expect(hungMutation).rejects.toThrow(/Превышено время ожидания ответа сервера/);

      const retryMutation = callMutatingEndpoint<{ ok: boolean }>('submitScore', { matchId: 1 });
      await expect(retryMutation).resolves.toEqual({ ok: true });
      expect(callCount).toBe(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('PublicLiveView keeps loaded scoreboard visible with warning banner on refresh error', async () => {
    const dom = installTestDom();
    cleanupDom = dom.cleanup;
    const origFetch = globalThis.fetch;
    try {
      const livePayload = {
        v: 1,
        updatedAt: Date.now(),
        tournament: {
          id: 55,
          name: 'Кубок Лайв',
          status: 'QUALIFICATION',
          currentRound: 1,
          tablesCount: 1,
          dypMode: 'monster',
          targetScore: 5,
          playoffSize: 4,
          playoffFormat: 'best_of_1',
          playoffTargetScore: 5,
          publicPath: 'Live-Test-11-16',
        },
        leaderboard: [
          {
            rank: 1,
            playerId: 1,
            name: 'Егор',
            initials: 'ЕГ',
            games: 1,
            wins: 1,
            losses: 0,
            points: 2,
            diff: 3,
            goalsFor: 5,
            goalsAgainst: 2,
            ppm: 2,
            byesCount: 0,
            isActive: true,
          },
        ],
        currentRoundMatches: [],
        playoffMatches: [],
      };
      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce({
          ok: true,
          status: 200,
          json: async () => ({
            ok: true,
            result: { content: [{ tag: 'p', children: [JSON.stringify(livePayload)] }] },
          }),
        })
        .mockRejectedValueOnce(new Error('Network down'))
        .mockRejectedValueOnce(new Error('Network down'));
      globalThis.fetch = fetchMock as unknown as typeof fetch;

      const { PublicLiveView } = await import('../src/components/PublicLiveView');
      const container = document.createElement('div');
      document.body.appendChild(container);
      const root = createRoot(container);

      await act(async () => {
        root.render(<PublicLiveView publicPath="Live-Test-11-16" theme="dark" onToggleTheme={() => {}} />);
        await Promise.resolve();
        await Promise.resolve();
      });
      await vi.waitFor(() => {
        expect(container.textContent).toContain('Кубок Лайв');
      });

      const refreshBtn = container.querySelector('button[title="Обновить"]') as HTMLButtonElement;
      expect(refreshBtn).not.toBeNull();
      await act(async () => {
        refreshBtn.click();
        await Promise.resolve();
        await Promise.resolve();
      });
      await vi.waitFor(() => {
        expect(container.textContent).toContain('Проблема обновления данных');
      });
      // Таблица и турнир НЕ исчезли после сбоя фонового/повторного обновления
      expect(container.textContent).toContain('Кубок Лайв');
      expect(container.textContent).toContain('Егор');

      await act(async () => {
        root.unmount();
      });
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it('buildPublicLiveUrl uses live.xn--e1aahbhbc2bie.xn--p1ai origin', async () => {
    const { buildPublicLiveUrl } = await import('../src/api/client');
    expect(buildPublicLiveUrl('kp_1_abc')).toBe('https://live.xn--e1aahbhbc2bie.xn--p1ai/?live=kp_1_abc');
  });

  it('PublicLiveView renders Прошедшие матчи section from finishedMatches', async () => {
    const dom = installTestDom();
    cleanupDom = dom.cleanup;
    const origFetch = globalThis.fetch;
    try {
      const livePayload = {
        v: 1,
        updatedAt: Date.now(),
        tournament: {
          id: 56,
          name: 'Кубок Прошедших',
          status: 'QUALIFICATION',
          currentRound: 2,
          tablesCount: 1,
          dypMode: 'monster',
          targetScore: 7,
          playoffSize: 4,
          playoffFormat: 'best_of_1',
          playoffTargetScore: 7,
          publicPath: 'kp_56_test',
        },
        leaderboard: [],
        currentRoundMatches: [],
        playoffMatches: [],
        finishedMatches: [
          {
            id: 901,
            stage: 'QUALIFICATION',
            roundNumber: 1,
            bracketSlot: null,
            tableNumber: 2,
            status: 'FINISHED',
            score1: 7,
            score2: 4,
            setsWon1: 0,
            setsWon2: 0,
            setsHistory: null,
            team1Label: 'Егор & Макс',
            team2Label: 'Оля & Дима',
            team1Players: [],
            team2Players: [],
          },
        ],
      };
      globalThis.fetch = vi.fn().mockResolvedValueOnce({
        ok: true,
        status: 200,
        text: async () => JSON.stringify(livePayload),
      }) as unknown as typeof fetch;

      const { PublicLiveView } = await import('../src/components/PublicLiveView');
      const container = document.createElement('div');
      document.body.appendChild(container);
      const root = createRoot(container);

      await act(async () => {
        root.render(<PublicLiveView publicPath="kp_56_test" theme="dark" onToggleTheme={() => {}} />);
        await Promise.resolve();
        await Promise.resolve();
      });
      await vi.waitFor(() => {
        expect(container.querySelector('[data-testid="live-finished-matches"]')).not.toBeNull();
      });

      const section = container.querySelector('[data-testid="live-finished-matches"]')!;
      expect(section.textContent).toContain('Прошедшие матчи');
      expect(section.textContent).toContain('Раунд 1 · Стол 2');
      expect(section.textContent).toContain('Егор & Макс');
      expect(section.textContent).toContain('Оля & Дима');
      expect(section.textContent).toContain('7 : 4');

      await act(async () => {
        root.unmount();
      });
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it('PublicLiveView formats duration in hours/minutes and hides playoff block on Round tab when FINISHED', async () => {
    const dom = installTestDom();
    cleanupDom = dom.cleanup;
    const origFetch = globalThis.fetch;
    try {
      const livePayload = {
        v: 1,
        updatedAt: Date.now(),
        tournament: {
          id: 57,
          name: 'Кубок Дружбы',
          status: 'FINISHED',
          currentRound: 2,
          tablesCount: 2,
          dypMode: 'monster',
          targetScore: 5,
          playoffSize: 4,
          playoffFormat: 'best_of_3',
          playoffTargetScore: 5,
          publicPath: 'kp_57_done',
        },
        timings: {
          playedCount: 29,
          openCount: 0,
          totalCount: 29,
          progressPercent: 100,
          avgMatchSeconds: 300,
          avgMatchMinutes: 5,
          elapsedMinutes: 135,
          remainingMinutes: 0,
          estimatedEndAt: Date.now(),
          activeTablesCount: 2,
        },
        leaderboard: [],
        currentRoundMatches: [
          {
            id: 999,
            stage: 'PLAYOFF',
            roundNumber: 2,
            bracketSlot: 'FINAL',
            tableNumber: 1,
            status: 'FINISHED',
            score1: 7,
            score2: 4,
            setsWon1: 2,
            setsWon2: 0,
            setsHistory: null,
            team1Label: 'Финалист 1',
            team2Label: 'Финалист 2',
            team1Players: [],
            team2Players: [],
          },
        ],
        playoffMatches: [],
        finishedMatches: [
          {
            id: 999,
            stage: 'PLAYOFF',
            roundNumber: 2,
            bracketSlot: 'FINAL',
            tableNumber: 1,
            status: 'FINISHED',
            score1: 7,
            score2: 4,
            setsWon1: 2,
            setsWon2: 0,
            setsHistory: null,
            team1Label: 'Финалист 1',
            team2Label: 'Финалист 2',
            team1Players: [],
            team2Players: [],
          },
          {
            id: 901,
            stage: 'QUALIFICATION',
            roundNumber: 1,
            bracketSlot: null,
            tableNumber: 2,
            status: 'FINISHED',
            score1: 5,
            score2: 2,
            setsWon1: 0,
            setsWon2: 0,
            setsHistory: null,
            team1Label: 'Егор & Макс',
            team2Label: 'Оля & Дима',
            team1Players: [],
            team2Players: [],
          },
        ],
      };
      globalThis.fetch = vi.fn().mockResolvedValueOnce({
        ok: true,
        status: 200,
        text: async () => JSON.stringify(livePayload),
      }) as unknown as typeof fetch;

      const { PublicLiveView } = await import('../src/components/PublicLiveView');
      const container = document.createElement('div');
      document.body.appendChild(container);
      const root = createRoot(container);

      await act(async () => {
        root.render(<PublicLiveView publicPath="kp_57_done" theme="dark" onToggleTheme={() => {}} />);
        await Promise.resolve();
        await Promise.resolve();
      });
      await vi.waitFor(() => {
        expect(container.querySelector('[data-testid="live-finished-matches"]')).not.toBeNull();
      });

      expect(container.textContent).toContain('Длительность: 2 ч 15 мин');
      expect(container.textContent).not.toContain('Плей-офф • Раунд 2');
      const section = container.querySelector('[data-testid="live-finished-matches"]')!;
      expect(section.textContent).toContain('Матчи квалификации');
      expect(section.textContent).toContain('Егор & Макс');
      expect(section.textContent).not.toContain('Финалист 1');

      await act(async () => {
        root.unmount();
      });
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it('App shows retry screen instead of empty HomeView when initial getState fails', async () => {
    const dom = installTestDom();
    cleanupDom = dom.cleanup;
    window.Telegram = {
      WebApp: {
        initData: 'user=%7B%22id%22%3A1%7D',
        initDataUnsafe: { user: { id: 1, first_name: 'Егор', allows_write_to_pm: true } },
        Serverless: {
          call: (name, _input, cb) => {
            if (name === 'getState') {
              cb({ message: 'Нет связи с сервером', type: 'ENDPOINT_ERROR' }, null);
            } else {
              cb(null, { ok: true });
            }
          },
        },
      },
    };
    const App = (await import('../src/App')).default;
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    await act(async () => {
      root.render(<App />);
    });

    await vi.waitFor(() => {
      expect(container.textContent).toContain('Не удалось загрузить данные');
      expect(container.textContent).toContain('Повторить');
    });
    expect(container.textContent).not.toContain('Сейчас нет активных турниров');

    await act(async () => {
      root.unmount();
    });
  });

  it('date.ts formats epoch 0, YYYY-MM-DD without UTC shift, and HH:MM:SS', async () => {
    const { formatDateRu, formatTimeHm, formatTimeHms } = await import('../src/utils/date');
    expect(formatDateRu('2026-11-16')).toBe('16.11.2026');
    expect(formatDateRu(0)).toBe('01.01.1970');
    expect(formatDateRu('')).toBe('');
    expect(formatTimeHm(new Date(2026, 10, 16, 9, 5, 7))).toBe('09:05');
    expect(formatTimeHms(new Date(2026, 10, 16, 9, 5, 7))).toBe('09:05:07');
  });

  it('PlayerMatchView renders WAITING_CONFIRM actions for opponent and remind button for submitter', async () => {
    const dom = installTestDom();
    cleanupDom = dom.cleanup;
    const { PlayerMatchView } = await import('../src/components/PlayerMatchView');
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    const onConfirm = vi.fn().mockResolvedValue(undefined);
    const onRemind = vi.fn().mockResolvedValue(undefined);

    const baseSnap = makeSnapshot();
    const waitMatch = {
      ...baseSnap.currentRoundMatches[0],
      status: 'WAITING_CONFIRM' as const,
      score1: 5,
      score2: 3,
      submittedByTeam: 2,
      myTeam: 1,
    };

    await act(async () => {
      root.render(
        <PlayerMatchView
          snapshot={{ ...baseSnap, myCurrentMatch: waitMatch }}
          busy={false}
          onSubmitScore={async () => {}}
          onConfirmScore={onConfirm}
          onRemindConfirm={onRemind}
          onOpenTable={() => {}}
        />
      );
    });
    expect(container.textContent).toContain('Подтвердить');
    expect(container.textContent).toContain('Оспорить');

    const confirmBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Подтвердить')
    ) as HTMLButtonElement;
    await act(async () => {
      confirmBtn.click();
    });
    expect(onConfirm).toHaveBeenCalledWith(waitMatch.id, 'confirm');

    await act(async () => {
      root.render(
        <PlayerMatchView
          snapshot={{ ...baseSnap, myCurrentMatch: { ...waitMatch, submittedByTeam: 1 } }}
          busy={false}
          onSubmitScore={async () => {}}
          onConfirmScore={onConfirm}
          onRemindConfirm={onRemind}
          onOpenTable={() => {}}
        />
      );
    });
    const remindBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Напомнить')
    ) as HTMLButtonElement;
    expect(remindBtn).toBeDefined();
    await act(async () => {
      remindBtn.click();
    });
    expect(onRemind).toHaveBeenCalledWith(waitMatch.id);

    // Unified tournament matches feed highlights player's own matches in FINISHED view
    const finishedSnap = makeSnapshot({
      tournament: { ...makeSnapshot().tournament, status: 'FINISHED' },
      myPlayerId: 1,
      allMatches: [
        {
          id: 501,
          stage: 'QUALIFICATION',
          roundNumber: 1,
          bracketSlot: null,
          tableNumber: 1,
          team1Players: [{ id: 1, name: 'Егор', initials: 'ЕГ' }],
          team2Players: [{ id: 2, name: 'Макс', initials: 'МК' }],
          team1Label: 'Егор',
          team2Label: 'Макс',
          myTeam: 1,
          status: 'FINISHED',
          score1: 7,
          score2: 3,
          setsWon1: 0,
          setsWon2: 0,
          setsHistory: null,
        },
        {
          id: 502,
          stage: 'QUALIFICATION',
          roundNumber: 1,
          bracketSlot: null,
          tableNumber: 2,
          team1Players: [{ id: 3, name: 'Оля', initials: 'ОЛ' }],
          team2Players: [{ id: 4, name: 'Дима', initials: 'ДМ' }],
          team1Label: 'Оля',
          team2Label: 'Дима',
          myTeam: null,
          status: 'FINISHED',
          score1: 5,
          score2: 7,
          setsWon1: 0,
          setsWon2: 0,
          setsHistory: null,
        },
      ],
    });
    await act(async () => {
      root.render(
        <PlayerMatchView
          snapshot={finishedSnap}
          busy={false}
          onSubmitScore={async () => {}}
          onConfirmScore={async () => {}}
          onRemindConfirm={async () => {}}
        />
      );
    });
    expect(container.textContent).toContain('История матчей в текущем турнире');
    const historyToggle = container.querySelector(
      '[data-testid="tournament-matches-history-toggle"]'
    ) as HTMLButtonElement | null;
    expect(historyToggle).not.toBeNull();
    expect(historyToggle!.getAttribute('aria-expanded')).toBe('false');
    expect(container.querySelector('[data-testid="my-tournament-match"]')).toBeNull();
    expect(container.querySelector('[data-testid="tournament-match"]')).toBeNull();

    await act(async () => {
      historyToggle!.click();
    });
    expect(historyToggle!.getAttribute('aria-expanded')).toBe('true');
    expect(container.querySelector('[data-testid="my-tournament-match"]')?.textContent).toContain('Ваш матч');
    expect(container.querySelector('[data-testid="tournament-match"]')?.textContent).toContain('Оля');
    expect(container.textContent).not.toContain('Открыть таблицу и сетку');

    await act(async () => {
      root.unmount();
    });
  });

  it('UnifiedTournamentMatchesFeed shows sets score (2 : 1) for BO3 playoff series instead of last set score', async () => {
    const dom = installTestDom();
    cleanupDom = dom.cleanup;
    const { PlayerMatchView } = await import('../src/components/PlayerMatchView');
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    const snap = makeSnapshot({
      tournament: {
        ...makeSnapshot().tournament,
        status: 'PLAYOFF',
        currentRound: 1,
        playoffFormat: 'best_of_3',
      },
      myCurrentMatch: null,
      currentRoundMatches: [],
      playoffMatches: [
        {
          id: 301,
          tournamentId: 101,
          stage: 'PLAYOFF',
          roundNumber: 1,
          bracketSlot: 'SF1',
          tableNumber: 1,
          team1Label: 'Egor B. & Макс',
          team2Label: 'Оля & Дима',
          team1Players: [{ id: 1, name: 'Egor B.', initials: 'EB', avatarUrl: null }],
          team2Players: [{ id: 2, name: 'Оля', initials: 'ОЛ', avatarUrl: null }],
          myTeam: 1,
          status: 'FINISHED',
          score1: 5,
          score2: 4,
          setsWon1: 2,
          setsWon2: 1,
          setsHistory: [
            { setNumber: 1, score1: 5, score2: 3 },
            { setNumber: 2, score1: 3, score2: 5 },
            { setNumber: 3, score1: 5, score2: 4 },
          ],
        },
      ],
    });

    await act(async () => {
      root.render(
        <PlayerMatchView
          snapshot={snap}
          busy={false}
          onSubmitScore={async () => {}}
          onConfirmScore={async () => {}}
          onRemindConfirm={async () => {}}
        />
      );
    });

    const toggle = container.querySelector(
      '[data-testid="tournament-matches-history-toggle"]'
    ) as HTMLButtonElement;
    await act(async () => {
      toggle.click();
    });

    const myMatchEl = container.querySelector('[data-testid="my-tournament-match"]');
    expect(myMatchEl?.textContent).toContain('2 : 1');
    expect(myMatchEl?.textContent).not.toContain('5 : 4');

    await act(async () => {
      root.unmount();
    });
  });

  it('PlayoffBracketView immediately shows SF1 winner in Final and SF1 loser in 3rd place before SF2 finishes', async () => {
    const dom = installTestDom();
    cleanupDom = dom.cleanup;
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    const sf1Finished = {
      id: 401,
      tournamentId: 101,
      stage: 'PLAYOFF' as const,
      roundNumber: 1,
      bracketSlot: 'SF1',
      tableNumber: 1,
      team1Label: 'Egor B. & Макс',
      team2Label: 'Оля & Дима',
      team1Players: [{ id: 1, name: 'Egor B.', initials: 'EB', avatarUrl: null }],
      team2Players: [{ id: 2, name: 'Оля', initials: 'ОЛ', avatarUrl: null }],
      myTeam: 1 as const,
      status: 'FINISHED' as const,
      score1: 5,
      score2: 4,
      setsWon1: 2,
      setsWon2: 1,
      setsHistory: [
        { setNumber: 1, score1: 5, score2: 3 },
        { setNumber: 2, score1: 3, score2: 5 },
        { setNumber: 3, score1: 5, score2: 4 },
      ],
    };
    const sf2Playing = {
      id: 402,
      tournamentId: 101,
      stage: 'PLAYOFF' as const,
      roundNumber: 1,
      bracketSlot: 'SF2',
      tableNumber: 2,
      team1Label: 'Костя & Юля',
      team2Label: 'Аня & Петя',
      team1Players: [{ id: 3, name: 'Костя', initials: 'КО', avatarUrl: null }],
      team2Players: [{ id: 4, name: 'Юля', initials: 'ЮЛ', avatarUrl: null }],
      myTeam: null,
      status: 'PLAYING' as const,
      score1: 0,
      score2: 0,
      setsWon1: 0,
      setsWon2: 0,
      setsHistory: null,
    };

    await act(async () => {
      root.render(
        <PlayoffBracketView
          matches={[sf1Finished, sf2Playing]}
          playoffSize={4}
          thirdPlaceMatch={true}
          myPlayerId={1}
        />
      );
    });

    const text = container.textContent || '';
    expect(text).not.toContain('Победитель пары 1');
    expect(text).toContain('Победитель пары 2');
    expect(text).not.toContain('Проигравший пары 1');
    expect(text).toContain('Проигравший пары 2');
    // Победитель SF1 (Egor B. & Макс) и проигравший SF1 (Оля & Дима) встречаются дважды: в SF1 и в Финале / За 3-е место
    expect(text.match(/Egor B\. & Макс/g)?.length).toBe(2);
    expect(text.match(/Оля & Дима/g)?.length).toBe(2);

    await act(async () => {
      root.unmount();
    });
  });

  it('TournamentTimersCard allows clearing and typing multi-digit numbers without snapping and supports +/- steppers', async () => {
    const dom = installTestDom();
    cleanupDom = dom.cleanup;
    const { TournamentTimersCard } = await import('../src/components/TournamentSettingsFields');

    const Wrapper: React.FC = () => {
      const [state, setState] = React.useState({
        name: 'T',
        tablesCount: 2,
        disabledTables: [],
        autoRounds: true,
        dypMode: 'monster' as const,
        teamFormat: 'pairs' as const,
        roundRobinLoops: 1,
        losLives: 3,
        useBuckets: false,
        targetScore: 7,
        winByTwo: false,
        maxScore: 9,
        playoffSize: 8,
        thirdPlaceMatch: true,
        playoffFormat: 'best_of_3' as const,
        playoffTargetScore: 5,
        playoffWinByTwo: false,
        playoffMaxScore: 7,
        longMatchAlertMin: 15,
        scoreReminderMin: 3,
      });
      return (
        <TournamentTimersCard
          value={state}
          onChange={(patch) => setState((prev) => ({ ...prev, ...patch }))}
          defaultExpanded={true}
        />
      );
    };

    const c = document.createElement('div');
    document.body.appendChild(c);
    const r = createRoot(c);
    await act(async () => {
      r.render(<Wrapper />);
    });

    const alertInput = c.querySelector('#long-match-alert-input') as HTMLInputElement;
    expect(alertInput.value).toBe('15');

    await act(async () => {
      setReactInputValue(alertInput, '');
    });
    expect(alertInput.value).toBe('');

    await act(async () => {
      setReactInputValue(alertInput, '1');
    });
    expect(alertInput.value).toBe('1');

    await act(async () => {
      setReactInputValue(alertInput, '12');
    });
    expect(alertInput.value).toBe('12');

    const plusBtn = c.querySelector('[aria-label="Увеличить Сигнал долгого матча"]') as HTMLButtonElement;
    const minusBtn = c.querySelector('[aria-label="Уменьшить Сигнал долгого матча"]') as HTMLButtonElement;
    await act(async () => {
      plusBtn.click();
    });
    expect(alertInput.value).toBe('13');
    await act(async () => {
      minusBtn.click();
    });
    expect(alertInput.value).toBe('12');

    await act(async () => {
      setReactInputValue(alertInput, '');
    });
    await act(async () => {
      alertInput.dispatchEvent(new window.FocusEvent('focusout', { bubbles: true }));
    });
    expect(alertInput.value).toBe('15');

    await act(async () => {
      r.unmount();
    });
  });

  it('shows last-set balance label in best_of_3/best_of_5 instead of regular playoff balance and computes max picker score', async () => {
    const dom = installTestDom();
    cleanupDom = dom.cleanup;

    const c = document.createElement('div');
    document.body.appendChild(c);
    const r = createRoot(c);
    const baseState = {
      name: 'Кубок',
      tablesCount: 2,
      disabledTables: [],
      autoRounds: true,
      rollingTables: false,
      dypMode: 'monster' as const,
      teamFormat: 'pairs' as const,
      roundRobinLoops: 1,
      losLives: 3,
      useBuckets: false,
      useRank: false,
      usePosition: false,
      targetScore: 7,
      winByTwo: false,
      maxScore: 9,
      playoffSize: 4,
      thirdPlaceMatch: true,
      playoffFormat: 'best_of_3' as 'best_of_1' | 'best_of_3' | 'best_of_5',
      playoffTargetScore: 5,
      playoffWinByTwo: true,
      playoffMaxScore: 8,
      longMatchAlertMin: 15,
      scoreReminderMin: 3,
    };

    await act(async () => {
      r.render(
        <TournamentSettingsFields
          value={baseState}
          onChange={() => {}}
          canEditFormat={true}
          canEditPlayoff={true}
        />
      );
    });

    expect(c.textContent).toContain('Баланс в последнем сете (+2 мяча)');
    expect(c.textContent).toContain('Лимит голов (последний сет)');
    expect(c.textContent).not.toContain('Баланс в плей-офф (+2 мяча)');

    await act(async () => {
      r.render(
        <TournamentSettingsFields
          value={{ ...baseState, playoffFormat: 'best_of_1' }}
          onChange={() => {}}
          canEditFormat={true}
          canEditPlayoff={true}
        />
      );
    });

    expect(c.textContent).toContain('Баланс в плей-офф (+2 мяча)');
    expect(c.textContent).toContain('Лимит голов (плей-офф)');
    expect(c.textContent).not.toContain('Баланс в последнем сете (+2 мяча)');

    // getMatchMaxPickerScore: only 3rd set in Bo3 and 5th set in Bo5 use playoffMaxScore
    expect(
      getMatchMaxPickerScore(baseState, {
        stage: 'PLAYOFF',
        status: 'PLAYING',
        setsWon1: 1,
        setsWon2: 0,
        setsHistory: [{ score1: 5, score2: 3 }],
      })
    ).toBe(5);
    expect(
      getMatchMaxPickerScore(baseState, {
        stage: 'PLAYOFF',
        status: 'PLAYING',
        setsWon1: 1,
        setsWon2: 1,
        setsHistory: [{ score1: 5, score2: 3 }, { score1: 3, score2: 5 }],
      })
    ).toBe(8);

    await act(async () => {
      r.unmount();
    });
  });

  it('AddPlayersModal shows club picker button and opens bottom sheet with checkboxes', async () => {
    const { AddPlayersModal } = await import('../src/components/AdminPlayersModals');
    const c = document.createElement('div');
    const r = createRoot(c);
    const submitted: unknown[] = [];

    await act(async () => {
      r.render(
        <AddPlayersModal
          open={true}
          busy={false}
          useBuckets={false}
          clubPlayers={[
            { id: 1, ownerTgId: 10, name: 'Макс', playerRank: 'amateur', playerPosition: 'forward' },
            { id: 2, ownerTgId: 10, name: 'Оля', playerRank: 'pro', playerPosition: 'defender' },
          ]}
          existingNamesSet={new Set(['оля'])}
          onSubmit={async (payload) => {
            submitted.push(payload);
          }}
          onClose={() => {}}
        />
      );
    });

    const openPickerBtn = Array.from(c.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Выбрать из базы игроков')
    );
    expect(openPickerBtn).toBeTruthy();

    await act(async () => {
      openPickerBtn!.click();
    });

    expect(c.textContent).toContain('Уже в турнире');
    expect(c.textContent).toContain('Ранг: Amateur');
    expect(c.textContent).toContain('Позиция: Нападающий');
    expect(c.querySelector('button[aria-label*="из базы"]')).toBeNull();
    const maksBtn = Array.from(c.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Макс')
    );
    expect(maksBtn).toBeTruthy();

    await act(async () => {
      maksBtn!.click();
    });

    const doneBtn = Array.from(c.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Готово (1)')
    );
    expect(doneBtn).toBeTruthy();

    await act(async () => {
      doneBtn!.click();
    });

    const addBtn = Array.from(c.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Добавить (1)')
    );
    expect(addBtn).toBeTruthy();

    const bulkForm = c.querySelector('#bulk-add-form') as HTMLFormElement;
    await act(async () => {
      bulkForm.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });

    expect(submitted).toHaveLength(1);
    expect((submitted[0] as { clubPlayerIds?: number[] }).clubPlayerIds).toEqual([1]);

    await act(async () => {
      r.unmount();
    });
  });

  it('ProfileSetupModal asks whether to apply changes to current active tournament', async () => {
    const { ProfileSetupModal } = await import('../src/components/ProfileSetupModal');
    const c = document.createElement('div');
    const r = createRoot(c);
    const saved: Array<{ playerRank: string | null; playerPosition: string | null; applyToTournament?: boolean }> = [];

    await act(async () => {
      r.render(
        <ProfileSetupModal
          open={true}
          mode="edit"
          activeTournamentName="Вечерний кикер"
          initialRank="beginner"
          initialPosition="universal"
          onSave={async (payload) => {
            saved.push(payload);
          }}
          onClose={() => {}}
        />
      );
    });

    const proBtn = Array.from(c.querySelectorAll('button')).find((b) =>
      b.textContent?.trim() === 'Pro'
    );
    expect(proBtn).toBeTruthy();
    await act(async () => {
      proBtn!.click();
    });

    const profileForm = c.querySelector('#profile-setup-form') as HTMLFormElement;
    expect(profileForm).toBeTruthy();
    await act(async () => {
      profileForm.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });

    expect(c.textContent).toContain('Применить новые настройки в текущем турнире «Вечерний кикер»?');
    expect(saved).toHaveLength(0);

    const profileOnlyBtn = Array.from(c.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Только в профиле')
    );
    expect(profileOnlyBtn).toBeTruthy();
    await act(async () => {
      profileOnlyBtn!.click();
    });

    expect(saved).toEqual([
      { playerRank: 'pro', playerPosition: 'universal', applyToTournament: false },
    ]);

    await act(async () => {
      r.unmount();
    });
  });

  it('WiseAdminPlayersView opens participant menu on row tap without three dots or delete button, shows Telegram icon button, and handles hybrid withdraw/return', async () => {
    const { WiseAdminPlayersView } = await import('../src/components/wise/WiseAdminPlayersView');
    const onManagePlayer = vi.fn().mockResolvedValue(undefined);
    const onToggleActive = vi.fn().mockResolvedValue(undefined);
    const snap = makeSnapshot({
      tournament: {
        ...makeSnapshot().tournament,
        status: 'QUALIFICATION',
        currentRound: 1,
      },
      players: [
        {
          id: 1,
          tournamentId: 10,
          tgId: 1001,
          tgUsername: 'egor_org',
          name: 'Егор',
          initials: 'Е',
          isActive: true,
          isGuest: false,
          playerRank: 'pro',
          playerPosition: 'forward',
          byesCount: 0,
        },
        {
          id: 2,
          tournamentId: 10,
          tgId: 1002,
          tgUsername: null,
          name: 'Макс',
          initials: 'М',
          isActive: true,
          isGuest: false,
          playerRank: null,
          playerPosition: null,
          byesCount: 0,
        },
        {
          id: 3,
          tournamentId: 10,
          tgId: null,
          tgUsername: null,
          name: 'Гость Вася',
          initials: 'ГВ',
          isActive: false,
          isGuest: true,
          playerRank: null,
          playerPosition: null,
          byesCount: 0,
        },
      ],
      currentRoundMatches: [
        {
          id: 50,
          stage: 'QUALIFICATION',
          roundNumber: 1,
          bracketSlot: null,
          tableNumber: 2,
          status: 'PLAYING',
          score1: 1,
          score2: 0,
          setsWon1: 0,
          setsWon2: 0,
          team1Players: [{ id: 2, name: 'Макс', initials: 'М' }],
          team2Players: [{ id: 1, name: 'Егор', initials: 'Е' }],
          team1Label: 'Макс',
          team2Label: 'Егор',
          myTeam: null,
        },
      ],
    });

    const c = document.createElement('div');
    document.body.appendChild(c);
    const r = createRoot(c);
    await act(async () => {
      r.render(
        <WiseAdminPlayersView
          snapshot={snap}
          onAddGuest={vi.fn().mockResolvedValue(undefined)}
          onManagePlayer={onManagePlayer}
          onToggleActive={onToggleActive}
          busy={false}
        />
      );
    });

    // Клик по строке открывает меню
    const openEgorBtn = c.querySelector('button[aria-label="Действия для Егор"]') as HTMLButtonElement;
    expect(openEgorBtn).toBeTruthy();
    await act(async () => {
      openEgorBtn.click();
    });

    // Ранг/позиция только для чтения, кнопки "Удалить участника" нет, есть голубая кнопка Telegram
    expect(document.body.textContent).toContain('Pro');
    expect(document.body.textContent).toContain('Нападающий');
    expect(document.body.textContent).not.toContain('Semi-Pro');
    expect(document.body.textContent).not.toContain('Удалить участника');
    const tgBtn = document.body.querySelector(
      'button[aria-label="Написать в Telegram (@egor_org)"]'
    ) as HTMLButtonElement;
    expect(tgBtn).toBeTruthy();
    expect(tgBtn.className).toContain('bg-[#2AABEE]');
    expect(tgBtn.className).toContain('rounded-full');
    expect(tgBtn.textContent?.trim()).toBe('');

    // Закрываем модалку и открываем Макса (у него идёт активный матч на Столе 2)
    const closeBtn = Array.from(document.body.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Закрыть'
    ) as HTMLButtonElement;
    await act(async () => {
      closeBtn.click();
    });

    const openMaksBtn = c.querySelector('button[aria-label="Действия для Макс"]') as HTMLButtonElement;
    await act(async () => {
      openMaksBtn.click();
    });
    expect(document.body.textContent).toContain('Ранг и позиция не заполнены');
    expect(
      document.body.querySelector('button[aria-label="Написать в Telegram"]')
    ).toBeTruthy();

    // Нажимаем "Выписать из турнира" -> спрашивает об отмене активного матча
    const withdrawBtn = Array.from(document.body.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Выписать из турнира')
    ) as HTMLButtonElement;
    await act(async () => {
      withdrawBtn.click();
    });
    expect(document.body.textContent).toContain('У участника идёт матч');
    expect(document.body.textContent).toContain('Стол 2');

    const confirmCancelBtn = document.body.querySelector(
      '[data-testid="confirm-withdraw-cancel-match-btn"]'
    ) as HTMLButtonElement;
    expect(confirmCancelBtn).toBeTruthy();
    await act(async () => {
      confirmCancelBtn.click();
    });
    expect(onManagePlayer).toHaveBeenCalledWith({
      playerId: 2,
      action: 'withdraw_player',
      cancelActiveMatch: true,
    });

    // У неактивного гостя кнопка "Вернуть в турнир" и нет кнопки Telegram
    const openGuestBtn = c.querySelector(
      'button[aria-label="Действия для Гость Вася"]'
    ) as HTMLButtonElement;
    await act(async () => {
      openGuestBtn.click();
    });
    expect(document.body.querySelector('button[aria-label*="Telegram"]')).toBeNull();
    const returnBtn = Array.from(document.body.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Вернуть в турнир')
    ) as HTMLButtonElement;
    expect(returnBtn).toBeTruthy();
    await act(async () => {
      returnBtn.click();
    });
    expect(onToggleActive).toHaveBeenCalledWith(3);

    await act(async () => {
      r.unmount();
    });
    c.remove();
  });
});
