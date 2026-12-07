import { test, expect } from '@playwright/test';
import { attachTelegramBridge, E2eBackendHarness } from './support/tgcloudBridge';

// Валидный 1x1 PNG в data URL для проверки загрузки реального <img> в Chromium Canvas / UI
const SAMPLE_PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

const backend = new E2eBackendHarness();

test.beforeAll(async () => {
  await backend.init();
});

test.beforeEach(() => {
  backend.reset();
});

test.afterAll(async () => {
  await backend.dispose();
});

test.describe('Kicker Picker — Headless Browser E2E (Chromium)', () => {
  test('Home screen: загружает аватар, плавно раскрывает «Мой профиль» и переключает светлую/тёмную темы', async ({
    page,
  }) => {
    const adminUser = {
      id: 100,
      first_name: 'Егор',
      last_name: 'Балагуров',
      username: 'egor_e2e',
      allows_write_to_pm: true,
    };

    // Сидим завершённый турнир с 1 сыгранным матчем, чтобы отображался профиль игрока и аватар
    const created = (await backend.callEndpoint(
      'createTournament',
      { name: 'Кубок Тест', tables: 1, dypMode: 'monster', targetScore: 5, autoRounds: false },
      adminUser
    )) as { tournament: { id: number } };
    const tid = created.tournament.id;
    backend
      .getSqlite()
      .prepare('UPDATE users SET photo_url = ? WHERE tg_id = ?')
      .run(SAMPLE_PNG_DATA_URL, adminUser.id);
    await backend.callEndpoint(
      'addGuestPlayer',
      { tournamentId: tid, names: ['Макс', 'Оля', 'Дима'] },
      adminUser
    );
    const r1 = (await backend.callEndpoint('startRound', { tournamentId: tid }, adminUser)) as {
      currentRoundMatches: Array<{ id: number }>;
    };
    await backend.callEndpoint(
      'submitScore',
      { matchId: r1.currentRoundMatches[0].id, score1: 5, score2: 2, forceAdmin: true },
      adminUser
    );
    await backend.callEndpoint('finishTournament', { tournamentId: tid }, adminUser);

    const bridge = await attachTelegramBridge(page, backend, { user: adminUser });
    await page.goto('/');

    // Без активных турниров сразу открывается главный экран Домой без нижнего меню
    const nav = page.getByRole('navigation', { name: 'Навигация' });
    await expect(nav).toHaveCount(0);
    await expect(page.getByTestId('home-header')).not.toContainText('Главный экран');
    await expect(page.getByTestId('home-header').getByRole('button', { name: /тема/i })).toHaveCount(1);

    const profileCard = page.getByTestId('home-profile-card');
    await expect(profileCard).toBeVisible();

    // Аватар реально загружен в Chromium
    const avatarImg = profileCard.locator('img[alt="Егор Балагуров"]');
    await expect(avatarImg).toBeVisible();
    const imgLoaded = await avatarImg.evaluate(
      (img: HTMLImageElement) => img.complete && img.naturalWidth > 0
    );
    expect(imgLoaded).toBe(true);

    const statsCard = page.getByTestId('home-stats-card');
    await expect(statsCard).toBeVisible();
    await expect(statsCard).toHaveAttribute('aria-expanded', 'false');

    // Аккордеон свёрнут по умолчанию (высота 0px, opacity 0)
    const details = page.getByTestId('home-profile-details');
    await expect(details).toHaveAttribute('aria-hidden', 'true');
    const collapsedBox = await details.boundingBox();
    expect(collapsedBox?.height ?? 0).toBeLessThanOrEqual(1);

    // Тап раскрывает аккордеон плавно до реальной высоты > 80px и opacity: 1
    await statsCard.click();
    await expect(statsCard).toHaveAttribute('aria-expanded', 'true');
    await expect(details).toHaveAttribute('aria-hidden', 'false');
    await expect
      .poll(async () => {
        const box = await details.boundingBox();
        const op = await details.evaluate((el) => getComputedStyle(el).opacity);
        return (box?.height ?? 0) > 80 && Number(op) > 0.9;
      })
      .toBe(true);

    // Повторный тап плавно сворачивает обратно
    await statsCard.click();
    await expect(statsCard).toHaveAttribute('aria-expanded', 'false');
    await expect
      .poll(async () => (await details.boundingBox())?.height ?? 999)
      .toBeLessThanOrEqual(1);

    // Открываем прошедший турнир явно -> появляются нижние вкладки и переключатель Игрок/Админ
    await page.getByRole('button', { name: /Прошедшие турниры/i }).click();
    await page.getByRole('button', { name: /Кубок Тест/i }).click();
    await page.getByRole('button', { name: 'Игрок', exact: true }).click();
    await expect(nav.locator('button')).toHaveCount(3);
    await expect(nav.locator('button').first()).toHaveText(/Домой/);
    await expect(nav.locator('button').nth(1)).toHaveText(/Итоги/);

    // Возврат Домой из завершённого турнира отвязывает его и скрывает нижнее меню
    await nav.getByRole('button', { name: 'Домой' }).click();
    await expect(nav).toHaveCount(0);

    const darkBg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    await page.getByTestId('header-theme-btn').click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    const lightBg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    expect(lightBg).not.toBe(darkBg);

    expect(bridge.consoleErrors).toEqual([]);
    expect(bridge.pageErrors).toEqual([]);
  });

  test('Полный E2E цикл на узком мобильном экране (375×667): создание -> раунд -> PNG Canvas -> скролл статистики турнира', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    const bridge = await attachTelegramBridge(page, backend);
    await page.goto('/');

    // 1. Создание турнира (экран пресетов -> 4-шаговый мастер)
    await page.getByRole('button', { name: /Создать турнир/i }).click();
    await expect(page.getByText('Дружба DYP')).toBeVisible();
    await page.getByRole('button', { name: 'Настроить вручную', exact: true }).click();
    await page.getByRole('button', { name: 'Пропустить (без места)', exact: true }).click();
    await expect(page.getByText('Шаг 1 из 4')).toBeVisible();
    await page.getByRole('button', { name: 'Далее', exact: true }).click();

    await expect(page.getByText('Шаг 2 из 4')).toBeVisible();
    await expect(page.getByText('Голов до победы', { exact: false })).toBeVisible();
    // По умолчанию выбрано 7 голов в квалификации
    const radio7 = page
      .getByRole('radiogroup', { name: 'Голов до победы' })
      .getByRole('radio', { name: '7', exact: true });
    await expect(radio7).toHaveAttribute('aria-checked', 'true');
    await page.getByRole('button', { name: 'Далее', exact: true }).click();

    await expect(page.getByText('Шаг 3 из 4')).toBeVisible();
    await expect(page.getByRole('radio', { name: 'Best of 3' })).toBeVisible();
    await page.getByRole('button', { name: 'Далее', exact: true }).click();

    await expect(page.getByText('Шаг 4 из 4')).toBeVisible();
    await expect(page.getByTestId('launch-date-input')).toHaveValue('');
    await page.getByRole('button', { name: 'Создать турнир', exact: true }).click();
    await expect(page.getByTestId('launch-date-error')).toContainText(
      'Укажите дату проведения турнира'
    );
    const minDate = (await page.getByTestId('launch-date-input').getAttribute('min'))!;
    await page.getByTestId('launch-date-input').fill(minDate);
    await page.getByRole('button', { name: 'Создать турнир', exact: true }).click();

    // Модалка «Турнир создан!» с кнопкой «Пригласить»
    const createdDialog = page.getByRole('dialog');
    await expect(createdDialog.getByText('Турнир создан!')).toBeVisible();
    await createdDialog.getByRole('button', { name: 'Пригласить', exact: true }).click();
    await expect
      .poll(() => bridge.sharedMessages.includes('prep_e2e_1'))
      .toBe(true);
    await createdDialog.getByRole('button', { name: /Перейти к участникам/i }).click();

    // 2. Добавление 4 гостей
    await page.getByRole('button', { name: /Участники/i }).click();
    await page.getByRole('button', { name: /Добавить участников/i }).click();
    await page.locator('textarea').fill('Макс, Оля, Женя, Дима');
    await page.getByRole('button', { name: 'Добавить (4)' }).click();
    await expect(page.getByText('Активных:')).toBeVisible();

    // 3. Запуск раунда 1 и сохранение счёта
    await page.getByRole('button', { name: /Матчи/i }).click();
    await page.getByRole('button', { name: /Запустить 1-й раунд/i }).click();
    await expect(page.getByText('Раунд 1', { exact: false })).toBeVisible();

    await page.getByRole('button', { name: /Быстрый счёт/i }).first().click();
    const inlineEditor = page
      .locator('div.space-y-2', {
        has: page.getByRole('button', { name: /Сохранить \d+:\d+/ }),
      })
      .first();
    await inlineEditor.getByRole('button', { name: '7', exact: true }).first().click();
    await inlineEditor.getByRole('button', { name: '2', exact: true }).last().click();
    await inlineEditor.getByRole('button', { name: /Сохранить 7:2/i }).click();

    // 4. Настройка таблицы из админки и реальный рендер HTML5 Canvas таблицы (PNG превью)
    await page.getByRole('button', { name: /Таблица/i }).click();
    await page.getByRole('button', { name: 'Настроить таблицу' }).click();
    await page.getByRole('button', { name: 'Видимость: Количество игр' }).click();
    await page.getByRole('button', { name: 'Видимость: Всего очков' }).click();
    await page.getByRole('button', { name: 'Сортировка: Всего очков' }).click();
    await page.getByRole('button', { name: 'Сохранить', exact: true }).click();
    await expect(page.getByText(/Приоритет:.*Очки/)).toBeVisible();
    await expect(page.getByText('Очки', { exact: true })).toBeVisible();
    await expect(page.getByText('Игр', { exact: true })).toBeHidden();

    await page.getByTestId('share-table-screenshot-btn').click();
    const previewImg = page.locator('img[alt="Турнирная таблица"]');
    await expect(previewImg).toBeVisible();
    const canvasOk = await previewImg.evaluate(
      (img: HTMLImageElement) => img.complete && img.naturalWidth > 200
    );
    expect(canvasOk).toBe(true);
    await page.getByRole('dialog').getByRole('button', { name: 'Закрыть' }).last().click();

    // 5. Проверка экрана игрока: 3 вкладки (Домой | Матч | Таблица), единая история матчей турнира и кнопка Выписаться в Таблице
    await page.setViewportSize({ width: 375, height: 480 });
    await page.getByRole('button', { name: 'Игрок', exact: true }).click();
    const playerNav = page.getByRole('navigation', { name: 'Навигация' });
    await expect(playerNav.locator('button')).toHaveCount(3);
    await playerNav.getByRole('button', { name: 'Матч' }).click();
    await expect(page.getByText('История матчей в текущем турнире')).toBeVisible();
    await playerNav.getByRole('button', { name: 'Таблица' }).click();
    await expect(page.getByRole('button', { name: /Выписаться из турнира/i })).toBeVisible();

    expect(bridge.consoleErrors).toEqual([]);
    expect(bridge.pageErrors).toEqual([]);
  });

  test('Публичный LIVE зрителя (/?live=kp_e2e_1) загружается и рендерит таблицу без Telegram initData', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on('console', (m) => {
      if (m.type() === 'error') consoleErrors.push(m.text());
    });
    page.on('pageerror', (e) => pageErrors.push(e.message));

    await page.route('https://textdb.dev/api/data/kp_e2e_1*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          v: 1,
          updatedAt: Date.now(),
          tournament: {
            id: 777,
            name: 'LIVE Кикер Мастерс',
            status: 'QUALIFICATION',
            currentRound: 1,
            tablesCount: 1,
            dypMode: 'monster',
            targetScore: 7,
            playoffSize: 4,
            playoffFormat: 'best_of_1',
            playoffTargetScore: 5,
            publicPath: 'kp_e2e_1',
          },
          leaderboard: [
            {
              rank: 1,
              playerId: 1,
              name: 'Алиса',
              initials: 'АЛ',
              games: 2,
              wins: 2,
              losses: 0,
              points: 4,
              diff: 6,
              goalsFor: 14,
              goalsAgainst: 8,
              ppm: 2,
              byesCount: 0,
              isActive: true,
            },
          ],
          currentRoundMatches: [
            {
              id: 1,
              stage: 'QUALIFICATION',
              roundNumber: 1,
              tableNumber: 1,
              status: 'PLAYING',
              score1: 3,
              score2: 2,
              setsWon1: 0,
              setsWon2: 0,
              team1Label: 'Алиса & Боб',
              team2Label: 'Вика & Глеб',
              team1Players: [
                { id: 1, name: 'Алиса', initials: 'АЛ', isGuest: false },
                { id: 2, name: 'Боб', initials: 'БО', isGuest: false },
              ],
              team2Players: [
                { id: 3, name: 'Вика', initials: 'ВИ', isGuest: false },
                { id: 4, name: 'Глеб', initials: 'ГЛ', isGuest: false },
              ],
            },
          ],
          playoffMatches: [],
        }),
      });
    });

    await page.goto('/?live=kp_e2e_1');
    await expect(page.getByText('LIVE Кикер Мастерс')).toBeVisible();
    await expect(page.getByText('Алиса & Боб')).toBeVisible();
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('Wise v2 rollout (@egor_beezer): включает data-wise-v2 и проходит по всем новым Wise-экранам без ошибок', async ({
    page,
  }) => {
    const ownerUser = {
      id: 777,
      first_name: 'Егор',
      last_name: 'Балагуров',
      username: 'egor_beezer',
      allows_write_to_pm: true,
    };

    const created = (await backend.callEndpoint(
      'createTournament',
      { name: 'Wise Кубок', tables: 2, dypMode: 'monster', targetScore: 5, autoRounds: false },
      ownerUser
    )) as { tournament: { id: number } };
    const tid = created.tournament.id;
    await backend.callEndpoint(
      'addGuestPlayer',
      { tournamentId: tid, names: ['Макс', 'Оля', 'Дима'] },
      ownerUser
    );
    await backend.callEndpoint('startRound', { tournamentId: tid }, ownerUser);

    const bridge = await attachTelegramBridge(page, backend, { user: ownerUser });
    await page.goto('/');

    // Включён канареечный флаг Wise v2
    await expect(page.locator('html')).toHaveAttribute('data-wise-v2', 'true');

    // 1. Админ: Матчи
    await expect(page.getByText('Wise Кубок')).toBeVisible();
    await expect(page.getByText('Матчи раунда')).toBeVisible();

    // 2. Админ: Участники
    const nav = page.getByRole('navigation', { name: 'Навигация' });
    await nav.getByRole('button', { name: 'Участники' }).click();
    await expect(page.getByText('Активных:')).toBeVisible();
    await page.getByRole('button', { name: 'Действия для Макс' }).click();
    await expect(page.getByRole('dialog').getByText('Ранг и позиция не заполнены')).toBeVisible();
    await expect(page.getByRole('dialog').getByText('Выписать из турнира')).toBeVisible();
    await expect(page.getByRole('dialog').getByText('Переименовать')).toBeVisible();
    await page.getByRole('dialog').getByRole('button', { name: 'Закрыть' }).last().click();

    // 3. Админ: Настройки
    await nav.getByRole('button', { name: 'Настройки' }).click();
    await expect(page.getByRole('button', { name: /Сохранить изменения/i })).toBeVisible();

    // 4. Игрок: 3 вкладки и переход на Домой со сменой темы
    await page.getByRole('button', { name: 'Игрок', exact: true }).click();
    await expect(nav.locator('button')).toHaveCount(3);
    await nav.getByRole('button', { name: 'Домой' }).click();
    await expect(page.getByText('Текущие турниры')).toBeVisible();
    await page.getByTestId('header-theme-btn').click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');

    expect(bridge.consoleErrors).toEqual([]);
    expect(bridge.pageErrors).toEqual([]);
  });

  test('Быстрый запуск по пресету «Дружба DYP»: сразу открывает последний шаг с выставленными настройками и создаёт турнир', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    const bridge = await attachTelegramBridge(page, backend);
    await page.goto('/');

    await page.getByRole('button', { name: /Создать турнир/i }).click();
    const presetCard = page.getByTestId('preset-card-druzhba-dyp');
    await expect(presetCard).toBeVisible();
    await expect(presetCard).toContainText('Дружба DYP');
    await expect(presetCard).toContainText('Monster DYP');
    await expect(presetCard).toContainText('2 стола');
    await expect(presetCard).toContainText('матч до 7 очков');
    await expect(presetCard).toContainText('автораунды');
    await expect(presetCard).toContainText('потоковый запуск');
    await expect(presetCard).toContainText('плейофф топ 8');
    await expect(presetCard).toContainText('Best of 3');
    await expect(presetCard).toContainText('До 5 очков');
    await expect(presetCard).toContainText('в последнем сете баланс (+2 мяча) до 10 очков');

    // По клику на блок сразу переходим на последний экран перед запуском турнира (Шаг 4 из 4) с Гастробаром «Дружба»
    await presetCard.click();
    await expect(page.getByText('Шаг 4 из 4')).toBeVisible();
    await expect(page.getByText('Гастробар «Дружба» (Санкт-Петербург)')).toBeVisible();
    await expect(page.getByText('Monster DYP (2×2)')).toBeVisible();
    await expect(page.getByText('2 стола, до 7 голов, авто-раунды, потоковый запуск')).toBeVisible();
    await expect(page.getByText('Топ-8, Best of 3, до 5 (баланс в посл. сете до 10)')).toBeVisible();

    await expect(page.getByTestId('launch-date-input')).toHaveValue('');
    await page.getByRole('button', { name: 'Создать турнир', exact: true }).click();
    await expect(page.getByTestId('launch-date-error')).toContainText(
      'Укажите дату проведения турнира'
    );
    const minDate = (await page.getByTestId('launch-date-input').getAttribute('min'))!;
    await page.getByTestId('launch-date-input').fill(minDate);
    await page.getByRole('button', { name: 'Создать турнир', exact: true }).click();
    const createdDialog = page.getByRole('dialog');
    await expect(createdDialog.getByText('Турнир создан!')).toBeVisible();

    const row = backend
      .getSqlite()
      .prepare('SELECT * FROM tournaments ORDER BY id DESC LIMIT 1')
      .get() as Record<string, unknown>;
    const druzhbaVenue = backend
      .getSqlite()
      .prepare("SELECT id FROM venues WHERE city = 'Санкт-Петербург' AND name = 'Гастробар «Дружба»'")
      .get() as { id: number };
    expect(row.venue_id).toBe(druzhbaVenue.id);
    expect(row.dyp_mode).toBe('monster');
    expect(row.tables_count).toBe(2);
    expect(row.target_score).toBe(7);
    expect(row.win_by_two).toBe(0);
    expect(row.auto_rounds).toBe(1);
    expect(row.rolling_tables).toBe(1);
    expect(row.playoff_size).toBe(8);
    expect(row.playoff_format).toBe('best_of_3');
    expect(row.playoff_target_score).toBe(5);
    expect(row.playoff_win_by_two).toBe(1);
    expect(row.playoff_max_score).toBe(10);

    expect(bridge.consoleErrors).toEqual([]);
    expect(bridge.pageErrors).toEqual([]);
  });

  test('Сохранение пресета при изменении настроек в мастере и отображение с лейблом «мои» на экране пресетов', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    const bridge = await attachTelegramBridge(page, backend);
    await page.goto('/');

    await page.getByRole('button', { name: /Создать турнир/i }).click();
    await page.getByRole('button', { name: /Настроить вручную/i }).click();
    await page.getByRole('button', { name: 'Пропустить (без места)', exact: true }).click();

    // Шаг 1 -> Шаг 2
    await page.getByRole('button', { name: 'Далее', exact: true }).click();
    // Меняем количество столов на 4
    await page
      .getByRole('radiogroup', { name: 'Количество столов' })
      .getByRole('radio', { name: '4', exact: true })
      .click();
    // Шаг 2 -> Шаг 3 -> Шаг 4
    await page.getByRole('button', { name: 'Далее', exact: true }).click();
    await page.getByRole('button', { name: 'Далее', exact: true }).click();

    await expect(page.getByText('Шаг 4 из 4')).toBeVisible();
    const savePresetBtn = page.getByTestId('save-preset-btn');
    await expect(savePresetBtn).toBeVisible();
    await savePresetBtn.click();

    const dialog = page.getByRole('dialog');
    await expect(dialog.getByText('Сохранить пресет')).toBeVisible();
    const publicSwitch = dialog.getByRole('switch', { name: 'Доступна всем' });
    await expect(publicSwitch).toHaveAttribute('aria-checked', 'false');

    await dialog.locator('#preset-name-input').fill('Пятница 4 стола');
    await dialog.getByTestId('confirm-save-preset-btn').click();
    await expect(dialog).toBeHidden();

    // Возвращаемся на главный экран через домик и открываем экран пресетов — проверяем новый блок с лейблом «мои»
    await page.getByRole('button', { name: 'На главную', exact: true }).click();
    await page.getByRole('button', { name: /Создать турнир/i }).click();
    await expect(page.getByText('Пятница 4 стола')).toBeVisible();
    await expect(page.getByTestId('preset-scope-druzhba-dyp')).toHaveText('всем');
    const savedScope = page.locator('[data-testid^="preset-scope-saved-"]').first();
    await expect(savedScope).toHaveText('мои');

    expect(bridge.consoleErrors).toEqual([]);
    expect(bridge.pageErrors).toEqual([]);
  });

  test('Закрытие модалки/bottom sheet вертикальным свайпом вниз', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const bridge = await attachTelegramBridge(page, backend);
    await page.goto('/');

    await page.getByRole('button', { name: /Создать турнир/i }).click();
    await page.getByRole('button', { name: /Настроить вручную/i }).click();
    await page.getByRole('button', { name: 'Пропустить (без места)', exact: true }).click();

    // Открываем модалку справки по режиму турнира (использует Modal)
    await page.getByRole('button', { name: 'Подробнее про Monster DYP', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();

    const modalCard = dialog.locator('.modal');
    const box = await modalCard.boundingBox();
    expect(box).not.toBeNull();
    const startX = box!.x + box!.width / 2;
    const startY = box!.y + 20;

    // Эмулируем вертикальный свайп вниз по шапке/grabber
    await page.evaluate(
      ({ x, y }) => {
        const target = document.querySelector('.modal-grabber') || document.querySelector('.modal');
        if (!target) throw new Error('Modal target not found');
        const makeTouch = (cy: number) =>
          new Touch({
            identifier: 1,
            target,
            clientX: x,
            clientY: cy,
            screenX: x,
            screenY: cy,
            pageX: x,
            pageY: cy,
          });
        target.dispatchEvent(
          new TouchEvent('touchstart', {
            bubbles: true,
            cancelable: true,
            touches: [makeTouch(y)],
            changedTouches: [makeTouch(y)],
          })
        );
        for (const offset of [40, 100, 180]) {
          target.dispatchEvent(
            new TouchEvent('touchmove', {
              bubbles: true,
              cancelable: true,
              touches: [makeTouch(y + offset)],
              changedTouches: [makeTouch(y + offset)],
            })
          );
        }
        target.dispatchEvent(
          new TouchEvent('touchend', {
            bubbles: true,
            cancelable: true,
            touches: [],
            changedTouches: [makeTouch(y + 180)],
          })
        );
      },
      { x: startX, y: startY }
    );

    await expect(dialog).toBeHidden();
    expect(bridge.consoleErrors).toEqual([]);
    expect(bridge.pageErrors).toEqual([]);
  });

  test('Выбор города и добавление нового места при создании турнира', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const bridge = await attachTelegramBridge(page, backend);
    await page.goto('/');

    await page.getByRole('button', { name: /Создать турнир/i }).click();
    await page.getByRole('button', { name: /Настроить вручную/i }).click();

    await expect(page.getByText('Город и место')).toBeVisible();
    await page.getByRole('button', { name: 'Москва', exact: true }).click();
    await expect(page.getByText("HARAT'S PUB (Сухаревская)")).toBeVisible();
    await expect(page.getByText('м. Сухаревская')).toBeVisible();
    await page.getByRole('button', { name: 'Добавить место', exact: true }).click();

    const dialog = page.getByRole('dialog');
    await expect(dialog.getByText('Новое место · Москва')).toBeVisible();
    await dialog.getByPlaceholder('Например: Бар Дружба').fill('Бар Ровесник');
    await dialog.getByPlaceholder('Улица, дом').fill('Малый Гнездниковский пер., 9');
    await dialog.getByRole('button', { name: 'Desperado', exact: true }).click();
    await dialog.getByRole('button', { name: 'Leonhart', exact: true }).click();
    await dialog.getByRole('button', { name: 'Увеличить количество столов Desperado', exact: true }).click();
    await dialog.getByRole('button', { name: 'Сохранить и выбрать', exact: true }).click();

    await page.getByRole('button', { name: 'Далее', exact: true }).click();
    await page.getByRole('button', { name: 'Далее', exact: true }).click();
    await page.getByRole('button', { name: 'Далее', exact: true }).click();
    await expect(page.getByText('Шаг 4 из 4')).toBeVisible();
    await expect(page.getByText('Бар Ровесник (Москва)')).toBeVisible();

    // Сохраняем пресет и проверяем, что в него записались город, локация и имя без даты
    await page.getByTestId('save-preset-btn').click();
    const presetDialog = page.getByRole('dialog');
    await presetDialog.locator('#preset-name-input').fill('Ровесник DYP');
    await presetDialog.getByTestId('confirm-save-preset-btn').click();
    await expect(presetDialog).toBeHidden();

    const presetRow = backend
      .getSqlite()
      .prepare('SELECT settings FROM tournament_presets WHERE name = ?')
      .get('Ровесник DYP') as { settings: string };
    expect(presetRow).toBeTruthy();
    const parsedPresetSettings = JSON.parse(presetRow.settings);
    expect(parsedPresetSettings.namePrefix).toBe('Турнир');
    expect(parsedPresetSettings.venueCity).toBe('Москва');
    expect(parsedPresetSettings.venueName).toBe('Бар Ровесник');
    expect(parsedPresetSettings.venueId).toBeGreaterThan(0);

    // Возвращаемся на главный экран через домик и открываем экран пресетов — выбираем сохранённый пресет
    await page.getByRole('button', { name: 'На главную', exact: true }).click();
    await page.getByRole('button', { name: /Создать турнир/i }).click();
    await expect(page.getByText('Ровесник DYP')).toBeVisible();
    await expect(page.getByText('Бар Ровесник (Москва)')).toBeVisible();
    await page.getByText('Ровесник DYP').click();

    await expect(page.getByText('Шаг 4 из 4')).toBeVisible();
    await expect(page.getByText('Бар Ровесник (Москва)')).toBeVisible();

    await expect(page.getByTestId('launch-date-input')).toHaveValue('');
    const minDate = (await page.getByTestId('launch-date-input').getAttribute('min'))!;
    await page.getByTestId('launch-date-input').fill(minDate);
    await page.getByRole('button', { name: 'Создать турнир', exact: true }).click();
    await expect(page.getByRole('dialog').getByText('Турнир создан!')).toBeVisible();

    const venueRow = backend
      .getSqlite()
      .prepare('SELECT * FROM venues WHERE name = ?')
      .get('Бар Ровесник') as Record<string, unknown>;
    expect(venueRow).toBeTruthy();
    expect(venueRow.city).toBe('Москва');
    expect(venueRow.address).toBe('Малый Гнездниковский пер., 9');
    expect(venueRow.tables_count).toBe(3);
    expect(JSON.parse(String(venueRow.table_brands))).toEqual(['Desperado', 'Leonhart']);
    expect(JSON.parse(String(venueRow.table_brand_counts))).toEqual({ Desperado: 2, Leonhart: 1 });

    const tournamentRow = backend
      .getSqlite()
      .prepare('SELECT venue_id FROM tournaments ORDER BY id DESC LIMIT 1')
      .get() as { venue_id: number | null };
    expect(tournamentRow.venue_id).toBe(venueRow.id);

    expect(bridge.consoleErrors).toEqual([]);
    expect(bridge.pageErrors).toEqual([]);
  });

  test('Вчерашний незавершённый турнир: показывает уведомление, баннер в админке и подсветку на Главной', async ({
    page,
  }) => {
    const adminUser = {
      id: 100,
      first_name: 'Егор',
      last_name: 'Админ',
      username: 'egor_admin',
      allows_write_to_pm: true,
    };

    const created = (await backend.callEndpoint(
      'createTournament',
      { name: 'Вчерашний кубок', tables: 1, dypMode: 'monster', targetScore: 5, autoRounds: false },
      adminUser
    )) as { tournament: { id: number } };
    const tid = created.tournament.id;

    for (const g of ['Игрок 1', 'Игрок 2', 'Игрок 3', 'Игрок 4']) {
      await backend.callEndpoint('addGuestPlayer', { tournamentId: tid, name: g }, adminUser);
    }
    await backend.callEndpoint('startRound', { tournamentId: tid }, adminUser);

    // Сдвигаем дату старта/создания на вчера 23:59 по Москве (UTC+3, дефолтный пояс турнира; <24ч до автозавершения)
    const mskOffsetMs = 180 * 60 * 1000;
    const mskNow = new Date(Date.now() + mskOffsetMs);
    const yesterdayLateSec = Math.floor(
      (Date.UTC(mskNow.getUTCFullYear(), mskNow.getUTCMonth(), mskNow.getUTCDate() - 1, 23, 59, 0) -
        mskOffsetMs) /
        1000
    );
    backend
      .getSqlite()
      .prepare('UPDATE tournaments SET started_at = ?, created_at = ? WHERE id = ?')
      .run(yesterdayLateSec, yesterdayLateSec, tid);

    const bridge = await attachTelegramBridge(page, backend, adminUser);
    await page.goto('/');

    // 1. Уведомление-тост при входе
    await expect(page.getByText('Вчерашний турнир «Вчерашний кубок» не завершён')).toBeVisible();

    // 2. Баннер в админке турнира
    const banner = page.getByTestId('past-unfinished-banner');
    await expect(banner).toBeVisible();
    await expect(banner).toContainText('Турнир со вчерашнего дня не завершён');

    // 3. Подсветка карточки на Главной
    await page.getByRole('button', { name: 'Домой' }).click();
    const badge = page.getByTestId('past-unfinished-badge');
    await expect(badge).toBeVisible();
    await expect(badge).toContainText('Вчерашний турнир · нужно завершить');

    expect(bridge.consoleErrors).toEqual([]);
    expect(bridge.pageErrors).toEqual([]);
  });

  test('Диплинк долгого матча (<tid>_match_<mid>): админ сразу видит модалку счёта, игрок — экран матча', async ({
    page,
    context,
  }) => {
    const adminUser = {
      id: 100,
      first_name: 'Егор',
      last_name: 'Админ',
      username: 'egor_admin',
      allows_write_to_pm: true,
    };
    const playerUser = {
      id: 202,
      first_name: 'Иван',
      last_name: 'Игрок',
      username: 'ivan_player',
      allows_write_to_pm: true,
    };

    const created = (await backend.callEndpoint(
      'createTournament',
      { name: 'Дружба DYP', tables: 1, dypMode: 'monster', targetScore: 5, autoRounds: false },
      adminUser
    )) as { tournament: { id: number } };
    const tid = created.tournament.id;

    await backend.callEndpoint('joinTournament', { tournamentId: tid }, playerUser);
    for (const g of ['Шаль', 'Неплохо', 'Гоголь']) {
      await backend.callEndpoint('addGuestPlayer', { tournamentId: tid, name: g }, adminUser);
    }
    const roundRes = (await backend.callEndpoint(
      'startRound',
      { tournamentId: tid },
      adminUser
    )) as { currentRoundMatches: Array<{ id: number; tableNumber: number }> };
    const matchId = roundRes.currentRoundMatches[0].id;

    // 1. Админ открывает диплинк долгого матча -> сразу открывается модалка редактирования счёта
    const adminBridge = await attachTelegramBridge(page, backend, adminUser);
    await page.goto(`/?startapp=${tid}_match_${matchId}`);

    await expect(page.getByRole('dialog')).toBeVisible();
    await expect(page.getByText('Редактирование матча (Стол 1)')).toBeVisible();
    await expect(adminBridge.consoleErrors).toEqual([]);
    await expect(adminBridge.pageErrors).toEqual([]);

    // 2. Игрок матча открывает тот же диплинк -> открывается экран матча игрока без админской модалки
    const playerPage = await context.newPage();
    const playerBridge = await attachTelegramBridge(playerPage, backend, playerUser);
    await playerPage.goto(`/?startapp=${tid}_match_${matchId}`);

    await expect(playerPage.getByText('Редактирование матча (Стол 1)')).toHaveCount(0);
    await expect(playerPage.getByText('Стол 1').first()).toBeVisible();
    await expect(playerBridge.consoleErrors).toEqual([]);
    await expect(playerBridge.pageErrors).toEqual([]);
    await playerPage.close();
  });
});
