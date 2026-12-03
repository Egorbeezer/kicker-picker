import { db, EndpointError } from 'sdk';
import { asc } from 'sdk/db';
import { venues } from '../schema.js';
import {
  isSameVenueAddress,
  isSimilarVenueName,
  normalizeCityName,
  normalizeVenueName,
} from '../lib/venueUtils.js';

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

function sanitizeTableBrandCounts(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const out = {};
  let entriesCount = 0;
  for (const [rawBrand, rawCount] of Object.entries(raw)) {
    const brand = String(rawBrand || '').trim().slice(0, 40);
    const count = Number(rawCount);
    if (!brand || !Number.isInteger(count) || count < 1 || count > 20) continue;
    out[brand] = count;
    entriesCount += 1;
    if (entriesCount >= 15) break;
  }
  return entriesCount > 0 ? out : null;
}

export default async function (input, ctx) {
  const tgUser = ctx.initData?.user;
  if (!tgUser?.id) throw new EndpointError('Необходима авторизация', { code: 'UNAUTHORIZED' });

  const city = String(input?.city || '').trim().slice(0, 60);
  const name = String(input?.name || '').trim().slice(0, 80);
  const address = String(input?.address || '').trim().slice(0, 160) || null;
  const yandexUri = String(input?.yandexUri || '').trim().slice(0, 240) || null;
  const tableBrandCounts = sanitizeTableBrandCounts(input?.tableBrandCounts);
  const brandCountSum = tableBrandCounts
    ? Object.values(tableBrandCounts).reduce((sum, n) => sum + n, 0)
    : null;
  const rawTablesCount =
    brandCountSum !== null
      ? Math.min(20, brandCountSum)
      : input?.tablesCount !== undefined && input?.tablesCount !== null
        ? Number(input.tablesCount)
        : null;
  const tablesCount =
    rawTablesCount !== null && Number.isInteger(rawTablesCount) && rawTablesCount >= 1 && rawTablesCount <= 20
      ? rawTablesCount
      : null;
  const tableBrands = tableBrandCounts
    ? Object.keys(tableBrandCounts)
    : sanitizeTableBrands(input?.tableBrands);

  if (!city) {
    throw new EndpointError('Укажите город', { code: 'INVALID_CITY' });
  }
  if (!name) {
    throw new EndpointError('Укажите название места', { code: 'INVALID_NAME' });
  }

  const allExisting = await db.select().from(venues).all();
  const normCity = normalizeCityName(city);
  const existingInCity = allExisting.filter(
    (v) => normalizeCityName(v.city) === normCity
  );

  const normalizedName = normalizeVenueName(name);
  const exactDuplicate = existingInCity.find(
    (v) => normalizeVenueName(v.name) === normalizedName
  );

  if (!exactDuplicate) {
    if (address) {
      const addressDuplicate = existingInCity.find((v) =>
        isSameVenueAddress(v.address, address)
      );
      if (addressDuplicate) {
        throw new EndpointError(
          `По этому адресу уже добавлено место «${addressDuplicate.name}»`,
          { code: 'DUPLICATE_VENUE_ADDRESS' }
        );
      }
    }

    const similarDuplicate = existingInCity.find((v) =>
      isSimilarVenueName(v.name, name, v.address || '', address || '')
    );
    if (similarDuplicate) {
      throw new EndpointError(
        `Похожее место уже есть в этом городе: «${similarDuplicate.name}»`,
        { code: 'DUPLICATE_VENUE_NAME' }
      );
    }
  }

  let venue = exactDuplicate || null;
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
        tableBrandCounts,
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
      tableBrandCounts: venues.tableBrandCounts,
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
          tableBrandCounts:
            venue.tableBrandCounts && typeof venue.tableBrandCounts === 'object'
              ? venue.tableBrandCounts
              : null,
        }
      : null,
    venues: allVenues,
    alreadyExists: Boolean(exactDuplicate),
  };
}
