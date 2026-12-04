import React, { useState, useEffect, useMemo } from 'react';
import { BookmarkCheck, Check, ChevronRight, Search, Shuffle } from 'lucide-react';
import type { ClubPlayer, DypRole, PlayerPosition, PlayerRank, TournamentPlayer } from '../types';
import {
  getPositionLabel,
  getRankLabel,
  PLAYER_POSITION_OPTIONS,
  PLAYER_RANK_OPTIONS,
} from '../utils/playerMeta';
import { haptic } from '../utils/telegram';
import { Modal } from './Modal';

interface AddPlayersModalProps {
  open: boolean;
  busy: boolean;
  useBuckets: boolean;
  useRank?: boolean;
  usePosition?: boolean;
  clubPlayers: ClubPlayer[];
  existingNamesSet: Set<string>;
  onManageClubPlayer?: (params: {
    action: 'list' | 'add' | 'delete';
    id?: number;
    name?: string;
  }) => Promise<void>;
  onSubmit: (payload: {
    names?: string[];
    clubPlayerIds?: number[];
    shuffle: boolean;
    dypRole: DypRole;
    playerRank?: PlayerRank | null;
    playerPosition?: PlayerPosition | null;
    saveToClub: boolean;
  }) => Promise<void>;
  onClose: () => void;
}

export const AddPlayersModal: React.FC<AddPlayersModalProps> = ({
  open,
  busy,
  useBuckets,
  useRank = false,
  usePosition = false,
  clubPlayers,
  existingNamesSet,
  onSubmit,
  onClose,
}) => {
  const [rawNames, setRawNames] = useState('');
  const [guestRole, setGuestRole] = useState<DypRole>(null);
  const [guestRank, setGuestRank] = useState<PlayerRank | null>(null);
  const [guestPosition, setGuestPosition] = useState<PlayerPosition | null>(null);
  const [shuffleOrder, setShuffleOrder] = useState(true);
  const [saveToClub, setSaveToClub] = useState(true);
  const [selectedClubIds, setSelectedClubIds] = useState<number[]>([]);
  const [clubPickerOpen, setClubPickerOpen] = useState(false);
  const [draftClubIds, setDraftClubIds] = useState<number[]>([]);
  const [clubSearch, setClubSearch] = useState('');

  useEffect(() => {
    if (open) {
      setRawNames('');
      setGuestRole(null);
      setGuestRank(null);
      setGuestPosition(null);
      setShuffleOrder(true);
      setSaveToClub(true);
      setSelectedClubIds([]);
      setClubPickerOpen(false);
      setDraftClubIds([]);
      setClubSearch('');
    }
  }, [open]);

  const filteredClubPlayers = useMemo(() => {
    const q = clubSearch.trim().toLowerCase();
    if (!q) return clubPlayers;
    return clubPlayers.filter((cp) => cp.name.toLowerCase().includes(q));
  }, [clubPlayers, clubSearch]);

  if (!open) return null;

  const parsedLines = rawNames
    .split(/[\n,;]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const parsedPreviewCount = parsedLines.length + selectedClubIds.length;

  const openClubPicker = () => {
    haptic('light');
    setDraftClubIds(selectedClubIds);
    setClubSearch('');
    setClubPickerOpen(true);
  };

  const toggleDraftClubId = (id: number) => {
    haptic('light');
    setDraftClubIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const applyClubPicker = () => {
    haptic('light');
    setSelectedClubIds(draftClubIds);
    setClubPickerOpen(false);
  };

  const handleBulkAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (parsedLines.length === 0 && selectedClubIds.length === 0) return;
    await onSubmit({
      names: parsedLines.length > 0 ? parsedLines : undefined,
      clubPlayerIds: selectedClubIds.length > 0 ? selectedClubIds : undefined,
      shuffle: shuffleOrder,
      dypRole: useBuckets ? guestRole : null,
      playerRank: useRank ? guestRank : null,
      playerPosition: usePosition ? guestPosition : null,
      saveToClub,
    });
    onClose();
  };

  if (clubPickerOpen) {
    return (
      <Modal
        title="Выбрать из базы игроков"
        onClose={() => setClubPickerOpen(false)}
        hideClose
        footer={
          <div className="btn-row">
            <button
              type="button"
              onClick={() => setClubPickerOpen(false)}
              className="btn btn-ghost"
            >
              Отмена
            </button>
            <button
              type="button"
              onClick={applyClubPicker}
              className="btn btn-primary"
            >
              Готово{draftClubIds.length > 0 ? ` (${draftClubIds.length})` : ''}
            </button>
          </div>
        }
      >
        <div className="space-y-3">
          {clubPlayers.length > 6 && (
            <div className="relative">
              <Search
                size={15}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)] pointer-events-none"
              />
              <input
                type="text"
                value={clubSearch}
                onChange={(e) => setClubSearch(e.target.value)}
                placeholder="Поиск по имени..."
                className="w-full pl-9 pr-3 py-2 text-sm rounded-xl bg-[var(--bg)] border border-[var(--border)] text-[var(--text)]"
              />
            </div>
          )}

          {filteredClubPlayers.length === 0 ? (
            <div className="py-6 text-center text-xs text-[var(--muted)]">
              Никого не найдено
            </div>
          ) : (
            <div className="max-h-[52vh] overflow-y-auto divide-y divide-[var(--border)] -mx-1 px-1">
              {filteredClubPlayers.map((cp) => {
                const alreadyAdded = existingNamesSet.has(cp.name.trim().toLowerCase());
                const checked = draftClubIds.includes(cp.id);

                return (
                  <button
                    key={cp.id}
                    type="button"
                    disabled={alreadyAdded}
                    onClick={() => toggleDraftClubId(cp.id)}
                    className={`w-full flex items-center gap-3 py-2.5 text-left ${
                      alreadyAdded ? 'opacity-50' : ''
                    }`}
                  >
                    <span
                      className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                        alreadyAdded
                          ? 'bg-[var(--bg)] border-[var(--border)] text-[var(--muted)]'
                          : checked
                            ? 'bg-[#2ea6ff] border-[#2ea6ff] text-white'
                            : 'bg-[var(--bg)] border-[var(--border)]'
                      }`}
                      aria-hidden="true"
                    >
                      {(checked || alreadyAdded) && <Check size={13} strokeWidth={2.8} />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-[var(--text)] truncate">
                          {cp.name}
                        </span>
                        {alreadyAdded && (
                          <span className="text-[11px] font-medium text-[var(--muted)] shrink-0">
                            Уже в турнире
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-[var(--muted)] mt-0.5 truncate">
                        Ранг: <span className="font-medium text-[var(--text)]">{getRankLabel(cp.playerRank)}</span>
                        {' · '}
                        Позиция: <span className="font-medium text-[var(--text)]">{getPositionLabel(cp.playerPosition)}</span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </Modal>
    );
  }

  return (
    <Modal
      title="Добавить участников"
      onClose={onClose}
      hideClose
      footer={
        <div className="btn-row">
          <button type="button" onClick={onClose} className="btn btn-ghost">
            Отмена
          </button>
          <button
            type="submit"
            form="bulk-add-form"
            disabled={busy || parsedPreviewCount === 0}
            className="btn btn-primary"
          >
            Добавить ({parsedPreviewCount})
          </button>
        </div>
      }
    >
      <form id="bulk-add-form" onSubmit={handleBulkAdd} className="space-y-3">
        {clubPlayers.length > 0 && (
          <button
            type="button"
            onClick={openClubPicker}
            className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-2xl bg-[var(--bg)] border border-[var(--border)] text-left active:scale-[0.99] transition-transform"
          >
            <span className="flex items-center gap-2 text-sm font-semibold text-[var(--text)]">
              <BookmarkCheck size={16} className="text-[#2ea6ff] shrink-0" />
              Выбрать из базы игроков
            </span>
            <span className="flex items-center gap-1.5 shrink-0">
              {selectedClubIds.length > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-[#2ea6ff] text-white text-xs font-bold tabular-nums">
                  {selectedClubIds.length}
                </span>
              )}
              <ChevronRight size={16} className="text-[var(--muted)]" />
            </span>
          </button>
        )}

        <div>
          <label className="text-xs text-[var(--muted)] block mb-1.5">
            Новые имена (по одному на строку или через запятую)
          </label>
          <textarea
            rows={3}
            placeholder={'Например:\nМакс\nОля\nСаша, Дима'}
            value={rawNames}
            onChange={(e) => setRawNames(e.target.value)}
            className="w-full bg-[var(--bg)] border border-[var(--border-strong)] rounded-2xl px-3 py-2.5 text-sm text-[var(--text)] outline-none focus:border-[#2ea6ff] resize-none"
          />
        </div>

        {useBuckets && (
          <div>
            <div className="text-xs font-medium text-[var(--muted)] mb-1.5">
              Корзина для новых участников
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {([null, 'A', 'B'] as DypRole[]).map((roleOpt) => (
                <button
                  key={String(roleOpt)}
                  type="button"
                  onClick={() => setGuestRole(roleOpt)}
                  className={`py-2 rounded-2xl text-xs font-bold border ${
                    guestRole === roleOpt
                      ? 'bg-[#2ea6ff] border-[#2ea6ff] text-white'
                      : 'bg-[var(--bg)] border-[var(--border)] text-[var(--muted)]'
                  }`}
                >
                  {roleOpt === 'A' ? 'Корзина A' : roleOpt === 'B' ? 'Корзина B' : 'Без корзины'}
                </button>
              ))}
            </div>
          </div>
        )}

        {useRank && (
          <div>
            <div className="text-xs font-medium text-[var(--muted)] mb-1.5">
              Ранг новых игроков (опционально)
            </div>
            <div className="flex flex-wrap gap-1.5">
              {PLAYER_RANK_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setGuestRank((prev) => (prev === opt.value ? null : opt.value))}
                  className={`px-2.5 py-1 rounded-full text-xs font-semibold border ${
                    guestRank === opt.value
                      ? 'bg-[#2ea6ff] border-[#2ea6ff] text-white'
                      : 'bg-[var(--bg)] border-[var(--border)] text-[var(--muted)]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {usePosition && (
          <div>
            <div className="text-xs font-medium text-[var(--muted)] mb-1.5">
              Позиция новых игроков (опционально)
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {PLAYER_POSITION_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setGuestPosition((prev) => (prev === opt.value ? null : opt.value))}
                  className={`py-2 rounded-2xl text-xs font-bold border ${
                    guestPosition === opt.value
                      ? 'bg-[#2ea6ff] border-[#2ea6ff] text-white'
                      : 'bg-[var(--bg)] border-[var(--border)] text-[var(--muted)]'
                  }`}
                >
                  {opt.emoji} {opt.shortLabel}
                </button>
              ))}
            </div>
          </div>
        )}

        <label className="flex items-center justify-between gap-2 bg-[var(--bg)] border border-[var(--border)] rounded-2xl px-3 py-2 cursor-pointer">
          <span className="flex items-center gap-2 text-xs text-[var(--text)]">
            <Shuffle size={14} className="text-[#2ea6ff]" />
            Перемешать порядок при добавлении
          </span>
          <input
            type="checkbox"
            checked={shuffleOrder}
            onChange={(e) => setShuffleOrder(e.target.checked)}
            className="w-4 h-4 accent-[#2ea6ff]"
          />
        </label>

        <label className="flex items-center justify-between gap-2 bg-[var(--bg)] border border-[var(--border)] rounded-2xl px-3 py-2 cursor-pointer">
          <span className="flex items-center gap-2 text-xs text-[var(--text)]">
            <BookmarkCheck size={14} className="text-emerald-500" />
            Сохранить новых игроков в постоянный список
          </span>
          <input
            type="checkbox"
            checked={saveToClub}
            onChange={(e) => setSaveToClub(e.target.checked)}
            className="w-4 h-4 accent-[#2ea6ff]"
          />
        </label>
      </form>
    </Modal>
  );
};

interface RenamePlayerModalProps {
  player: TournamentPlayer | null;
  busy: boolean;
  onSubmit: (playerId: number, name: string) => Promise<void>;
  onClose: () => void;
}

export const RenamePlayerModal: React.FC<RenamePlayerModalProps> = ({
  player,
  busy,
  onSubmit,
  onClose,
}) => {
  const [renameValue, setRenameValue] = useState(player?.name || '');

  useEffect(() => {
    setRenameValue(player?.name || '');
  }, [player]);

  if (!player) return null;

  const handleRenameSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renameValue.trim()) return;
    await onSubmit(player.id, renameValue.trim());
    onClose();
  };

  return (
    <Modal
      title="Переименовать участника"
      onClose={onClose}
      footer={
        <div className="btn-row">
          <button type="button" onClick={onClose} className="btn btn-ghost">
            Отмена
          </button>
          <button
            type="submit"
            form="rename-player-form"
            disabled={busy || !renameValue.trim()}
            className="btn btn-primary"
          >
            Сохранить
          </button>
        </div>
      }
    >
      <form id="rename-player-form" onSubmit={handleRenameSubmit}>
        <input
          type="text"
          value={renameValue}
          onChange={(e) => setRenameValue(e.target.value)}
          placeholder="Имя игрока"
          autoFocus
          className="w-full bg-[var(--bg)] border border-[var(--border-strong)] rounded-2xl px-3.5 py-2.5 text-sm text-[var(--text)] outline-none focus:border-[#2ea6ff]"
        />
      </form>
    </Modal>
  );
};

interface SubstitutePlayerModalProps {
  player: TournamentPlayer | null;
  clubPlayers: ClubPlayer[];
  tournamentPlayers?: TournamentPlayer[];
  busy: boolean;
  onSubmit: (
    playerId: number,
    name: string,
    tgId: number | null,
    replacementPlayerId?: number | null
  ) => Promise<void>;
  onClose: () => void;
}

export const SubstitutePlayerModal: React.FC<SubstitutePlayerModalProps> = ({
  player,
  clubPlayers,
  tournamentPlayers = [],
  busy,
  onSubmit,
  onClose,
}) => {
  const [subName, setSubName] = useState('');
  const [subTgId, setSubTgId] = useState<number | null>(null);
  const [subPlayerId, setSubPlayerId] = useState<number | null>(null);

  useEffect(() => {
    setSubName('');
    setSubTgId(null);
    setSubPlayerId(null);
  }, [player]);

  if (!player) return null;

  const candidateParticipants = tournamentPlayers.filter((tp) => tp.id !== player.id);
  const participantNameSet = new Set(
    candidateParticipants.map((tp) => tp.name.trim().toLowerCase())
  );
  const candidateClubPlayers = clubPlayers.filter(
    (cp) => !participantNameSet.has(cp.name.trim().toLowerCase())
  );

  const handleSubstituteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subName.trim()) return;
    await onSubmit(player.id, subName.trim(), subTgId, subPlayerId);
    onClose();
  };

  return (
    <Modal
      title={`Заменить: ${player.name}`}
      onClose={onClose}
      footer={
        <div className="btn-row">
          <button type="button" onClick={onClose} className="btn btn-ghost">
            Отмена
          </button>
          <button
            type="submit"
            form="sub-player-form"
            disabled={busy || !subName.trim()}
            className="btn btn-primary"
          >
            Заменить
          </button>
        </div>
      }
    >
      <form id="sub-player-form" onSubmit={handleSubstituteSubmit} className="space-y-3">
        <p className="text-xs text-[var(--muted)] leading-relaxed">
          Новый игрок займёт место <strong className="text-[var(--text)]">{player.name}</strong> во
          всех текущих матчах и сетке плей-офф, не ломая турнир.
        </p>

        {candidateParticipants.length > 0 && (
          <div className="space-y-1">
            <div className="text-[11px] font-semibold text-[var(--muted)]">Участники турнира</div>
            <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
              {candidateParticipants.map((tp) => {
                const selected = subPlayerId === tp.id;
                return (
                  <button
                    key={tp.id}
                    type="button"
                    onClick={() => {
                      setSubName(tp.name);
                      setSubTgId(tp.tgId ?? null);
                      setSubPlayerId(tp.id);
                    }}
                    className={`px-2.5 py-1 rounded-full border text-xs font-semibold ${
                      selected
                        ? 'bg-[#2ea6ff] border-[#2ea6ff] text-white'
                        : 'bg-[var(--bg)] border-[var(--border)] text-[var(--text)] hover:border-[#2ea6ff]'
                    }`}
                  >
                    {tp.name}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {candidateClubPlayers.length > 0 && (
          <div className="space-y-1">
            <div className="text-[11px] font-semibold text-[var(--muted)]">Из базы игроков</div>
            <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
              {candidateClubPlayers.map((cp) => {
                const selected = !subPlayerId && subName === cp.name;
                return (
                  <button
                    key={cp.id}
                    type="button"
                    onClick={() => {
                      setSubName(cp.name);
                      setSubTgId(cp.tgId ?? null);
                      setSubPlayerId(null);
                    }}
                    className={`px-2.5 py-1 rounded-full border text-xs font-semibold ${
                      selected
                        ? 'bg-[#2ea6ff] border-[#2ea6ff] text-white'
                        : 'bg-[var(--bg)] border-[var(--border)] text-[var(--text)] hover:border-[#2ea6ff]'
                    }`}
                  >
                    {cp.name}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <input
          type="text"
          value={subName}
          onChange={(e) => {
            setSubName(e.target.value);
            setSubTgId(null);
            setSubPlayerId(null);
          }}
          placeholder="Имя игрока на замену"
          autoFocus
          className="w-full bg-[var(--bg)] border border-[var(--border-strong)] rounded-2xl px-3.5 py-2.5 text-sm text-[var(--text)] outline-none focus:border-[#2ea6ff]"
        />
      </form>
    </Modal>
  );
};
