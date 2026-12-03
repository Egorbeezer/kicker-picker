import { db, EndpointError } from 'sdk';
import { eq } from 'sdk/db';
import { tournamentPresets } from '../schema.js';

export default async function (input, ctx) {
  if (ctx?.initData) {
    throw new EndpointError('CLI only', { code: 'FORBIDDEN' });
  }

  const targetPresetName = String(input?.presetName || 'Дружба DYP').trim();
  const nextPrefix = String(input?.namePrefix || 'Дружба DYP').trim();
  const dryRun = Boolean(input?.dryRun);

  const allPresets = await db.select().from(tournamentPresets).all();
  const matches = allPresets.filter(
    (p) => String(p.name || '').trim().toLowerCase() === targetPresetName.toLowerCase()
  );

  const results = [];
  for (const preset of matches) {
    const prevSettings =
      preset.settings && typeof preset.settings === 'object' ? { ...preset.settings } : {};
    const nextSettings = {
      ...prevSettings,
      namePrefix: nextPrefix,
    };
    delete nextSettings.name;

    if (!dryRun) {
      await db
        .update(tournamentPresets)
        .set({ settings: nextSettings })
        .where(eq(tournamentPresets.id, preset.id));
    }

    results.push({
      id: preset.id,
      ownerTgId: preset.ownerTgId,
      name: preset.name,
      isPublic: Boolean(preset.isPublic),
      prevNamePrefix: prevSettings.namePrefix ?? null,
      nextNamePrefix: nextSettings.namePrefix,
    });
  }

  return {
    dryRun,
    totalPresets: allPresets.length,
    matchedCount: results.length,
    updated: results,
    availablePresetNames: allPresets.map((p) => ({ id: p.id, name: p.name })),
  };
}
