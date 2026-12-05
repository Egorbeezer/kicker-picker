import { db, api } from 'sdk';
import { eq } from 'sdk/db';
import { tournaments } from '../schema.js';
import { getVenueOffset, shiftToOffset } from '../lib/venueTimezone.js';
import { upsertUser, escapeHtml, buildDirectWebAppUrl } from '../lib/helpers.js';

export default async function (message) {
  if (!message?.chat?.id || message.chat.type !== 'private') return;

  if (message.from) {
    await upsertUser(message.from, { refreshAvatar: true });
  }

  if (typeof message.text !== 'string' || !message.text.trim()) return;

  const text = message.text.trim();
  const matchStart = text.match(/^\/start(?:@\S+)?(?:\s+(\d+))?/i);
  const parsedId = matchStart?.[1] ? Number(matchStart[1]) : null;
  const startTournamentId = parsedId && Number.isInteger(parsedId) && parsedId > 0 ? parsedId : null;

  const webAppUrl = buildDirectWebAppUrl(startTournamentId);

  let greeting =
    `⚽ <b>Кикер Пикер</b> — турниры по настольному футболу прямо в Telegram.\n\n` +
    `<b>🎮 Форматы (2×2 и 1×1):</b>\n` +
    `• 🎲 <b>Monster DYP</b> — новый напарник каждый раунд без повторов\n` +
    `• 🃏 <b>Whist</b> — тот же DYP, но жёстче к повторам напарников и соперников\n` +
    `• 🤝 <b>Classic DYP</b> — постоянные случайные пары на весь отбор\n` +
    `• ♟️ <b>Швейцарка (Swiss)</b> — равные встречи по очкам без вылета\n` +
    `• 🔄 <b>Круговой (Round Robin)</b> — каждый с каждым в 1 или 2 круга\n` +
    `• ❤️ <b>Last One Standing</b> — игра на жизни до последнего героя\n` +
    `• ⚡ <b>Сразу Плей-офф</b> — быстрая сетка на выбывание\n\n` +
    `<b>✨ Возможности:</b>\n` +
    `• ⚖️ Корзины A/B, гибкие правила счёта и плей-офф до Top-32 (с матчем за 3-е место)\n` +
    `• 👥 База игроков клуба, гости и приглашения по ссылке\n` +
    `• ✅ Ввод и подтверждение счёта в Mini App или прямо в чате\n` +
    `• 📊 Рейтинг, LIVE-таблица, экспорт результатов в PNG и монетка`;

  let buttonText = '🏆 Открыть Кикер Пикер';

  if (startTournamentId) {
    const tournament = await db
      .select()
      .from(tournaments)
      .where(eq(tournaments.id, startTournamentId))
      .get();

    if (tournament) {
      const shortTitle = tournament.name.length > 36 ? `${tournament.name.slice(0, 35)}…` : tournament.name;
      const tzOffsetMin = await getVenueOffset(tournament.venueId);
      const scheduledLine = (() => {
        if (!tournament.scheduledAt) return '';
        const d =
          tournament.scheduledAt instanceof Date
            ? tournament.scheduledAt
            : typeof tournament.scheduledAt === 'number'
              ? new Date(tournament.scheduledAt < 1e12 ? tournament.scheduledAt * 1000 : tournament.scheduledAt)
              : new Date(tournament.scheduledAt);
        if (Number.isNaN(d.getTime())) return '';
        // Сервер работает в UTC — показываем время в часовом поясе города турнира, как в Mini App.
        const msk = shiftToOffset(d, tzOffsetMin);
        const dd = String(msk.getUTCDate()).padStart(2, '0');
        const mm = String(msk.getUTCMonth() + 1).padStart(2, '0');
        const yyyy = msk.getUTCFullYear();
        const hh = String(msk.getUTCHours()).padStart(2, '0');
        const min = String(msk.getUTCMinutes()).padStart(2, '0');
        return `\n📅 ${dd}.${mm}.${yyyy}, ${hh}:${min}`;
      })();
      if (tournament.status === 'QUALIFICATION') {
        greeting =
          `⚽ Приглашение в <b>«${escapeHtml(tournament.name)}»</b>${scheduledLine}\n\n` +
          `Турнир уже идёт (квалификация, раунд ${tournament.currentRound || 1}). ` +
          `Нажмите кнопку ниже, чтобы вступить со следующего раунда.`;
        buttonText = `⚽ Вступить в «${shortTitle}»`;
      } else if (tournament.status === 'PLAYOFF' || tournament.status === 'FINISHED') {
        greeting =
          `⚽ Турнир <b>«${escapeHtml(tournament.name)}»</b>${scheduledLine}\n\n` +
          `Регистрация закрыта, но вы можете открыть таблицу и следить за результатами.`;
        buttonText = `📊 Открыть «${shortTitle}»`;
      } else {
        greeting =
          `⚽ Приглашение в <b>«${escapeHtml(tournament.name)}»</b>${scheduledLine}\n\n` +
          `Нажмите кнопку ниже, чтобы присоединиться в «Кикер Пикер».`;
        buttonText = `⚽ Вступить в «${shortTitle}»`;
      }
    } else {
      greeting =
        `⚽ Добро пожаловать в <b>Кикер Пикер</b>!\n\n` +
        `Турнир не найден. Нажмите кнопку ниже, чтобы открыть приложение.`;
    }
  }

  try {
    await api.sendMessage({
      chat_id: message.chat.id,
      text: greeting,
      parse_mode: 'HTML',
      reply_markup: {
        inline_keyboard: [[{ text: buttonText, web_app: { url: webAppUrl } }]],
      },
    });
  } catch (err) {
    console.warn('Send /start message failed:', err?.code, err?.description || err?.message);
  }
}
