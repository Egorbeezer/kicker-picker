import { DatabaseSync } from 'node:sqlite';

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
  `);
}

function toDbVal(colDef, val) {
  if (val === undefined || val === null) return null;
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
  if (node.kind === 'eq' || node.kind === 'gt' || node.kind === 'lt') {
    const op = node.kind === 'eq' ? '=' : node.kind === 'gt' ? '>' : '<';
    params.push(toDbVal(node.col, node.val));
    return `${node.col.colName} ${op} ?`;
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
        return chunk + (v && v.colName ? v.colName : String(v));
      })
      .join('');
  }
  return null;
}

export function createE2eSqliteRuntime() {
  let sqlite = new DatabaseSync(':memory:');
  initSqliteSchema(sqlite);

  const realDb = {
    select(projection = null) {
      let tblMeta = null;
      let whereNode = null;
      let orderNode = null;
      const runSelect = () => {
        const params = [];
        const whereSql = compileWhere(whereNode, params);
        const orderSql = orderNode ? ` ORDER BY ${orderNode.col.colName} ${orderNode.dir}` : '';
        const rows = sqlite
          .prepare(`SELECT * FROM ${tblMeta.tableName} WHERE ${whereSql}${orderSql}`)
          .all(...params);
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
            results.push(sqlite.prepare(sqlStr).run(...vals));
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

  class EndpointError extends Error {
    constructor(msg, opts) {
      super(msg);
      this.parameters = opts;
    }
  }

  class InputFile {
    constructor(data, name, opts) {
      this.data = data;
      this.name = name;
      this.opts = opts;
    }
  }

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

  const sdk = {
    db: realDb,
    fetch: async () => ({ ok: true, status: 200, text: async () => 'ok', json: async () => ({ ok: true }) }),
    api: {
      sendMessage: async () => ({ message_id: 1 }),
      sendPhoto: async () => ({ message_id: 2, photo: [] }),
      deleteMessage: async () => true,
      editMessageText: async () => true,
      editMessageReplyMarkup: async () => true,
      answerCallbackQuery: async () => true,
      getUserProfilePhotos: async () => ({ photos: [] }),
      getFileContent: async () => new Uint8Array(),
      savePreparedInlineMessage: async () => ({ id: 'prep_e2e_1' }),
    },
    InputFile,
    EndpointError,
  };

  const sdkDb = {
    table: (tableName, rawCols) => {
      const cols = {};
      const exported = {};
      for (const [prop, builder] of Object.entries(rawCols)) {
        const colMeta = { ...builder.__colDef, prop };
        cols[prop] = colMeta;
        exported[prop] = colMeta;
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

  return {
    sdk,
    sdkDb,
    EndpointError,
    getSqlite: () => sqlite,
    reset: () => {
      sqlite.close();
      sqlite = new DatabaseSync(':memory:');
      initSqliteSchema(sqlite);
    },
  };
}
