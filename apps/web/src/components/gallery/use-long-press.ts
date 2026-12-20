import { useCallback, useEffect, useRef } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';

const LONG_PRESS_MS = 480;
const MOVE_TOLERANCE_PX = 10;

/**
 * 触屏长按：按住约 0.5 秒不动触发 onLongPress，并吞掉随后的那次 click（不把长按当成打开）。
 * 只响应 touch / pen 指针；鼠标没有长按。
 */
export function useLongPress(onLongPress: () => void) {
  const timer = useRef<number | null>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const fired = useRef(false);
  const callback = useRef(onLongPress);
  useEffect(() => {
    callback.current = onLongPress;
  }, [onLongPress]);

  const cancel = useCallback(() => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
    start.current = null;
  }, []);

  useEffect(() => cancel, [cancel]);

  const onPointerDown = useCallback((event: ReactPointerEvent) => {
    if (event.pointerType === 'mouse') return;
    cancel();
    fired.current = false;
    start.current = { x: event.clientX, y: event.clientY };
    timer.current = window.setTimeout(() => {
      timer.current = null;
      fired.current = true;
      try {
        navigator.vibrate?.(10);
      } catch {
        // ignore
      }
      callback.current();
    }, LONG_PRESS_MS);
  }, [cancel]);

  const onPointerMove = useCallback((event: ReactPointerEvent) => {
    const origin = start.current;
    if (!origin) return;
    if (Math.hypot(event.clientX - origin.x, event.clientY - origin.y) > MOVE_TOLERANCE_PX) cancel();
  }, [cancel]);

  /** 在 click 里调用：刚触发过长按就返回 true（这次 click 不算打开） */
  const consumeClick = useCallback(() => {
    if (!fired.current) return false;
    fired.current = false;
    return true;
  }, []);

  return {
    consumeClick,
    handlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp: cancel,
      onPointerCancel: cancel,
      onPointerLeave: cancel,
    },
  };
}
