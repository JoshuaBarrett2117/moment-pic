import { getViewerHintLines } from './viewer-hints';

type ViewerHelpPanelProps = {
  open: boolean;
  touch: boolean;
};

/** 操作提示面板：位于工具栏上方，由「?」按钮切换；首次打开查看器时自动显示几秒后淡出。 */
export function ViewerHelpPanel({ open, touch }: ViewerHelpPanelProps) {
  return (
    <div
      id="viewer-help-panel"
      role="note"
      aria-label="查看器操作提示"
      aria-hidden={!open}
      data-open={open}
      className="viewer-help-panel"
    >
      {getViewerHintLines(touch).map((line) => (
        <div key={line.keys} className="flex items-center justify-between gap-6">
          <kbd className="whitespace-nowrap font-sans text-white">{line.keys}</kbd>
          <span className="whitespace-nowrap text-white/70">{line.action}</span>
        </div>
      ))}
    </div>
  );
}
