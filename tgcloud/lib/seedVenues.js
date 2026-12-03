import { db } from 'sdk';
import { and, eq } from 'sdk/db';
import { apiUsage, venues } from '../schema.js';

const SEED_SERVICE = 'seed_venues';
const SEED_KEY = 'moscow_v1';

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

/** Однократно добавляет стартовый список кикер-баров Москвы в БД. */
export async function ensureDefaultMoscowVenues() {
  const marker = await db
    .select({ id: apiUsage.id })
    .from(apiUsage)
    .where(and(eq(apiUsage.service, SEED_SERVICE), eq(apiUsage.dayKey, SEED_KEY)))
    .get();

  if (marker) {
    return;
  }

  const existingMoscow = await db
    .select({ name: venues.name })
    .from(venues)
    .where(eq(venues.city, 'Москва'))
    .all();

  const existingNames = new Set(
    existingMoscow.map((v) => String(v.name || '').trim().toLowerCase())
  );

  for (const item of DEFAULT_MOSCOW_VENUES) {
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
      dayKey: SEED_KEY,
      count: DEFAULT_MOSCOW_VENUES.length,
    });
  } catch {
    // concurrent insert is fine
  }
}
