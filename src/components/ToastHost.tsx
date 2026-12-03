import React from 'react';
import { CheckCircle2, ChevronRight } from 'lucide-react';
import { haptic } from '../utils/telegram';
import { dismissToast, useToasts } from '../utils/toast';

/**
 * Контейнер всплывающих уведомлений (из библиотеки компонентов gym-gym-app).
 */
export const ToastHost: React.FC = () => {
  const items = useToasts();
  return (
    <div className="toast toast-center app-toast" role="status" aria-live="polite">
      {items.map((item) => {
        const isClickable = typeof item.onClick === 'function';
        const className = `${item.leaving ? 'toast-item is-leaving' : 'toast-item'}${
          item.variant === 'success' ? ' !border-[var(--ok)]/50' : ''
        }${isClickable ? ' toast-clickable' : ''}`;
        const content = (
          <span className="inline-flex items-center justify-center gap-2">
            {item.variant === 'success' && (
              <CheckCircle2 size={20} className="text-[var(--ok)] shrink-0" aria-hidden="true" />
            )}
            <span>{item.text}</span>
            {isClickable && (
              <ChevronRight size={16} className="text-[var(--muted)] shrink-0" aria-hidden="true" />
            )}
          </span>
        );

        if (isClickable) {
          return (
            <button
              key={item.id}
              type="button"
              className={className}
              data-toast={item.variant === 'success' ? 'success' : 'message'}
              onClick={() => {
                haptic('light');
                const action = item.onClick;
                dismissToast(item.id);
                action?.();
              }}
            >
              {content}
            </button>
          );
        }

        return (
          <div
            key={item.id}
            className={className}
            data-toast={item.variant === 'success' ? 'success' : 'message'}
          >
            {content}
          </div>
        );
      })}
    </div>
  );
};
