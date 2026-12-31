import { useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import type { PointerEvent } from 'react';
import type { GhatEngine } from '../world/GhatEngine';

function subscribe(change: () => void) {
  window.addEventListener('resize', change);
  return () => window.removeEventListener('resize', change);
}

function layout() {
  const { innerWidth: w, innerHeight: h } = window;
  if (w > 760 && (w > 960 || h > 540)) return null;
  return w > h ? 'landscape' : 'portrait';
}

export function useTouchLayout() {
  return useSyncExternalStore(subscribe, layout);
}

/** Each finger owns its original input, even if the action under it changes. */
export function useHeldButtons(engine: GhatEngine | null, layout: string | null) {
  const held = useRef(new Map<number, { code: string; button: HTMLButtonElement }>()).current;
  // A checkpoint can release a turn or dive while the throttle finger stays down.
  useLayoutEffect(() => {
    for (const [id, { code, button }] of held) {
      if (engine?.isInputDown(code)) continue;
      button.removeAttribute('data-down');
      held.delete(id);
    }
  });
  useLayoutEffect(() => {
    function clear() {
      for (const { code, button } of held.values()) {
        button.removeAttribute('data-down');
        engine?.setInput(code, false);
      }
      held.clear();
    }
    window.addEventListener('blur', clear);
    return () => {
      window.removeEventListener('blur', clear);
      clear();
    };
  }, [held, engine, layout]);
  function release(event: PointerEvent<HTMLButtonElement>) {
    const key = held.get(event.pointerId);
    if (!key) return;
    held.delete(event.pointerId);
    if ([...held.values()].some(other => other.code === key.code)) return;
    key.button.removeAttribute('data-down');
    engine?.setInput(key.code, false);
  }
  return (code: string) => ({
    onPointerDown(event: PointerEvent<HTMLButtonElement>) {
      const button = event.currentTarget;
      button.setPointerCapture(event.pointerId);
      button.dataset.down = '1';
      held.set(event.pointerId, { code, button });
      engine?.setInput(code, true);
    },
    onPointerUp: release, onPointerCancel: release, onLostPointerCapture: release,
  });
}
