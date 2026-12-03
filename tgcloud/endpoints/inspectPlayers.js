import { db, EndpointError } from 'sdk';
import { users, tournamentPlayers, clubPlayers, matches, tournaments } from '../schema.js';

function matchesAny(text, patterns) {
  const s = String(text || '').toLowerCase();
  if (!s) return false;
  return patterns.some((p) => s.includes(p));
}

export default async function (input, ctx) {
  if (ctx?.initData) {
    throw new EndpointError('CLI only', { code: 'FORBIDDEN' });
  }

  const rawPatterns = Array.isArray(input?.patterns) && input.patterns.length > 0
    ? input.patterns
    : ['колбас', 'kolbas', 'колб', 'kolb'];
  const patterns = rawPatterns.map((p) => String(p).trim().toLowerCase()).filter(Boolean);

  const [allUsers, allTp, allClub, allMatches, allTournaments] = await Promise.all([
    db.select().from(users).all(),
    db.select().from(tournamentPlayers).all(),
    db.select().from(clubPlayers).all(),
    db.select().from(matches).all(),
    db.select().from(tournaments).all(),
  ]);

  const tournamentById = new Map(allTournaments.map((t) => [t.id, t]));

  const matchedUsers = allUsers.filter(
    (u) =>
      matchesAny(u.username, patterns) ||
      matchesAny(u.firstName, patterns) ||
      matchesAny(u.lastName, patterns)
  );
  const matchedTgIds = new Set(matchedUsers.map((u) => Number(u.tgId)));

  const matchedTp = allTp.filter(
    (tp) =>
      matchesAny(tp.name, patterns) ||
      (tp.tgId != null && matchedTgIds.has(Number(tp.tgId)))
  );
  for (const tp of matchedTp) {
    if (tp.tgId != null) matchedTgIds.add(Number(tp.tgId));
  }

  // Also include any users whose tgId was found on a matched tournamentPlayer
  const extraUsers = allUsers.filter(
    (u) => matchedTgIds.has(Number(u.tgId)) && !matchedUsers.some((m) => m.id === u.id)
  );
  const finalUsers = [...matchedUsers, ...extraUsers];

  const tpDetails = matchedTp.map((tp) => {
    const tpMatches = allMatches.filter(
      (m) =>
        m.team1Player1Id === tp.id ||
        m.team1Player2Id === tp.id ||
        m.team2Player1Id === tp.id ||
        m.team2Player2Id === tp.id
    );
    const finishedMatches = tpMatches.filter((m) => m.status === 'FINISHED');
    const t = tournamentById.get(tp.tournamentId);
    return {
      tpId: tp.id,
      tournamentId: tp.tournamentId,
      tournamentName: t?.name ?? null,
      tournamentStatus: t?.status ?? null,
      name: tp.name,
      tgId: tp.tgId ?? null,
      isGuest: Boolean(tp.isGuest),
      isActive: Boolean(tp.isActive),
      dypRole: tp.dypRole ?? null,
      playerRank: tp.playerRank ?? null,
      playerPosition: tp.playerPosition ?? null,
      totalMatches: tpMatches.length,
      finishedMatches: finishedMatches.length,
    };
  });

  const matchedClub = allClub
    .filter(
      (c) =>
        matchesAny(c.name, patterns) ||
        (c.tgId != null && matchedTgIds.has(Number(c.tgId)))
    )
    .map((c) => ({
      id: c.id,
      ownerTgId: c.ownerTgId,
      name: c.name,
      tgId: c.tgId ?? null,
      dypRole: c.dypRole ?? null,
      playerRank: c.playerRank ?? null,
      playerPosition: c.playerPosition ?? null,
    }));

  return {
    patterns,
    users: finalUsers.map((u) => ({
      id: u.id,
      tgId: u.tgId,
      username: u.username ?? null,
      firstName: u.firstName,
      lastName: u.lastName ?? null,
      playerRank: u.playerRank ?? null,
      playerPosition: u.playerPosition ?? null,
    })),
    tournamentPlayers: tpDetails,
    clubPlayers: matchedClub,
  };
}
