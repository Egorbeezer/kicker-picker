import React, { act } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { installTestDom } from './helpers/dom';

const bootDom = installTestDom();
const { createRoot } = await import('react-dom/client');
bootDom.cleanup();
import { CreateTournamentView } from '../src/components/CreateTournamentView';
import { HomeView } from '../src/components/HomeView';
import { PublicLiveView } from '../src/components/PublicLiveView';
import { getCityUtcOffsetMin } from '../src/data/cityTimezones';
// @ts-expect-error -- JS module in tgcloud
import { getCityUtcOffsetMin as getBackendCityUtcOffsetMin } from '../tgcloud/lib/cityTimezone.js';
import {
  combineLocalDateAndTime,
  formatDateTimeRu,
  formatDateYmd,
  formatTimeHm,
  getUnfinishedPastTournamentInfo,
  isFutureScheduledTournament,
} from '../src/utils/date';
import type { TournamentHistoryItem, TournamentSnapshot } from '../src/types';

function makeHistoryItem(overrides: Partial<TournamentHistoryItem> = {}): TournamentHistoryItem {
  return {
    id: 1,
    name: 'Дружба DYP',
    creatorTgId: 42,
    status: 'REGISTRATION',
    currentRound: 0,
    tablesCount: 2,
    autoRounds: true,
    pendingPlayoff: false,
    dypMode: 'monster',
    targetScore: 7,
    winByTwo: false,
    maxScore: 9,
    playoffSize: 8,
    thirdPlaceMatch: true,
    playoffFormat: 'best_of_3',
    playoffTargetScore: 5,
    playoffWinByTwo: false,
    playoffMaxScore: 7,
    participantsCount: 6,
    myStats: null,
    ...overrides,
  };
}

describe('Scheduled tournaments, Live date, and invite join toast', () => {
  let cleanupDom: (() => void) | null = null;

  afterEach(() => {
    cleanupDom?.();
    cleanupDom = null;
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('date helpers detect future scheduled tournaments and do not mark them as past unfinished', () => {
    const now = new Date(2026, 11, 5, 14, 0, 0);
    const todayEvening = new Date(2026, 11, 5, 19, 30, 0);
    const nextWeek = new Date(2026, 11, 12, 19, 0, 0);
    const yesterday = new Date(2026, 11, 4, 18, 0, 0);

    expect(isFutureScheduledTournament({ status: 'REGISTRATION', scheduledAt: nextWeek }, now)).toBe(true);
    expect(isFutureScheduledTournament({ status: 'REGISTRATION', scheduledAt: todayEvening }, now)).toBe(false);
    expect(isFutureScheduledTournament({ status: 'FINISHED', scheduledAt: nextWeek }, now)).toBe(false);

    // Будущий турнир, созданный вчера, не должен считаться "вчерашним незавершённым"
    expect(
      getUnfinishedPastTournamentInfo(
        { status: 'REGISTRATION', scheduledAt: nextWeek, createdAt: yesterday },
        now
      ).isPastUnfinished
    ).toBe(false);

    const iso = combineLocalDateAndTime('2026-12-12', '19:30');
    expect(iso).toBeTruthy();
    expect(formatDateTimeRu(iso)).toBe('12.12.2026, 19:30');
  });

  it('CreateTournamentView lets organizer pick future date & time and submits scheduledAt without date in name', async () => {
    const dom = installTestDom();
    cleanupDom = dom.cleanup;

    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    await act(async () => {
      root.render(
        <CreateTournamentView
          defaultName="Турнир"
          initialSettings={{ namePrefix: 'Дружба DYP', tablesCount: 2 }}
          initialStepIndex={3}
          busy={false}
          onSubmit={onSubmit}
        />
      );
    });

    const dateInput = container.querySelector('[data-testid="launch-date-input"]') as HTMLInputElement;
    const timeInput = container.querySelector('[data-testid="launch-time-input"]') as HTMLInputElement;
    expect(dateInput).not.toBeNull();
    expect(timeInput).not.toBeNull();
    expect(dateInput.value).toBe('');
    expect(timeInput.value).toBe('');

    const submitBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Создать турнир')
    ) as HTMLButtonElement;
    await act(async () => {
      submitBtn.click();
    });
    expect(onSubmit).not.toHaveBeenCalled();
    expect(container.querySelector('[data-testid="launch-date-error"]')?.textContent).toContain(
      'Укажите дату проведения турнира'
    );

    const futureDate = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000);
    const futureYmd = formatDateYmd(futureDate);

    await act(async () => {
      const dateSetter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(dateInput), 'value')?.set;
      dateSetter?.call(dateInput, futureYmd);
      const dateTracker = (dateInput as unknown as { _valueTracker?: { setValue: (v: string) => void } })._valueTracker;
      dateTracker?.setValue('');
      dateInput.dispatchEvent(new window.Event('input', { bubbles: true }));
      dateInput.dispatchEvent(new window.Event('change', { bubbles: true }));

      const timeSetter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(timeInput), 'value')?.set;
      timeSetter?.call(timeInput, '20:15');
      const timeTracker = (timeInput as unknown as { _valueTracker?: { setValue: (v: string) => void } })._valueTracker;
      timeTracker?.setValue('');
      timeInput.dispatchEvent(new window.Event('input', { bubbles: true }));
      timeInput.dispatchEvent(new window.Event('change', { bubbles: true }));
    });

    expect(container.querySelector('[data-testid="launch-date-error"]')).toBeNull();

    await act(async () => {
      submitBtn.click();
    });

    expect(onSubmit).toHaveBeenCalledTimes(1);
    const submitted = onSubmit.mock.calls[0][0];
    expect(submitted.name).toBe('Дружба DYP');
    expect(submitted.scheduledAt).toBe(combineLocalDateAndTime(futureYmd, '20:15', 180));

    act(() => root.unmount());
  });

  it('HomeView groups non-today future tournaments into Запланированные турниры', () => {
    const dom = installTestDom();
    cleanupDom = dom.cleanup;

    const today = new Date();
    const tomorrow = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1, 19, 0, 0);
    const nextWeek = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 7, 20, 0, 0);

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    act(() => {
      root.render(
        <HomeView
          tournaments={[
            makeHistoryItem({ id: 1, name: 'Сегодняшний DYP', scheduledAt: today.toISOString() }),
            makeHistoryItem({ id: 2, name: 'Через неделю DYP', scheduledAt: nextWeek.toISOString() }),
            makeHistoryItem({ id: 3, name: 'Завтрашний DYP', scheduledAt: tomorrow.toISOString() }),
          ]}
          currentTournamentId={1}
          currentUserId={42}
          onSelectTournament={() => {}}
          onCreateTournament={() => {}}
        />
      );
    });

    const activeSection = container.querySelector('[data-testid="active-tournaments-section"]');
    const scheduledSection = container.querySelector('[data-testid="scheduled-tournaments-section"]');
    expect(activeSection?.textContent).toContain('Текущие турниры (1)');
    expect(activeSection?.textContent).toContain('Сегодняшний DYP');
    expect(activeSection?.textContent).not.toContain('Завтрашний DYP');

    expect(scheduledSection?.textContent).toContain('Запланированные турниры (2)');
    expect(scheduledSection?.textContent).toContain('Завтрашний DYP');
    expect(scheduledSection?.textContent).toContain('Через неделю DYP');
    // Сортировка по ближайшей дате проведения
    const scheduledText = scheduledSection?.textContent || '';
    expect(scheduledText.indexOf('Завтрашний DYP')).toBeLessThan(scheduledText.indexOf('Через неделю DYP'));

    act(() => root.unmount());
  });

  it('PublicLiveView displays tournament scheduledAt date and time', async () => {
    const dom = installTestDom();
    cleanupDom = dom.cleanup;

    const scheduledIso = combineLocalDateAndTime('2026-12-20', '19:30', 180);
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      text: async () =>
        JSON.stringify({
          v: 1,
          updatedAt: Date.now(),
          tournament: makeHistoryItem({
            id: 55,
            name: 'Дружба DYP',
            status: 'REGISTRATION',
            publicPath: 'kp_55_live',
            scheduledAt: scheduledIso,
          }),
          leaderboard: [],
          currentRoundMatches: [],
          playoffMatches: [],
          finishedMatches: [],
        }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    await act(async () => {
      root.render(
        <PublicLiveView publicPath="kp_55_live" theme="dark" onToggleTheme={() => {}} />
      );
    });

    const dateEl = container.querySelector('[data-testid="live-tournament-date"]');
    expect(dateEl?.textContent).toContain('20.12.2026, 19:30');
    const joinBtn = container.querySelector('[data-testid="live-join-btn"]');
    expect(joinBtn).not.toBeNull();
    expect(joinBtn?.closest('header')).not.toBeNull();

    act(() => root.unmount());
  });

  it('PublicLiveView hides join button when tournament is in PLAYOFF', async () => {
    const dom = installTestDom();
    cleanupDom = dom.cleanup;

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      text: async () =>
        JSON.stringify({
          v: 1,
          updatedAt: Date.now(),
          tournament: makeHistoryItem({
            id: 56,
            name: 'Плей-офф DYP',
            status: 'PLAYOFF',
            publicPath: 'kp_56_playoff',
          }),
          leaderboard: [],
          currentRoundMatches: [],
          playoffMatches: [],
          finishedMatches: [],
        }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    await act(async () => {
      root.render(
        <PublicLiveView publicPath="kp_56_playoff" theme="dark" onToggleTheme={() => {}} />
      );
    });

    expect(container.querySelector('[data-testid="live-join-btn"]')).toBeNull();

    act(() => root.unmount());
  });

  it('shows participants table and success toast "Вы в игре!" when player opens Mini App via invite link', async () => {
    const dom = installTestDom();
    cleanupDom = dom.cleanup;

    const snap: TournamentSnapshot = {
      tournament: makeHistoryItem({ id: 88, name: 'Дружба DYP' }),
      isAdmin: false,
      isCreator: false,
      myPlayerId: 10,
      players: [
        {
          id: 10,
          tournamentId: 88,
          tgId: 555,
          name: 'Новый Игрок',
          initials: 'НИ',
          isActive: true,
          isGuest: false,
          byesCount: 0,
        },
      ],
      leaderboard: [
        {
          playerId: 10,
          name: 'Новый Игрок',
          initials: 'НИ',
          isActive: true,
          isGuest: false,
          games: 0,
          wins: 0,
          losses: 0,
          points: 0,
          ppm: 0,
          fairPpm: 0,
          isBelowGameThreshold: false,
          goalsFor: 0,
          goalsAgainst: 0,
          diff: 0,
          winRate: 0,
          buchholz: 0,
          avgBuchholz: 0,
          sonnebornBerger: 0,
          byesCount: 0,
        },
      ],
      currentRoundMatches: [],
      playoffMatches: [],
      myCurrentMatch: null,
      myHistory: [],
    };

    const callMock = vi.fn((endpoint: string, _input: unknown, cb: (err: null, res: unknown) => void) => {
      if (endpoint === 'joinTournament') {
        cb(null, snap);
        return;
      }
      if (endpoint === 'getState') {
        cb(null, {
          user: { id: 555, first_name: 'Новый', last_name: 'Игрок' },
          tournaments: [snap.tournament],
          tournamentHistory: [makeHistoryItem({ id: 88, name: 'Дружба DYP' })],
          activeTournament: snap,
        });
        return;
      }
      cb(null, {});
    });

    window.Telegram = {
      WebApp: {
        initData: 'mock_init_data',
        initDataUnsafe: {
          user: { id: 555, first_name: 'Новый', last_name: 'Игрок', allows_write_to_pm: true },
          start_param: '88',
        },
        ready: vi.fn(),
        expand: vi.fn(),
        Serverless: { call: callMock },
      },
    };

    const { default: App } = await import('../src/App');
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    await act(async () => {
      root.render(<App />);
    });
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(callMock).toHaveBeenCalledWith(
      'joinTournament',
      { tournamentId: 88 },
      expect.any(Function)
    );
    const successToast = container.querySelector('[data-toast="success"]');
    expect(successToast?.textContent).toContain('Вы в игре!');
    expect(container.querySelector('[data-testid="share-table-screenshot-btn"]')).not.toBeNull();
    expect(container.textContent).toContain('Новый Игрок');

    act(() => root.unmount());
  });

  it('WiseAdminSettingsView restores saved numeric scheduledAt date and time when reopened', async () => {
    const dom = installTestDom();
    cleanupDom = dom.cleanup;

    const { WiseAdminSettingsView } = await import('../src/components/wise/WiseAdminSettingsView');
    const savedIso = combineLocalDateAndTime('2026-12-02', '20:00', 180)!;
    const savedMs = new Date(savedIso).getTime();

    const snap: TournamentSnapshot = {
      tournament: makeHistoryItem({
        id: 35,
        name: 'Дружба DYP',
        status: 'QUALIFICATION',
        scheduledAt: savedMs,
        createdAt: Date.now(),
      }),
      isAdmin: true,
      isCreator: true,
      myPlayerId: 1,
      players: [],
      leaderboard: [],
      currentRoundMatches: [],
      playoffMatches: [],
      myCurrentMatch: null,
      myHistory: [],
    };

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    await act(async () => {
      root.render(
        <WiseAdminSettingsView
          snapshot={snap}
          onBack={() => {}}
          onSave={async () => {}}
          onTransferAdmin={async () => {}}
          onDelete={async () => {}}
          busy={false}
        />
      );
    });

    const dateInput = container.querySelector('[data-testid="tournament-date-input"]') as HTMLInputElement;
    const timeInput = container.querySelector('[data-testid="tournament-time-input"]') as HTMLInputElement;
    expect(dateInput?.value).toBe('2026-12-02');
    expect(timeInput?.value).toBe('20:00');

    act(() => root.unmount());
  });

  it('keeps frontend and backend city timezones in sync and formats/combines dates in city offset', () => {
    for (const city of ['Москва', 'Санкт-Петербург', 'Калининград', 'Екатеринбург', 'Новосибирск', 'Владивосток', 'Йошкар-Ола']) {
      expect(getCityUtcOffsetMin(city)).toBe(getBackendCityUtcOffsetMin(city));
    }
    expect(getCityUtcOffsetMin('Владивосток')).toBe(600);
    expect(getCityUtcOffsetMin('Екатеринбург')).toBe(300);
    expect(getCityUtcOffsetMin('Калининград')).toBe(120);
    expect(getCityUtcOffsetMin('Санкт-Петербург')).toBe(180);

    // 20:00 во Владивостоке (UTC+10) = 10:00 UTC
    const iso = combineLocalDateAndTime('2026-12-10', '20:00', 600);
    expect(iso).toBe('2026-12-10T10:00:00.000Z');
    expect(formatDateTimeRu(iso, 600)).toBe('10.12.2026, 20:00');
    expect(formatDateTimeRu(iso, 180)).toBe('10.12.2026, 13:00');
    expect(formatTimeHm(iso, 600)).toBe('20:00');
  });
});
