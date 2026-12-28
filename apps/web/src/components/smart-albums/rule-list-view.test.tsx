import assert from 'node:assert/strict';
import { createElement } from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import test from 'node:test';
import type { SmartAlbumRuleDTO } from '../../types/api';
import { RULE_PAGE_SIZE, countRulesBySource, filterRules } from './rule-list-view';
import { SmartAlbumRuleList } from './SmartAlbumRuleList';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const rule = (id: string, sourceEngine: 'manual' | 'ai', name: string, patterns: string[] = [name]): SmartAlbumRuleDTO =>
  ({ id, name, enabled: true, sourceEngine, priority: 100, scope: 'albumName', matchMode: 'contains', patterns, normalizeOptions: {}, action: 'group',
    targetName: name, targetNameTemplate: null, minAlbumCount: 2, minConfidence: 0, generatedNormalizedKey: null, generatedConfidence: null,
    generatedReason: null, generatedRunId: null, createdAt: '', updatedAt: '' }) as unknown as SmartAlbumRuleDTO;

const many = [rule('a1', 'ai', 'AI 一'), rule('m1', 'manual', '旅行'), ...Array.from({ length: 300 }, (_, i) => rule(`ai${i}`, 'ai', `系列 ${i}`, [`kw${i}`])), rule('m2', 'manual', '四季', ['春日', '冬雪'])];

test('countRulesBySource 分开统计手动和 AI 生成', () => {
  assert.deepEqual(countRulesBySource(many), { total: 303, ai: 301, manual: 2 });
});

test('filterRules 手动规则排前面，按来源和关键字筛选', () => {
  const all = filterRules(many, 'all', '');
  assert.deepEqual(all.slice(0, 3).map((r) => r.id), ['m1', 'm2', 'a1']);
  assert.deepEqual(filterRules(many, 'manual', '').map((r) => r.id), ['m1', 'm2']);
  assert.equal(filterRules(many, 'ai', '').length, 301);
  assert.deepEqual(filterRules(many, 'all', '冬雪').map((r) => r.id), ['m2']);
  assert.deepEqual(filterRules(many, 'all', 'KW299').map((r) => r.id), ['ai299']);
});

test('SmartAlbumRuleList 几百条规则时只渲染一页并提供“再显示”', async () => {
  let renderer!: ReactTestRenderer;
  const noop = () => undefined;
  await act(async () => {
    renderer = create(createElement(SmartAlbumRuleList, { rules: many, isLoading: false, testingRuleId: null, onToggleRule: noop, onEditRule: noop, onTestRule: noop, onDeleteRule: noop }));
  });
  const deleteButtons = renderer.root.findAll((node) => node.type === 'button' && node.props['aria-label'] === '删除规则');
  assert.equal(deleteButtons.length, RULE_PAGE_SIZE);
  const json = JSON.stringify(renderer.toJSON());
  assert.match(json, /共 ","303"," 条/);
  assert.match(json, /还有 ","283"," 条/);
});
