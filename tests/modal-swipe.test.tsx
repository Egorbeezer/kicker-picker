import React, { act } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { installTestDom } from './helpers/dom';

const bootDom = installTestDom();
const { createRoot } = await import('react-dom/client');
const { Modal } = await import('../src/components/Modal');
bootDom.cleanup();

function dispatchTouch(
  target: EventTarget,
  type: 'touchstart' | 'touchmove' | 'touchend' | 'touchcancel',
  x: number,
  y: number
) {
  const event = new window.Event(type, { bubbles: true, cancelable: true }) as unknown as TouchEvent;
  const touchPoint = { clientX: x, clientY: y, identifier: 1, target };
  Object.defineProperty(event, 'touches', {
    value: type === 'touchend' || type === 'touchcancel' ? [] : [touchPoint],
    configurable: true,
  });
  Object.defineProperty(event, 'changedTouches', {
    value: [touchPoint],
    configurable: true,
  });
  target.dispatchEvent(event as unknown as Event);
}

describe('Modal: закрытие вертикальным свайпом вниз', () => {
  let activeCleanup: (() => void) | null = null;

  afterEach(() => {
    activeCleanup?.();
    activeCleanup = null;
  });

  function mountModal(props: Partial<React.ComponentProps<typeof Modal>> = {}) {
    const dom = installTestDom();
    const container = document.getElementById('root')!;
    const root = createRoot(container);
    const onClose = props.onClose ?? vi.fn();

    act(() => {
      root.render(
        <Modal title="Тест" onClose={onClose} {...props}>
          <div data-testid="modal-content">Контент</div>
          <button type="button" className="touch-none" data-testid="no-swipe-handle">
            Ручка
          </button>
        </Modal>
      );
    });

    activeCleanup = () => {
      act(() => {
        root.unmount();
      });
      dom.cleanup();
    };

    const modalEl = container.querySelector('.modal') as HTMLDivElement;
    const bodyEl = container.querySelector('.modal-body') as HTMLDivElement;
    const grabberEl = container.querySelector('.modal-grabber') as HTMLDivElement | null;
    return { container, modalEl, bodyEl, grabberEl, onClose };
  }

  it('закрывает модалку при уверенном свайпе вниз', () => {
    const onClose = vi.fn();
    const { modalEl, grabberEl } = mountModal({ onClose });
    expect(grabberEl).not.toBeNull();

    act(() => {
      dispatchTouch(modalEl, 'touchstart', 150, 100);
      dispatchTouch(modalEl, 'touchmove', 150, 140);
      dispatchTouch(modalEl, 'touchmove', 150, 230);
      dispatchTouch(modalEl, 'touchend', 150, 230);
    });

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('не закрывает модалку при коротком свайпе вниз меньше порога', () => {
    const onClose = vi.fn();
    const { modalEl } = mountModal({ onClose });

    const nowSpy = vi.spyOn(performance, 'now');
    nowSpy.mockReturnValueOnce(1000).mockReturnValueOnce(1200).mockReturnValueOnce(1500);

    act(() => {
      dispatchTouch(modalEl, 'touchstart', 150, 100);
      dispatchTouch(modalEl, 'touchmove', 150, 120);
      dispatchTouch(modalEl, 'touchmove', 150, 130);
      dispatchTouch(modalEl, 'touchend', 150, 130);
    });

    nowSpy.mockRestore();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('не закрывает модалку при свайпе вверх', () => {
    const onClose = vi.fn();
    const { modalEl } = mountModal({ onClose });

    act(() => {
      dispatchTouch(modalEl, 'touchstart', 150, 200);
      dispatchTouch(modalEl, 'touchmove', 150, 100);
      dispatchTouch(modalEl, 'touchend', 150, 100);
    });

    expect(onClose).not.toHaveBeenCalled();
  });

  it('не закрывает модалку, если тело модалки прокручено вниз (scrollTop > 1)', () => {
    const onClose = vi.fn();
    const { container, bodyEl } = mountModal({ onClose });
    const contentEl = container.querySelector('[data-testid="modal-content"]') as HTMLElement;

    Object.defineProperty(bodyEl, 'scrollTop', { value: 40, configurable: true });

    act(() => {
      dispatchTouch(contentEl, 'touchstart', 150, 100);
      dispatchTouch(contentEl, 'touchmove', 150, 240);
      dispatchTouch(contentEl, 'touchend', 150, 240);
    });

    expect(onClose).not.toHaveBeenCalled();
  });

  it('не перехватывает свайп на элементах с .touch-none (например, drag-ручка таблицы)', () => {
    const onClose = vi.fn();
    const { container } = mountModal({ onClose });
    const handleEl = container.querySelector('[data-testid="no-swipe-handle"]') as HTMLElement;

    act(() => {
      dispatchTouch(handleEl, 'touchstart', 150, 100);
      dispatchTouch(handleEl, 'touchmove', 150, 240);
      dispatchTouch(handleEl, 'touchend', 150, 240);
    });

    expect(onClose).not.toHaveBeenCalled();
  });

  it('отключает свайп и скрывает grabber при swipeToClose={false}', () => {
    const onClose = vi.fn();
    const { modalEl, grabberEl } = mountModal({ onClose, swipeToClose: false });
    expect(grabberEl).toBeNull();

    act(() => {
      dispatchTouch(modalEl, 'touchstart', 150, 100);
      dispatchTouch(modalEl, 'touchmove', 150, 240);
      dispatchTouch(modalEl, 'touchend', 150, 240);
    });

    expect(onClose).not.toHaveBeenCalled();
  });
});
