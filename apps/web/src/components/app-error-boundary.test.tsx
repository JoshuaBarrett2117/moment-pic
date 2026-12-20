import assert from 'node:assert/strict';
import { createElement } from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import test from 'node:test';
import { AppErrorBoundary } from './AppErrorBoundary';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const Boom = ({ error }: { error: Error }) => {
  throw error;
};

const render = async (error: Error | null, props: { tryAutoReload?: () => boolean; onReload?: () => void } = {}) => {
  let renderer!: ReactTestRenderer;
  const originalError = console.error;
  console.error = () => undefined; // React 会把捕获到的错误打到控制台
  try {
    await act(async () => {
      renderer = create(
        createElement(AppErrorBoundary, { ...props, children: error ? createElement(Boom, { error }) : createElement('p', null, '正常内容') }),
      );
    });
  } finally {
    console.error = originalError;
  }
  return renderer;
};

const text = (renderer: ReactTestRenderer) => JSON.stringify(renderer.toJSON());

test('没有错误时原样渲染子树', async () => {
  const renderer = await render(null);
  assert.match(text(renderer), /正常内容/);
  await act(async () => renderer.unmount());
});

test('chunk 加载失败：自动刷新一次并显示「正在刷新」', async () => {
  let attempts = 0;
  const renderer = await render(new TypeError('Failed to fetch dynamically imported module: /assets/SettingsScreen-old.js'), {
    tryAutoReload: () => { attempts += 1; return true; },
  });
  assert.equal(attempts, 1);
  const root = renderer.root.findByProps({ role: 'alert' });
  assert.equal(root.props['data-app-error'], 'reloading');
  assert.match(text(renderer), /页面已更新/);
  assert.match(text(renderer), /正在刷新/);
  assert.equal(renderer.root.findAllByType('button').length, 0);
  await act(async () => renderer.unmount());
});

test('chunk 加载失败且刚刷新过：不再自动刷新，显示「页面已更新」和刷新按钮', async () => {
  let reloads = 0;
  const renderer = await render(new TypeError('Failed to fetch dynamically imported module'), {
    tryAutoReload: () => false,
    onReload: () => { reloads += 1; },
  });
  assert.equal(renderer.root.findByProps({ role: 'alert' }).props['data-app-error'], 'updated');
  assert.match(text(renderer), /页面已更新/);
  const button = renderer.root.findByType('button');
  await act(async () => button.props.onClick());
  assert.equal(reloads, 1);
  await act(async () => renderer.unmount());
});

test('其它运行时错误：不自动刷新，显示「页面出错了」兜底页', async () => {
  let attempts = 0;
  const renderer = await render(new Error('Cannot read properties of undefined'), {
    tryAutoReload: () => { attempts += 1; return true; },
  });
  assert.equal(attempts, 0);
  assert.equal(renderer.root.findByProps({ role: 'alert' }).props['data-app-error'], 'crashed');
  assert.match(text(renderer), /页面出错了/);
  assert.equal(renderer.root.findAllByType('button').length, 1);
  await act(async () => renderer.unmount());
});
