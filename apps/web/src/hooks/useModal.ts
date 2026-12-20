import { type RefObject, useEffect, useRef } from 'react';

const FOCUSABLE = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

/** 容器内可以 Tab 到的元素（跳过隐藏、inert 的）。 */
export const getFocusable = (root: HTMLElement): HTMLElement[] =>
  [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => {
    if (el.closest('[inert]')) return false;
    if (el.getAttribute('aria-hidden') === 'true') return false;
    const style = window.getComputedStyle(el);
    if (style.visibility === 'hidden' || style.display === 'none') return false;
    return el.getClientRects().length > 0;
  });

/**
 * Tab 循环的下一个焦点：在第一个上按 Shift+Tab 回到最后一个，在最后一个上按 Tab 回到第一个；
 * 焦点不在容器里时拉回第一个。返回 null 表示交给浏览器默认处理。
 */
export const resolveTrapTarget = <T>(items: readonly T[], current: T | null, shift: boolean): T | null => {
  if (items.length === 0) return null;
  const index = current === null ? -1 : items.indexOf(current);
  if (index === -1) return shift ? items[items.length - 1] : items[0];
  if (shift && index === 0) return items[items.length - 1];
  if (!shift && index === items.length - 1) return items[0];
  return null;
};

/**
 * 把背景设为 inert：从弹层往上到 body，每一层的兄弟节点都加 inert（屏幕阅读器和 Tab 都进不去）。
 * 只撤销自己加的，嵌套弹层（查看器里的结束弹窗）各管各的。
 */
const inertBackground = (node: HTMLElement): (() => void) => {
  const changed: Element[] = [];
  let current: HTMLElement | null = node;
  while (current && current !== document.body && current.parentElement) {
    for (const sibling of current.parentElement.children) {
      if (sibling === current || sibling.hasAttribute('inert')) continue;
      if (sibling.tagName === 'SCRIPT' || sibling.tagName === 'STYLE') continue;
      // 弹层自己的遮罩（点击关闭）不能 inert
      if (sibling.hasAttribute('data-modal-backdrop')) continue;
      sibling.setAttribute('inert', '');
      changed.push(sibling);
    }
    current = current.parentElement;
  }
  return () => changed.forEach((el) => el.removeAttribute('inert'));
};

type UseModalOptions = {
  /** 是否启用（弹层打开时） */
  open?: boolean;
  /** Esc 关闭；不传则不处理 Esc（交给组件自己的快捷键） */
  onEscape?: () => void;
  /** 打开时聚焦的元素；不传则聚焦容器里第一个可聚焦元素，再没有就聚焦容器本身 */
  initialFocusRef?: RefObject<HTMLElement | null>;
};

/**
 * 真正的模态弹层：打开时背景 inert、焦点移进弹层并在弹层内 Tab 循环、Esc 关闭（可选），
 * 关闭后焦点回到打开前的元素（例如点开查看器的那张缩略图）。
 * 容器自己需要 role="dialog" aria-modal="true" 和可访问名称。
 */
export function useModal(ref: RefObject<HTMLElement | null>, { open = true, onEscape, initialFocusRef }: UseModalOptions = {}) {
  const escapeRef = useRef(onEscape);
  useEffect(() => {
    escapeRef.current = onEscape;
  }, [onEscape]);

  useEffect(() => {
    const node = ref.current;
    if (!open || !node || typeof document === 'undefined') return;
    const previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const restoreBackground = inertBackground(node);

    const focusInitial = () => {
      const target = initialFocusRef?.current ?? getFocusable(node)[0] ?? node;
      if (target === node && !node.hasAttribute('tabindex')) node.setAttribute('tabindex', '-1');
      target.focus({ preventScroll: true });
    };
    // 子组件（自动聚焦的主按钮等）可能已经把焦点放进来了，不抢
    if (!node.contains(document.activeElement)) focusInitial();

    const onKeyDown = (event: KeyboardEvent) => {
      // 嵌套弹层（查看器里的结束弹窗）已经处理过
      if (event.defaultPrevented) return;
      if (event.key === 'Escape' && escapeRef.current) {
        event.preventDefault();
        event.stopPropagation();
        escapeRef.current();
        return;
      }
      if (event.key !== 'Tab') return;
      const items = getFocusable(node);
      const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      if (items.length === 0) {
        event.preventDefault();
        node.focus({ preventScroll: true });
        return;
      }
      const target = resolveTrapTarget(items, active && node.contains(active) ? active : null, event.shiftKey);
      if (target) {
        event.preventDefault();
        target.focus({ preventScroll: true });
      }
    };
    node.addEventListener('keydown', onKeyDown);
    // 焦点被程序挪到弹层外（例如背景组件 focus()）时拉回来
    const onFocusIn = (event: FocusEvent) => {
      if (event.target instanceof Node && !node.contains(event.target) && !(event.target as Element).closest?.('[role="dialog"]')) focusInitial();
    };
    document.addEventListener('focusin', onFocusIn);

    return () => {
      node.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('focusin', onFocusIn);
      restoreBackground();
      if (previouslyFocused && previouslyFocused.isConnected) previouslyFocused.focus({ preventScroll: true });
    };
    // initialFocusRef 是 ref，不需要进依赖
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, ref]);
}
