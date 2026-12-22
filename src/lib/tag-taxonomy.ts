// ============================================================
// Tag taxonomy — groups the flat documents.tags into dimensions
// for both the public library filter bar and the admin tag manager.
//
// This is a display/filter classification only: tags themselves stay as
// free-form strings in `documents.tags`. Unknown tags (newly imported) simply
// don't appear in a named group until added here; they are still searchable
// and visible in the admin tag manager.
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

export const TAG_GROUPS: TagGroup[] = [
  {
    key: 'board',
    label: '板块',
    tags: ['洞察', '财经', '商业', '传播', '成长', '个人成长'],
  },
  {
    key: 'person',
    label: '人物',
    tags: [
      '沃伦·巴菲特', '段永平', '查理·芒格', 'Dan Koe',
      '黄峥', '张一鸣', 'Max | The Chart Guy', 'Deniz Sancar',
      'Benjamin Chan', 'Noah | Anti Bear Thesis', '埃隆·马斯克', 'Elad Gil',
      'draven',
    ],
  },
  {
    key: 'topic',
    label: '主题',
    tags: ['KOL 合集', 'AI'],
  },
  {
    key: 'time',
    label: '时间',
    tags: ['2021', '2022', '2023', '2024', '2025', '2026'],
  },
  {
    key: 'source',
    label: '来源',
    tags: ['insight', 'book'],
  },
];

/** Flat list of all known tags across every dimension, in display order. */
export const ALL_KNOWN_TAGS: string[] = TAG_GROUPS.flatMap((g) => g.tags);

/** Reverse lookup: tag → dimension label. */
const TAG_TO_GROUP = new Map<string, TagGroup>();
for (const g of TAG_GROUPS) for (const t of g.tags) TAG_TO_GROUP.set(t, g);

export function tagDimension(tag: string): TagGroup | undefined {
  return TAG_TO_GROUP.get(tag);
}

/** Tags that have no classification yet (shown as 未分类 in admin). */
export function unclassifiedTags(allTags: string[]): string[] {
  return allTags.filter((t) => !TAG_TO_GROUP.has(t));
}
