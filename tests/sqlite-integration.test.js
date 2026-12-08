import { describe, it, expect, vi, beforeEach } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { performance } from 'node:perf_hooks';

let sqlite = new DatabaseSync(':memory:');

function initSqliteSchema(conn) {
  conn.exec(`
    CREATE TABLE users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      tg_id INTEGER UNIQUE NOT NULL,
      username TEXT,
      first_name TEXT NOT NULL,
      last_name TEXT,
      photo_url TEXT,
      player_rank TEXT,
      player_position TEXT,
      created_at INTEGER DEFAULT (unixepoch())
    );
    CREATE TABLE tournaments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      creator_tg_id INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'REGISTRATION',
      current_round INTEGER NOT NULL DEFAULT 0,
      tables_count INTEGER NOT NULL DEFAULT 2,
      disabled_tables TEXT,
      auto_rounds INTEGER NOT NULL DEFAULT 0,
      rolling_tables INTEGER NOT NULL DEFAULT 0,
      pending_playoff INTEGER NOT NULL DEFAULT 0,
      dyp_mode TEXT NOT NULL DEFAULT 'monster',
      team_format TEXT NOT NULL DEFAULT 'pairs',
      round_robin_loops INTEGER NOT NULL DEFAULT 1,
      los_lives INTEGER NOT NULL DEFAULT 3,
      skip_qualification INTEGER NOT NULL DEFAULT 0,
      long_match_alert_min INTEGER NOT NULL DEFAULT 15,
      score_reminder_min INTEGER NOT NULL DEFAULT 3,
      co_admin_tg_ids TEXT,
      use_buckets INTEGER NOT NULL DEFAULT 0,
      use_rank INTEGER NOT NULL DEFAULT 0,
      use_position INTEGER NOT NULL DEFAULT 0,
      last_round_byes TEXT,
      target_score INTEGER NOT NULL DEFAULT 5,
      win_by_two INTEGER NOT NULL DEFAULT 0,
      max_score INTEGER NOT NULL DEFAULT 7,
      playoff_size INTEGER NOT NULL DEFAULT 8,
      third_place_match INTEGER NOT NULL DEFAULT 1,
      playoff_format TEXT NOT NULL DEFAULT 'best_of_1',
      playoff_target_score INTEGER NOT NULL DEFAULT 5,
      playoff_win_by_two INTEGER NOT NULL DEFAULT 0,
      playoff_max_score INTEGER NOT NULL DEFAULT 7,
      table_config TEXT,
      public_token TEXT,
      public_path TEXT,
      venue_id INTEGER,
      scheduled_at INTEGER,
      started_at INTEGER,
      finished_at INTEGER,
      created_at INTEGER DEFAULT (unixepoch())
    );
    CREATE TABLE tournament_players (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      tournament_id INTEGER NOT NULL,
      tg_id INTEGER,
      name TEXT NOT NULL,
      initials TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      is_guest INTEGER NOT NULL DEFAULT 0,
      dyp_role TEXT,
      player_rank TEXT,
      player_position TEXT,
      byes_count INTEGER NOT NULL DEFAULT 0,
      sort_order INTEGER,
      lives_left INTEGER,
      joined_at INTEGER DEFAULT (unixepoch())
    );
    CREATE TABLE matches (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      tournament_id INTEGER NOT NULL,
      stage TEXT NOT NULL DEFAULT 'QUALIFICATION',
      round_number INTEGER NOT NULL,
      bracket_slot TEXT,
      table_number INTEGER NOT NULL,
      team1_player1_id INTEGER NOT NULL,
      team1_player2_id INTEGER,
      team2_player1_id INTEGER NOT NULL,
      team2_player2_id INTEGER,
      status TEXT NOT NULL DEFAULT 'PLAYING',
      score1 INTEGER NOT NULL DEFAULT 0,
      score2 INTEGER NOT NULL DEFAULT 0,
      sets_won1 INTEGER NOT NULL DEFAULT 0,
      sets_won2 INTEGER NOT NULL DEFAULT 0,
      sets_history TEXT,
      submitted_by_team INTEGER,
      submitted_by_tg_id INTEGER,
      confirm_messages TEXT,
      coin_result TEXT,
      last_reminder_at INTEGER,
      reminder_stage INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER DEFAULT (unixepoch()),
      finished_at INTEGER
    );
    CREATE TABLE club_players (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_tg_id INTEGER NOT NULL,
      venue_id INTEGER,
      name TEXT NOT NULL,
      tg_id INTEGER,
      dyp_role TEXT,
      player_rank TEXT,
      player_position TEXT,
      created_at INTEGER DEFAULT (unixepoch())
    );
    CREATE TABLE venues (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      city TEXT NOT NULL,
      name TEXT NOT NULL,
      address TEXT,
      yandex_uri TEXT,
      tables_count INTEGER,
      table_brands TEXT,
      table_brand_counts TEXT,
      creator_tg_id INTEGER NOT NULL,
      created_at INTEGER DEFAULT (unixepoch())
    );
    CREATE TABLE api_usage (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      service TEXT NOT NULL,
      day_key TEXT NOT NULL,
      count INTEGER NOT NULL DEFAULT 0,
      updated_at INTEGER DEFAULT (unixepoch())
    );
    CREATE UNIQUE INDEX uniq_api_usage_service_day ON api_usage (service, day_key);
    CREATE TABLE tournament_admins (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      tournament_id INTEGER NOT NULL,
      tg_id INTEGER NOT NULL,
      role TEXT NOT NULL DEFAULT 'coadmin',
      created_at INTEGER DEFAULT (unixepoch())
    );
    CREATE UNIQUE INDEX uniq_ta_tournament_tg ON tournament_admins (tournament_id, tg_id);
    CREATE TABLE client_errors (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      tg_id INTEGER,
      fingerprint TEXT NOT NULL,
      message TEXT NOT NULL,
      stack TEXT,
      created_at INTEGER DEFAULT (unixepoch())
    );
    CREATE TABLE tournament_presets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_tg_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      is_public INTEGER NOT NULL DEFAULT 0,
      settings TEXT NOT NULL,
      created_at INTEGER DEFAULT (unixepoch())
    );
    CREATE INDEX IF NOT EXISTS idx_tournaments_creator ON tournaments (creator_tg_id);
    CREATE INDEX IF NOT EXISTS idx_tournaments_status ON tournaments (status);
    CREATE INDEX IF NOT EXISTS idx_tournaments_venue ON tournaments (venue_id);
    CREATE INDEX IF NOT EXISTS idx_club_players_venue ON club_players (venue_id);
    CREATE INDEX IF NOT EXISTS idx_venues_city ON venues (city);
    CREATE INDEX IF NOT EXISTS idx_tp_tournament ON tournament_players (tournament_id);
    CREATE INDEX IF NOT EXISTS idx_tp_tg_id ON tournament_players (tg_id);
    CREATE INDEX IF NOT EXISTS idx_matches_tournament_round ON matches (tournament_id, stage, round_number);
    CREATE INDEX IF NOT EXISTS idx_ta_tg_id ON tournament_admins (tg_id);
    CREATE INDEX IF NOT EXISTS idx_tp_presets_owner ON tournament_presets (owner_tg_id);
    CREATE INDEX IF NOT EXISTS idx_tp_presets_public ON tournament_presets (is_public);
  `);
}

function toDbVal(colDef, val) {
  if (val === undefined) return null;
  if (val === null) return null;
  if (colDef.type === 'boolean') return val ? 1 : 0;
  if (colDef.type === 'json') return JSON.stringify(val);
  if (colDef.mode === 'timestamp') {
    if (val instanceof Date) return Math.floor(val.getTime() / 1000);
    if (typeof val === 'number') return val > 1e12 ? Math.floor(val / 1000) : val;
  }
  return val;
}

function fromDbRow(tblMeta, row) {
  if (!row) return null;
  const out = {};
  for (const [prop, colDef] of Object.entries(tblMeta.cols)) {
    const raw = row[colDef.colName];
    if (raw === null || raw === undefined) {
      out[prop] = null;
    } else if (colDef.type === 'boolean') {
      out[prop] = Boolean(raw);
    } else if (colDef.type === 'json') {
      out[prop] = typeof raw === 'string' ? JSON.parse(raw) : raw;
    } else if (colDef.mode === 'timestamp') {
      out[prop] = new Date(Number(raw) * 1000);
    } else {
      out[prop] = raw;
    }
  }
  return out;
}

function compileWhere(node, params) {
  if (!node) return '1=1';
  if (node.kind === 'and') {
    const parts = node.conds.filter(Boolean).map((c) => compileWhere(c, params));
    return parts.length ? `(${parts.join(' AND ')})` : '1=1';
  }
  if (node.kind === 'or') {
    const parts = node.conds.filter(Boolean).map((c) => compileWhere(c, params));
    return parts.length ? `(${parts.join(' OR ')})` : '1=1';
  }
  if (node.kind === 'eq') {
    if (node.val instanceof Date) throw new TypeError('db: unsupported value type: object');
    params.push(toDbVal(node.col, node.val));
    return `${node.col.colName} = ?`;
  }
  if (node.kind === 'gt') {
    if (node.val instanceof Date) throw new TypeError('db: unsupported value type: object');
    params.push(toDbVal(node.col, node.val));
    return `${node.col.colName} > ?`;
  }
  if (node.kind === 'lt') {
    if (node.val instanceof Date) throw new TypeError('db: unsupported value type: object');
    params.push(toDbVal(node.col, node.val));
    return `${node.col.colName} < ?`;
  }
  if (node.kind === 'isNotNull') {
    return `${node.col.colName} IS NOT NULL`;
  }
  if (node.kind === 'isNull') {
    return `${node.col.colName} IS NULL`;
  }
  if (node.kind === 'inArray') {
    if (!node.vals.length) return '1=0';
    const marks = node.vals.map((v) => {
      params.push(toDbVal(node.col, v));
      return '?';
    });
    return `${node.col.colName} IN (${marks.join(', ')})`;
  }
  return '1=1';
}

function compileSqlExpr(expr) {
  if (expr && expr.kind === 'sql') {
    return expr.strings
      .map((chunk, i) => {
        if (i >= expr.values.length) return chunk;
        const v = expr.values[i];
        if (v && v.colName) return chunk + v.colName;
        return chunk + String(v);
      })
      .join('');
  }
  return null;
}

const sendMessageSpy = vi.fn().mockResolvedValue({ message_id: 1 });
const sendPhotoSpy = vi.fn().mockResolvedValue({ message_id: 2, photo: [] });
const deleteMessageSpy = vi.fn().mockResolvedValue(true);
const fetchMock = vi.fn();

vi.mock('sdk', () => {
  const realDb = {
    select(projection = null) {
      let tblMeta = null;
      let whereNode = null;
      let orderNode = null;
      const runSelect = () => {
        const params = [];
        const whereSql = compileWhere(whereNode, params);
        const orderSql = orderNode ? ` ORDER BY ${orderNode.col.colName} ${orderNode.dir}` : '';
        const rows = sqlite.prepare(`SELECT * FROM ${tblMeta.tableName} WHERE ${whereSql}${orderSql}`).all(...params);
        return rows.map((r) => {
          const obj = fromDbRow(tblMeta, r);
          if (!projection) return obj;
          const picked = {};
          for (const [k, col] of Object.entries(projection)) {
            picked[k] = obj[col.prop];
          }
          return picked;
        });
      };
      const builder = {
        from(t) {
          tblMeta = t.__meta;
          return builder;
        },
        where(c) {
          whereNode = c;
          return builder;
        },
        orderBy(o) {
          orderNode = o;
          return builder;
        },
        all: async () => runSelect(),
        get: async () => runSelect()[0] ?? null,
      };
      return builder;
    },
    insert(t) {
      const tblMeta = t.__meta;
      let payload = null;
      let conflictMode = null;
      let conflictSet = null;
      const execInsert = (ret) => {
        const items = Array.isArray(payload) ? payload : [payload];
        const results = [];
        for (const rowObj of items) {
          const cols = [];
          const placeholders = [];
          const vals = [];
          for (const [prop, v] of Object.entries(rowObj)) {
            const colDef = tblMeta.cols[prop];
            if (!colDef || v === undefined) continue;
            cols.push(colDef.colName);
            placeholders.push('?');
            vals.push(toDbVal(colDef, v));
          }
          let sqlStr = `INSERT INTO ${tblMeta.tableName} (${cols.join(', ')}) VALUES (${placeholders.join(', ')})`;
          if (conflictMode === 'nothing') {
            sqlStr = `INSERT OR IGNORE INTO ${tblMeta.tableName} (${cols.join(', ')}) VALUES (${placeholders.join(', ')})`;
          } else if (conflictMode === 'update' && conflictSet) {
            const sets = [];
            for (const [sp, sv] of Object.entries(conflictSet)) {
              const sc = tblMeta.cols[sp];
              if (!sc) continue;
              sets.push(`${sc.colName} = ?`);
              vals.push(toDbVal(sc, sv));
            }
            sqlStr += ` ON CONFLICT DO UPDATE SET ${sets.join(', ')}`;
          }
          if (ret) {
            sqlStr += ' RETURNING *';
            const r = sqlite.prepare(sqlStr).get(...vals);
            if (r) results.push(fromDbRow(tblMeta, r));
          } else {
            const info = sqlite.prepare(sqlStr).run(...vals);
            results.push(info);
          }
        }
        return results;
      };
      const builder = {
        values(v) {
          payload = v;
          return builder;
        },
        onConflictDoNothing() {
          conflictMode = 'nothing';
          return builder;
        },
        onConflictDoUpdate({ set }) {
          conflictMode = 'update';
          conflictSet = set;
          return builder;
        },
        returning: async () => execInsert(true),
        run: async () => execInsert(false),
        then(resolve, reject) {
          return Promise.resolve(execInsert(false)).then(resolve, reject);
        },
      };
      return builder;
    },
    update(t) {
      const tblMeta = t.__meta;
      let patch = {};
      let whereNode = null;
      const execUpdate = (ret) => {
        const sets = [];
        const vals = [];
        for (const [prop, v] of Object.entries(patch)) {
          const colDef = tblMeta.cols[prop];
          if (!colDef || v === undefined) continue;
          const exprSql = compileSqlExpr(v);
          if (exprSql !== null) {
            sets.push(`${colDef.colName} = ${exprSql}`);
          } else {
            sets.push(`${colDef.colName} = ?`);
            vals.push(toDbVal(colDef, v));
          }
        }
        const whereSql = compileWhere(whereNode, vals);
        let sqlStr = `UPDATE ${tblMeta.tableName} SET ${sets.join(', ')} WHERE ${whereSql}`;
        if (ret) {
          sqlStr += ' RETURNING *';
          return sqlite.prepare(sqlStr).all(...vals).map((r) => fromDbRow(tblMeta, r));
        }
        return sqlite.prepare(sqlStr).run(...vals);
      };
      const builder = {
        set(p) {
          patch = p;
          return builder;
        },
        where(c) {
          whereNode = c;
          return builder;
        },
        returning: async () => execUpdate(true),
        run: async () => execUpdate(false),
        then(resolve, reject) {
          return Promise.resolve(execUpdate(false)).then(resolve, reject);
        },
      };
      return builder;
    },
    delete(t) {
      const tblMeta = t.__meta;
      let whereNode = null;
      const execDelete = () => {
        const vals = [];
        const whereSql = compileWhere(whereNode, vals);
        return sqlite.prepare(`DELETE FROM ${tblMeta.tableName} WHERE ${whereSql}`).run(...vals);
      };
      const builder = {
        where(c) {
          whereNode = c;
          return builder;
        },
        run: async () => execDelete(),
        then(resolve, reject) {
          return Promise.resolve(execDelete()).then(resolve, reject);
        },
      };
      return builder;
    },
  };

  return {
    db: realDb,
    fetch: (...args) => fetchMock(...args),
    api: {
      sendMessage: (...args) => sendMessageSpy(...args),
      sendPhoto: (...args) => sendPhotoSpy(...args),
      deleteMessage: (...args) => deleteMessageSpy(...args),
      editMessageText: vi.fn().mockResolvedValue(true),
      editMessageReplyMarkup: vi.fn().mockResolvedValue(true),
      answerCallbackQuery: vi.fn().mockResolvedValue(true),
      getUserProfilePhotos: vi.fn().mockResolvedValue({ photos: [] }),
      savePreparedInlineMessage: vi.fn().mockResolvedValue({ id: 'prep_1' }),
    },
    InputFile: class InputFile {
      constructor(data, name, opts) {
        this.data = data;
        this.name = name;
        this.opts = opts;
      }
    },
    EndpointError: class EndpointError extends Error {
      constructor(msg, opts) {
        super(msg);
        this.parameters = opts;
      }
    },
  };
});

vi.mock('sdk/db', () => {
  const mkCol = (type, colName) => {
    const def = { type, colName, mode: null };
    const chain = {
      __colDef: def,
      primaryKey: () => chain,
      unique: () => chain,
      notNull: () => chain,
      default: () => chain,
    };
    return chain;
  };
  return {
    table: (tableName, rawCols) => {
      const cols = {};
      const exported = {};
      for (const [prop, builder] of Object.entries(rawCols)) {
        const def = { ...builder.__colDef, prop };
        cols[prop] = def;
        exported[prop] = def;
      }
      exported.__meta = { tableName, cols };
      return exported;
    },
    integer: (name, opts) => {
      const c = mkCol('integer', name);
      c.__colDef.mode = opts?.mode || null;
      return c;
    },
    text: (name) => mkCol('text', name),
    boolean: (name) => mkCol('boolean', name),
    json: (name) => mkCol('json', name),
    index: () => ({ on: () => ({}) }),
    uniqueIndex: () => ({ on: () => ({}) }),
    eq: (col, val) => ({ kind: 'eq', col, val }),
    gt: (col, val) => ({ kind: 'gt', col, val }),
    lt: (col, val) => ({ kind: 'lt', col, val }),
    and: (...conds) => ({ kind: 'and', conds }),
    or: (...conds) => ({ kind: 'or', conds }),
    inArray: (col, vals) => ({ kind: 'inArray', col, vals }),
    isNotNull: (col) => ({ kind: 'isNotNull', col }),
    isNull: (col) => ({ kind: 'isNull', col }),
    asc: (col) => ({ col, dir: 'ASC' }),
    desc: (col) => ({ col, dir: 'DESC' }),
    sql: (strings, ...values) => ({ kind: 'sql', strings, values }),
  };
});

const createTournament = (await import('../tgcloud/endpoints/createTournament.js')).default;
const addGuestPlayer = (await import('../tgcloud/endpoints/addGuestPlayer.js')).default;
const joinTournament = (await import('../tgcloud/endpoints/joinTournament.js')).default;
const leaveTournament = (await import('../tgcloud/endpoints/leaveTournament.js')).default;
const startRound = (await import('../tgcloud/endpoints/startRound.js')).default;
const startPlayoff = (await import('../tgcloud/endpoints/startPlayoff.js')).default;
const deleteLastRound = (await import('../tgcloud/endpoints/deleteLastRound.js')).default;
const submitScore = (await import('../tgcloud/endpoints/submitScore.js')).default;
const confirmScore = (await import('../tgcloud/endpoints/confirmScore.js')).default;
const togglePlayerActive = (await import('../tgcloud/endpoints/togglePlayerActive.js')).default;
const finishTournament = (await import('../tgcloud/endpoints/finishTournament.js')).default;
const messageHandler = (await import('../tgcloud/handlers/message.js')).default;
const callbackQueryHandler = (await import('../tgcloud/handlers/callback_query.js')).default;
const managePlayer = (await import('../tgcloud/endpoints/managePlayer.js')).default;
const getState = (await import('../tgcloud/endpoints/getState.js')).default;
const transferAdmin = (await import('../tgcloud/endpoints/transferAdmin.js')).default;
const deleteTournament = (await import('../tgcloud/endpoints/deleteTournament.js')).default;
const reportClientError = (await import('../tgcloud/endpoints/reportClientError.js')).default;
const remindConfirm = (await import('../tgcloud/endpoints/remindConfirm.js')).default;
const updateTournament = (await import('../tgcloud/endpoints/updateTournament.js')).default;
const adminManageMatch = (await import('../tgcloud/endpoints/adminManageMatch.js')).default;
const manageClubPlayer = (await import('../tgcloud/endpoints/manageClubPlayer.js')).default;
const manageTournamentPreset = (await import('../tgcloud/endpoints/manageTournamentPreset.js')).default;
const publishLive = (await import('../tgcloud/endpoints/publishLive.js')).default;
const updateProfile = (await import('../tgcloud/endpoints/updateProfile.js')).default;
const { publishPublicLivePage } = await import('../tgcloud/lib/publicLive.js');
const { autoFinishExpiredTournaments } = await import('../tgcloud/lib/helpers.js');

beforeEach(() => {
  sqlite = new DatabaseSync(':memory:');
  initSqliteSchema(sqlite);
  sendMessageSpy.mockClear();
  sendPhotoSpy.mockClear();
  fetchMock.mockReset();
});

describe('SQLite integration: CAS concurrency, indexing, telemetry, and live fallback', () => {
  it('prevents duplicate round creation on concurrent startRound calls via CAS', async () => {
    const snap = await createTournament(
      { name: 'Кубок', dypMode: 'monster', targetScore: 5 },
      { initData: { user: { id: 100, first_name: 'Егор' } } }
    );
    await addGuestPlayer(
      { tournamentId: snap.tournament.id, names: ['Маша', 'Костя', 'Юля'] },
      { initData: { user: { id: 100, first_name: 'Егор' } } }
    );

    const results = await Promise.allSettled([
      startRound({ tournamentId: snap.tournament.id }, { initData: { user: { id: 100, first_name: 'Егор' } } }),
      startRound({ tournamentId: snap.tournament.id }, { initData: { user: { id: 100, first_name: 'Егор' } } }),
    ]);

    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(fulfilled[0].value.currentRoundMatches).toHaveLength(1);
  });

  it('prevents double score confirmation on concurrent confirmScore calls and skips extra LOS life deduction', async () => {
    const snap = await createTournament(
      { name: 'LOS Кубок', dypMode: 'last_one_standing', losLives: 3, targetScore: 5 },
      { initData: { user: { id: 10, first_name: 'Админ' } } }
    );
    await joinTournament({ tournamentId: snap.tournament.id }, { initData: { user: { id: 20, first_name: 'Борис' } } });
    await joinTournament({ tournamentId: snap.tournament.id }, { initData: { user: { id: 30, first_name: 'Вова' } } });
    await joinTournament({ tournamentId: snap.tournament.id }, { initData: { user: { id: 40, first_name: 'Дима' } } });
    const roundSnap = await startRound(
      { tournamentId: snap.tournament.id },
      { initData: { user: { id: 10, first_name: 'Админ' } } }
    );
    const m = roundSnap.currentRoundMatches[0];
    const pAdmin = roundSnap.players.find((p) => p.tgId === 10);
    const adminInT1 = m.team1Players.some((p) => p.id === pAdmin.id);
    const oppIds = new Set((adminInT1 ? m.team2Players : m.team1Players).map((p) => p.id));
    const oppPlayer = roundSnap.players.find((p) => oppIds.has(p.id) && p.tgId);
    expect(oppPlayer?.tgId).toBeTruthy();

    await submitScore(
      { matchId: m.id, score1: 5, score2: 2 },
      { initData: { user: { id: 10, first_name: 'Админ' } } }
    );

    const confRes = await Promise.allSettled([
      confirmScore({ matchId: m.id, action: 'confirm' }, { initData: { user: { id: oppPlayer.tgId, first_name: oppPlayer.name } } }),
      confirmScore({ matchId: m.id, action: 'confirm' }, { initData: { user: { id: oppPlayer.tgId, first_name: oppPlayer.name } } }),
    ]);
    expect(confRes.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(confRes.filter((r) => r.status === 'rejected')).toHaveLength(1);

    const afterState = await getState(
      { tournamentId: snap.tournament.id, light: true },
      { initData: { user: { id: 10, first_name: 'Админ' } } }
    );
    const totalLives = afterState.activeTournament.players.reduce((sum, p) => sum + (p.livesLeft ?? 3), 0);
    // Initial total lives = 4 * 3 = 12; losing team has 2 players -> exactly 2 lives deducted -> 10 left
    expect(totalLives).toBe(10);
  });

  it('indexes co-admins in tournament_admins and serves light polling mode in getState', async () => {
    const snap = await createTournament(
      { name: 'Клубный турнир' },
      { initData: { user: { id: 1, first_name: 'Орг' } } }
    );
    const joined = await joinTournament(
      { tournamentId: snap.tournament.id },
      { initData: { user: { id: 2, first_name: 'СоАдмин' } } }
    );
    const p2 = joined.players.find((p) => p.tgId === 2);
    await managePlayer(
      { tournamentId: snap.tournament.id, playerId: p2.id, action: 'toggle_coadmin' },
      { initData: { user: { id: 1, first_name: 'Орг' } } }
    );

    const fullState = await getState({}, { initData: { user: { id: 2, first_name: 'СоАдмин' } } });
    expect(fullState.tournaments).toHaveLength(1);
    expect(fullState.activeTournament.isAdmin).toBe(true);
    expect(fullState.light).toBeUndefined();

    const lightState = await getState(
      { tournamentId: snap.tournament.id, light: true },
      { initData: { user: { id: 2, first_name: 'СоАдмин' } } }
    );
    expect(lightState.light).toBe(true);
    expect(lightState.activeTournament.tournament.id).toBe(snap.tournament.id);
    expect(lightState.tournamentHistory).toBeUndefined();
  });

  it('escapes HTML in transferAdmin, alerts @egor_beezer on client errors, deduplicates, rate-limits, and cleans LIVE on deleteTournament', async () => {
    // Register @egor_beezer so alert notifications resolve chat_id 777
    await createTournament(
      { name: 'Owner Seed' },
      { initData: { user: { id: 777, first_name: 'Egor', username: 'egor_beezer' } } }
    );
    const snap = await createTournament(
      { name: 'Кубок <Pro> & Co' },
      { initData: { user: { id: 1, first_name: 'Орг' } } }
    );
    const joined = await joinTournament(
      { tournamentId: snap.tournament.id },
      { initData: { user: { id: 2, first_name: 'Новый' } } }
    );
    const p2 = joined.players.find((p) => p.tgId === 2);

    await transferAdmin(
      { tournamentId: snap.tournament.id, playerId: p2.id },
      { initData: { user: { id: 1, first_name: 'Орг' } } }
    );
    expect(sendMessageSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        chat_id: 2,
        text: expect.stringContaining('&lt;Pro&gt; &amp; Co'),
      })
    );

    sendMessageSpy.mockClear();
    const r1 = await reportClientError(
      { message: 'TypeError: boom', stack: 'at App.tsx:10', source: 'window_error' },
      { initData: { user: { id: 2, first_name: 'Новый' } } }
    );
    const r2 = await reportClientError(
      { message: 'TypeError: boom', stack: 'at App.tsx:10', source: 'window_error' },
      { initData: { user: { id: 2, first_name: 'Новый' } } }
    );
    expect(r1).toEqual({ ok: true, deduplicated: false });
    expect(r2).toEqual({ ok: true, deduplicated: true });
    expect(sendMessageSpy).toHaveBeenCalledTimes(1);
    expect(sendMessageSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        chat_id: 777,
        text: expect.stringContaining('TypeError: boom'),
      })
    );

    // Rate limiting after 10 distinct errors from user 2 within 10m
    for (let i = 1; i <= 9; i++) {
      await reportClientError(
        { message: `Err #${i}` },
        { initData: { user: { id: 2, first_name: 'Новый' } } }
      );
    }
    const rLimited = await reportClientError(
      { message: 'Err #10 overflow' },
      { initData: { user: { id: 2, first_name: 'Новый' } } }
    );
    expect(rLimited).toEqual({ ok: true, deduplicated: false, rateLimited: true });

    // Deleting a tournament with active LIVE page cleans up external textdb.dev page
    sqlite.prepare("UPDATE tournaments SET public_path = 'kp_test123' WHERE id = ?").run(snap.tournament.id);
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, text: async () => '' });
    await deleteTournament(
      { tournamentId: snap.tournament.id },
      { initData: { user: { id: 2, first_name: 'Новый' } } }
    );
    expect(fetchMock).toHaveBeenCalledWith(
      'https://textdb.dev/api/data/kp_test123',
      expect.objectContaining({ method: 'POST', body: '' })
    );
  });

  it('publishes LIVE to textdb.dev with unguessable kp_ path, keeps path on updates and preserves it on transient errors', async () => {
    const snap = await createTournament(
      { name: 'Live Textdb Primary' },
      { initData: { user: { id: 1, first_name: 'Орг' } } }
    );

    // 1. Первая публикация создаёт непредсказуемый kp_* путь и пишет данные в textdb.dev
    fetchMock.mockResolvedValue({ ok: true, status: 200, text: async () => '' });
    const firstPath = await publishPublicLivePage(snap.tournament.id, { createIfMissing: true });
    expect(firstPath).toMatch(new RegExp(`^kp_${snap.tournament.id}_[0-9a-f]{32}$`));
    expect(fetchMock).toHaveBeenCalledWith(
      `https://textdb.dev/api/data/${firstPath}`,
      expect.objectContaining({ method: 'POST' })
    );
    const writtenBody = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(writtenBody.tournament.publicPath).toBe(firstPath);

    // 2. Повторная публикация сохраняет тот же путь
    const secondPath = await publishPublicLivePage(snap.tournament.id);
    expect(secondPath).toBe(firstPath);

    // 3. Временный 500 от textdb.dev НЕ меняет сохранённый publicPath
    fetchMock.mockReset();
    fetchMock.mockResolvedValue({ ok: false, status: 500, text: async () => '' });
    await expect(publishPublicLivePage(snap.tournament.id)).rejects.toThrow(/Live store error HTTP 500/);
    const rowAfterErr = sqlite
      .prepare('SELECT public_path, public_token FROM tournaments WHERE id = ?')
      .get(snap.tournament.id);
    expect(rowAfterErr.public_path).toBe(firstPath);
    expect(rowAfterErr.public_token).toBe('textdb');
  });

  it('prevents duplicate playoff bracket generation on concurrent startPlayoff calls via CAS', async () => {
    const snap = await createTournament(
      { name: 'Быстрый плей-офф', skipQualification: true, playoffSize: 4, targetScore: 5 },
      { initData: { user: { id: 100, first_name: 'Егор' } } }
    );
    await addGuestPlayer(
      { tournamentId: snap.tournament.id, names: ['Аня', 'Боря', 'Вася'] },
      { initData: { user: { id: 100, first_name: 'Егор' } } }
    );

    const results = await Promise.allSettled([
      startPlayoff({ tournamentId: snap.tournament.id, bracketSize: 4 }, { initData: { user: { id: 100, first_name: 'Егор' } } }),
      startPlayoff({ tournamentId: snap.tournament.id, bracketSize: 4 }, { initData: { user: { id: 100, first_name: 'Егор' } } }),
    ]);

    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter((r) => r.status === 'rejected')).toHaveLength(1);
    const state = await getState(
      { tournamentId: snap.tournament.id, light: true },
      { initData: { user: { id: 100, first_name: 'Егор' } } }
    );
    expect(state.activeTournament.tournament.status).toBe('PLAYOFF');
    expect(state.activeTournament.currentRoundMatches).toHaveLength(1);
    expect(state.activeTournament.playoffMatches).toHaveLength(1);
  });

  it('detaches tgId on leaveTournament even after player has matches so tournament disappears from player active state', async () => {
    const snap = await createTournament(
      { name: 'Финал выписки', targetScore: 5, autoRounds: false },
      { initData: { user: { id: 100, first_name: 'Админ' } } }
    );
    await joinTournament(
      { tournamentId: snap.tournament.id },
      { initData: { user: { id: 202, first_name: 'Финалист' } } }
    );
    await addGuestPlayer(
      { tournamentId: snap.tournament.id, names: ['Г1', 'Г2'] },
      { initData: { user: { id: 100, first_name: 'Админ' } } }
    );
    const r1 = await startRound(
      { tournamentId: snap.tournament.id },
      { initData: { user: { id: 100, first_name: 'Админ' } } }
    );
    await submitScore(
      { matchId: r1.currentRoundMatches[0].id, score1: 5, score2: 1, forceAdmin: true },
      { initData: { user: { id: 100, first_name: 'Админ' } } }
    );

    await leaveTournament(
      { tournamentId: snap.tournament.id },
      { initData: { user: { id: 202, first_name: 'Финалист' } } }
    );

    const rows = sqlite.prepare('SELECT id, tg_id, is_active, is_guest FROM tournament_players WHERE tournament_id = ?').all(snap.tournament.id);
    expect(rows.some((r) => r.tg_id === 202)).toBe(false);
    expect(rows).toHaveLength(4);

    const playerState = await getState(
      {},
      { initData: { user: { id: 202, first_name: 'Финалист' } } }
    );
    expect(playerState.activeTournament).toBeNull();
  });

  it('auto-finishes started tournaments inactive for >= 24h while keeping unstarted registration open', async () => {
    const oldStart = await createTournament(
      { name: 'Вчерашний плей-офф', skipQualification: true, playoffSize: 4, targetScore: 5 },
      { initData: { user: { id: 301, first_name: 'Орг1' } } }
    );
    await addGuestPlayer(
      { tournamentId: oldStart.tournament.id, names: ['А', 'Б', 'В'] },
      { initData: { user: { id: 301, first_name: 'Орг1' } } }
    );
    await startPlayoff(
      { tournamentId: oldStart.tournament.id, bracketSize: 4 },
      { initData: { user: { id: 301, first_name: 'Орг1' } } }
    );

    const oldReg = await createTournament(
      { name: 'Черновик регистрации' },
      { initData: { user: { id: 302, first_name: 'Орг2' } } }
    );

    const twoDaysAgoSec = Math.floor((Date.now() - 26 * 60 * 60 * 1000) / 1000);
    sqlite.prepare('UPDATE tournaments SET created_at = ?, started_at = ? WHERE id IN (?, ?)').run(twoDaysAgoSec, twoDaysAgoSec, oldStart.tournament.id, oldReg.tournament.id);
    sqlite.prepare('UPDATE matches SET created_at = ? WHERE tournament_id = ?').run(twoDaysAgoSec, oldStart.tournament.id);

    const stateOld = await getState(
      { tournamentId: oldStart.tournament.id },
      { initData: { user: { id: 301, first_name: 'Орг1' } } }
    );
    expect(stateOld.activeTournament.tournament.status).toBe('FINISHED');
    expect(stateOld.activeTournament.tournament.finishedAt).toBeTruthy();

    const stateReg = await getState(
      { tournamentId: oldReg.tournament.id },
      { initData: { user: { id: 302, first_name: 'Орг2' } } }
    );
    expect(stateReg.activeTournament.tournament.status).toBe('REGISTRATION');
  });

  it('prevents duplicate player rows on concurrent joinTournament, duplicate deletes on deleteLastRound, and double toggles on togglePlayerActive', async () => {
    const snap = await createTournament(
      { name: 'Гонка кликов', dypMode: 'monster', targetScore: 5 },
      { initData: { user: { id: 500, first_name: 'Орг' } } }
    );
    const tid = snap.tournament.id;

    // 5 concurrent join requests from the same Telegram user -> still exactly 1 row
    await Promise.all(
      Array.from({ length: 5 }, () =>
        joinTournament({ tournamentId: tid }, { initData: { user: { id: 501, first_name: 'Игрок1' } } })
      )
    );
    const p501Rows = sqlite
      .prepare('SELECT id FROM tournament_players WHERE tournament_id = ? AND tg_id = ?')
      .all(tid, 501);
    expect(p501Rows).toHaveLength(1);

    await joinTournament({ tournamentId: tid }, { initData: { user: { id: 502, first_name: 'Игрок2' } } });
    await joinTournament({ tournamentId: tid }, { initData: { user: { id: 503, first_name: 'Игрок3' } } });

    // Co-admin added
    const p501 = sqlite
      .prepare('SELECT id FROM tournament_players WHERE tournament_id = ? AND tg_id = ?')
      .get(tid, 501);
    await managePlayer(
      { tournamentId: tid, playerId: p501.id, action: 'toggle_coadmin' },
      { initData: { user: { id: 500, first_name: 'Орг' } } }
    );

    // Concurrent togglePlayerActive by admin and co-admin -> exactly 1 succeeds, 1 CONFLICT
    const toggleRes = await Promise.allSettled([
      togglePlayerActive({ tournamentId: tid, playerId: p501.id }, { initData: { user: { id: 500, first_name: 'Орг' } } }),
      togglePlayerActive({ tournamentId: tid, playerId: p501.id }, { initData: { user: { id: 501, first_name: 'Игрок1' } } }),
    ]);
    expect(toggleRes.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(toggleRes.filter((r) => r.status === 'rejected')).toHaveLength(1);

    // Activate back, start round, then concurrent deleteLastRound -> 1 succeeds, 1 CONFLICT
    const curActive = sqlite.prepare('SELECT is_active FROM tournament_players WHERE id = ?').get(p501.id).is_active;
    if (!curActive) {
      await togglePlayerActive({ tournamentId: tid, playerId: p501.id }, { initData: { user: { id: 500, first_name: 'Орг' } } });
    }
    await startRound({ tournamentId: tid }, { initData: { user: { id: 500, first_name: 'Орг' } } });

    const delRes = await Promise.allSettled([
      deleteLastRound({ tournamentId: tid }, { initData: { user: { id: 500, first_name: 'Орг' } } }),
      deleteLastRound({ tournamentId: tid }, { initData: { user: { id: 501, first_name: 'Игрок1' } } }),
    ]);
    expect(delRes.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(delRes.filter((r) => r.status === 'rejected')).toHaveLength(1);
    expect(sqlite.prepare('SELECT status, current_round FROM tournaments WHERE id = ?').get(tid)).toEqual({
      status: 'REGISTRATION',
      current_round: 0,
    });
  });

  it('keeps submitScore idempotent and protects inline Telegram callback_query confirm vs dispute races', async () => {
    const snap = await createTournament(
      { name: 'Чат гонка', dypMode: 'monster', targetScore: 5 },
      { initData: { user: { id: 600, first_name: 'Админ' } } }
    );
    for (const [id, name] of [
      [601, 'Аня'],
      [602, 'Боря'],
      [603, 'Витя'],
    ]) {
      await joinTournament({ tournamentId: snap.tournament.id }, { initData: { user: { id, first_name: name } } });
    }
    const rSnap = await startRound({ tournamentId: snap.tournament.id }, { initData: { user: { id: 600, first_name: 'Админ' } } });
    const m = rSnap.currentRoundMatches[0];
    const pAdmin = rSnap.players.find((p) => p.tgId === 600);
    const adminTeam1 = m.team1Players.some((p) => p.id === pAdmin.id);
    const oppIds = new Set((adminTeam1 ? m.team2Players : m.team1Players).map((p) => p.id));
    const oppPlayers = rSnap.players.filter((p) => oppIds.has(p.id) && p.tgId);

    const s1 = await submitScore({ matchId: m.id, score1: 5, score2: 1 }, { initData: { user: { id: 600, first_name: 'Админ' } } });
    expect(s1.alreadySubmitted).toBeFalsy();
    const sentBeforeDup = sendMessageSpy.mock.calls.length;

    const s2 = await submitScore({ matchId: m.id, score1: 5, score2: 1 }, { initData: { user: { id: 600, first_name: 'Админ' } } });
    expect(s2.alreadySubmitted).toBe(true);
    expect(sendMessageSpy.mock.calls.length).toBe(sentBeforeDup);

    // Concurrent confirm & dispute via Telegram bot inline callback buttons
    const oppA = oppPlayers[0];
    const oppB = oppPlayers[1] || oppPlayers[0];
    await Promise.all([
      callbackQueryHandler({
        id: 'cb1',
        data: `confirm:${m.id}:5:1`,
        from: { id: oppA.tgId, first_name: oppA.name },
        message: { chat: { id: oppA.tgId }, message_id: 10 },
      }),
      callbackQueryHandler({
        id: 'cb2',
        data: `dispute:${m.id}:5:1`,
        from: { id: oppB.tgId, first_name: oppB.name },
        message: { chat: { id: oppB.tgId }, message_id: 11 },
      }),
    ]);

    const finalMatchRow = sqlite.prepare('SELECT status, score1, score2 FROM matches WHERE id = ?').get(m.id);
    expect(['FINISHED', 'PLAYING']).toContain(finalMatchRow.status);
  });

  it('DOOMSDAY SCALE: handles 350 tournaments (>300 SQL chunking), 3500 players, 7000 matches, and 200 concurrent polls smoothly', async () => {
    const heroTgId = 9001;
    const insertUser = sqlite.prepare('INSERT OR IGNORE INTO users (tg_id, first_name) VALUES (?, ?)');
    insertUser.run(heroTgId, 'СуперАдмин');
    for (let k = 1; k <= 12; k++) {
      insertUser.run(9100 + k, `Игрок${k}`);
    }

    const insertTourney = sqlite.prepare(
      `INSERT INTO tournaments (name, creator_tg_id, status, current_round, tables_count, dyp_mode, target_score, finished_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const insertPlayer = sqlite.prepare(
      `INSERT INTO tournament_players (tournament_id, tg_id, name, initials, is_active, is_guest, sort_order)
       VALUES (?, ?, ?, ?, 1, ?, ?)`
    );
    const insertMatch = sqlite.prepare(
      `INSERT INTO matches (tournament_id, stage, round_number, table_number, team1_player1_id, team1_player2_id, team2_player1_id, team2_player2_id, status, score1, score2)
       VALUES (?, 'QUALIFICATION', ?, ?, ?, ?, ?, ?, 'FINISHED', 5, 3)`
    );

    const tIds = [];
    sqlite.exec('BEGIN');
    const modes = ['monster', 'classic', 'swiss', 'round_robin', 'whist'];
    const nowSec = Math.floor(Date.now() / 1000);
    for (let t = 0; t < 350; t++) {
      const isLast = t === 349;
      const res = insertTourney.run(
        `Турнир #${t + 1}`,
        heroTgId,
        isLast ? 'QUALIFICATION' : 'FINISHED',
        4,
        2,
        modes[t % modes.length],
        5,
        isLast ? null : nowSec - t * 3600
      );
      const tid = Number(res.lastInsertRowid);
      tIds.push(tid);

      const pIds = [];
      for (let p = 0; p < 10; p++) {
        const tg = p === 0 ? heroTgId : 9101 + p;
        const pRes = insertPlayer.run(tid, tg, `Игрок_${p}`, `И${p}`, 0, p + 1);
        pIds.push(Number(pRes.lastInsertRowid));
      }
      for (let r = 1; r <= 4; r++) {
        for (let g = 0; g < 5; g++) {
          const i = (g * 2 + r) % 10;
          insertMatch.run(
            tid,
            r,
            (g % 2) + 1,
            pIds[i % 10],
            pIds[(i + 1) % 10],
            pIds[(i + 2) % 10],
            pIds[(i + 3) % 10]
          );
        }
      }
    }
    sqlite.exec('COMMIT');

    const activeTid = tIds[tIds.length - 1];

    // 1. 200 concurrent light polls (typical live evening peak for active clubs)
    const tPollStart = performance.now();
    const pollTimings = [];
    const lightResults = await Promise.all(
      Array.from({ length: 200 }, async (_, idx) => {
        const s = performance.now();
        const res = await getState(
          { tournamentId: tIds[idx % tIds.length], light: true },
          { initData: { user: { id: 9102 + (idx % 9), first_name: 'Игрок' } } }
        );
        pollTimings.push(performance.now() - s);
        return res;
      })
    );
    const lightTotalMs = performance.now() - tPollStart;
    pollTimings.sort((a, b) => a - b);
    const lightP95Ms = pollTimings[Math.floor(pollTimings.length * 0.95)] || 0;
    expect(lightResults).toHaveLength(200);
    expect(lightResults.every((r) => Boolean(r.activeTournament))).toBe(true);

    // 2. Full getState across 350 tournaments (7000 matches, 3500 players -> >300 ID SQLite chunking!)
    const tFullStart = performance.now();
    const fullState = await getState(
      { tournamentId: activeTid },
      { initData: { user: { id: heroTgId, first_name: 'СуперАдмин' } } }
    );
    const fullMs = performance.now() - tFullStart;

    expect(fullState.tournaments).toHaveLength(350);
    expect(fullState.tournamentHistory).toHaveLength(350);
    expect(fullState.playerProfile.tournamentsPlayed).toBe(350);
    expect(fullState.playerProfile.totalMatches).toBeGreaterThan(1000);

    console.info(
      `[DOOMSDAY SCALE] 350 tournaments / 3500 players / 7000 matches | ` +
        `200 light polls total=${lightTotalMs.toFixed(1)}ms (p95=${lightP95Ms.toFixed(1)}ms) | ` +
        `full getState(350)=${fullMs.toFixed(1)}ms`
    );
    expect(lightTotalMs).toBeLessThan(5000);
    expect(fullMs).toBeLessThan(5000);
  });

  it('DOOMSDAY CONCURRENCY: 32 parallel tournaments x 12 players x 3 rounds with score/confirm/double-click storms stay 100% consistent', async () => {
    const startMs = performance.now();
    const T_COUNT = 32;
    const contexts = [];
    for (let t = 0; t < T_COUNT; t++) {
      const adminId = 20000 + t * 20;
      const snap = await createTournament(
        { name: `Шторм #${t + 1}`, autoRounds: true, tables: 3, targetScore: 5, playoffSize: 4 },
        { initData: { user: { id: adminId, first_name: `Орг${t}` } } }
      );
      const guestNames = Array.from({ length: 11 }, (_, i) => `Уч_${t}_${i + 1}`);
      await addGuestPlayer(
        { tournamentId: snap.tournament.id, names: guestNames },
        { initData: { user: { id: adminId, first_name: `Орг${t}` } } }
      );
      // Intentional double-click burst on startRound for every tournament simultaneously
      const rBurst = await Promise.allSettled([
        startRound({ tournamentId: snap.tournament.id }, { initData: { user: { id: adminId, first_name: `Орг${t}` } } }),
        startRound({ tournamentId: snap.tournament.id }, { initData: { user: { id: adminId, first_name: `Орг${t}` } } }),
      ]);
      expect(rBurst.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
      expect(rBurst.filter((r) => r.status === 'rejected')).toHaveLength(1);
      contexts.push({ tid: snap.tournament.id, adminId });
    }

    // Play 3 full qualification rounds across all 32 tournaments in parallel bursts
    for (let round = 1; round <= 3; round++) {
      await Promise.all(
        contexts.map(async ({ tid, adminId }) => {
          const openMatches = sqlite
            .prepare("SELECT id FROM matches WHERE tournament_id = ? AND stage = 'QUALIFICATION' AND round_number = ? AND status != 'FINISHED'")
            .all(tid, round);
          expect(openMatches.length).toBeGreaterThan(0);

          // Force parallel score save bursts on every match in the round simultaneously
          await Promise.all(
            openMatches.map((m, idx) =>
              submitScore(
                { matchId: m.id, score1: 5, score2: idx % 4, forceAdmin: true },
                { initData: { user: { id: adminId, first_name: `Орг` } } }
              )
            )
          );
        })
      );
    }

    // Transition all 32 tournaments to playoff concurrently (scheduling pendingPlayoff then finishing active round -> auto-playoff -> finals)
    await Promise.all(
      contexts.map(async ({ tid, adminId }) => {
        await startPlayoff(
          { tournamentId: tid, playoffSize: 4, thirdPlaceMatch: false },
          { initData: { user: { id: adminId, first_name: 'Орг' } } }
        );
        // If autoRounds created round 4, finish its open matches to trigger pendingPlayoff -> PLAYOFF
        const qualOpen = sqlite
          .prepare("SELECT id FROM matches WHERE tournament_id = ? AND stage = 'QUALIFICATION' AND status != 'FINISHED'")
          .all(tid);
        if (qualOpen.length > 0) {
          await Promise.all(
            qualOpen.map((m) =>
              submitScore(
                { matchId: m.id, score1: 5, score2: 1, forceAdmin: true },
                { initData: { user: { id: adminId, first_name: 'Орг' } } }
              )
            )
          );
        }
        // Play semifinals + final
        for (let step = 0; step < 3; step++) {
          const poOpen = sqlite
            .prepare("SELECT id FROM matches WHERE tournament_id = ? AND stage = 'PLAYOFF' AND status != 'FINISHED'")
            .all(tid);
          if (poOpen.length === 0) break;
          await Promise.all(
            poOpen.map((m) =>
              submitScore(
                { matchId: m.id, score1: 5, score2: 2, forceAdmin: true },
                { initData: { user: { id: adminId, first_name: 'Орг' } } }
              )
            )
          );
        }
        await finishTournament(
          { tournamentId: tid },
          { initData: { user: { id: adminId, first_name: 'Орг' } } }
        );
      })
    );

    const elapsedMs = performance.now() - startMs;
    const finishedCount = sqlite.prepare("SELECT COUNT(*) as c FROM tournaments WHERE status = 'FINISHED' AND name LIKE 'Шторм #%'").get().c;
    const totalMatchesPlayed = sqlite.prepare("SELECT COUNT(*) as c FROM matches WHERE status = 'FINISHED'").get().c;
    const dupRounds = sqlite
      .prepare("SELECT tournament_id, stage, round_number, COUNT(*) as cnt FROM matches GROUP BY tournament_id, stage, round_number HAVING cnt > 3")
      .all();

    expect(finishedCount).toBe(T_COUNT);
    expect(totalMatchesPlayed).toBeGreaterThanOrEqual(T_COUNT * (9 + 3));
    expect(dupRounds).toHaveLength(0);

    console.info(
      `[DOOMSDAY CONCURRENCY] 32 parallel tournaments x 12 players finished through playoff in ${elapsedMs.toFixed(1)}ms ` +
        `(${totalMatchesPlayed} matches total, 0 duplicate rounds)`
    );
    expect(elapsedMs).toBeLessThan(8000);
  });

  it('excludes absent players from playoff seeding and shifts top-8 cutline down to #9/#10', async () => {
    const adminCtx = { initData: { user: { id: 8100, first_name: 'Орг' } } };
    const snap = await createTournament(
      {
        name: 'Отсутствующие плей-офф',
        tablesCount: 2,
        playoffSize: 8,
        dypMode: 'monster',
        teamFormat: 'pairs',
        autoRounds: false,
      },
      adminCtx
    );
    const tid = snap.tournament.id;

    for (let i = 1; i <= 10; i++) {
      await addGuestPlayer({ tournamentId: tid, name: `Участник ${i}` }, adminCtx);
    }

    let beforePoState = null;
    for (let round = 1; round <= 2; round++) {
      await startRound({ tournamentId: tid }, adminCtx);
      const openMatches = sqlite
        .prepare("SELECT id FROM matches WHERE tournament_id = ? AND stage = 'QUALIFICATION' AND round_number = ? AND status != 'FINISHED'")
        .all(tid, round);
      for (let idx = 0; idx < openMatches.length; idx++) {
        beforePoState = await submitScore(
          { matchId: openMatches[idx].id, score1: 7, score2: idx % 3, forceAdmin: true },
          adminCtx
        );
      }
    }

    expect(beforePoState.leaderboard).toHaveLength(11); // Орг + 10 гостей
    const rank5 = beforePoState.leaderboard[4];
    const rank7 = beforePoState.leaderboard[6];
    const rank9 = beforePoState.leaderboard[8];
    const rank10 = beforePoState.leaderboard[9];

    // Mark rank #5 and #7 absent
    await togglePlayerActive({ tournamentId: tid, playerId: rank5.playerId }, adminCtx);
    await togglePlayerActive({ tournamentId: tid, playerId: rank7.playerId }, adminCtx);

    // Deleting a guest who has played shows updated Russian hint referencing "отсутствующего"
    await expect(
      managePlayer({ tournamentId: tid, playerId: rank5.playerId, action: 'delete_player' }, adminCtx)
    ).rejects.toThrow(/отметьте как отсутствующего/i);

    const poState = await startPlayoff(
      { tournamentId: tid, playoffSize: 8, thirdPlaceMatch: false },
      adminCtx
    );
    expect(poState.tournament.status).toBe('PLAYOFF');
    const seededPlayerIds = poState.playoffMatches.flatMap((m) => [
      ...m.team1Players.map((p) => p.id),
      ...m.team2Players.map((p) => p.id),
    ]);
    expect(seededPlayerIds).toHaveLength(8);
    expect(seededPlayerIds).not.toContain(rank5.playerId);
    expect(seededPlayerIds).not.toContain(rank7.playerId);
    expect(seededPlayerIds).toContain(rank9.playerId);
    expect(seededPlayerIds).toContain(rank10.playerId);
  });

  it('rejects startPlayoff when fewer than minimum active participants remain', async () => {
    const adminCtx = { initData: { user: { id: 8101, first_name: 'Орг2' } } };
    const snap = await createTournament(
      { name: 'Мало активных', tablesCount: 1, playoffSize: 4, teamFormat: 'pairs' },
      adminCtx
    );
    const tid = snap.tournament.id;
    // Creator is auto-joined as player #1; adding 3 guests gives 4 players total.
    const added = [];
    for (let i = 1; i <= 3; i++) {
      const s = await addGuestPlayer({ tournamentId: tid, name: `Игрок ${i}` }, adminCtx);
      added.push(s.players[s.players.length - 1]);
    }
    await togglePlayerActive({ tournamentId: tid, playerId: added[0].id }, adminCtx);

    await expect(
      startPlayoff({ tournamentId: tid, playoffSize: 4, thirdPlaceMatch: false }, adminCtx)
    ).rejects.toThrow(/минимум 4 присутствующих/);
  });

  it('deduplicates snapshot avatars, returns unchanged:true on matching snapshotVersion, and updates version on match finish', async () => {
    const adminCtx = { initData: { user: { id: 9201, first_name: 'Егор' } } };
    const snap = await createTournament(
      { name: 'Poll Opt', dypMode: 'monster', targetScore: 5, autoRounds: false },
      adminCtx
    );
    const tid = snap.tournament.id;
    sqlite.prepare("UPDATE users SET photo_url = 'data:image/jpeg;base64,AAAABBBB' WHERE tg_id = 9201").run();
    await addGuestPlayer({ tournamentId: tid, names: ['А', 'Б', 'В'] }, adminCtx);
    await startRound({ tournamentId: tid }, adminCtx);

    const firstPoll = await getState({ tournamentId: tid, light: true }, adminCtx);
    expect(firstPoll.light).toBe(true);
    expect(firstPoll.unchanged).toBeUndefined();
    const s = firstPoll.activeTournament;
    expect(s.snapshotVersion).toBeTruthy();
    // Base64 avatar keeps single canonical copy in players[] while omitted from leaderboard/teamPlayers
    expect(s.players.find((p) => p.tgId === 9201)?.avatarUrl).toBe('data:image/jpeg;base64,AAAABBBB');
    expect(s.leaderboard[0].avatarUrl).toBeUndefined();
    expect(s.currentRoundMatches[0].team1Players[0].avatarUrl).toBeUndefined();

    // Matching snapshotVersion skips building full snapshot
    const unchangedPoll = await getState(
      { tournamentId: tid, light: true, snapshotVersion: s.snapshotVersion },
      adminCtx
    );
    expect(unchangedPoll.light).toBe(true);
    expect(unchangedPoll.unchanged).toBe(true);
    expect(unchangedPoll.snapshotVersion).toBe(s.snapshotVersion);
    expect(unchangedPoll.activeTournament).toBeUndefined();

    // Submitting a score bumps snapshotVersion so next light poll delivers fresh state
    await submitScore(
      { matchId: s.currentRoundMatches[0].id, score1: 5, score2: 1, forceAdmin: true },
      adminCtx
    );
    const changedPoll = await getState(
      { tournamentId: tid, light: true, snapshotVersion: s.snapshotVersion },
      adminCtx
    );
    expect(changedPoll.unchanged).toBeUndefined();
    expect(changedPoll.activeTournament.snapshotVersion).not.toBe(s.snapshotVersion);
    expect(changedPoll.activeTournament.currentRoundMatches[0].status).toBe('FINISHED');
  });

  it('prevents concurrent regenerateFirst races via CAS and prunes expired client_errors rows', async () => {
    const adminCtx = { initData: { user: { id: 9301, first_name: 'РегенОрг' } } };
    const snap = await createTournament(
      { name: 'CAS Regen', tablesCount: 1, dypMode: 'monster' },
      adminCtx
    );
    const tid = snap.tournament.id;
    await addGuestPlayer({ tournamentId: tid, names: ['П1', 'П2', 'П3', 'П4'] }, adminCtx);
    await startRound({ tournamentId: tid }, adminCtx);

    const regenResults = await Promise.allSettled([
      startRound({ tournamentId: tid, regenerateFirst: true }, adminCtx),
      startRound({ tournamentId: tid, regenerateFirst: true }, adminCtx),
    ]);
    expect(regenResults.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(regenResults.filter((r) => r.status === 'rejected')).toHaveLength(1);

    const r1Matches = sqlite
      .prepare("SELECT id FROM matches WHERE tournament_id = ? AND stage = 'QUALIFICATION' AND round_number = 1")
      .all(tid);
    expect(r1Matches).toHaveLength(1);
    const totalByes = sqlite
      .prepare('SELECT SUM(byes_count) AS s FROM tournament_players WHERE tournament_id = ?')
      .get(tid);
    expect(totalByes.s).toBe(1);

    // Retention test: older than 30 days pruned, fresh retained
    const oldSec = Math.floor(Date.now() / 1000) - 40 * 24 * 60 * 60;
    sqlite
      .prepare("INSERT INTO client_errors (tg_id, fingerprint, message, created_at) VALUES (9301, 'old_fp', 'old err', ?)")
      .run(oldSec);
    await reportClientError({ message: 'fresh error trigger' }, adminCtx);
    const remainingOld = sqlite
      .prepare("SELECT id FROM client_errors WHERE fingerprint = 'old_fp'")
      .all();
    const remainingFresh = sqlite
      .prepare("SELECT id FROM client_errors WHERE message = 'fresh error trigger'")
      .all();
    expect(remainingOld).toHaveLength(0);
    expect(remainingFresh).toHaveLength(1);
  });

  it('enforces remindConfirm access control + rate limit and syncs tournamentAdmins on updateTournament', async () => {
    const orgCtx = { initData: { user: { id: 9401, first_name: 'Орг' } } };
    const p2Ctx = { initData: { user: { id: 9402, first_name: 'Игрок2' } } };
    const strangerCtx = { initData: { user: { id: 9999, first_name: 'Чужой' } } };

    const snap = await createTournament({ name: 'Auth & Sync', tables: 1, targetScore: 5 }, orgCtx);
    const tid = snap.tournament.id;
    await joinTournament({ tournamentId: tid }, p2Ctx);
    await addGuestPlayer({ tournamentId: tid, names: ['Г1', 'Г2'] }, orgCtx);

    // Назначение со-админа через updateTournament синхронизирует tournament_admins
    await updateTournament({ tournamentId: tid, coAdminTgIds: [9402] }, orgCtx);
    const p2State = await getState({}, p2Ctx);
    expect(p2State.tournaments.some((t) => t.id === tid)).toBe(true);

    const r1 = await startRound({ tournamentId: tid }, orgCtx);
    const match = r1.currentRoundMatches[0];
    // Переводим матч в WAITING_CONFIRM от имени орга (если оба в разных командах, уходим в подтверждение)
    sqlite
      .prepare("UPDATE matches SET status = 'WAITING_CONFIRM', score1 = 5, score2 = 2, submitted_by_team = 1 WHERE id = ?")
      .run(match.id);

    // Чужой пользователь не может спамить remindConfirm
    await expect(remindConfirm({ matchId: match.id }, strangerCtx)).rejects.toThrow(/участник матча или организатор/);

    // Организатор может напомнить один раз, но повтор раньше 30с ограничен
    const okRem = await remindConfirm({ matchId: match.id }, orgCtx);
    expect(okRem.ok).toBe(true);
    await expect(remindConfirm({ matchId: match.id }, orgCtx)).rejects.toThrow(/подождите 30 секунд/);
  });

  it('handles forceAdmin edits safely, preserves regenerateFirst on error, and rolls back FINISHED qualification + LOS lives', async () => {
    const orgCtx = { initData: { user: { id: 9501, first_name: 'ЛОС_Орг' } } };
    const snap = await createTournament(
      { name: 'LOS State Audit', tables: 1, dypMode: 'last_one_standing', losLives: 3, targetScore: 5, autoRounds: false },
      orgCtx
    );
    const tid = snap.tournament.id;
    const afterAdd = await addGuestPlayer({ tournamentId: tid, names: ['А', 'Б', 'В'] }, orgCtx);
    const r1 = await startRound({ tournamentId: tid }, orgCtx);
    const m1 = r1.currentRoundMatches[0];

    // При попытке regenerateFirst с <2 активными игроками старый раунд НЕ должен удалиться
    for (const p of afterAdd.players.slice(0, 3)) {
      await togglePlayerActive({ tournamentId: tid, playerId: p.id }, orgCtx);
    }
    await expect(startRound({ tournamentId: tid, regenerateFirst: true }, orgCtx)).rejects.toThrow(/недостаточно активных игроков/);
    const stillMatches = sqlite.prepare('SELECT id FROM matches WHERE tournament_id = ?').all(tid);
    expect(stillMatches).toHaveLength(1);

    // Возвращаем игроков, завершаем матч и проверяем пересчёт жизней при forceAdmin смене победителя
    for (const p of afterAdd.players.slice(0, 3)) {
      await togglePlayerActive({ tournamentId: tid, playerId: p.id }, orgCtx);
    }
    const afterFinish = await submitScore({ matchId: m1.id, score1: 5, score2: 2, forceAdmin: true }, orgCtx);
    const t2Ids = [m1.team2Players[0].id, m1.team2Players[1].id];
    const t1Ids = [m1.team1Players[0].id, m1.team1Players[1].id];
    expect(afterFinish.players.find((p) => p.id === t2Ids[0])?.livesLeft).toBe(2);
    expect(afterFinish.players.find((p) => p.id === t1Ids[0])?.livesLeft).toBe(3);

    const afterFlip = await submitScore({ matchId: m1.id, score1: 2, score2: 5, forceAdmin: true }, orgCtx);
    expect(afterFlip.players.find((p) => p.id === t2Ids[0])?.livesLeft).toBe(3);
    expect(afterFlip.players.find((p) => p.id === t1Ids[0])?.livesLeft).toBe(2);

    // Завершаем квалификацию (без плей-офф) и проверяем deleteLastRound -> откат к REGISTRATION и возврат жизней
    await finishTournament({ tournamentId: tid }, orgCtx);
    const afterDel = await deleteLastRound({ tournamentId: tid }, orgCtx);
    expect(afterDel.tournament.status).toBe('REGISTRATION');
    expect(afterDel.tournament.currentRound).toBe(0);
    expect(afterDel.players.find((p) => p.id === t1Ids[0])?.livesLeft).toBe(3);

    // Отменённый матч запрещено править через forceAdmin
    const r1Again = await startRound({ tournamentId: tid }, orgCtx);
    const m2 = r1Again.currentRoundMatches[0];
    await adminManageMatch({ matchId: m2.id, action: 'toggle_cancel' }, orgCtx);
    await expect(
      submitScore({ matchId: m2.id, score1: 5, score2: 1, forceAdmin: true }, orgCtx)
    ).rejects.toThrow(/Отменённый матч/);
  });

  it('covers manageClubPlayer, publishLive, updateTournament format lock, leaveTournament guards, adminManageMatch, and autoFinishExpiredTournaments', async () => {
    const orgCtx = { initData: { user: { id: 9601, first_name: 'КлубОрг' } } };
    const p2Ctx = { initData: { user: { id: 9602, first_name: 'Петя' } } };

    // 1. manageClubPlayer: add, list, delete
    const afterAddClub = await manageClubPlayer(
      { action: 'add', name: 'Клубный Игрок', tgId: 7777, dypRole: 'A' },
      orgCtx
    );
    expect(afterAddClub.clubPlayers).toHaveLength(1);
    expect(afterAddClub.clubPlayers[0].tgId).toBe(7777);
    const listedClub = await manageClubPlayer({ action: 'list' }, orgCtx);
    expect(listedClub.clubPlayers).toHaveLength(1);
    const afterDelClub = await manageClubPlayer(
      { action: 'delete', id: listedClub.clubPlayers[0].id },
      orgCtx
    );
    expect(afterDelClub.clubPlayers).toHaveLength(0);

    // 2. publishLive enable + disable
    const snap = await createTournament(
      { name: 'P2 Coverage', tables: 2, dypMode: 'monster', targetScore: 5, autoRounds: false },
      orgCtx
    );
    const tid = snap.tournament.id;
    fetchMock.mockResolvedValue({ ok: true, status: 200, text: async () => '' });
    const liveOn = await publishLive({ tournamentId: tid, enabled: true }, orgCtx);
    expect(liveOn.tournament.publicPath).toMatch(/^kp_\d+_[0-9a-f]{32}$/);

    const liveOff = await publishLive({ tournamentId: tid, enabled: false }, orgCtx);
    expect(liveOff.tournament.publicPath).toBeNull();

    // 3. leaveTournament во время активного матча отменяет матч и отвязывает игрока, а updateTournament блокирует смену формата после старта
    await joinTournament({ tournamentId: tid }, p2Ctx);
    await addGuestPlayer({ tournamentId: tid, names: ['Г1', 'Г2'] }, orgCtx);
    const r1 = await startRound({ tournamentId: tid }, orgCtx);
    const m1 = r1.currentRoundMatches[0];

    const leaveRes = await leaveTournament({ tournamentId: tid }, p2Ctx);
    expect(leaveRes).toEqual({ ok: true, softPaused: true, cancelledActiveMatch: true });
    expect(sqlite.prepare('SELECT status FROM matches WHERE id = ?').get(m1.id).status).toBe(
      'CANCELLED'
    );
    // Восстанавливаем матч для проверки adminManageMatch ниже
    await adminManageMatch({ matchId: m1.id, action: 'toggle_cancel' }, orgCtx);
    await expect(
      updateTournament({ tournamentId: tid, dypMode: 'swiss' }, orgCtx)
    ).rejects.toThrow(/только до старта первого раунда/);

    // 4. adminManageMatch: set_table и reset + проверка autoFinishExpiredTournaments на открытых матчах
    const moved = await adminManageMatch({ matchId: m1.id, action: 'set_table', tableNumber: 2 }, orgCtx);
    expect(moved.currentRoundMatches[0].tableNumber).toBe(2);
    await submitScore({ matchId: m1.id, score1: 5, score2: 2, forceAdmin: true }, orgCtx);
    const resetRes = await adminManageMatch({ matchId: m1.id, action: 'reset' }, orgCtx);
    expect(resetRes.currentRoundMatches[0].status).toBe('PLAYING');
    expect(resetRes.currentRoundMatches[0].score1).toBe(0);

    // За 25 часов неактивности авто-завершение закрывает висячий матч в CANCELLED
    const staleRow = sqlite.prepare('SELECT * FROM tournaments WHERE id = ?').get(tid);
    const staleMatches = sqlite.prepare('SELECT * FROM matches WHERE tournament_id = ?').all(tid);
    const tObj = {
      id: staleRow.id,
      status: staleRow.status,
      startedAt: new Date(Date.now() - 25 * 3600_000),
      createdAt: new Date(Date.now() - 25 * 3600_000),
    };
    const mObjs = staleMatches.map((m) => ({
      id: m.id,
      tournamentId: m.tournament_id,
      status: m.status,
      createdAt: new Date(Date.now() - 25 * 3600_000),
      finishedAt: null,
    }));
    const autoFinished = await autoFinishExpiredTournaments([tObj], new Map([[tid, mObjs]]));
    expect(autoFinished).toEqual([tid]);
    const matchAfterAuto = sqlite.prepare('SELECT status FROM matches WHERE id = ?').get(m1.id);
    expect(matchAfterAuto.status).toBe('CANCELLED');
  });

  it('createTournament enables live broadcast immediately when liveEnabled is true and tolerates live store failure', async () => {
    const orgCtx = { initData: { user: { id: 9701, first_name: 'ЛайвОрг' } } };

    fetchMock.mockResolvedValue({ ok: true, status: 200, text: async () => '' });

    const snapWithLive = await createTournament(
      { name: 'Создан с Live', tables: 2, liveEnabled: true },
      orgCtx
    );
    expect(snapWithLive.tournament.publicPath).toMatch(/^kp_\d+_[0-9a-f]{32}$/);

    // При сбое хранилища Live турнир всё равно создаётся, без publicPath
    fetchMock.mockReset();
    fetchMock.mockResolvedValue({ ok: false, status: 502, text: async () => '' });

    const snapLiveFailed = await createTournament(
      { name: 'Создан без Live при сбое', tables: 2, liveEnabled: true },
      orgCtx
    );
    expect(snapLiveFailed.tournament.id).toBeGreaterThan(snapWithLive.tournament.id);
    expect(snapLiveFailed.tournament.publicPath).toBeNull();
  });

  it('joinTournament auto-saves joining player with tgId into clubPlayers and preserves tgId in future tournaments', async () => {
    const orgCtx = { initData: { user: { id: 9801, first_name: 'ОргКлуба' } } };
    const snap1 = await createTournament({ name: 'Клубный турнир 1', tables: 2 }, orgCtx);

    // 1. Организатор вручную добавил «Макс» (без tgId) с сохранением в базу
    await addGuestPlayer(
      { tournamentId: snap1.tournament.id, names: ['Макс'], saveToClub: true },
      orgCtx
    );
    const manualClubRow = sqlite
      .prepare('SELECT * FROM club_players WHERE owner_tg_id = ? AND name = ?')
      .get(9801, 'Макс');
    expect(manualClubRow).toBeTruthy();
    expect(manualClubRow.tg_id).toBeNull();

    // 2. Игрок с именем «Макс» заходит по ссылке -> существующая запись в базе привязывает его tgId без дубликата
    await joinTournament(
      { tournamentId: snap1.tournament.id },
      { initData: { user: { id: 9802, first_name: 'Макс' } } }
    );
    const maxClubRows = sqlite
      .prepare('SELECT * FROM club_players WHERE owner_tg_id = ? AND name = ?')
      .all(9801, 'Макс');
    expect(maxClubRows).toHaveLength(1);
    expect(maxClubRows[0].tg_id).toBe(9802);

    // 3. Новый игрок «Алиса» заходит по ссылке -> автоматически сохраняется в базу организатора с tgId
    await joinTournament(
      { tournamentId: snap1.tournament.id },
      { initData: { user: { id: 9803, first_name: 'Алиса', last_name: 'К' } } }
    );
    // Повторный вызов joinTournament не создаёт дубль в базе
    await joinTournament(
      { tournamentId: snap1.tournament.id },
      { initData: { user: { id: 9803, first_name: 'Алиса', last_name: 'К' } } }
    );
    const aliceClubRows = sqlite
      .prepare('SELECT * FROM club_players WHERE owner_tg_id = ? AND tg_id = ?')
      .all(9801, 9803);
    expect(aliceClubRows).toHaveLength(1);
    expect(aliceClubRows[0].name).toBe('Алиса К');

    // 4. В следующем турнире организатор выбирает Алису и Макса из базы -> они добавляются с tgId (для уведомлений)
    const snap2 = await createTournament({ name: 'Клубный турнир 2', tables: 2 }, orgCtx);
    const snap2After = await addGuestPlayer(
      {
        tournamentId: snap2.tournament.id,
        clubPlayerIds: [maxClubRows[0].id, aliceClubRows[0].id],
      },
      orgCtx
    );
    const aliceInT2 = snap2After.players.find((p) => p.tgId === 9803);
    const maxInT2 = snap2After.players.find((p) => p.tgId === 9802);
    expect(aliceInT2).toBeTruthy();
    expect(aliceInT2.isGuest).toBe(false);
    expect(maxInT2).toBeTruthy();
    expect(maxInT2.isGuest).toBe(false);
  });

  it('blocks IDOR access to foreign tournaments in both light and full getState', async () => {
    const orgCtx = { initData: { user: { id: 9901, first_name: 'Орг' } } };
    const strangerCtx = { initData: { user: { id: 9999, first_name: 'Чужой' } } };

    const snap = await createTournament({ name: 'Приватный турнир', tables: 1 }, orgCtx);
    const tid = snap.tournament.id;

    const lightForeign = await getState({ tournamentId: tid, light: true }, strangerCtx);
    expect(lightForeign.activeTournament).toBeNull();

    const fullForeign = await getState({ tournamentId: tid }, strangerCtx);
    expect(fullForeign.activeTournament).toBeNull();
    expect(fullForeign.tournaments).toHaveLength(0);

    const lightOwner = await getState({ tournamentId: tid, light: true }, orgCtx);
    expect(lightOwner.activeTournament?.tournament?.id).toBe(tid);
  });

  it('updateProfile saves rank and position and syncs only active tournaments and clubPlayers', async () => {
    const orgCtx = { initData: { user: { id: 9951, first_name: 'Орг' } } };
    const playerCtx = { initData: { user: { id: 9952, first_name: 'Игрок' } } };

    const tActive = await createTournament(
      { name: 'Активный ранг', tables: 1, useRank: true, usePosition: true },
      orgCtx
    );
    const tFinished = await createTournament(
      { name: 'Завершённый', tables: 1, useRank: true },
      orgCtx
    );
    await joinTournament({ tournamentId: tActive.tournament.id }, playerCtx);
    await joinTournament({ tournamentId: tFinished.tournament.id }, playerCtx);
    sqlite.prepare("UPDATE tournaments SET status = 'FINISHED' WHERE id = ?").run(tFinished.tournament.id);

    const res = await updateProfile(
      { playerRank: 'semipro', playerPosition: 'forward', tournamentId: tActive.tournament.id },
      playerCtx
    );
    expect(res.user.playerRank).toBe('semipro');
    expect(res.user.playerPosition).toBe('forward');
    const inActive = res.activeTournament?.players.find((p) => p.tgId === 9952);
    expect(inActive?.playerRank).toBe('semipro');
    expect(inActive?.playerPosition).toBe('forward');

    const clubRow = sqlite
      .prepare('SELECT player_rank, player_position FROM club_players WHERE owner_tg_id = ? AND tg_id = ?')
      .get(9951, 9952);
    expect(clubRow.player_rank).toBe('semipro');
    expect(clubRow.player_position).toBe('forward');

    const finishedRow = sqlite
      .prepare('SELECT player_rank, player_position FROM tournament_players WHERE tournament_id = ? AND tg_id = ?')
      .get(tFinished.tournament.id, 9952);
    expect(finishedRow.player_rank).toBeNull();
    expect(finishedRow.player_position).toBeNull();
  });

  it('allows joining via link during QUALIFICATION and includes the latecomer in the next round', async () => {
    const orgCtx = { initData: { user: { id: 9961, first_name: 'Орг' } } };
    const snap = await createTournament(
      { name: 'Поздний вход DYP', tables: 1, dypMode: 'monster_dyp', qualRounds: 3 },
      orgCtx
    );
    const tid = snap.tournament.id;
    for (let i = 1; i <= 4; i += 1) {
      await joinTournament(
        { tournamentId: tid },
        { initData: { user: { id: 9970 + i, first_name: `Игрок${i}` } } }
      );
    }

    const r1 = await startRound({ tournamentId: tid }, orgCtx);
    expect(r1.tournament.status).toBe('QUALIFICATION');
    expect(r1.tournament.currentRound).toBe(1);

    const lateCtx = { initData: { user: { id: 9980, first_name: 'Опоздавший' } } };
    const afterJoin = await joinTournament({ tournamentId: tid }, lateCtx);
    expect(afterJoin.players.some((p) => p.tgId === 9980 && p.isActive)).toBe(true);

    const r1Match = r1.currentRoundMatches[0];
    const r2 = await submitScore(
      { matchId: r1Match.id, score1: 7, score2: 2, forceAdmin: true },
      orgCtx
    );
    expect(r2.tournament.currentRound).toBe(2);
    expect(r2.players.some((p) => p.tgId === 9980 && p.isActive)).toBe(true);
  });

  it('rollingTables starts a new match on a freed table immediately without waiting for other tables', async () => {
    const orgCtx = { initData: { user: { id: 9991, first_name: 'ОргПоток' } } };
    const snap = await createTournament(
      { name: 'Поточный DYP', tables: 2, dypMode: 'monster', rollingTables: true, autoRounds: true },
      orgCtx
    );
    expect(snap.tournament.rollingTables).toBe(true);
    expect(snap.tournament.tableConfig?.[0]?.key).toBe('fairPpm');
    const ppmCol = snap.tournament.tableConfig?.find((c) => c.key === 'ppm');
    expect(ppmCol).toMatchObject({ sort: false, visible: false });
    expect(snap.tournament.tableConfig?.filter((c) => c.sort).map((c) => c.key)).toEqual([
      'fairPpm',
      'diff',
      'avgBuchholz',
    ]);

    const tid = snap.tournament.id;
    for (let i = 1; i <= 11; i += 1) {
      await joinTournament(
        { tournamentId: tid },
        { initData: { user: { id: 10000 + i, first_name: `Участник${i}` } } }
      );
    }

    const r1 = await startRound({ tournamentId: tid }, orgCtx);
    expect(r1.currentRoundMatches).toHaveLength(2);
    const table1Match = r1.currentRoundMatches.find((m) => m.tableNumber === 1);
    const table2Match = r1.currentRoundMatches.find((m) => m.tableNumber === 2);
    expect(table1Match).toBeTruthy();
    expect(table2Match).toBeTruthy();

    // Finish only Table 1 while Table 2 is still PLAYING
    const afterTable1 = await submitScore(
      { matchId: table1Match.id, score1: 7, score2: 4, forceAdmin: true },
      orgCtx
    );

    // Table 1 should have a brand new PLAYING match immediately alongside Table 2's original match
    expect(afterTable1.currentRoundMatches).toHaveLength(2);
    const newTable1Match = afterTable1.currentRoundMatches.find((m) => m.tableNumber === 1);
    const stillTable2Match = afterTable1.currentRoundMatches.find((m) => m.tableNumber === 2);
    expect(newTable1Match?.id).not.toBe(table1Match.id);
    expect(newTable1Match?.status).toBe('PLAYING');
    expect(stillTable2Match?.id).toBe(table2Match.id);
    expect(stillTable2Match?.status).toBe('PLAYING');

    // No player should be double-booked across Table 1 and Table 2
    const t1Ids = [
      ...(newTable1Match?.team1Players || []).map((p) => p.id),
      ...(newTable1Match?.team2Players || []).map((p) => p.id),
    ];
    const t2Ids = [
      ...(stillTable2Match?.team1Players || []).map((p) => p.id),
      ...(stillTable2Match?.team2Players || []).map((p) => p.id),
    ];
    expect(new Set([...t1Ids, ...t2Ids]).size).toBe(8);
  });

  it('updateProfile with applyToTournament: false updates profile and clubPlayers but keeps current tournament unchanged', async () => {
    const orgCtx = { initData: { user: { id: 9961, first_name: 'Орг' } } };
    const playerCtx = { initData: { user: { id: 9962, first_name: 'Игрок' } } };

    await updateProfile({ playerRank: 'novice', playerPosition: 'defender' }, playerCtx);

    const t = await createTournament(
      { name: 'Текущий турнир', tables: 1, useRank: true, usePosition: true },
      orgCtx
    );
    await joinTournament({ tournamentId: t.tournament.id }, playerCtx);

    const res = await updateProfile(
      {
        playerRank: 'pro',
        playerPosition: 'forward',
        tournamentId: t.tournament.id,
        applyToTournament: false,
      },
      playerCtx
    );

    expect(res.user.playerRank).toBe('pro');
    expect(res.user.playerPosition).toBe('forward');
    const inCurrent = res.activeTournament?.players.find((p) => p.tgId === 9962);
    expect(inCurrent?.playerRank).toBe('novice');
    expect(inCurrent?.playerPosition).toBe('defender');

    const clubRow = sqlite
      .prepare('SELECT player_rank, player_position FROM club_players WHERE owner_tg_id = ? AND tg_id = ?')
      .get(9961, 9962);
    expect(clubRow.player_rank).toBe('pro');
    expect(clubRow.player_position).toBe('forward');
  });

  it('manageTournamentPreset saves private and public presets and filters visibility per user in getState', async () => {
    const userACtx = { initData: { user: { id: 9971, first_name: 'Алиса' } } };
    const userBCtx = { initData: { user: { id: 9972, first_name: 'Борис' } } };

    const resPrivate = await manageTournamentPreset(
      {
        action: 'save',
        name: 'Личный DYP',
        isPublic: false,
        settings: { dypMode: 'swiss', tablesCount: 3, targetScore: 5 },
      },
      userACtx
    );
    expect(resPrivate.presets).toHaveLength(1);
    expect(resPrivate.presets[0]).toMatchObject({
      name: 'Личный DYP',
      isPublic: false,
      isMine: true,
    });

    const resPublic = await manageTournamentPreset(
      {
        action: 'save',
        name: 'Общий клубный',
        isPublic: true,
        settings: { dypMode: 'monster', tablesCount: 4, targetScore: 7 },
      },
      userACtx
    );
    expect(resPublic.presets).toHaveLength(2);

    const stateA = await getState({}, userACtx);
    expect(stateA.tournamentPresets).toHaveLength(2);
    expect(stateA.tournamentPresets.map((p) => p.name)).toEqual(['Общий клубный', 'Личный DYP']);

    const stateB = await getState({}, userBCtx);
    expect(stateB.tournamentPresets).toHaveLength(1);
    expect(stateB.tournamentPresets[0]).toMatchObject({
      name: 'Общий клубный',
      isPublic: true,
      isMine: false,
    });
  });

  it('isolates clubPlayers roster per venue and enforces daily quota on searchVenues', async () => {
    const { default: createVenue } = await import('../tgcloud/endpoints/createVenue.js');
    const { default: searchVenues } = await import('../tgcloud/endpoints/searchVenues.js');
    const { default: createTournament } = await import('../tgcloud/endpoints/createTournament.js');
    const { default: joinTournament } = await import('../tgcloud/endpoints/joinTournament.js');
    const { default: manageClubPlayer } = await import('../tgcloud/endpoints/manageClubPlayer.js');
    const { default: getState } = await import('../tgcloud/endpoints/getState.js');

    const orgMskCtx = { initData: { user: { id: 9101, first_name: 'Олег', username: 'oleg' } } };
    const orgSpbCtx = { initData: { user: { id: 9102, first_name: 'Игорь', username: 'igor' } } };
    const playerMskCtx = { initData: { user: { id: 9103, first_name: 'Антон', username: 'anton_msk' } } };
    const playerSpbCtx = { initData: { user: { id: 9104, first_name: 'Денис', username: 'denis_spb' } } };

    const vMsk = await createVenue(
      { city: 'Москва', name: 'Бар Дружба', address: 'Покровка, 14' },
      orgMskCtx
    );
    const vMskDup = await createVenue(
      { city: 'Москва', name: 'бар дружба', address: 'Покровка, 14' },
      orgSpbCtx
    );
    expect(vMskDup.alreadyExists).toBe(true);
    expect(vMskDup.venue.id).toBe(vMsk.venue.id);

    const vSpb = await createVenue(
      { city: 'Санкт-Петербург', name: 'Клуб Кикер', address: 'Невский, 10' },
      orgSpbCtx
    );

    const tMsk = await createTournament(
      { name: 'Москва Вечер', venueId: vMsk.venue.id, tables: 2, dypMode: 'monster' },
      orgMskCtx
    );
    const tSpb = await createTournament(
      { name: 'Питер Вечер', venueId: vSpb.venue.id, tables: 2, dypMode: 'monster' },
      orgSpbCtx
    );

    await joinTournament({ tournamentId: tMsk.tournament.id }, playerMskCtx);
    await joinTournament({ tournamentId: tSpb.tournament.id }, playerSpbCtx);

    const stateMsk = await getState({ tournamentId: tMsk.tournament.id }, orgMskCtx);
    const stateSpb = await getState({ tournamentId: tSpb.tournament.id }, orgSpbCtx);

    expect(stateMsk.clubPlayers.map((p) => p.name)).toEqual(['Антон']);
    expect(stateSpb.clubPlayers.map((p) => p.name)).toEqual(['Денис']);

    // manageClubPlayer with venueId adds to that venue only
    const afterAddMsk = await manageClubPlayer(
      { action: 'add', venueId: vMsk.venue.id, name: 'Гость Мск' },
      orgMskCtx
    );
    expect(afterAddMsk.clubPlayers.map((p) => p.name)).toContain('Гость Мск');

    const stateSpbAfter = await getState({ tournamentId: tSpb.tournament.id }, orgSpbCtx);
    expect(stateSpbAfter.clubPlayers.map((p) => p.name)).not.toContain('Гость Мск');

    // Сортировка мест по популярности (числу турниров): создаём ещё 1 турнир в vSpb -> он становится первым
    await createTournament(
      { name: 'Питер Вечер 2', venueId: vSpb.venue.id, tables: 2, dypMode: 'monster' },
      orgSpbCtx
    );
    const statePopular = await getState({}, orgMskCtx);
    expect(statePopular.venues[0]).toMatchObject({
      id: vSpb.venue.id,
      tournamentsCount: 2,
    });
    expect(statePopular.venues[1]).toMatchObject({
      id: vMsk.venue.id,
      tournamentsCount: 1,
    });
    expect(statePopular.venues.some((v) => v.name === 'Бар "Летучая мышь"')).toBe(true);
    expect(statePopular.venues.some((v) => v.name === "HARAT'S PUB (Сухаревская)")).toBe(true);
    expect(statePopular.venues.some((v) => v.name === 'Гастробар «Дружба»')).toBe(true);
    expect(statePopular.venues.some((v) => v.name === 'Brick')).toBe(true);

    // searchVenues returns NO_KEY fallback when placeholder key is present and respects short queries
    const shortRes = await searchVenues({ city: 'Москва', query: 'Ба' }, orgMskCtx);
    expect(shortRes.results).toEqual([]);

    const shortAddrRes = await searchVenues(
      { city: 'Москва', query: 'Пок', mode: 'address' },
      orgMskCtx
    );
    expect(shortAddrRes.results).toEqual([]);

    const noKeyRes = await searchVenues({ city: 'Москва', query: 'Дружба' }, orgMskCtx);
    expect(noKeyRes.unavailable).toBe(true);
    expect(noKeyRes.results).toEqual([]);

    // Все 4 филиала HARAT'S PUB в Москве сохраняются (разные адреса и ветки в скобках)
    const haratsMoscow = statePopular.venues.filter(
      (v) => v.city === 'Москва' && v.name.includes("HARAT'S PUB")
    );
    expect(haratsMoscow).toHaveLength(4);

    // Запрет добавления дубля на уже занятый адрес в том же городе
    await expect(
      createVenue(
        { city: 'Москва', name: 'Другое заведение', address: 'Покровка, д. 14' },
        orgMskCtx
      )
    ).rejects.toThrow(/По этому адресу уже добавлено место/);

    await expect(
      createVenue(
        { city: 'Санкт-Петербург', name: 'Дружба', address: 'Звёздная ул., 2' },
        orgSpbCtx
      )
    ).rejects.toThrow(/По этому адресу уже добавлено место/);

    // Запрет добавления места с частичным названием без отдельного адреса
    await expect(
      createVenue({ city: 'Санкт-Петербург', name: 'Дружба' }, orgSpbCtx)
    ).rejects.toThrow(/Похожее место уже есть в этом городе/);
  });

  it('managePlayer withdraw_player pauses player, optionally cancels active match (advancing autoRounds), and substitute supports existing participant', async () => {
    const adminCtx = { initData: { user: { id: 9701, first_name: 'Орг', username: 'org_boss' } } };
    const p2Ctx = { initData: { user: { id: 9702, first_name: 'Иван', username: 'ivan_kicker' } } };
    const p3Ctx = { initData: { user: { id: 9703, first_name: 'Пётр', username: 'petr_kicker' } } };
    const p4Ctx = { initData: { user: { id: 9704, first_name: 'Анна', username: 'anna_kicker' } } };

    const created = await createTournament(
      { name: 'Выписка тест', dypMode: 'monster', targetScore: 5, autoRounds: true },
      adminCtx
    );
    const tid = created.tournament.id;

    await joinTournament({ tournamentId: tid, name: 'Иван' }, p2Ctx);
    await joinTournament({ tournamentId: tid, name: 'Пётр' }, p3Ctx);
    await joinTournament({ tournamentId: tid, name: 'Анна' }, p4Ctx);
    await addGuestPlayer({ tournamentId: tid, names: ['Гость 1', 'Гость 2'] }, adminCtx);

    const beforeStart = await getState({ tournamentId: tid }, adminCtx);
    const ivanBefore = beforeStart.activeTournament.players.find((p) => p.tgId === 9702);
    expect(ivanBefore?.tgUsername).toBe('ivan_kicker');

    const started = await startRound({ tournamentId: tid }, adminCtx);
    expect(started.tournament.currentRound).toBe(1);
    const match = started.currentRoundMatches[0];
    const matchPlayerIds = [
      ...match.team1Players.map((p) => p.id),
      ...match.team2Players.map((p) => p.id),
    ];
    const matchedWithTgId = started.players.find(
      (p) => p.tgId && p.tgId !== 9701 && matchPlayerIds.includes(p.id)
    );
    expect(matchedWithTgId).toBeTruthy();

    // 1. Выписка БЕЗ отмены активного матча: ставит на паузу, но матч остаётся PLAYING
    const afterKeepMatch = await managePlayer(
      {
        tournamentId: tid,
        playerId: matchedWithTgId.id,
        action: 'withdraw_player',
        cancelActiveMatch: false,
      },
      adminCtx
    );
    const pausedPlayer = afterKeepMatch.players.find((p) => p.id === matchedWithTgId.id);
    expect(pausedPlayer.isActive).toBe(false);
    expect(pausedPlayer.tgId).toBe(matchedWithTgId.tgId); // можно вернуть
    expect(afterKeepMatch.currentRoundMatches[0].status).toBe('PLAYING');

    // 2. Выписка С отменой активного матча: отменяет матч и при autoRounds создаёт раунд 2 без выписанного игрока
    const otherMatched = started.players.find(
      (p) => p.id !== matchedWithTgId.id && matchPlayerIds.includes(p.id)
    );
    const afterCancelMatch = await managePlayer(
      {
        tournamentId: tid,
        playerId: otherMatched.id,
        action: 'withdraw_player',
        cancelActiveMatch: true,
      },
      adminCtx
    );
    expect(afterCancelMatch.players.find((p) => p.id === otherMatched.id).isActive).toBe(false);
    const cancelledRow = sqlite.prepare('SELECT status FROM matches WHERE id = ?').get(match.id);
    expect(cancelledRow.status).toBe('CANCELLED');

    // 3. Замена в открытом матче существующим участником турнира (replacementPlayerId)
    const benchPlayer = afterCancelMatch.players.find((p) => !p.isActive);
    const activeMatch = afterCancelMatch.currentRoundMatches.find((m) => m.status === 'PLAYING');
    expect(activeMatch).toBeTruthy();
    const targetInMatch = activeMatch.team1Players[0];
    const afterSub = await managePlayer(
      {
        tournamentId: tid,
        playerId: targetInMatch.id,
        action: 'substitute',
        replacementName: benchPlayer.name,
        replacementTgId: benchPlayer.tgId,
        replacementPlayerId: benchPlayer.id,
      },
      adminCtx
    );
    const subMatch = afterSub.currentRoundMatches.find((m) => m.id === activeMatch.id);
    expect(subMatch.team1Players.some((p) => p.id === benchPlayer.id)).toBe(true);
    expect(afterSub.players.find((p) => p.id === benchPlayer.id).isActive).toBe(true);
  });

  it('syncs finished tournaments with kp_* publicPath to kp_tournaments_archive_v1 with city and venue', async () => {
    const adminCtx = { initData: { user: { id: 1, first_name: 'Орг' } } };
    const venueRes = sqlite
      .prepare(
        "INSERT INTO venues (city, name, address, creator_tg_id) VALUES ('Санкт-Петербург', 'Гастробар «Дружба»', 'м. Сенная', 1)"
      )
      .run();
    const venueId = Number(venueRes.lastInsertRowid);

    const created = await createTournament(
      { name: 'Дружба DYP #12', tables: 2, dypMode: 'monster', targetScore: 5, autoRounds: false, venueId },
      adminCtx
    );
    const tid = created.tournament.id;
    await addGuestPlayer({ tournamentId: tid, names: ['Лена', 'Дима', 'Саша'] }, adminCtx);

    fetchMock.mockResolvedValue({ ok: true, status: 200, text: async () => '' });
    const livePath = await publishPublicLivePage(tid, { createIfMissing: true });
    expect(livePath).toMatch(/^kp_/);

    const r1 = await startRound({ tournamentId: tid }, adminCtx);
    for (const m of r1.currentRoundMatches) {
      await submitScore(
        { matchId: m.id, score1: 5, score2: 3, forceAdmin: true },
        adminCtx
      );
    }

    fetchMock.mockClear();
    await finishTournament({ tournamentId: tid }, adminCtx);

    const archiveCall = fetchMock.mock.calls.find(
      ([url]) => url === 'https://textdb.dev/api/data/kp_tournaments_archive_v1'
    );
    expect(archiveCall).toBeTruthy();
    const archivePayload = JSON.parse(archiveCall[1].body);
    expect(archivePayload.tournaments).toHaveLength(1);
    expect(archivePayload.tournaments[0]).toMatchObject({
      id: tid,
      title: 'Дружба DYP #12',
      city: 'Санкт-Петербург',
      venue: 'Гастробар «Дружба»',
      address: 'м. Сенная',
      format: 'Monster DYP',
      playersCount: 4,
      liveUrl: `https://live.xn--e1aahbhbc2bie.xn--p1ai/?live=${encodeURIComponent(livePath)}`,
    });
  });

  it('stores and updates scheduledAt, exposes it in Live/archive, keeps future invites active, and prefers today tournament in getState', async () => {
    const adminCtx = { initData: { user: { id: 1, first_name: 'Орг' } } };
    const playerCtx = { initData: { user: { id: 2, first_name: 'Игрок' } } };

    const todayIso = new Date().toISOString();
    const futureDate = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    futureDate.setSeconds(0, 0);
    const futureIso = futureDate.toISOString();

    const tToday = await createTournament(
      { name: 'Сегодняшний DYP', scheduledAt: todayIso, tables: 2, dypMode: 'monster' },
      adminCtx
    );
    const tFuture = await createTournament(
      { name: 'Будущий DYP', scheduledAt: futureIso, tables: 2, dypMode: 'monster' },
      adminCtx
    );

    expect(tFuture.tournament.scheduledAt).toBeTruthy();

    // getState без tournamentId предпочитает сегодняшний активный турнир, а не более новый запланированный на будущее
    const state = await getState({}, adminCtx);
    expect(state.activeTournament?.tournament.id).toBe(tToday.tournament.id);

    // Пригласительная ссылка будущего турнира работает и после того, как создан >24ч назад
    const twoDaysAgoSec = Math.floor((Date.now() - 48 * 60 * 60 * 1000) / 1000);
    sqlite
      .prepare('UPDATE tournaments SET created_at = ? WHERE id = ?')
      .run(twoDaysAgoSec, tFuture.tournament.id);

    const joinedFuture = await joinTournament({ tournamentId: tFuture.tournament.id }, playerCtx);
    expect(joinedFuture.tournament.status).toBe('REGISTRATION');
    expect(joinedFuture.players.some((p) => Number(p.tgId) === 2)).toBe(true);

    // Обновление даты через updateTournament + проверка в Live-пейлоаде
    const shiftedDate = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000);
    shiftedDate.setSeconds(0, 0);
    fetchMock.mockResolvedValue({ ok: true, status: 200, text: async () => '' });
    await publishPublicLivePage(tFuture.tournament.id, { createIfMissing: true });
    fetchMock.mockClear();

    const updated = await updateTournament(
      { tournamentId: tFuture.tournament.id, scheduledAt: shiftedDate.toISOString() },
      adminCtx
    );
    expect(typeof updated.tournament.scheduledAt).toBe('number');
    expect(Math.abs(updated.tournament.scheduledAt - shiftedDate.getTime())).toBeLessThan(2000);

    const liveCall = fetchMock.mock.calls.find(([url]) => String(url).includes('textdb.dev/api/data/kp_'));
    expect(liveCall).toBeTruthy();
    const livePayload = JSON.parse(liveCall[1].body);
    expect(Math.abs(livePayload.tournament.scheduledAt - shiftedDate.getTime())).toBeLessThan(2000);

    // Для завершённого турнира смена даты через updateTournament обновляет и публичный архив
    await updateTournament({ tournamentId: tFuture.tournament.id, autoRounds: false }, adminCtx);
    await addGuestPlayer({ tournamentId: tFuture.tournament.id, names: ['Гость 1', 'Гость 2'] }, adminCtx);
    const r1 = await startRound({ tournamentId: tFuture.tournament.id }, adminCtx);
    for (const m of r1.currentRoundMatches) {
      await submitScore({ matchId: m.id, score1: 7, score2: 3, forceAdmin: true }, adminCtx);
    }
    await finishTournament({ tournamentId: tFuture.tournament.id }, adminCtx);
    fetchMock.mockClear();

    const retroDate = new Date('2026-12-02T17:00:00.000Z');
    await updateTournament(
      { tournamentId: tFuture.tournament.id, scheduledAt: retroDate.toISOString() },
      adminCtx
    );
    const archiveCall = fetchMock.mock.calls.find(
      ([url]) => url === 'https://textdb.dev/api/data/kp_tournaments_archive_v1'
    );
    expect(archiveCall).toBeTruthy();
    const archivePayload = JSON.parse(archiveCall[1].body);
    const archivedItem = archivePayload.tournaments.find((t) => t.id === tFuture.tournament.id);
    expect(archivedItem?.date).toBe('2026-12-02');
    expect(archivedItem?.status).toBe('FINISHED');
    expect(typeof archivedItem?.scheduledAt).toBe('number');
  });

  it('показывает в приглашении бота московское время (UTC+3), совпадающее с Mini App', async () => {
    const adminCtx = { initData: { user: { id: 1, first_name: 'Орг' } } };
    // 9 дек 2026, 20:00 по Москве = 17:00 UTC
    const created = await createTournament(
      { name: 'Дружба MSK', scheduledAt: '2026-12-09T17:00:00.000Z', tables: 2, dypMode: 'monster' },
      adminCtx
    );
    sendMessageSpy.mockClear();
    await messageHandler(
      {
        chat: { id: 5, type: 'private' },
        from: { id: 5, first_name: 'Гость' },
        text: `/start ${created.tournament.id}`,
      },
      {}
    );
    const sent = sendMessageSpy.mock.calls.map(([arg]) => arg?.text || '').join('\n');
    expect(sent).toContain('09.12.2026, 20:00');
  });

  it('учитывает часовой пояс города площадки (Владивосток UTC+10) в снэпшоте, боте и архиве', async () => {
    const adminCtx = { initData: { user: { id: 1, first_name: 'Орг' } } };
    const venueRes = sqlite
      .prepare(
        "INSERT INTO venues (city, name, address, creator_tg_id) VALUES ('Владивосток', 'Клуб Океан', 'ул. Набережная, 1', 1)"
      )
      .run();
    const venueId = Number(venueRes.lastInsertRowid);
    fetchMock.mockResolvedValue({ ok: true, status: 200, text: async () => '' });
    fetchMock.mockClear();
    // 10 дек 2026, 10:00 UTC = 10 дек 2026, 20:00 по Владивостоку (UTC+10)
    const created = await createTournament(
      {
        name: 'Владивосток Open',
        venueId,
        scheduledAt: '2026-12-10T10:00:00.000Z',
        tables: 2,
        dypMode: 'monster',
        liveEnabled: true,
      },
      adminCtx
    );
    expect(created.tournament.tzOffsetMin).toBe(600);

    sendMessageSpy.mockClear();
    await messageHandler(
      {
        chat: { id: 6, type: 'private' },
        from: { id: 6, first_name: 'Гость' },
        text: `/start ${created.tournament.id}`,
      },
      {}
    );
    const sent = sendMessageSpy.mock.calls.map(([arg]) => arg?.text || '').join('\n');
    expect(sent).toContain('10.12.2026, 20:00');

    const archiveCall = fetchMock.mock.calls
      .filter(([url]) => url === 'https://textdb.dev/api/data/kp_tournaments_archive_v1')
      .at(-1);
    expect(archiveCall).toBeTruthy();
    const archivePayload = JSON.parse(archiveCall[1].body);
    const item = archivePayload.tournaments.find((t) => t.id === created.tournament.id);
    expect(item?.tzOffsetMin).toBe(600);
    expect(item?.date).toBe('2026-12-10');
  });
});
