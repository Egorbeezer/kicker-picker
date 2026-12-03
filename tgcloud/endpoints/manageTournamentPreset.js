import { db, EndpointError } from 'sdk';
import { eq, or, desc } from 'sdk/db';
import { tournamentPresets } from '../schema.js';

const PRESET_SETTING_KEYS = [
  'namePrefix',
  'dypMode',
  'teamFormat',
  'tablesCount',
  'targetScore',
  'winByTwo',
  'maxScore',
  'autoRounds',
  'rollingTables',
  'roundRobinLoops',
  'losLives',
  'useBuckets',
  'useRank',
  'usePosition',
  'playoffSize',
  'thirdPlaceMatch',
  'playoffFormat',
  'playoffTargetScore',
  'playoffWinByTwo',
  'playoffMaxScore',
  'longMatchAlertMin',
  'scoreReminderMin',
];

function sanitizePresetSettings(raw) {
  if (!raw || typeof raw !== 'object') return {};
  const out = {};
  for (const key of PRESET_SETTING_KEYS) {
    if (raw[key] !== undefined) {
      if (key === 'namePrefix') {
        const cleanPrefix = String(raw[key] ?? '').trim().slice(0, 80);
        if (cleanPrefix) out.namePrefix = cleanPrefix;
      } else {
        out[key] = raw[key];
      }
    }
  }
  return out;
}

function formatPresetRow(row, callerTgId) {
  return {
    id: row.id,
    ownerTgId: row.ownerTgId,
    isMine: Number(row.ownerTgId) === Number(callerTgId),
    name: row.name,
    isPublic: Boolean(row.isPublic),
    settings: row.settings || {},
  };
}

export default async function (input, ctx) {
  const tgUser = ctx.initData?.user;
  if (!tgUser?.id) throw new EndpointError('Необходима авторизация', { code: 'UNAUTHORIZED' });

  const action = String(input?.action || 'list');

  if (action === 'save') {
    const name = String(input?.name || '').trim().slice(0, 60);
    if (!name) throw new EndpointError('Введите название пресета', { code: 'INVALID_NAME' });

    const isPublic = Boolean(input?.isPublic);
    const settings = sanitizePresetSettings(input?.settings);

    await db.insert(tournamentPresets).values({
      ownerTgId: tgUser.id,
      name,
      isPublic,
      settings,
    });
  } else if (action === 'delete') {
    const id = Number(input?.id);
    const existing = await db
      .select()
      .from(tournamentPresets)
      .where(eq(tournamentPresets.id, id))
      .get();
    if (!existing || Number(existing.ownerTgId) !== Number(tgUser.id)) {
      throw new EndpointError('Пресет не найден', { code: 'NOT_FOUND' });
    }
    await db.delete(tournamentPresets).where(eq(tournamentPresets.id, id));
  }

  const rows = await db
    .select()
    .from(tournamentPresets)
    .where(or(eq(tournamentPresets.ownerTgId, tgUser.id), eq(tournamentPresets.isPublic, true)))
    .orderBy(desc(tournamentPresets.id))
    .all();

  return {
    presets: rows.map((row) => formatPresetRow(row, tgUser.id)),
  };
}
