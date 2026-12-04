import React, { useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Eye, EyeOff, GripVertical, Power } from 'lucide-react';
import type { TableColumnConfig, TableColumnKey } from '../types';
import { haptic } from '../utils/telegram';
import { TieBreakersTooltip } from './InfoTooltip';
import { Modal } from './Modal';

export interface TableColumnMeta {
  key: TableColumnKey;
  label: string;
  shortLabel: string;
  defaultSort: boolean;
  defaultVisible: boolean;
  widthClass: string;
}

interface Props {
  config: TableColumnConfig[];
  metaByKey: Map<TableColumnKey, TableColumnMeta>;
  busy: boolean;
  onChange: (next: TableColumnConfig[]) => void;
  onResetDefault: () => void;
  onSave: (payload: TableColumnConfig[]) => Promise<void>;
  onClose: () => void;
}

export const TableConfigModal: React.FC<Props> = ({
  config,
  metaByKey,
  busy,
  onChange,
  onResetDefault,
  onSave,
  onClose,
}) => {
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);
  const [pointerDragKey, setPointerDragKey] = useState<TableColumnKey | null>(null);
  const [dragOffsetY, setDragOffsetY] = useState(0);
  const listRef = useRef<HTMLDivElement | null>(null);
  const dragStateRef = useRef<{
    key: TableColumnKey;
    index: number;
    anchorY: number;
    step: number;
    items: TableColumnConfig[];
  } | null>(null);

  const moveRow = (index: number, delta: number) => {
    const nextIdx = index + delta;
    if (nextIdx < 0 || nextIdx >= config.length) return;
    const copy = [...config];
    [copy[index], copy[nextIdx]] = [copy[nextIdx], copy[index]];
    onChange(copy);
  };

  const reorderRow = (fromIdx: number, toIdx: number) => {
    if (fromIdx === toIdx) return;
    if (fromIdx < 0 || fromIdx >= config.length || toIdx < 0 || toIdx >= config.length) return;
    const copy = [...config];
    const [moved] = copy.splice(fromIdx, 1);
    copy.splice(toIdx, 0, moved);
    onChange(copy);
  };

  const measureStepHeight = (): number => {
    const rows = listRef.current?.querySelectorAll<HTMLElement>('[data-col-idx]');
    if (!rows || rows.length === 0) return 52;
    if (rows.length >= 2) {
      const r0 = rows[0].getBoundingClientRect();
      const r1 = rows[1].getBoundingClientRect();
      const delta = r1.top - r0.top;
      if (delta > 0) return delta;
    }
    const h = rows[0].getBoundingClientRect().height;
    return h > 0 ? h + 8 : 52;
  };

  const endPointerDrag = () => {
    dragStateRef.current = null;
    setPointerDragKey(null);
    setDragOffsetY(0);
    setDragIndex(null);
    setDragOverIndex(null);
  };

  return (
    <Modal
      title="Настройки таблицы"
      onClose={onClose}
      hideClose
      footer={
        <div className="btn-row">
          <button type="button" onClick={onResetDefault} className="btn btn-ghost">
            По умолчанию
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              await onSave(config);
            }}
            className="btn btn-primary"
          >
            Сохранить
          </button>
        </div>
      }
    >
      <div ref={listRef} className="space-y-2 select-none">
        <div className="flex items-center justify-between text-[11px] text-[var(--muted)] pb-1">
          <span>Зажмите (⋮⋮) и тяните для изменения приоритета</span>
          <TieBreakersTooltip />
        </div>
        {config.map((col, idx) => {
          const meta = metaByKey.get(col.key);
          const isPointerDragging = pointerDragKey === col.key;
          const isHtmlDragging = pointerDragKey === null && dragIndex === idx;
          const isDropTarget =
            pointerDragKey === null &&
            dragOverIndex === idx &&
            dragIndex !== null &&
            dragIndex !== idx;
          return (
            <div
              key={col.key}
              data-col-idx={idx}
              data-testid={`col-row-${col.key}`}
              draggable={pointerDragKey === null}
              onDragStart={(e) => {
                if (pointerDragKey !== null) {
                  e.preventDefault();
                  return;
                }
                setDragIndex(idx);
                setDragOverIndex(idx);
                e.dataTransfer?.setData('text/plain', String(idx));
                if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
              }}
              onDragOver={(e) => {
                e.preventDefault();
                if (dragOverIndex !== idx) setDragOverIndex(idx);
              }}
              onDrop={(e) => {
                e.preventDefault();
                const fromRaw = e.dataTransfer?.getData('text/plain');
                const fromIdx =
                  dragIndex ?? (fromRaw !== undefined && fromRaw !== '' ? Number(fromRaw) : idx);
                reorderRow(fromIdx, idx);
                setDragIndex(null);
                setDragOverIndex(null);
              }}
              onDragEnd={() => {
                setDragIndex(null);
                setDragOverIndex(null);
              }}
              style={
                isPointerDragging
                  ? {
                      transform: `translate3d(0, ${dragOffsetY}px, 0) scale(1.02)`,
                      zIndex: 20,
                      position: 'relative',
                      boxShadow: '0 12px 28px -6px rgba(0, 0, 0, 0.38)',
                      transition: 'none',
                    }
                  : {
                      transition: 'transform 150ms cubic-bezier(0.2, 0, 0, 1), border-color 150ms ease',
                    }
              }
              className={`flex items-center justify-between border rounded-2xl px-2.5 py-2 ${
                isPointerDragging
                  ? 'bg-[var(--card)] border-[#2ea6ff]'
                  : isHtmlDragging
                    ? 'bg-[var(--bg)] opacity-50 border-[#2ea6ff]'
                    : isDropTarget
                      ? 'border-[#2ea6ff] bg-[#2ea6ff]/10'
                      : 'bg-[var(--bg)] border-[var(--border-strong)]'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0 pr-2">
                <button
                  type="button"
                  data-testid={`col-drag-handle-${col.key}`}
                  aria-label={`Перетащить ${meta?.label}`}
                  onTouchStart={(e) => e.stopPropagation()}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    const step = measureStepHeight();
                    dragStateRef.current = {
                      key: col.key,
                      index: idx,
                      anchorY: e.clientY,
                      step,
                      items: [...config],
                    };
                    setPointerDragKey(col.key);
                    setDragOffsetY(0);
                    setDragIndex(idx);
                    setDragOverIndex(idx);
                    haptic('light');
                    const startTarget = e.currentTarget;
                    if (startTarget.setPointerCapture) {
                      try {
                        startTarget.setPointerCapture(e.pointerId);
                      } catch {}
                    }
                  }}
                  onPointerMove={(e) => {
                    const state = dragStateRef.current;
                    if (!state) return;
                    let deltaY = e.clientY - state.anchorY;
                    let currentIdx = state.index;
                    let moved = false;

                    while (deltaY > state.step * 0.55 && currentIdx < state.items.length - 1) {
                      const next = [...state.items];
                      [next[currentIdx], next[currentIdx + 1]] = [
                        next[currentIdx + 1],
                        next[currentIdx],
                      ];
                      state.items = next;
                      currentIdx += 1;
                      state.anchorY += state.step;
                      deltaY = e.clientY - state.anchorY;
                      moved = true;
                    }

                    while (deltaY < -state.step * 0.55 && currentIdx > 0) {
                      const next = [...state.items];
                      [next[currentIdx], next[currentIdx - 1]] = [
                        next[currentIdx - 1],
                        next[currentIdx],
                      ];
                      state.items = next;
                      currentIdx -= 1;
                      state.anchorY -= state.step;
                      deltaY = e.clientY - state.anchorY;
                      moved = true;
                    }

                    if (moved) {
                      state.index = currentIdx;
                      setDragIndex(currentIdx);
                      setDragOverIndex(currentIdx);
                      onChange(state.items);
                      haptic('light');
                    }

                    const clampedY =
                      currentIdx === 0 && deltaY < -14
                        ? -14
                        : currentIdx === state.items.length - 1 && deltaY > 14
                          ? 14
                          : deltaY;
                    setDragOffsetY(clampedY);
                  }}
                  onPointerUp={endPointerDrag}
                  onPointerCancel={endPointerDrag}
                  className="p-1.5 rounded-xl text-[var(--muted)] hover:text-[var(--text)] cursor-grab active:cursor-grabbing touch-none shrink-0"
                  title="Перетащите для смены порядка"
                >
                  <GripVertical size={16} />
                </button>
                <span className="text-xs sm:text-sm font-medium text-[var(--text)] truncate">
                  {meta?.label}
                </span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    onChange(config.map((c, i) => (i === idx ? { ...c, sort: !c.sort } : c)))
                  }
                  className={`p-1.5 rounded-xl transition-colors ${
                    col.sort ? 'text-[#2ea6ff] bg-[#2ea6ff]/15' : 'text-[var(--muted)] opacity-50'
                  }`}
                  title="Учитывать в сортировке"
                  aria-label={`Сортировка: ${meta?.label}`}
                >
                  <Power size={15} />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onChange(config.map((c, i) => (i === idx ? { ...c, visible: !c.visible } : c)))
                  }
                  className={`p-1.5 rounded-xl transition-colors ${
                    col.visible
                      ? 'text-[var(--text)] bg-[var(--card)]'
                      : 'text-[var(--muted)] opacity-50'
                  }`}
                  title="Показывать столбец"
                  aria-label={`Видимость: ${meta?.label}`}
                >
                  {col.visible ? <Eye size={15} /> : <EyeOff size={15} />}
                </button>
                <div className="flex flex-col">
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => moveRow(idx, -1)}
                    aria-label={`Переместить ${meta?.label} выше`}
                    className="text-[var(--muted)] disabled:opacity-25 p-0.5"
                  >
                    <ArrowUp size={12} />
                  </button>
                  <button
                    type="button"
                    disabled={idx === config.length - 1}
                    onClick={() => moveRow(idx, 1)}
                    aria-label={`Переместить ${meta?.label} ниже`}
                    className="text-[var(--muted)] disabled:opacity-25 p-0.5"
                  >
                    <ArrowDown size={12} />
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </Modal>
  );
};
