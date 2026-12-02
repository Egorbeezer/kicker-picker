import React from 'react';
import { CheckCircle2 } from 'lucide-react';
import { useToasts } from '../utils/toast';

/**
 * Контейнер всплывающих уведомлений (из библиотеки компонентов gym-gym-app).
 */
export const ToastHost: React.FC = () => {
  const items = useToasts();
  return (
    <div className="toast toast-center app-toast" role="status" aria-live="polite">
      {items.map((item) => (
        <div
          key={item.id}
          className={`${item.leaving ? 'toast-item is-leaving' : 'toast-item'}${
            item.variant === 'success' ? ' !border-[var(--ok)]/50' : ''
          }`}
          data-toast={item.variant === 'success' ? 'success' : 'message'}
        >
          <span className="inline-flex items-center justify-center gap-2">
            {item.variant === 'success' && (
              <CheckCircle2 size={20} className="text-[var(--ok)] shrink-0" aria-hidden="true" />
            )}
            <span>{item.text}</span>
          </span>
        </div>
      ))}
    </div>
  );
};
