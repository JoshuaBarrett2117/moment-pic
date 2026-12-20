import assert from 'node:assert/strict';
import { createElement } from 'react';
import { act, create } from 'react-test-renderer';
import test from 'node:test';
import { LoginScreen } from './LoginScreen';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

test('登录页不向访客透露默认账号', async () => {
  let renderer!: ReturnType<typeof create>;
  await act(async () => { renderer = create(createElement(LoginScreen, { onLogin: () => {} })); });
  try {
    const json = JSON.stringify(renderer.toJSON());
    assert.doesNotMatch(json, /admin/i);
    assert.doesNotMatch(json, /默认账号/);
    const username = renderer.root.findByProps({ id: 'login-username' });
    assert.equal(username.props.value, '', '账号输入框不预填');
    assert.equal(username.props.placeholder, '请输入账号');
  } finally {
    await act(async () => renderer.unmount());
  }
});
