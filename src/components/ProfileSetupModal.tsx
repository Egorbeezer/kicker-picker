import React, { useEffect, useState } from 'react';
import type { PlayerPosition, PlayerRank } from '../types';
import { PLAYER_POSITION_OPTIONS, PLAYER_RANK_OPTIONS } from '../utils/playerMeta';
import { haptic } from '../utils/telegram';
import { Modal } from './Modal';

interface Props {
  open: boolean;
  mode: 'onboarding' | 'edit';
  tournamentName?: string;
  requireRank?: boolean;
  requirePosition?: boolean;
  initialRank?: PlayerRank | null;
  initialPosition?: PlayerPosition | null;
  busy?: boolean;
  onSave: (payload: {
    playerRank: PlayerRank | null;
    playerPosition: PlayerPosition | null;
  }) => Promise<void>;
  onClose?: () => void;
}

export const ProfileSetupModal: React.FC<Props> = ({
  open,
  mode,
  tournamentName,
  requireRank = false,
  requirePosition = false,
  initialRank = null,
  initialPosition = null,
  busy = false,
  onSave,
  onClose,
}) => {
  const [rank, setRank] = useState<PlayerRank | null>(initialRank);
  const [position, setPosition] = useState<PlayerPosition | null>(initialPosition);

  useEffect(() => {
    if (open) {
      setRank(initialRank ?? null);
      setPosition(initialPosition ?? null);
    }
  }, [open, initialRank, initialPosition]);

  if (!open) return null;

  const isOnboarding = mode === 'onboarding';
  const missingRequired = (requireRank && !rank) || (requirePosition && !position);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || missingRequired) return;
    haptic('success');
    await onSave({
      playerRank: rank,
      playerPosition: position,
    });
  };

  return (
    <Modal
      title={isOnboarding ? 'Настройка профиля' : 'Настройки игрока'}
      onClose={isOnboarding ? () => {} : (onClose || (() => {}))}
      hideClose={isOnboarding}
      footer={
        <div className="btn-row">
          {!isOnboarding && onClose && (
            <button type="button" onClick={onClose} className="btn btn-ghost">
              Отмена
            </button>
          )}
          <button
            type="submit"
            form="profile-setup-form"
            disabled={busy || missingRequired}
            className="btn btn-primary"
          >
            {busy ? 'Сохранение...' : isOnboarding ? 'Сохранить и продолжить' : 'Сохранить'}
          </button>
        </div>
      }
    >
      <form id="profile-setup-form" onSubmit={handleSubmit} className="space-y-4">
        {isOnboarding && (
          <p className="text-xs leading-relaxed text-[var(--muted)]">
            {tournamentName
              ? `В турнире «${tournamentName}» пары формируются с учётом вашего уровня и роли за столом. Укажите данные один раз: их всегда можно изменить в профиле.`
              : 'Укажите ваш ранг и позицию за столом, чтобы алгоритм собирал сбалансированные пары.'}
          </p>
        )}

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-[var(--text)]">
              Ранг игрока (ЕВКС)
            </span>
            {requireRank && !rank && (
              <span className="text-[11px] font-semibold text-amber-500">Обязательно</span>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {PLAYER_RANK_OPTIONS.map((opt) => {
              const selected = rank === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    haptic('light');
                    setRank(opt.value);
                  }}
                  className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                    selected
                      ? 'bg-[var(--accent)] border-[var(--accent)] text-[var(--on-accent)]'
                      : 'bg-[var(--bg)] border-[var(--border)] text-[var(--text)]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-[var(--text)]">
              Позиция за столом
            </span>
            {requirePosition && !position && (
              <span className="text-[11px] font-semibold text-amber-500">Обязательно</span>
            )}
          </div>
          <div className="grid grid-cols-3 gap-2">
            {PLAYER_POSITION_OPTIONS.map((opt) => {
              const selected = position === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    haptic('light');
                    setPosition(opt.value);
                  }}
                  className={`py-2.5 px-2 rounded-2xl text-xs font-semibold border flex flex-col items-center gap-1 transition-colors ${
                    selected
                      ? 'bg-[var(--accent)] border-[var(--accent)] text-[var(--on-accent)]'
                      : 'bg-[var(--bg)] border-[var(--border)] text-[var(--text)]'
                  }`}
                >
                  <span className="text-base leading-none">{opt.emoji}</span>
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </form>
    </Modal>
  );
};
