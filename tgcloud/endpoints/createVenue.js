import { db, EndpointError } from 'sdk';
import { asc, eq } from 'sdk/db';
import { venues } from '../schema.js';

function sanitizeTableBrands(raw) {
  if (!Array.isArray(raw)) return null;
  const seen = new Set();
  const list = [];
  for (const item of raw) {
    const clean = String(item || '').trim().slice(0, 40);
    const key = clean.toLowerCase();
    if (clean && !seen.has(key)) {
      seen.add(key);
      list.push(clean);
      if (list.length >= 15) break;
    }
  }
  return list.length > 0 ? list : null;
}

export default async function (input, ctx) {
  const tgUser = ctx.initData?.user;
  if (!tgUser?.id) throw new EndpointError('Необходима авторизация', { code: 'UNAUTHORIZED' });

  const city = String(input?.city || '').trim().slice(0, 60);
  const name = String(input?.name || '').trim().slice(0, 80);
  const address = String(input?.address || '').trim().slice(0, 160) || null;
  const yandexUri = String(input?.yandexUri || '').trim().slice(0, 240) || null;
  const rawTablesCount =
    input?.tablesCount !== undefined && input?.tablesCount !== null ? Number(input.tablesCount) : null;
  const tablesCount =
    rawTablesCount !== null && Number.isInteger(rawTablesCount) && rawTablesCount >= 1 && rawTablesCount <= 20
      ? rawTablesCount
      : null;
  const tableBrands = sanitizeTableBrands(input?.tableBrands);

  if (!city) {
    throw new EndpointError('Укажите город', { code: 'INVALID_CITY' });
  }
  if (!name) {
    throw new EndpointError('Укажите название места', { code: 'INVALID_NAME' });
  }

  const existingInCity = await db
    .select()
    .from(venues)
    .where(eq(venues.city, city))
    .all();

  const normalizedName = name.toLowerCase();
  const duplicate = existingInCity.find(
    (v) => String(v.name || '').trim().toLowerCase() === normalizedName
  );

  let venue = duplicate || null;
  if (!venue) {
    const [inserted] = await db
      .insert(venues)
      .values({
        city,
        name,
        address,
        yandexUri,
        tablesCount,
        tableBrands,
        creatorTgId: tgUser.id,
      })
      .returning();
    venue = inserted;
  }

  const allVenues = await db
    .select({
      id: venues.id,
      city: venues.city,
      name: venues.name,
      address: venues.address,
      tablesCount: venues.tablesCount,
      tableBrands: venues.tableBrands,
    })
    .from(venues)
    .orderBy(asc(venues.city), asc(venues.name))
    .all();

  return {
    venue: venue
      ? {
          id: venue.id,
          city: venue.city,
          name: venue.name,
          address: venue.address || null,
          tablesCount: venue.tablesCount ?? null,
          tableBrands: Array.isArray(venue.tableBrands) ? venue.tableBrands : null,
        }
      : null,
    venues: allVenues,
    alreadyExists: Boolean(duplicate),
  };
}
