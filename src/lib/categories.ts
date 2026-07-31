// ============================================================
// Public-library categories — preset taxonomy for submissions
// ============================================================
// These are the curated categories a user picks when submitting a
// public document. Stored as a `category` slug on `documents`; the
// public library groups by it.

import type { Category } from './types';

export interface PublicCategory {
  slug: string;
  label: string;
  description: string;
}

export const PUBLIC_CATEGORIES: PublicCategory[] = [
  { slug: 'literature', label: '文学小说', description: '小说、散文、诗歌等文学作品' },
  { slug: 'history', label: '历史', description: '历史事件、人物传记、史学著作' },
  { slug: 'business', label: '商业', description: '管理、投资、创业、经济' },
  { slug: 'tech', label: '技术', description: '编程、工程、产品、互联网' },
  { slug: 'philosophy', label: '哲学思辨', description: '哲学、思维、方法论' },
  { slug: 'science', label: '科学', description: '自然科学、科普、医学' },
  { slug: 'other', label: '其他', description: '未归入上述分类的内容' },
];

export const DEFAULT_CATEGORY = 'other';

const BY_SLUG = new Map(PUBLIC_CATEGORIES.map((c) => [c.slug, c]));

/** Validate a slug; fall back to the default for anything unknown. */
export function normalizeCategory(slug?: string | null): string {
  if (slug && BY_SLUG.has(slug)) return slug;
  return DEFAULT_CATEGORY;
}

/** Human-readable label for a category slug. */
export function categoryLabel(slug?: string | null, categories?: Category[]): string {
  if (!slug) return '未分类';
  if (categories && categories.length) {
    const found = categories.find((c) => c.slug === slug);
    if (found) return found.label;
  }
  return BY_SLUG.get(slug)?.label ?? slug;
}
