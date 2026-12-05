import { db } from 'sdk';
import { eq, asc, desc, inArray, or, and, isNull, isNotNull } from 'sdk/db';
import { tournaments, tournamentPlayers, tournamentAdmins, matches, clubPlayers, tournamentPresets, venues } from '../schema.js';
import { computeLeaderboard } from '../lib/dyp.js';
import {
  upsertUser,
  computeSnapshotVersion,
  getTournamentSnapshot,
  sanitizeTournament,
  buildGlobalPlayerProfile,
  checkAndSendLongMatchReminders,
  autoFinishExpiredTournaments,
  isTournamentAdmin,
} from '../lib/helpers.js';
import { loadVenueOffsets } from '../lib/venueTimezone.js';
import { ensureArchiveSeeded, syncFinishedTournamentsArchive, syncPublicLiveIfEnabled } from '../lib/publicLive.js';
import { ensureDefaultVenues } from '../lib/seedVenues.js';

const SQLITE_IN_CHUNK = 300;

/** Загружает строки по большому списку ID порциями, чтобы не упереться в лимит переменных SQLite. */
async function selectAllByIds(table, column, ids, extraOrder) {
  if (!ids.length) return [];
  if (ids.length <= SQLITE_IN_CHUNK) {
    const q = db.select().from(table).where(inArray(column, ids));
    return extraOrder ? await q.orderBy(extraOrder).all() : await q.all();
  }
  const chunks = [];
  for (let i = 0; i < ids.length; i += SQLITE_IN_CHUNK) {
    chunks.push(ids.slice(i, i + SQLITE_IN_CHUNK));
  }
  const results = await Promise.all(
    chunks.map((chunk) => {
      const q = db.select().from(table).where(inArray(column, chunk));
      return extraOrder ? q.orderBy(extraOrder).all() : q.all();
    })
  );
  return results.flat();
}

export default async function (input, ctx) {
  const tgUser = ctx.initData?.user;
  if (!tgUser?.id) {
    return {
      tournaments: [],
      tournamentHistory: [],
      activeTournament: null,
      clubPlayers: [],
      tournamentPresets: [],
      playerProfile: null,
    };
  }

  let targetTournamentId = input?.tournamentId ? Number(input.tournamentId) : null;
  const isLightPoll = Boolean(input?.light) && Boolean(targetTournamentId);
  const clientSnapshotVersion =
    typeof input?.snapshotVersion === 'string' && input.snapshotVersion.length > 0
      ? input.snapshotVersion
      : null;

  const hydratedUser =
    isLightPoll && clientSnapshotVersion ? tgUser : (await upsertUser(tgUser)) || tgUser;

  if (isLightPoll) {
    const tObj = await db
      .select()
      .from(tournaments)
      .where(eq(tournaments.id, targetTournamentId))
      .get();

    let tPlayers = [];
    let tMatches = [];
    let expired = [];

    if (tObj) {
      [tPlayers, tMatches] = await Promise.all([
        db
          .select()
          .from(tournamentPlayers)
          .where(eq(tournamentPlayers.tournamentId, targetTournamentId))
          .all(),
        db
          .select()
          .from(matches)
          .where(eq(matches.tournamentId, targetTournamentId))
          .all(),
      ]);

      const hasAccess =
        isTournamentAdmin(tObj, tgUser.id) ||
        tPlayers.some((p) => Number(p.tgId) === Number(tgUser.id));

      if (!hasAccess) {
        return {
          user: hydratedUser,
          activeTournament: null,
          light: true,
        };
      }

      if (tObj.status === 'QUALIFICATION' || tObj.status === 'PLAYOFF') {
        try {
          expired = await autoFinishExpiredTournaments(
            [tObj],
            new Map([[targetTournamentId, tMatches]])
          );
          if (expired.length > 0) {
            await syncPublicLiveIfEnabled(targetTournamentId).catch(() => {});
            if (tObj.publicPath) {
              await syncFinishedTournamentsArchive();
            }
          } else {
            await checkAndSendLongMatchReminders({
              tournament: tObj,
              players: tPlayers,
              allMatches: tMatches,
            });
          }
        } catch (err) {
          console.warn('checkAndSendLongMatchReminders error:', err?.message);
        }
      }
    }

    const currentVersion = tObj
      ? computeSnapshotVersion(tObj, tPlayers, tMatches, tgUser.id)
      : null;

    if (clientSnapshotVersion && currentVersion && clientSnapshotVersion === currentVersion && expired.length === 0) {
      return {
        user: hydratedUser,
        light: true,
        unchanged: true,
        snapshotVersion: currentVersion,
      };
    }

    const activeTournament = tObj
      ? await getTournamentSnapshot(targetTournamentId, tgUser.id, { compactAvatars: true })
      : null;

    return {
      user: hydratedUser,
      activeTournament,
      light: true,
      snapshotVersion: activeTournament?.snapshotVersion || currentVersion || undefined,
    };
  }

  // Find tournaments where user is creator, co-admin (indexed), or participant
  const [myParticipations, myAdminLinks, created] = await Promise.all([
    db
      .select({ tournamentId: tournamentPlayers.tournamentId })
      .from(tournamentPlayers)
      .where(eq(tournamentPlayers.tgId, tgUser.id))
      .all(),
    db
      .select({ tournamentId: tournamentAdmins.tournamentId })
      .from(tournamentAdmins)
      .where(eq(tournamentAdmins.tgId, tgUser.id))
      .all(),
    db
      .select()
      .from(tournaments)
      .where(eq(tournaments.creatorTgId, tgUser.id))
      .orderBy(desc(tournaments.id))
      .all(),
  ]);

  const linkedIds = [
    ...new Set([
      ...myParticipations.map((p) => p.tournamentId),
      ...myAdminLinks.map((a) => a.tournamentId),
    ]),
  ];
  const joined = await selectAllByIds(tournaments, tournaments.id, linkedIds, desc(tournaments.id));

  const mergedMap = new Map();
  for (const t of [...created, ...joined]) {
    mergedMap.set(t.id, t);
  }
  const myTournaments = Array.from(mergedMap.values()).sort((a, b) => b.id - a.id);

  const myIds = myTournaments.map((t) => t.id);
  const [allPlayers, allMatches] = await Promise.all([
    selectAllByIds(tournamentPlayers, tournamentPlayers.tournamentId, myIds),
    selectAllByIds(matches, matches.tournamentId, myIds),
  ]);

  const playersByTournament = new Map();
  for (const p of allPlayers) {
    if (!playersByTournament.has(p.tournamentId)) playersByTournament.set(p.tournamentId, []);
    playersByTournament.get(p.tournamentId).push(p);
  }

  const matchesByTournament = new Map();
  for (const m of allMatches) {
    if (!matchesByTournament.has(m.tournamentId)) matchesByTournament.set(m.tournamentId, []);
    matchesByTournament.get(m.tournamentId).push(m);
  }

  const autoFinishedIds = await autoFinishExpiredTournaments(myTournaments, matchesByTournament);
  if (autoFinishedIds.length > 0) {
    await Promise.all(
      autoFinishedIds.map((id) => syncPublicLiveIfEnabled(id).catch(() => {}))
    );
  }

  const offsetsByVenue = await loadVenueOffsets(myTournaments.map((t) => t.venueId));
  const offsetOf = (t) => offsetsByVenue.get(Number(t.venueId));
  const leaderboardsByTournament = new Map();
  const tournamentHistory = myTournaments.map((t) => {
    const clean = sanitizeTournament(t, offsetOf(t));
    const tPlayers = playersByTournament.get(t.id) || [];
    const tMatches = matchesByTournament.get(t.id) || [];
    const lb = computeLeaderboard({
      players: tPlayers,
      matches: tMatches,
      tableConfig: t.tableConfig,
    });
    leaderboardsByTournament.set(t.id, lb);
    const myPlayer = tPlayers.find((p) => p.tgId === tgUser.id) || null;
    let myStats = null;
    if (myPlayer) {
      const row = lb.find((r) => r.playerId === myPlayer.id);
      if (row) {
        myStats = {
          playerId: myPlayer.id,
          rank: row.rank,
          games: row.games,
          wins: row.wins,
          losses: row.losses,
          points: row.points,
          diff: row.diff,
          ppm: row.ppm,
        };
      }
    }
    return {
      ...clean,
      participantsCount: tPlayers.length,
      myStats,
    };
  });

  if (targetTournamentId && !mergedMap.has(targetTournamentId)) {
    targetTournamentId = null;
  }

  if (!targetTournamentId && myTournaments.length > 0) {
    // «Сегодня» считается по часовому поясу города турнира.
    const endOfTodayMs = (t) => {
      const off = (offsetOf(t) ?? 180) * 60000;
      const shifted = Date.now() + off;
      return shifted - (shifted % 86400000) + 86400000 - 1 - off;
    };
    const isFutureScheduled = (t) => {
      if (!t?.scheduledAt || t.status !== 'REGISTRATION') return false;
      const ms =
        t.scheduledAt instanceof Date
          ? t.scheduledAt.getTime()
          : typeof t.scheduledAt === 'number'
            ? t.scheduledAt < 1e12
              ? t.scheduledAt * 1000
              : t.scheduledAt
            : new Date(t.scheduledAt).getTime();
      return Number.isFinite(ms) && ms > endOfTodayMs(t);
    };
    const firstActive =
      myTournaments.find((t) => t.status !== 'FINISHED' && !isFutureScheduled(t)) ||
      myTournaments.find((t) => t.status !== 'FINISHED');
    if (firstActive) {
      targetTournamentId = firstActive.id;
    }
  }

  // Trigger long-match alert reminders (15m + 3m score reminder) on active tournament during polling
  if (targetTournamentId) {
    const tObj = mergedMap.get(targetTournamentId);
    if (tObj && (tObj.status === 'QUALIFICATION' || tObj.status === 'PLAYOFF')) {
      try {
        await checkAndSendLongMatchReminders({
          tournament: tObj,
          players: playersByTournament.get(targetTournamentId) || [],
          allMatches: matchesByTournament.get(targetTournamentId) || [],
        });
      } catch (err) {
        console.warn('checkAndSendLongMatchReminders error:', err?.message);
      }
    }
  }

  const activeTournament = targetTournamentId
    ? await getTournamentSnapshot(targetTournamentId, tgUser.id, { compactAvatars: true })
    : null;

  await ensureDefaultVenues().catch((err) => {
    console.warn('ensureDefaultVenues error:', err?.message || err);
  });

  await ensureArchiveSeeded().catch((err) => {
    console.warn('ensureArchiveSeeded error:', err?.message || err);
  });

  const activeVenueId = activeTournament?.tournament?.venueId
    ? Number(activeTournament.tournament.venueId)
    : null;

  const [savedRoster, savedPresets, allVenues, venueTournamentRows] = await Promise.all([
    activeVenueId
      ? db
          .select()
          .from(clubPlayers)
          .where(eq(clubPlayers.venueId, activeVenueId))
          .orderBy(desc(clubPlayers.id))
          .all()
      : db
          .select()
          .from(clubPlayers)
          .where(and(eq(clubPlayers.ownerTgId, tgUser.id), isNull(clubPlayers.venueId)))
          .orderBy(desc(clubPlayers.id))
          .all(),
    db
      .select()
      .from(tournamentPresets)
      .where(or(eq(tournamentPresets.ownerTgId, tgUser.id), eq(tournamentPresets.isPublic, true)))
      .orderBy(desc(tournamentPresets.id))
      .all(),
    db
      .select({
        id: venues.id,
        city: venues.city,
        name: venues.name,
        address: venues.address,
        tablesCount: venues.tablesCount,
        tableBrands: venues.tableBrands,
        tableBrandCounts: venues.tableBrandCounts,
      })
      .from(venues)
      .orderBy(asc(venues.city), asc(venues.name))
      .all(),
    db
      .select({ venueId: tournaments.venueId })
      .from(tournaments)
      .where(isNotNull(tournaments.venueId))
      .all(),
  ]);

  const venueCounts = new Map();
  for (const row of venueTournamentRows) {
    const vid = Number(row.venueId);
    if (Number.isInteger(vid) && vid > 0) {
      venueCounts.set(vid, (venueCounts.get(vid) || 0) + 1);
    }
  }
  const sortedVenues = allVenues
    .map((v) => ({
      ...v,
      tournamentsCount: venueCounts.get(v.id) || 0,
    }))
    .sort(
      (a, b) =>
        b.tournamentsCount - a.tournamentsCount ||
        String(a.city || '').localeCompare(String(b.city || ''), 'ru') ||
        String(a.name || '').localeCompare(String(b.name || ''), 'ru')
    );

  const playerProfile = buildGlobalPlayerProfile({
    callerTgId: tgUser.id,
    myTournaments,
    allPlayers,
    allMatches,
    leaderboardsByTournament,
    offsetsByVenue,
  });

  return {
    user: hydratedUser,
    tournaments: myTournaments.map((t) => sanitizeTournament(t, offsetOf(t))),
    tournamentHistory,
    activeTournament,
    clubPlayers: savedRoster,
    venues: sortedVenues,
    tournamentPresets: savedPresets.map((row) => ({
      id: row.id,
      ownerTgId: row.ownerTgId,
      isMine: Number(row.ownerTgId) === Number(tgUser.id),
      name: row.name,
      isPublic: Boolean(row.isPublic),
      settings: row.settings || {},
    })),
    playerProfile,
  };
}
