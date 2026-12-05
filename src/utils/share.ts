import { buildPublicLiveUrl, callEndpoint, isTelegramEnv } from '../api/client';
import { DEFAULT_UTC_OFFSET_MIN } from '../data/cityTimezones';
import { formatDateTimeRu } from './date';

export const BOT_USERNAME = 'kickerpickerbot';

export function getTournamentInviteLink(tournamentId: number): string {
  return `https://t.me/${BOT_USERNAME}?start=${tournamentId}`;
}

function openTelegramShareUrl(url: string, text: string): void {
  const shareUrl = `https://t.me/share/url?url=${encodeURIComponent(' ')}&text=${encodeURIComponent(`${text}\n${url}`)}`;

  const tgWebApp = window.Telegram?.WebApp;
  if (tgWebApp?.openTelegramLink) {
    tgWebApp.openTelegramLink(shareUrl);
    return;
  }

  window.open(shareUrl, '_blank', 'noopener,noreferrer');
}

function sharePreparedOrFallback(params: {
  kind: 'live' | 'invite';
  name: string;
  url: string;
  fallbackText: string;
  scheduledLabel?: string;
}): void {
  const { kind, name, url, fallbackText, scheduledLabel } = params;
  const tgWebApp = window.Telegram?.WebApp;

  if (isTelegramEnv() && typeof tgWebApp?.shareMessage === 'function') {
    void callEndpoint<{ id?: string | null }>(
      'prepareShareMessage',
      scheduledLabel ? { kind, name, url, scheduledLabel } : { kind, name, url },
      { timeoutMs: 5000 }
    )
      .then((res) => {
        if (res?.id && tgWebApp.shareMessage) {
          tgWebApp.shareMessage(res.id);
          return;
        }
        openTelegramShareUrl(url, fallbackText);
      })
      .catch(() => {
        openTelegramShareUrl(url, fallbackText);
      });
    return;
  }

  openTelegramShareUrl(url, fallbackText);
}

export function shareTournamentInTelegram(params: {
  id: number;
  name: string;
  scheduledAt?: string | number | null;
  tzOffsetMin?: number;
}): void {
  const inviteLink = getTournamentInviteLink(params.id);
  const scheduledLabel = params.scheduledAt ? formatDateTimeRu(params.scheduledAt, params.tzOffsetMin ?? DEFAULT_UTC_OFFSET_MIN) : '';
  const fallbackText = scheduledLabel
    ? `⚽ Приглашение в «${params.name}»\n📅 ${scheduledLabel}`
    : `⚽ Приглашение в «${params.name}»`;
  sharePreparedOrFallback({
    kind: 'invite',
    name: params.name,
    url: inviteLink,
    fallbackText,
    ...(scheduledLabel ? { scheduledLabel } : {}),
  });
}

/** Открывает системное окно отправки Live-ссылки в Telegram без показа сырой ссылки в UI. */
export function shareLiveUrlInTelegram(params: {
  name: string;
  publicPath: string;
  scheduledAt?: string | number | null;
  tzOffsetMin?: number;
}): void {
  const liveUrl = buildPublicLiveUrl(params.publicPath);
  const scheduledLabel = params.scheduledAt ? formatDateTimeRu(params.scheduledAt, params.tzOffsetMin ?? DEFAULT_UTC_OFFSET_MIN) : '';
  const fallbackText = scheduledLabel
    ? `📺 Live-трансляция турнира «${params.name}»\n📅 ${scheduledLabel}`
    : `📺 Live-трансляция турнира «${params.name}»`;
  sharePreparedOrFallback({
    kind: 'live',
    name: params.name,
    url: liveUrl,
    fallbackText,
    ...(scheduledLabel ? { scheduledLabel } : {}),
  });
}

export type ShareImageOutcome = 'shared' | 'copied' | 'downloaded' | 'cancelled' | 'unsupported';

/**
 * Делится изображением на стороне клиента (Web Share API → буфер обмена → скачивание)
 * без отправки фото пользователю в личные сообщения от бота.
 */
export async function shareImageFile(params: {
  blob: Blob;
  filename: string;
  title: string;
}): Promise<ShareImageOutcome> {
  const { blob, filename, title } = params;
  const mimeType = blob.type || 'image/png';
  const file = new File([blob], filename, { type: mimeType });

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    const canShareFiles =
      typeof navigator.canShare !== 'function' || navigator.canShare({ files: [file] });
    if (canShareFiles) {
      try {
        await navigator.share({ files: [file], title });
        return 'shared';
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') {
          return 'cancelled';
        }
      }
    }
  }

  if (
    typeof navigator !== 'undefined' &&
    navigator.clipboard?.write &&
    typeof ClipboardItem !== 'undefined'
  ) {
    try {
      await navigator.clipboard.write([new ClipboardItem({ [mimeType]: blob })]);
      return 'copied';
    } catch {
      // ignore clipboard restrictions and try download fallback
    }
  }

  if (
    typeof document !== 'undefined' &&
    typeof URL !== 'undefined' &&
    typeof URL.createObjectURL === 'function'
  ) {
    try {
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.style.display = 'none';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      return 'downloaded';
    } catch {
      // ignore download fallback failure
    }
  }

  return 'unsupported';
}
