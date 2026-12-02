import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { installTestDom } from './helpers/dom';
import { ToastHost } from '../src/components/ToastHost';
import { notify } from '../src/utils/telegram';

const cleanups: Array<() => void> = [];

describe('notify default haptic and centered success toast', () => {
  afterEach(() => {
    while (cleanups.length) {
      cleanups.pop()?.();
    }
    vi.restoreAllMocks();
  });

  it('triggers success haptic and renders centered success toast by default', async () => {
    const { cleanup } = installTestDom();
    cleanups.push(cleanup);

    const notificationOccurred = vi.fn();
    const impactOccurred = vi.fn();
    (window as { Telegram?: unknown }).Telegram = {
      WebApp: {
        HapticFeedback: {
          notificationOccurred,
          impactOccurred,
        },
      },
    };

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    cleanups.push(() => root.unmount());

    await act(async () => {
      root.render(<ToastHost />);
    });

    await act(async () => {
      notify('Настройки сохранены');
    });

    expect(notificationOccurred).toHaveBeenCalledTimes(1);
    expect(notificationOccurred).toHaveBeenCalledWith('success');
    expect(impactOccurred).not.toHaveBeenCalled();

    const toastEl = container.querySelector('[data-toast]');
    expect(toastEl?.textContent).toContain('Настройки сохранены');
    expect(toastEl?.getAttribute('data-toast')).toBe('success');
    expect(toastEl?.closest('.toast-center')).not.toBeNull();
  });

  it('triggers error haptic and default toast variant when explicitly specified', async () => {
    const { cleanup } = installTestDom();
    cleanups.push(cleanup);

    const notificationOccurred = vi.fn();
    const impactOccurred = vi.fn();
    (window as { Telegram?: unknown }).Telegram = {
      WebApp: {
        HapticFeedback: {
          notificationOccurred,
          impactOccurred,
        },
      },
    };

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    cleanups.push(() => root.unmount());

    await act(async () => {
      root.render(<ToastHost />);
    });

    await act(async () => {
      notify('Ошибка сохранения', { variant: 'default', haptic: 'error' });
    });

    expect(notificationOccurred).toHaveBeenCalledTimes(1);
    expect(notificationOccurred).toHaveBeenCalledWith('error');

    const toasts = Array.from(container.querySelectorAll('[data-toast]'));
    const errToast = toasts.find((el) => el.textContent?.includes('Ошибка сохранения'));
    expect(errToast?.getAttribute('data-toast')).toBe('message');
  });

  it('supports suppressing haptic feedback when haptic is false', async () => {
    const { cleanup } = installTestDom();
    cleanups.push(cleanup);

    const notificationOccurred = vi.fn();
    const impactOccurred = vi.fn();
    (window as { Telegram?: unknown }).Telegram = {
      WebApp: {
        HapticFeedback: {
          notificationOccurred,
          impactOccurred,
        },
      },
    };

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    cleanups.push(() => root.unmount());

    await act(async () => {
      root.render(<ToastHost />);
    });

    await act(async () => {
      notify('Тихое сообщение', { variant: 'default', haptic: false });
    });

    expect(notificationOccurred).not.toHaveBeenCalled();
    expect(impactOccurred).not.toHaveBeenCalled();
    expect(container.textContent).toContain('Тихое сообщение');
  });
});
