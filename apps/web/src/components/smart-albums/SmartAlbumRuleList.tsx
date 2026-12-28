import { useEffect, useMemo, useState } from 'react';
import { Edit2, Search, Trash2 } from 'lucide-react';
import type { SmartAlbumRuleDTO } from '../../types/api';
import { RULE_PAGE_SIZE, countRulesBySource, filterRules, type RuleListFilter } from './rule-list-view';

const FILTERS: Array<{ id: RuleListFilter; label: string }> = [
  { id: 'all', label: '全部' },
  { id: 'manual', label: '手动' },
  { id: 'ai', label: 'AI 生成' },
];

type SmartAlbumRuleListProps = {
  rules: SmartAlbumRuleDTO[];
  isLoading: boolean;
  testingRuleId: string | null;
  onToggleRule: (rule: SmartAlbumRuleDTO) => void;
  onEditRule: (rule: SmartAlbumRuleDTO) => void;
  onTestRule: (ruleId: string) => void;
  onDeleteRule: (ruleId: string) => void;
};

export function SmartAlbumRuleList({
  rules,
  isLoading,
  testingRuleId,
  onToggleRule,
  onEditRule,
  onTestRule,
  onDeleteRule,
}: SmartAlbumRuleListProps) {
  const [filter, setFilter] = useState<RuleListFilter>('all');
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(RULE_PAGE_SIZE);
  const counts = useMemo(() => countRulesBySource(rules), [rules]);
  const filtered = useMemo(() => filterRules(rules, filter, query), [rules, filter, query]);
  const visible = filtered.slice(0, limit);
  const remaining = filtered.length - visible.length;
  const showControls = rules.length > RULE_PAGE_SIZE || counts.ai > 0;

  useEffect(() => {
    setLimit(RULE_PAGE_SIZE);
  }, [filter, query]);

  return (
    <div className="rounded-2xl bg-surface-container-highest p-4 shadow-sm md:p-6">
      <div className="mb-4 flex items-center gap-3">
        <Search className="h-5 w-5 text-primary" />
        <h3 className="text-lg font-bold text-on-surface">规则列表</h3>
        {rules.length > 0 && (
          <span className="text-sm text-outline" data-testid="rule-count">
            共 {counts.total} 条 · 手动 {counts.manual} · AI 生成 {counts.ai}
          </span>
        )}
      </div>
      {showControls && (
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center">
          <div role="group" aria-label="按来源筛选规则" className="flex gap-1 rounded-xl bg-surface p-1">
            {FILTERS.map((item) => (
              <button
                key={item.id}
                type="button"
                aria-pressed={filter === item.id}
                onClick={() => setFilter(item.id)}
                className={`rounded-lg px-3 py-1.5 text-sm ${filter === item.id ? 'bg-primary-container font-semibold text-on-surface' : 'text-on-surface-variant hover:text-on-surface'}`}
              >
                {item.label}
              </button>
            ))}
          </div>
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="搜索规则名称或关键词"
            aria-label="搜索规则"
            className="min-w-0 flex-1 rounded-xl border border-outline/20 bg-surface px-3 py-2 text-sm"
          />
        </div>
      )}
      <div className="space-y-4">
        {visible.map((rule) => (
          <div key={rule.id} className="rounded-2xl bg-surface-container-high p-4">
            <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h4 className="text-base font-bold text-on-surface">{rule.name}</h4>
                  <span className={`rounded-full px-3 py-1 text-xs font-semibold ${rule.enabled ? 'bg-primary-container text-on-primary-container' : 'bg-outline/10 text-outline'}`}>
                    {rule.enabled ? '已启用' : '已停用'}
                  </span>
                  <span className="rounded-full bg-surface px-3 py-1 text-xs font-semibold text-outline">
                    {rule.sourceEngine === 'ai' ? 'AI 生成' : '手动规则'}
                  </span>
                </div>
                <p className="mt-2 text-sm text-outline">
                  范围：{rule.scope} · 方式：{rule.matchMode} · 最少命中：{rule.minAlbumCount}
                </p>
                <p className="mt-2 text-sm text-outline/80">
                  目标名称：{rule.targetName?.trim() || '未固定'}{rule.targetNameTemplate ? ` · 模板：${rule.targetNameTemplate}` : ''}
                </p>
                <p className="mt-2 text-sm text-outline/80">关键词：{rule.patterns.join('、')}</p>
                {rule.generatedReason ? (
                  <p className="mt-2 text-xs text-outline/70">
                    来源：{rule.generatedReason}
                  </p>
                ) : null}
              </div>
              <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
                <button onClick={() => onToggleRule(rule)} className="rounded-xl bg-surface px-3 py-2 text-sm font-semibold text-on-surface">
                  {rule.enabled ? '停用' : '启用'}
                </button>
                <button
                  onClick={() => onEditRule(rule)}
                  className="rounded-xl bg-surface px-3 py-2 text-sm font-semibold text-on-surface"
                  title="编辑规则" aria-label="编辑规则"
                >
                  <Edit2 className="h-4 w-4" />
                </button>
                <button
                  onClick={() => onTestRule(rule.id)}
                  disabled={testingRuleId === rule.id}
                  className="rounded-xl bg-surface px-3 py-2 text-sm font-semibold text-on-surface disabled:opacity-50"
                >
                  {testingRuleId === rule.id ? '测试中...' : '测试命中'}
                </button>
                <button onClick={() => onDeleteRule(rule.id)} className="rounded-xl bg-error-container px-3 py-2 text-sm font-semibold text-on-error-container" title="删除规则" aria-label="删除规则">
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>
        ))}
        {!isLoading && rules.length === 0 && <p className="text-sm text-outline">还没有归纳规则，先新增一条试试。</p>}
        {rules.length > 0 && filtered.length === 0 && <p className="text-sm text-outline">没有符合条件的规则。</p>}
        {(remaining > 0 || limit > RULE_PAGE_SIZE) && (
          <div className="flex flex-wrap items-center gap-2">
            {remaining > 0 && (
              <button type="button" onClick={() => setLimit((n) => n + RULE_PAGE_SIZE * 5)} className="rounded-xl bg-surface px-4 py-2 text-sm font-semibold text-on-surface">
                再显示 {Math.min(remaining, RULE_PAGE_SIZE * 5)} 条（还有 {remaining} 条）
              </button>
            )}
            {limit > RULE_PAGE_SIZE && (
              <button type="button" onClick={() => setLimit(RULE_PAGE_SIZE)} className="rounded-xl px-4 py-2 text-sm text-on-surface-variant hover:text-on-surface">
                收起
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
