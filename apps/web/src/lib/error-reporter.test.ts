import assert from 'node:assert/strict';
import test from 'node:test';
import { createErrorReporter, describeError, shouldReport } from './error-reporter';

test('错误上报：同一条只报一次、超过上限不再报', () => {
  const sent: string[] = [];
  const report = createErrorReporter((body) => sent.push(body), 3);
  assert.equal(report({ kind: 'error', message: 'TypeError: a', page: '/' }), true);
  assert.equal(report({ kind: 'error', message: 'TypeError: a', page: '/' }), false);
  report({ kind: 'error', message: 'b', page: '/' });
  report({ kind: 'boundary', message: 'c', page: '/' });
  assert.equal(report({ kind: 'error', message: 'd', page: '/' }), false);
  assert.equal(sent.length, 3);
  assert.deepEqual(JSON.parse(sent[0]), { kind: 'error', message: 'TypeError: a', page: '/' });
});

test('错误上报：忽略跨域 Script error、ResizeObserver、扩展脚本', () => {
  assert.equal(shouldReport({ message: 'Script error.' }), false);
  assert.equal(shouldReport({ message: 'ResizeObserver loop completed with undelivered notifications.' }), false);
  assert.equal(shouldReport({ message: 'x', source: 'chrome-extension://abc/content.js:1:2' }), false);
  assert.equal(shouldReport({ message: 'TypeError: x', source: 'https://pic.example/assets/index.js:1:2' }), true);
  assert.equal(describeError(new TypeError('boom')).message, 'TypeError: boom');
  assert.equal(describeError('plain').message, 'plain');
});
