import { db, EndpointError } from 'sdk';
import { eq } from 'sdk/db';
import { tournamentPlayers, users } from '../schema.js';
import { makeInitials } from '../lib/helpers.js';

export default async function (input, ctx) {
  if (ctx?.initData) {
    throw new EndpointError('CLI only', { code: 'FORBIDDEN' });
  }

  const tpId = Number(input?.tpId);
  const tgId = Number(input?.tgId);
  if (!Number.isInteger(tpId) || tpId <= 0) {
    throw new EndpointError('Invalid tpId', { code: 'INVALID_INPUT' });
  }
  if (!Number.isInteger(tgId) || tgId <= 0) {
    throw new EndpointError('Invalid tgId', { code: 'INVALID_INPUT' });
  }

  const tp = await db
    .select()
    .from(tournamentPlayers)
    .where(eq(tournamentPlayers.id, tpId))
    .get();
  if (!tp) {
    throw new EndpointError('Tournament player not found', { code: 'NOT_FOUND' });
  }

  const user = await db.select().from(users).where(eq(users.tgId, tgId)).get();
  if (!user) {
    throw new EndpointError('User with tgId not found in users', { code: 'USER_NOT_FOUND' });
  }

  const sameTournamentPlayers = await db
    .select()
    .from(tournamentPlayers)
    .where(eq(tournamentPlayers.tournamentId, tp.tournamentId))
    .all();
  const duplicate = sameTournamentPlayers.find(
    (p) => p.id !== tpId && p.tgId != null && Number(p.tgId) === tgId
  );
  if (duplicate) {
    throw new EndpointError(
      `Another player (${duplicate.id}) in tournament ${tp.tournamentId} already has tgId ${tgId}`,
      { code: 'DUPLICATE_PLAYER' }
    );
  }

  const nextName =
    input?.name !== undefined && String(input.name).trim()
      ? String(input.name).trim().slice(0, 60)
      : tp.name;

  await db
    .update(tournamentPlayers)
    .set({
      tgId,
      isGuest: false,
      name: nextName,
      initials: makeInitials(nextName),
    })
    .where(eq(tournamentPlayers.id, tpId));

  const updated = await db
    .select()
    .from(tournamentPlayers)
    .where(eq(tournamentPlayers.id, tpId))
    .get();

  return {
    before: {
      id: tp.id,
      tournamentId: tp.tournamentId,
      name: tp.name,
      tgId: tp.tgId ?? null,
      isGuest: Boolean(tp.isGuest),
    },
    after: {
      id: updated.id,
      tournamentId: updated.tournamentId,
      name: updated.name,
      tgId: updated.tgId ?? null,
      isGuest: Boolean(updated.isGuest),
    },
    linkedUser: {
      id: user.id,
      tgId: user.tgId,
      username: user.username ?? null,
      firstName: user.firstName,
      lastName: user.lastName ?? null,
    },
  };
}
