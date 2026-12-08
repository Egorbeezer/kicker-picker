import { describe, it, expect, vi, beforeEach } from 'vitest';

const sendMessageSpy = vi.fn().mockResolvedValue({ message_id: 777 });
const dbUpdateWhereSpy = vi.fn(() => {
  const p = Promise.resolve({});
  return Object.assign(p, { returning: vi.fn().mockResolvedValue([{ id: 1 }]) });
});
const dbUpdateSetSpy = vi.fn(() => ({ where: dbUpdateWhereSpy }));
const dbUpdateSpy = vi.fn(() => ({ set: dbUpdateSetSpy }));

vi.mock('sdk', () => ({
  db: { update: dbUpdateSpy },
  api: { sendMessage: sendMessageSpy },
  EndpointError: class EndpointError extends Error {
    constructor(msg, opts) {
      super(msg);
      this.parameters = opts;
    }
  },
}));

vi.mock('sdk/db', () => {
  const col = () => {
    const chain = {
      primaryKey: () => chain,
      unique: () => chain,
      notNull: () => chain,
      default: () => chain,
    };
    return chain;
  };
  return {
    table: vi.fn((name, cols) => cols),
    integer: vi.fn(col),
    text: vi.fn(col),
    boolean: vi.fn(col),
    json: vi.fn(col),
    index: vi.fn(() => ({ on: vi.fn() })),
    uniqueIndex: vi.fn(() => ({ on: vi.fn() })),
    eq: vi.fn((a, b) => ({ a, b })),
    and: vi.fn((...args) => args),
    desc: vi.fn((a) => a),
    inArray: vi.fn((a, b) => ({ a, b })),
    isNotNull: vi.fn((a) => a),
    sql: vi.fn((s) => s),
  };
});

const {
  isTournamentAdmin,
  sanitizeTournament,
  buildGlobalPlayerProfile,
  checkAndSendLongMatchReminders,
  formatMatchTeamsColumns,
  formatMatchTeamsHtml,
  notifyRoundStart,
  getMatchRules,
  isPlayoffDecidingSet,
} = await import('../tgcloud/lib/helpers.js');

describe('isTournamentAdmin and sanitizeTournament', () => {
  it('recognizes creator and co-admins cleanly', () => {
    const t = { creatorTgId: 100, coAdminTgIds: [200, 300] };
    expect(isTournamentAdmin(t, 100)).toBe(true);
    expect(isTournamentAdmin(t, 200)).toBe(true);
    expect(isTournamentAdmin(t, 300)).toBe(true);
    expect(isTournamentAdmin(t, 999)).toBe(false);
  });

  it('sanitizes all new tournament modes and numeric bounds', () => {
    const clean = sanitizeTournament({
      id: 1,
      creatorTgId: 100,
      coAdminTgIds: [100, 200, 200, -5],
      dypMode: 'round_robin',
      teamFormat: 'single',
      roundRobinLoops: 5,
      losLives: 0,
      longMatchAlertMin: 20,
      scoreReminderMin: 4,
      tablesCount: 3,
      disabledTables: [2, 9],
      publicToken: 'secret',
    });
    expect(clean.publicToken).toBeUndefined();
    expect(clean.coAdminTgIds).toEqual([200]);
    expect(clean.dypMode).toBe('round_robin');
    expect(clean.teamFormat).toBe('single');
    expect(clean.roundRobinLoops).toBe(2);
    expect(clean.losLives).toBe(3); // 0 falls back cleanly to default 3
    expect(clean.longMatchAlertMin).toBe(20);
    expect(clean.scoreReminderMin).toBe(4);
    expect(clean.disabledTables).toEqual([2]);
  });
});

describe('buildGlobalPlayerProfile', () => {
  it('computes partner stats, toughest opponent, timeline in ДД.ММ.ГГГГ, and club badges', () => {
    const callerTgId = 1001;
    const myTournaments = [
      {
        id: 1,
        name: 'Кубок 1',
        status: 'FINISHED',
        finishedAt: new Date(2026, 9, 10).getTime(),
      },
      {
        id: 2,
        name: 'Кубок 2',
        status: 'FINISHED',
        finishedAt: new Date(2026, 9, 17).getTime(),
      },
      {
        id: 3,
        name: 'Кубок 3',
        status: 'FINISHED',
        finishedAt: new Date(2026, 9, 24).getTime(),
      },
    ];

    const allPlayers = [
      // T1
      { id: 1, tournamentId: 1, tgId: 1001, name: 'Егор', initials: 'ЕГ', isActive: true },
      { id: 2, tournamentId: 1, tgId: 1002, name: 'Макс', initials: 'МА', isActive: true },
      { id: 3, tournamentId: 1, tgId: 1003, name: 'Влад', initials: 'ВЛ', isActive: true },
      { id: 4, tournamentId: 1, tgId: 1004, name: 'Илья', initials: 'ИЛ', isActive: true },
      // T2
      { id: 11, tournamentId: 2, tgId: 1001, name: 'Егор', initials: 'ЕГ', isActive: true },
      { id: 12, tournamentId: 2, tgId: 1002, name: 'Макс', initials: 'МА', isActive: true },
      { id: 13, tournamentId: 2, tgId: 1003, name: 'Влад', initials: 'ВЛ', isActive: true },
      { id: 14, tournamentId: 2, tgId: 1005, name: 'Олег', initials: 'ОЛ', isActive: true },
      // T3
      { id: 21, tournamentId: 3, tgId: 1001, name: 'Егор', initials: 'ЕГ', isActive: true },
      { id: 22, tournamentId: 3, tgId: 1005, name: 'Олег', initials: 'ОЛ', isActive: true },
      { id: 23, tournamentId: 3, tgId: 1003, name: 'Влад', initials: 'ВЛ', isActive: true },
      { id: 24, tournamentId: 3, tgId: 1004, name: 'Илья', initials: 'ИЛ', isActive: true },
    ];

    const allMatches = [
      // T1: Егор + Макс beat Влад + Илья twice, + won final after comeback
      { id: 101, tournamentId: 1, stage: 'QUALIFICATION', status: 'FINISHED', team1Player1Id: 1, team1Player2Id: 2, team2Player1Id: 3, team2Player2Id: 4, score1: 5, score2: 0 },
      { id: 102, tournamentId: 1, stage: 'QUALIFICATION', status: 'FINISHED', team1Player1Id: 1, team1Player2Id: 2, team2Player1Id: 3, team2Player2Id: 4, score1: 5, score2: 0 },
      {
        id: 103,
        tournamentId: 1,
        stage: 'PLAYOFF',
        bracketSlot: 'FINAL',
        status: 'FINISHED',
        team1Player1Id: 1,
        team1Player2Id: 2,
        team2Player1Id: 3,
        team2Player2Id: 4,
        score1: 5,
        score2: 3,
        setsWon1: 2,
        setsWon2: 1,
        setsHistory: [
          { score1: 3, score2: 5 },
          { score1: 5, score2: 2 },
          { score1: 5, score2: 3 },
        ],
      },
      // T2: Егор + Макс lose to Влад + Олег
      { id: 201, tournamentId: 2, stage: 'QUALIFICATION', status: 'FINISHED', team1Player1Id: 11, team1Player2Id: 12, team2Player1Id: 13, team2Player2Id: 14, score1: 2, score2: 5 },
      { id: 202, tournamentId: 2, stage: 'QUALIFICATION', status: 'FINISHED', team1Player1Id: 11, team1Player2Id: 12, team2Player1Id: 13, team2Player2Id: 14, score1: 3, score2: 5 },
      // T3: Егор + Олег lose to Влад + Илья
      { id: 301, tournamentId: 3, stage: 'QUALIFICATION', status: 'FINISHED', team1Player1Id: 21, team1Player2Id: 22, team2Player1Id: 23, team2Player2Id: 24, score1: 1, score2: 5 },
    ];

    const profile = buildGlobalPlayerProfile({ callerTgId, myTournaments, allPlayers, allMatches });

    expect(profile.tournamentsPlayed).toBe(3);
    expect(profile.championCount).toBe(1);
    expect(profile.mostFrequentPartner?.name).toBe('Макс');
    expect(profile.mostFrequentPartner?.games).toBe(5);
    expect(profile.bestPartner?.name).toBe('Макс');
    expect(profile.toughestOpponent?.name).toBe('Олег'); // 2/2 losses (100% loss rate) vs Влад (3/6 = 50%)
    expect(profile.timeline.map((x) => x.dateLabel)).toEqual(['10.10.2026', '17.10.2026', '24.10.2026']);

    const badgeIds = profile.badges.map((b) => b.id);
    expect(badgeIds).toContain('champion');
    expect(badgeIds).toContain('qual_king');
    expect(badgeIds).toContain('comeback');
    expect(badgeIds).toContain('sniper');
    expect(badgeIds).toContain('veteran');
  });
});

describe('checkAndSendLongMatchReminders', () => {
  beforeEach(() => {
    sendMessageSpy.mockClear();
    dbUpdateWhereSpy.mockClear();
  });

  it('sends long-match alert at >=15 min and score reminder +3 min later', async () => {
    const now = 1_800_000_000_000;
    const tournament = {
      id: 42,
      name: 'Вечерний DYP',
      status: 'QUALIFICATION',
      creatorTgId: 500,
      coAdminTgIds: [501],
      longMatchAlertMin: 15,
      scoreReminderMin: 3,
    };
    const players = [
      { id: 1, tgId: 101, name: 'A' },
      { id: 2, tgId: 102, name: 'B' },
    ];

    const matchStage0 = {
      id: 90,
      status: 'PLAYING',
      tableNumber: 1,
      team1Player1Id: 1,
      team2Player1Id: 2,
      startedAt: new Date(now - 16 * 60000),
      reminderStage: 0,
      lastReminderAt: null,
    };

    const count1 = await checkAndSendLongMatchReminders({
      tournament,
      players,
      allMatches: [matchStage0],
      nowMs: now,
    });
    expect(count1).toBe(1);
    // 2 players + creator + coAdmin = 4 messages
    expect(sendMessageSpy).toHaveBeenCalledTimes(4);
    expect(sendMessageSpy.mock.calls[0][0].text).toContain('Долгий матч');
    expect(sendMessageSpy.mock.calls[0][0].text).toContain('👤 <b>A</b>\nvs\n👤 <b>B</b>');
    expect(sendMessageSpy.mock.calls[0][0].reply_markup.inline_keyboard[0][0]).toEqual({
      text: '⚽ Внести счёт',
      web_app: { url: 'https://app9226493501.tgcloud.ai/?startapp=42_match_90' },
    });

    sendMessageSpy.mockClear();
    // 3+ minutes after stage 1 -> stage 2 score reminder
    const matchStage1 = {
      ...matchStage0,
      reminderStage: 1,
      lastReminderAt: new Date(now - 4 * 60000),
    };
    const count2 = await checkAndSendLongMatchReminders({
      tournament,
      players,
      allMatches: [matchStage1],
      nowMs: now,
    });
    expect(count2).toBe(1);
    expect(sendMessageSpy.mock.calls[0][0].text).toContain('Напоминание: внесите счёт');
    expect(sendMessageSpy.mock.calls[0][0].text).toContain('👤 <b>A</b>\nvs\n👤 <b>B</b>');
    expect(sendMessageSpy.mock.calls[0][0].reply_markup.inline_keyboard[0][0]).toEqual({
      text: '⚽ Внести счёт',
      web_app: { url: 'https://app9226493501.tgcloud.ai/?startapp=42_match_90' },
    });
  });

  it('tracks 15-min long-match reminder per set in playoff (from last set finishedAt)', async () => {
    const now = 1_800_000_000_000;
    const tournament = {
      id: 42,
      name: 'Вечерний DYP',
      status: 'PLAYOFF',
      creatorTgId: 500,
      coAdminTgIds: [],
      longMatchAlertMin: 15,
      scoreReminderMin: 3,
    };
    const players = [
      { id: 1, tgId: 101, name: 'A' },
      { id: 2, tgId: 102, name: 'B' },
    ];

    // Серия началась 25 мин назад, но 1-й сет закончился 5 мин назад -> для 2-го сета рано слать напоминание
    const set2Early = {
      id: 91,
      stage: 'PLAYOFF',
      status: 'PLAYING',
      tableNumber: 2,
      team1Player1Id: 1,
      team2Player1Id: 2,
      startedAt: new Date(now - 25 * 60000),
      setsHistory: [{ score1: 5, score2: 3, finishedAt: now - 5 * 60000 }],
      reminderStage: 0,
      lastReminderAt: null,
    };

    const countEarly = await checkAndSendLongMatchReminders({
      tournament,
      players,
      allMatches: [set2Early],
      nowMs: now,
    });
    expect(countEarly).toBe(0);
    expect(sendMessageSpy).not.toHaveBeenCalled();

    // 2-й сет идёт уже 16 минут (от finishedAt 1-го сета) -> отправляем напоминание именно с «Сет 2» и 16 мин
    const set2Long = {
      ...set2Early,
      startedAt: new Date(now - 35 * 60000),
      setsHistory: [{ score1: 5, score2: 3, finishedAt: now - 16 * 60000 }],
    };

    const countLong = await checkAndSendLongMatchReminders({
      tournament,
      players,
      allMatches: [set2Long],
      nowMs: now,
    });
    expect(countLong).toBe(1);
    expect(sendMessageSpy).toHaveBeenCalled();
    expect(sendMessageSpy.mock.calls[0][0].text).toContain('Долгий матч (16 мин)');
    expect(sendMessageSpy.mock.calls[0][0].text).toContain('Стол 2 • Сет 2');
  });
});

describe('formatMatchTeamsColumns, formatMatchTeamsHtml and notifyRoundStart', () => {
  beforeEach(() => {
    sendMessageSpy.mockClear();
  });

  it('formats 2x2 teams in aligned vertical columns and handles 1x1 singles', () => {
    expect(
      formatMatchTeamsColumns(
        [{ name: 'Егор' }, { name: 'Коля' }],
        [{ name: 'Толя' }, { name: 'Оля' }]
      )
    ).toBe('Егор   vs   Толя\nКоля        Оля');

    expect(
      formatMatchTeamsColumns(
        [{ name: 'Максим' }, { name: 'Ян' }],
        [{ name: 'Толя' }, { name: 'Оля' }]
      )
    ).toBe('Максим   vs   Толя\nЯн            Оля');

    expect(formatMatchTeamsColumns([{ name: 'Егор' }], [{ name: 'Толя' }])).toBe(
      'Егор   vs   Толя'
    );
  });

  it('formats teams in large bold HTML with pair/single icons and escapes HTML', () => {
    expect(
      formatMatchTeamsHtml(
        [{ name: 'Егор <Pro>' }, { name: 'Коля' }],
        [{ name: 'Толя' }, { name: 'Оля' }]
      )
    ).toBe('👥 <b>Егор &lt;Pro&gt; · Коля</b>\nvs\n👥 <b>Толя · Оля</b>');

    expect(formatMatchTeamsHtml([{ name: 'Егор' }], [{ name: 'Толя' }])).toBe(
      '👤 <b>Егор</b>\nvs\n👤 <b>Толя</b>'
    );
  });

  it('notifyRoundStart sends bold team lines without blockquote/code and escapes HTML safely', async () => {
    const players = [
      { id: 1, tgId: 101, name: 'Егор <Pro>' },
      { id: 2, tgId: 102, name: 'Коля' },
      { id: 3, tgId: 103, name: 'Толя' },
      { id: 4, tgId: 104, name: 'Оля' },
    ];
    const playersById = new Map(players.map((p) => [p.id, p]));

    await notifyRoundStart({
      tournament: { id: 15, name: 'Вечерний DYP' },
      createdMatches: [
        {
          id: 1,
          stage: 'QUALIFICATION',
          tableNumber: 2,
          team1Player1Id: 1,
          team1Player2Id: 2,
          team2Player1Id: 3,
          team2Player2Id: 4,
        },
      ],
      playersById,
      roundNumber: 3,
    });

    expect(sendMessageSpy).toHaveBeenCalledTimes(4);
    const msgText = sendMessageSpy.mock.calls[0][0].text;
    expect(msgText).toContain('🪑 <b>Стол 2</b>');
    expect(msgText).toContain('👥 <b>Егор &lt;Pro&gt; · Коля</b>\nvs\n👥 <b>Толя · Оля</b>');
    expect(msgText).not.toContain('<blockquote>');
    expect(msgText).not.toContain('<code>');
  });
});

describe('getMatchRules and playoff deciding-set balance', () => {
  const baseTournament = {
    targetScore: 7,
    winByTwo: false,
    maxScore: 9,
    playoffTargetScore: 5,
    playoffWinByTwo: true,
    playoffMaxScore: 8,
    playoffFormat: 'best_of_3',
  };

  it('applies balance to best_of_1 playoff match', () => {
    const t = { ...baseTournament, playoffFormat: 'best_of_1' };
    const rules = getMatchRules(t, 'PLAYOFF', { status: 'PLAYING', setsWon1: 0, setsWon2: 0 });
    expect(rules.winByTwo).toBe(true);
    expect(rules.maxScore).toBe(8);
  });

  it('applies balance only on the 3rd set in best_of_3', () => {
    expect(isPlayoffDecidingSet(baseTournament, { status: 'PLAYING', setsWon1: 0, setsWon2: 0 })).toBe(false);
    expect(isPlayoffDecidingSet(baseTournament, { status: 'PLAYING', setsWon1: 1, setsWon2: 0 })).toBe(false);
    expect(isPlayoffDecidingSet(baseTournament, { status: 'PLAYING', setsWon1: 0, setsWon2: 1 })).toBe(false);
    expect(isPlayoffDecidingSet(baseTournament, { status: 'PLAYING', setsWon1: 1, setsWon2: 1 })).toBe(true);

    expect(getMatchRules(baseTournament, 'PLAYOFF', { status: 'PLAYING', setsWon1: 1, setsWon2: 0 }).winByTwo).toBe(false);
    expect(getMatchRules(baseTournament, 'PLAYOFF', { status: 'PLAYING', setsWon1: 1, setsWon2: 1 }).winByTwo).toBe(true);
  });

  it('applies balance only on the 5th set in best_of_5', () => {
    const t = { ...baseTournament, playoffFormat: 'best_of_5' };
    expect(getMatchRules(t, 'PLAYOFF', { status: 'PLAYING', setsWon1: 1, setsWon2: 1 }).winByTwo).toBe(false);
    expect(getMatchRules(t, 'PLAYOFF', { status: 'PLAYING', setsWon1: 2, setsWon2: 1 }).winByTwo).toBe(false);
    expect(getMatchRules(t, 'PLAYOFF', { status: 'PLAYING', setsWon1: 2, setsWon2: 2 }).winByTwo).toBe(true);
  });

  it('checks setsHistory length when editing a FINISHED playoff match', () => {
    const finished20 = {
      status: 'FINISHED',
      setsWon1: 2,
      setsWon2: 0,
      setsHistory: [{ score1: 5, score2: 3 }, { score1: 5, score2: 4 }],
    };
    const finished21 = {
      status: 'FINISHED',
      setsWon1: 2,
      setsWon2: 1,
      setsHistory: [{ score1: 5, score2: 3 }, { score1: 3, score2: 5 }, { score1: 7, score2: 5 }],
    };
    expect(getMatchRules(baseTournament, 'PLAYOFF', finished20).winByTwo).toBe(false);
    expect(getMatchRules(baseTournament, 'PLAYOFF', finished21).winByTwo).toBe(true);
  });
});

