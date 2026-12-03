import React, { useEffect, useId, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';

let openModals = 0;
let modalOpenTimer: ReturnType<typeof setTimeout> | null = null;

/**
 * Модальная карточка снизу экрана (портирована из gym-gym-app).
 * Управляет классом body.modal-open, чтобы нижнее меню скрывалось под открытой карточкой.
 */
export const Modal: React.FC<{
  title: ReactNode;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  hideClose?: boolean;
  closeLabel?: string;
  className?: string;
  swipeToClose?: boolean;
}> = ({
  title,
  onClose,
  children,
  footer,
  hideClose = false,
  closeLabel = 'Закрыть',
  className = '',
  swipeToClose = true,
}) => {
  const titleId = useId();
  const backdropRef = useRef<HTMLDivElement | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const headerRef = useRef<HTMLDivElement | null>(null);
  const grabberRef = useRef<HTMLDivElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const swipeToCloseRef = useRef(swipeToClose);
  swipeToCloseRef.current = swipeToClose;

  useEffect(() => {
    const prevFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (modalOpenTimer) {
      clearTimeout(modalOpenTimer);
      modalOpenTimer = null;
    }
    openModals += 1;
    document.body.classList.add('modal-open');

    const root = dialogRef.current;
    if (root && !root.contains(document.activeElement)) {
      const firstFocusable = root.querySelector<HTMLElement>(
        'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      );
      (firstFocusable || root).focus({ preventScroll: true });
    }

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCloseRef.current();
        return;
      }
      if (e.key === 'Tab' && dialogRef.current) {
        const focusables = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(
            'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
          )
        );
        if (focusables.length === 0) {
          e.preventDefault();
          return;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', onKey);

    let scrollTimer: ReturnType<typeof setTimeout> | null = null;
    const scrollFocusedField = () => {
      const el = document.activeElement;
      if (
        el instanceof HTMLElement &&
        dialogRef.current?.contains(el) &&
        (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT')
      ) {
        el.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
      }
    };
    const onFocusIn = (e: FocusEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')
      ) {
        scrollFocusedField();
        if (scrollTimer) clearTimeout(scrollTimer);
        scrollTimer = setTimeout(scrollFocusedField, 280);
      }
    };
    const onViewportResize = () => {
      scrollFocusedField();
    };
    root?.addEventListener('focusin', onFocusIn);
    window.visualViewport?.addEventListener('resize', onViewportResize);

    // Вертикальный свайп вниз для закрытия модального окна / bottom sheet
    const swipe = {
      active: false,
      dragging: false,
      inBody: false,
      startX: 0,
      startY: 0,
      lastTime: 0,
      currentDy: 0,
      velocityY: 0,
      pointerId: null as number | null,
    };
    let animTimer: ReturnType<typeof setTimeout> | null = null;
    let resetTimer: ReturnType<typeof setTimeout> | null = null;

    const clearAnimTimers = () => {
      if (animTimer) {
        clearTimeout(animTimer);
        animTimer = null;
      }
      if (resetTimer) {
        clearTimeout(resetTimer);
        resetTimer = null;
      }
    };

    const resetStyles = () => {
      if (dialogRef.current) {
        dialogRef.current.style.transition = '';
        dialogRef.current.style.transform = '';
      }
      if (backdropRef.current) {
        backdropRef.current.style.transition = '';
        backdropRef.current.style.opacity = '';
      }
    };

    const applyDrag = (dy: number) => {
      const clampedDy = Math.max(0, dy);
      const now = performance.now();
      const dt = now - swipe.lastTime;
      if (dt > 0) {
        swipe.velocityY = (clampedDy - swipe.currentDy) / dt;
      }
      swipe.lastTime = now;
      swipe.currentDy = clampedDy;

      if (dialogRef.current) {
        dialogRef.current.style.transition = 'none';
        dialogRef.current.style.transform = `translate3d(0, ${clampedDy}px, 0)`;
      }
      if (backdropRef.current) {
        const height = dialogRef.current?.offsetHeight || 360;
        const progress = Math.min(1, clampedDy / height);
        backdropRef.current.style.transition = 'none';
        backdropRef.current.style.opacity = String(Math.max(0.15, 1 - progress * 0.75));
      }
    };

    const finishDrag = () => {
      if (!swipe.active) return;
      const wasDragging = swipe.dragging;
      const dy = swipe.currentDy;
      const vy = swipe.velocityY;
      swipe.active = false;
      swipe.dragging = false;
      swipe.pointerId = null;

      if (!wasDragging) return;

      const dialog = dialogRef.current;
      const backdrop = backdropRef.current;
      const height = dialog?.offsetHeight || 0;
      const effectiveHeight = height || 320;
      const distanceThreshold = Math.min(140, Math.max(72, effectiveHeight * 0.28));
      const shouldClose = dy >= distanceThreshold || (dy >= 32 && vy > 0.45);

      clearAnimTimers();

      if (shouldClose) {
        if (height === 0) {
          // В тестовом окружении без layout (jsdom) закрываем синхронно
          resetStyles();
          onCloseRef.current();
          return;
        }
        if (dialog) {
          dialog.style.transition = 'transform 180ms ease-out';
          dialog.style.transform = `translate3d(0, ${height + 40}px, 0)`;
        }
        if (backdrop) {
          backdrop.style.transition = 'opacity 180ms ease-out';
          backdrop.style.opacity = '0';
        }
        animTimer = setTimeout(() => {
          animTimer = null;
          onCloseRef.current();
          // Если модалка заблокирована и не размонтировалась — вернуть на место
          resetTimer = setTimeout(() => {
            resetTimer = null;
            if (dialogRef.current) {
              dialogRef.current.style.transition = 'transform 200ms cubic-bezier(0.22, 1, 0.36, 1)';
              dialogRef.current.style.transform = 'translate3d(0, 0, 0)';
            }
            if (backdropRef.current) {
              backdropRef.current.style.transition = 'opacity 200ms ease';
              backdropRef.current.style.opacity = '1';
            }
            animTimer = setTimeout(resetStyles, 210);
          }, 80);
        }, 160);
      } else {
        if (dialog) {
          dialog.style.transition = 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)';
          dialog.style.transform = 'translate3d(0, 0, 0)';
        }
        if (backdrop) {
          backdrop.style.transition = 'opacity 220ms ease';
          backdrop.style.opacity = '1';
        }
        animTimer = setTimeout(() => {
          animTimer = null;
          resetStyles();
        }, 230);
      }
    };

    const onTouchStart = (e: TouchEvent) => {
      if (!swipeToCloseRef.current || e.touches.length !== 1) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('.touch-none, [data-no-swipe="true"], input[type="range"], select')) return;

      const bodyEl = bodyRef.current;
      const inBody = Boolean(bodyEl && target && bodyEl.contains(target));
      if (inBody && bodyEl && bodyEl.scrollTop > 1) return;

      clearAnimTimers();
      const touch = e.touches[0];
      swipe.active = true;
      swipe.dragging = false;
      swipe.inBody = inBody;
      swipe.startX = touch.clientX;
      swipe.startY = touch.clientY;
      swipe.lastTime = performance.now();
      swipe.currentDy = 0;
      swipe.velocityY = 0;
    };

    const onTouchMove = (e: TouchEvent) => {
      if (!swipe.active || e.touches.length !== 1) return;
      const touch = e.touches[0];
      const dx = touch.clientX - swipe.startX;
      const dy = touch.clientY - swipe.startY;

      if (!swipe.dragging) {
        if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
        if (dy <= 0 || Math.abs(dx) > dy) {
          swipe.active = false;
          return;
        }
        if (swipe.inBody && bodyRef.current && bodyRef.current.scrollTop > 1) {
          swipe.active = false;
          return;
        }
        swipe.dragging = true;
      }

      if (e.cancelable) e.preventDefault();
      applyDrag(dy);
    };

    const onTouchEnd = () => {
      finishDrag();
    };

    const onPointerDown = (e: PointerEvent) => {
      if (!swipeToCloseRef.current || e.pointerType === 'touch' || e.button !== 0) return;
      const target = e.target as HTMLElement | null;
      if (!target) return;
      const inGrabber = Boolean(grabberRef.current && grabberRef.current.contains(target));
      const inHeader = Boolean(headerRef.current && headerRef.current.contains(target));
      if (!inGrabber && !inHeader) return;
      if (target.closest('button, a, input, select, textarea, [data-no-swipe="true"]')) return;

      clearAnimTimers();
      swipe.active = true;
      swipe.dragging = false;
      swipe.inBody = false;
      swipe.startX = e.clientX;
      swipe.startY = e.clientY;
      swipe.lastTime = performance.now();
      swipe.currentDy = 0;
      swipe.velocityY = 0;
      swipe.pointerId = e.pointerId;
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!swipe.active || swipe.pointerId !== e.pointerId) return;
      const dx = e.clientX - swipe.startX;
      const dy = e.clientY - swipe.startY;

      if (!swipe.dragging) {
        if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
        if (dy <= 0 || Math.abs(dx) > dy) {
          swipe.active = false;
          swipe.pointerId = null;
          return;
        }
        swipe.dragging = true;
      }

      applyDrag(dy);
    };

    const onPointerUp = (e: PointerEvent) => {
      if (swipe.pointerId !== e.pointerId) return;
      finishDrag();
    };

    root?.addEventListener('touchstart', onTouchStart, { passive: true });
    root?.addEventListener('touchmove', onTouchMove, { passive: false });
    root?.addEventListener('touchend', onTouchEnd, { passive: true });
    root?.addEventListener('touchcancel', onTouchEnd, { passive: true });
    root?.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);

    return () => {
      window.removeEventListener('keydown', onKey);
      root?.removeEventListener('focusin', onFocusIn);
      window.visualViewport?.removeEventListener('resize', onViewportResize);
      root?.removeEventListener('touchstart', onTouchStart);
      root?.removeEventListener('touchmove', onTouchMove);
      root?.removeEventListener('touchend', onTouchEnd);
      root?.removeEventListener('touchcancel', onTouchEnd);
      root?.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      clearAnimTimers();
      if (scrollTimer) clearTimeout(scrollTimer);
      openModals = Math.max(0, openModals - 1);
      if (openModals === 0) {
        modalOpenTimer = setTimeout(() => {
          if (openModals === 0) {
            document.body.classList.remove('modal-open');
          }
          modalOpenTimer = null;
        }, 16);
      }
      if (prevFocused && prevFocused.isConnected) {
        prevFocused.focus({ preventScroll: true });
      }
    };
  }, []);

  return (
    <div
      ref={backdropRef}
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div ref={dialogRef} tabIndex={-1} className={`modal ${className}`.trim()}>
        {swipeToClose && (
          <div ref={grabberRef} className="modal-grabber" aria-hidden="true">
            <span className="modal-grabber-pill" />
          </div>
        )}
        <div ref={headerRef} className="modal-header">
          <div id={titleId} className="modal-title truncate">{title}</div>
          <button
            type="button"
            className="modal-cancel-btn"
            onClick={onClose}
            aria-label="Закрыть"
          >
            <X size={20} />
          </button>
        </div>
        <div ref={bodyRef} className="modal-body">{children}</div>
        {(footer || !hideClose) && (
          <div className="modal-footer">
            {footer}
            {!hideClose && (
              <button type="button" className="btn modal-close" onClick={onClose}>
                {closeLabel}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
