// ============================================================
// Tag taxonomy — groups the flat documents.tags into dimensions
// for both the public library filter bar and the admin tag manager.
//
// Tags themselves stay as free-form strings in `documents.tags`.
// The tag → dimension mapping is persisted in the `categories` table
// as inactive rows with a `tagmeta:` slug prefix (see lib/tag-meta.ts),
// so moderators can assign a dimension to any tag from the admin UI.
// TAG_GROUPS below is the built-in default, used as a fallback and as
// the seed for every new installation.
// ============================================================

export type TagDimension =
  | 'time'
  | 'person'
  | 'board'
  | 'topic'
  | 'source';

export interface TagGroup {
  key: TagDimension;
  label: string;
  tags: string[];
}

/** Ordered dimension definitions shared by admin dropdowns and the library bar. */
export const DIMENSIONS: Array<{ key: TagDimension; label: string }> = [
  { key: 'board', label: '板块' },
  { key: 'person', label: '人物' },
  { key: 'topic', label: '主题' },
  { key: 'time', label: '时间' },
  { key: 'source', label: '来源' },
];

/** Built-in default grouping. Overridden at runtime by persisted tag metadata. */
export const TAG_GROUPS: TagGroup[] = [
  {
    key: 'board',
    label: '板块',
    tags: ['洞察', '财经', '商业', '传播', '成长', '个人成长', '采访', 'Skill', '提示词（prompt）', '教程'],
  },
  {
    key: 'person',
    label: '人物',
    tags: [
      '沃伦·巴菲特', '段永平', '查理·芒格', 'Dan Koe',
      '黄峥', '张一鸣', 'Max | The Chart Guy', 'Deniz Sancar',
      'Benjamin Chan', 'Noah | Anti Bear Thesis', '马斯克', 'Elad Gil',
      'draven',
    ],
  },
  {
    key: 'topic',
    label: '主题',
    tags: ['KOL 合集', 'AI', 'AI 视频', '游戏开发'],
  },
  {
    key: 'time',
    label: '时间',
    tags: ['2021', '2022', '2023', '2024', '2025', '2026'],
  },
  {
    key: 'source',
    label: '来源',
    tags: ['insight', 'book', '资料页'],
  },
];

/** Flat list of all built-in tags, in display order. */
export const ALL_KNOWN_TAGS: string[] = TAG_GROUPS.flatMap((g) => g.tags);

const DEFAULT_DIM_OF = new Map<string, TagDimension>();
for (const g of TAG_GROUPS) for (const t of g.tags) DEFAULT_DIM_OF.set(t, g.key);

/** Reverse lookup against the built-in defaults (no persisted overrides). */
export function tagDimension(tag: string): TagGroup | undefined {
  const key = DEFAULT_DIM_OF.get(tag);
  return key ? TAG_GROUPS.find((g) => g.key === key) : undefined;
}

/**
 * Persisted tag metadata: tag → dimension. Stored in categories table.
 * `parent` is reserved for a future two-level hierarchy (not used yet).
 */
export interface TagMeta {
  dimension: TagDimension;
  parent?: string;
}

export type TagMetaMap = Record<string, TagMeta>;

/**
 * Merge persisted metadata on top of the built-in defaults.
 * A tag explicitly assigned a dimension is moved out of its default group
 * (if any) into the chosen one. Unknown tags with no metadata stay unclassified
 * and are simply omitted from the filter bar until assigned.
 */
export function mergeGroups(meta: TagMetaMap = {}): TagGroup[] {
  // Start from defaults.
  const dimOf = new Map<string, TagDimension>(DEFAULT_DIM_OF);
  for (const [tag, m] of Object.entries(meta)) {
    if (m && DIMENSIONS.some((d) => d.key === m.dimension)) dimOf.set(tag, m.dimension);
  }
  return DIMENSIONS.map((d) => ({
    key: d.key,
    label: d.label,
    tags: Array.from(dimOf.entries())
      .filter(([, k]) => k === d.key)
      .map(([t]) => t),
  }));
}

/** Tags that have no classification yet (shown as 未分类 in admin). */
export function unclassifiedTags(allTags: string[], meta: TagMetaMap = {}): string[] {
  const dimOf = new Map<string, TagDimension>(DEFAULT_DIM_OF);
  for (const [tag, m] of Object.entries(meta)) {
    if (m && DIMENSIONS.some((d) => d.key === m.dimension)) dimOf.set(tag, m.dimension);
  }
  return allTags.filter((t) => !dimOf.has(t));
}
