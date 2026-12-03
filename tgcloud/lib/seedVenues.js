import { db } from 'sdk';
import { and, asc, eq, isNull } from 'sdk/db';
import { apiUsage, clubPlayers, tournamentPresets, tournaments, venues } from '../schema.js';
import {
  isSameVenueAddress,
  isSimilarVenueName,
  normalizeCityName,
} from './venueUtils.js';

const SEED_SERVICE = 'seed_venues';
const MOSCOW_SEED_KEY = 'moscow_v1';
const SPB_SEED_KEY = 'spb_v1';
const DRUZHBA_BIND_KEY = 'druzhba_spb_bind_v1';
const DEDUP_SEED_KEY = 'dedup_venues_v1';

const DEFAULT_MOSCOW_VENUES = [
  {
    city: 'Москва',
    name: 'Бар "Летучая мышь"',
    address: 'м. Красные ворота · есть бильярд',
    tablesCount: 3,
    tableBrands: ['Leonhart', 'Garlando', 'Bonzini'],
  },
  {
    city: 'Москва',
    name: 'Бар "Axiom Паб"',
    address: 'м. Бауманская',
    tablesCount: 2,
    tableBrands: ['Leonhart', 'Garlando'],
  },
  {
    city: 'Москва',
    name: 'Бар "Свои"',
    address: 'м. Арбатская',
    tablesCount: null,
    tableBrands: ['Garlando'],
  },
  {
    city: 'Москва',
    name: 'Бар "Папа Вейдер"',
    address: 'м. Китай-Город',
    tablesCount: null,
    tableBrands: ['Garlando'],
  },
  {
    city: 'Москва',
    name: 'Бар "Лампопо"',
    address: 'м. Сретенский бульвар',
    tablesCount: null,
    tableBrands: ['Garlando'],
  },
  {
    city: 'Москва',
    name: "HARAT'S PUB (Сухаревская)",
    address: 'м. Сухаревская',
    tablesCount: null,
    tableBrands: ['Garlando'],
  },
  {
    city: 'Москва',
    name: "HARAT'S PUB (Водный стадион)",
    address: 'м. Водный стадион',
    tablesCount: null,
    tableBrands: ['Garlando'],
  },
  {
    city: 'Москва',
    name: "HARAT'S PUB (Автозаводская)",
    address: 'м. Автозаводская',
    tablesCount: null,
    tableBrands: ['Garlando'],
  },
  {
    city: 'Москва',
    name: "HARAT'S PUB (Новослободская)",
    address: 'м. Новослободская',
    tablesCount: null,
    tableBrands: ['Garlando'],
  },
  {
    city: 'Москва',
    name: 'Бар "Varka"',
    address: 'м. Серпуховская',
    tablesCount: null,
    tableBrands: ['Garlando'],
  },
  {
    city: 'Москва',
    name: 'Бар "Billy McDaniel"',
    address: 'м. Академическая',
    tablesCount: null,
    tableBrands: ['Garlando'],
  },
];

const DEFAULT_SPB_VENUES = [
  {
    city: 'Санкт-Петербург',
    name: 'Гастробар «Дружба»',
    address: 'Звёздная улица, 2',
    tablesCount: 2,
    tableBrands: ['Garlando'],
  },
  {
    city: 'Санкт-Петербург',
    name: 'Жабль',
    address: 'улица Маршала Говорова, 47',
    tablesCount: 2,
    tableBrands: ['Garlando'],
  },
  {
    city: 'Санкт-Петербург',
    name: 'Переплёт',
    address: 'наб. Обводного канала, 118АУ',
    tablesCount: 2,
    tableBrands: ['Leonhart'],
  },
  {
    city: 'Санкт-Петербург',
    name: 'Sea Wolves',
    address: 'Садовая улица, 62',
    tablesCount: 2,
    tableBrands: ['Leonhart', 'Garlando'],
  },
  {
    city: 'Санкт-Петербург',
    name: 'Маковый Джем',
    address: 'Гражданская улица, 14',
    tablesCount: 1,
    tableBrands: ['Tornado'],
  },
  {
    city: 'Санкт-Петербург',
    name: 'Rock Zone',
    address: 'улица Некрасова, 19',
    tablesCount: 1,
    tableBrands: ['Garlando'],
  },
  {
    city: 'Санкт-Петербург',
    name: 'Эклектика',
    address: 'проспект Маршала Блюхера, 9к1',
    tablesCount: null,
    tableBrands: null,
  },
  {
    city: 'Санкт-Петербург',
    name: 'Гастробар ИнДюк',
    address: 'Невский проспект, 182',
    tablesCount: 2,
    tableBrands: ['Garlando', 'Leonhart'],
  },
  {
    city: 'Санкт-Петербург',
    name: "Harat's pub",
    address: 'Невский проспект, 109',
    tablesCount: null,
    tableBrands: null,
  },
  {
    city: 'Санкт-Петербург',
    name: 'Пиф-Паф',
    address: 'набережная канала Грибоедова, 31',
    tablesCount: null,
    tableBrands: null,
  },
  {
    city: 'Санкт-Петербург',
    name: 'Бар 1703',
    address: 'Лиговский проспект, 50П',
    tablesCount: null,
    tableBrands: null,
  },
  {
    city: 'Санкт-Петербург',
    name: 'Sbg-25',
    address: 'Гончарная улица, 25',
    tablesCount: null,
    tableBrands: null,
  },
  {
    city: 'Санкт-Петербург',
    name: 'The Pub',
    address: 'Пионерская улица, 11',
    tablesCount: null,
    tableBrands: null,
  },
  {
    city: 'Санкт-Петербург',
    name: 'Bretzel',
    address: 'улица Чайковского, 4литЗ',
    tablesCount: null,
    tableBrands: null,
  },
  {
    city: 'Санкт-Петербург',
    name: 'Свобода',
    address: 'Гороховая улица, 53',
    tablesCount: null,
    tableBrands: null,
  },
  {
    city: 'Санкт-Петербург',
    name: 'Заря',
    address: 'улица Маяковского, 40',
    tablesCount: null,
    tableBrands: null,
  },
  {
    city: 'Санкт-Петербург',
    name: 'Brick',
    address: 'улица Жуковского, 7-9',
    tablesCount: 2,
    tableBrands: ['Leonhart', 'Garlando'],
  },
  {
    city: 'Санкт-Петербург',
    name: 'Болото',
    address: 'Коломенская улица, 9',
    tablesCount: null,
    tableBrands: null,
  },
  {
    city: 'Санкт-Петербург',
    name: 'Twin Peaks Craft Beer',
    address: 'Лиговский проспект, 9/31',
    tablesCount: null,
    tableBrands: null,
  },
  {
    city: 'Санкт-Петербург',
    name: 'Косуля',
    address: 'Караванная улица, 24-26',
    tablesCount: null,
    tableBrands: null,
  },
];

async function seedCityVenuesOnce(city, seedKey, items) {
  const marker = await db
    .select({ id: apiUsage.id })
    .from(apiUsage)
    .where(and(eq(apiUsage.service, SEED_SERVICE), eq(apiUsage.dayKey, seedKey)))
    .get();

  if (marker) return;

  const existingInCity = await db
    .select({ name: venues.name })
    .from(venues)
    .where(eq(venues.city, city))
    .all();

  const existingNames = new Set(
    existingInCity.map((v) => String(v.name || '').trim().toLowerCase())
  );

  for (const item of items) {
    const key = item.name.trim().toLowerCase();
    if (existingNames.has(key)) continue;
    existingNames.add(key);
    await db.insert(venues).values({
      city: item.city,
      name: item.name,
      address: item.address,
      yandexUri: null,
      tablesCount: item.tablesCount,
      tableBrands: item.tableBrands,
      creatorTgId: 0,
    });
  }

  try {
    await db.insert(apiUsage).values({
      service: SEED_SERVICE,
      dayKey: seedKey,
      count: items.length,
    });
  } catch {
    // concurrent insert is fine
  }
}

async function bindLegacyDruzhbaBaseOnce() {
  const marker = await db
    .select({ id: apiUsage.id })
    .from(apiUsage)
    .where(and(eq(apiUsage.service, SEED_SERVICE), eq(apiUsage.dayKey, DRUZHBA_BIND_KEY)))
    .get();

  if (marker) return;

  const druzhbaVenue = await db
    .select()
    .from(venues)
    .where(and(eq(venues.city, 'Санкт-Петербург'), eq(venues.name, 'Гастробар «Дружба»')))
    .get();

  if (druzhbaVenue) {
    await db
      .update(clubPlayers)
      .set({ venueId: druzhbaVenue.id })
      .where(isNull(clubPlayers.venueId));

    await db
      .update(tournaments)
      .set({ venueId: druzhbaVenue.id })
      .where(isNull(tournaments.venueId));

    const allPresets = await db.select().from(tournamentPresets).all();
    for (const preset of allPresets) {
      const nameLower = String(preset.name || '').toLowerCase();
      if (!nameLower.includes('дружба')) continue;
      const prevSettings =
        preset.settings && typeof preset.settings === 'object' ? preset.settings : {};
      if (prevSettings.venueId) continue;
      await db
        .update(tournamentPresets)
        .set({
          settings: {
            ...prevSettings,
            venueId: druzhbaVenue.id,
            venueCity: druzhbaVenue.city,
            venueName: druzhbaVenue.name,
          },
        })
        .where(eq(tournamentPresets.id, preset.id));
    }
  }

  try {
    await db.insert(apiUsage).values({
      service: SEED_SERVICE,
      dayKey: DRUZHBA_BIND_KEY,
      count: 1,
    });
  } catch {
    // concurrent insert is fine
  }
}

async function deduplicateVenuesOnce() {
  const marker = await db
    .select({ id: apiUsage.id })
    .from(apiUsage)
    .where(and(eq(apiUsage.service, SEED_SERVICE), eq(apiUsage.dayKey, DEDUP_SEED_KEY)))
    .get();

  if (marker) return;

  const allVenues = await db.select().from(venues).orderBy(asc(venues.id)).all();
  const byCity = new Map();
  for (const v of allVenues) {
    const cKey = normalizeCityName(v.city);
    if (!byCity.has(cKey)) byCity.set(cKey, []);
    byCity.get(cKey).push(v);
  }

  for (const group of byCity.values()) {
    // Prefer seeded venues (creatorTgId === 0) first, then earlier id
    const sorted = [...group].sort((a, b) => {
      const aSeed = Number(a.creatorTgId) === 0 ? 0 : 1;
      const bSeed = Number(b.creatorTgId) === 0 ? 0 : 1;
      return aSeed - bSeed || Number(a.id) - Number(b.id);
    });

    const kept = [];
    for (const candidate of sorted) {
      const primary = kept.find(
        (k) =>
          isSameVenueAddress(k.address, candidate.address) ||
          isSimilarVenueName(
            k.name,
            candidate.name,
            k.address || '',
            candidate.address || ''
          )
      );

      if (!primary) {
        kept.push(candidate);
        continue;
      }

      // Merge missing metadata into primary before deleting duplicate
      const patch = {};
      if (!primary.address && candidate.address) patch.address = candidate.address;
      if (!primary.tablesCount && candidate.tablesCount) patch.tablesCount = candidate.tablesCount;
      if ((!primary.tableBrands || primary.tableBrands.length === 0) && candidate.tableBrands) {
        patch.tableBrands = candidate.tableBrands;
      }
      if (Object.keys(patch).length > 0) {
        await db.update(venues).set(patch).where(eq(venues.id, primary.id));
        Object.assign(primary, patch);
      }

      await db
        .update(tournaments)
        .set({ venueId: primary.id })
        .where(eq(tournaments.venueId, candidate.id));
      await db
        .update(clubPlayers)
        .set({ venueId: primary.id })
        .where(eq(clubPlayers.venueId, candidate.id));

      const presets = await db.select().from(tournamentPresets).all();
      for (const preset of presets) {
        const s = preset.settings && typeof preset.settings === 'object' ? preset.settings : null;
        if (s && Number(s.venueId) === Number(candidate.id)) {
          await db
            .update(tournamentPresets)
            .set({
              settings: {
                ...s,
                venueId: primary.id,
                venueCity: primary.city,
                venueName: primary.name,
              },
            })
            .where(eq(tournamentPresets.id, preset.id));
        }
      }

      await db.delete(venues).where(eq(venues.id, candidate.id));
    }
  }

  try {
    await db.insert(apiUsage).values({
      service: SEED_SERVICE,
      dayKey: DEDUP_SEED_KEY,
      count: 1,
    });
  } catch {
    // concurrent insert is fine
  }
}

/** Однократно добавляет стартовые списки кикер-баров Москвы и Санкт-Петербурга в БД и привязывает базу «Дружба DYP». */
export async function ensureDefaultVenues() {
  await seedCityVenuesOnce('Москва', MOSCOW_SEED_KEY, DEFAULT_MOSCOW_VENUES);
  await seedCityVenuesOnce('Санкт-Петербург', SPB_SEED_KEY, DEFAULT_SPB_VENUES);
  await deduplicateVenuesOnce();
  await bindLegacyDruzhbaBaseOnce();
}
