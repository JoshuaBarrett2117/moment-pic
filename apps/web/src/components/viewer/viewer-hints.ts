/** 查看器操作提示：每台设备首次打开时显示一次，之后只在「?」帮助里查看。 */

export const VIEWER_HINTS_SEEN_KEY = 'moment-pic:viewer-hints-seen';
/** 首次提示停留时长（毫秒），之后淡出 */
export const VIEWER_HINTS_AUTO_HIDE_MS = 3000;

type HintStorage = Pick<Storage, 'getItem' | 'setItem'>;

const defaultStorage = (): HintStorage | null => {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
};

export const hasSeenViewerHints = (storage: HintStorage | null = defaultStorage()): boolean => {
  if (!storage) return true; // 无存储（隐私模式等）时不打扰
  try {
    return storage.getItem(VIEWER_HINTS_SEEN_KEY) === '1';
  } catch {
    return true;
  }
};

export const markViewerHintsSeen = (storage: HintStorage | null = defaultStorage()): void => {
  try {
    storage?.setItem(VIEWER_HINTS_SEEN_KEY, '1');
  } catch {
    // 忽略写入失败
  }
};

export type ViewerHintLine = { keys: string; action: string };

export const getViewerHintLines = (touch: boolean): ViewerHintLine[] =>
  touch
    ? [
        { keys: '左右滑动', action: '切换图片' },
        { keys: '双击', action: '放大 / 还原' },
        { keys: '双指', action: '缩放' },
        { keys: '向下滑动', action: '关闭' },
        { keys: '点按图片', action: '显示 / 隐藏工具栏' },
      ]
    : [
        { keys: '← →', action: '上一张 / 下一张' },
        { keys: 'Home End', action: '第一张 / 最后一张' },
        { keys: '滚轮 + −', action: '缩放' },
        { keys: '双击 / 0', action: '放大 / 还原' },
        { keys: 'F', action: '全屏' },
        { keys: 'Esc', action: '关闭' },
      ];
