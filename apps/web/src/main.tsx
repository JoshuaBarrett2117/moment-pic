import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import { LazyMotion, MotionConfig } from 'motion/react';
import App from './App.tsx';
import { AppErrorBoundary } from './components/AppErrorBoundary.tsx';
import { ToastProvider } from './components/Toast.tsx';
import { installChunkReloadHandler } from './lib/chunk-reload';
import { installErrorReporter } from './lib/error-reporter';
import './index.css';
import { applyTheme, getActiveThemeId } from './theme/theme-runtime';

// theme-init.js 已在首屏前设置 data-theme，这里再同步一次 meta 与 color-scheme
applyTheme(getActiveThemeId());

// 部署新版后旧标签页的 chunk 会 404：自动刷新一次（sessionStorage 防循环），失败再交给 AppErrorBoundary
installChunkReloadHandler();
// 脚本错误 / 未处理的 Promise 拒绝上报到服务端日志（限量、去重）
installErrorReporter();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppErrorBoundary>
    {/* 动画特性异步加载；strict 确保没有组件误用完整的 motion.* */}
    <LazyMotion features={() => import('./motion-features').then((mod) => mod.default)} strict>
      {/* 系统开启「减少动态效果」时：motion 的位移 / 缩放 / 布局动画全部关闭，只保留透明度过渡 */}
      <MotionConfig reducedMotion="user">
        <ToastProvider>
          <App />
        </ToastProvider>
      </MotionConfig>
    </LazyMotion>
    </AppErrorBoundary>
  </StrictMode>,
);
