import type { SmartAlbumRuleDTO } from '../../types/api';

export type RuleListFilter = 'all' | 'manual' | 'ai';

/** 规则列表一次显示的条数；AI 全自动一次能生成几百条，全部铺开会把下面的内容推到几万像素之外。 */
export const RULE_PAGE_SIZE = 20;

export const countRulesBySource = (rules: SmartAlbumRuleDTO[]) => {
  const ai = rules.filter((rule) => rule.sourceEngine === 'ai').length;
  return { total: rules.length, ai, manual: rules.length - ai };
};

/**
 * 按来源和关键字筛选规则：手动规则排在 AI 生成的前面（各自保持原顺序），
 * 关键字匹配名称、目标名称和匹配词（不区分大小写）。
 */
export const filterRules = (rules: SmartAlbumRuleDTO[], filter: RuleListFilter, query: string) => {
  const q = query.trim().toLowerCase();
  const matches = rules.filter((rule) => {
    if (filter === 'ai' && rule.sourceEngine !== 'ai') return false;
    if (filter === 'manual' && rule.sourceEngine === 'ai') return false;
    if (!q) return true;
    return [rule.name, rule.targetName ?? '', ...rule.patterns].some((text) => text.toLowerCase().includes(q));
  });
  return [...matches.filter((rule) => rule.sourceEngine !== 'ai'), ...matches.filter((rule) => rule.sourceEngine === 'ai')];
};
