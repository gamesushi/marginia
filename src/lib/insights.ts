// ============================================================
// Marginia — Insights (洞见) content model + curated seed data
// ============================================================
// Insights are hand-curated quotes / reflections from notable
// thinkers, grouped into categories. This is standalone curated
// content (not reader annotations). The data layer is intentionally
// a plain module so it can later be swapped for a Supabase table
// without touching the UI components.
//
// To add a new insight: push to INSIGHTS.
// To add a person: add an InsightAuthor to a category's `authors`.
// To launch the 游戏 (gaming) category: add authors + insights with
// categorySlug 'gaming' — the UI already renders the empty state
// and will light up automatically.

export type InsightCategorySlug = 'investing' | 'internet' | 'gaming';

export interface InsightAuthor {
  id: string;
  /** Display name (usually Chinese). */
  name: string;
  /** Optional Latin name, used for avatar initials when present. */
  nameEn?: string;
  /** Short title / affiliation. */
  title?: string;
  /** Accent color (hex) used for avatar + gallery header band. */
  accent: string;
}

export interface InsightCategory {
  slug: InsightCategorySlug;
  label: string;
  description: string;
  /** lucide-react icon name (resolved in the UI layer). */
  icon: 'LineChart' | 'Globe' | 'Gamepad2';
  /** Accent color (hex) for the category tab / badge. */
  accent: string;
  authors: InsightAuthor[];
}

export interface Insight {
  id: string;
  categorySlug: InsightCategorySlug;
  authorId: string;
  /** The insight text (quote / reflection). */
  text: string;
  /** Where it came from (book, talk, letter…). */
  source?: string;
  tags?: string[];
}

// ---- Categories + authors ----------------------------------

export const INSIGHT_CATEGORIES: InsightCategory[] = [
  {
    slug: 'investing',
    label: '投资',
    description: '巴菲特、芒格、段永平的价值投资智慧',
    icon: 'LineChart',
    accent: '#10b981',
    authors: [
      {
        id: 'buffett',
        name: '巴菲特',
        nameEn: 'Warren Buffett',
        title: '伯克希尔·哈撒韦 主席',
        accent: '#10b981',
      },
      {
        id: 'munger',
        name: '芒格',
        nameEn: 'Charlie Munger',
        title: '伯克希尔 副主席',
        accent: '#14b8a6',
      },
      {
        id: 'duan',
        name: '段永平',
        nameEn: 'Duan Yongping',
        title: '步步高 / 拼多多 投资人',
        accent: '#0ea5e9',
      },
    ],
  },
  {
    slug: 'internet',
    label: '互联网',
    description: '张一鸣、黄峥的产品与组织方法论',
    icon: 'Globe',
    accent: '#8b5cf6',
    authors: [
      {
        id: 'zhangyiming',
        name: '张一鸣',
        nameEn: 'Zhang Yiming',
        title: '字节跳动 创始人',
        accent: '#8b5cf6',
      },
      {
        id: 'huangzheng',
        name: '黄峥',
        nameEn: 'Colin Huang',
        title: '拼多多 创始人',
        accent: '#ec4899',
      },
    ],
  },
  {
    // Launch later: add authors + INSIGHTS with slug 'gaming'.
    slug: 'gaming',
    label: '游戏',
    description: '游戏设计与行业的洞察（敬请期待）',
    icon: 'Gamepad2',
    accent: '#64748b',
    authors: [],
  },
];

// ---- Seed insights -----------------------------------------

export const INSIGHTS: Insight[] = [
  // 巴菲特
  {
    id: 'b1',
    categorySlug: 'investing',
    authorId: 'buffett',
    text: '价格是你付出的，价值是你得到的。',
    source: '股东信',
    tags: ['价值', '估值'],
  },
  {
    id: 'b2',
    categorySlug: 'investing',
    authorId: 'buffett',
    text: '别人贪婪时我恐惧，别人恐惧时我贪婪。',
    source: '2008 年金融危机发言',
    tags: ['逆向', '情绪'],
  },
  {
    id: 'b3',
    categorySlug: 'investing',
    authorId: 'buffett',
    text: '风险来自你不知道自己在做什么。',
    source: '访谈',
    tags: ['能力圈', '风险'],
  },
  {
    id: 'b4',
    categorySlug: 'investing',
    authorId: 'buffett',
    text: '我们最喜欢的持有期是永远。',
    source: '股东信',
    tags: ['长期主义'],
  },
  {
    id: 'b5',
    categorySlug: 'investing',
    authorId: 'buffett',
    text: '只有在退潮时，你才知道谁在裸泳。',
    source: '股东信',
    tags: ['周期', '风险'],
  },
  {
    id: 'b6',
    categorySlug: 'investing',
    authorId: 'buffett',
    text: '把投资当成经营企业，而不是盯着屏幕上跳动的报价。',
    source: '股东信',
    tags: ['股权思维'],
  },

  // 芒格
  {
    id: 'm1',
    categorySlug: 'investing',
    authorId: 'munger',
    text: '反过来想，总是反过来想。',
    source: '《穷查理宝典》',
    tags: ['思维模型', '逆向'],
  },
  {
    id: 'm2',
    categorySlug: 'investing',
    authorId: 'munger',
    text: '得到一样东西最好的方法，是让自己配得上它。',
    source: '毕业演讲',
    tags: ['成长', '品格'],
  },
  {
    id: 'm3',
    categorySlug: 'investing',
    authorId: 'munger',
    text: '如果我知道我会死在哪里，我就永远不去那里。',
    source: '《穷查理宝典》',
    tags: ['逆向', '避错'],
  },
  {
    id: 'm4',
    categorySlug: 'investing',
    authorId: 'munger',
    text: '坐等投资法：把大部分时间用来等待，少数时间行动。',
    source: '访谈',
    tags: ['耐心', '节奏'],
  },
  {
    id: 'm5',
    categorySlug: 'investing',
    authorId: 'munger',
    text: '复利的首要规则：除非万不得已，否则永远不要打断它。',
    source: '访谈',
    tags: ['复利', '长期'],
  },
  {
    id: 'm6',
    categorySlug: 'investing',
    authorId: 'munger',
    text: '宏观是我们必须承受的，微观才是我们能把握的。',
    source: '访谈',
    tags: ['专注'],
  },

  // 段永平
  {
    id: 'd1',
    categorySlug: 'investing',
    authorId: 'duan',
    text: '做对的事情，然后把事情做对。',
    source: '雪球问答',
    tags: ['本分', '价值观'],
  },
  {
    id: 'd2',
    categorySlug: 'investing',
    authorId: 'duan',
    text: '不懂不做。',
    source: '雪球问答',
    tags: ['能力圈'],
  },
  {
    id: 'd3',
    categorySlug: 'investing',
    authorId: 'duan',
    text: '买股票就是买公司。',
    source: '访谈',
    tags: ['股权思维', '价值'],
  },
  {
    id: 'd4',
    categorySlug: 'investing',
    authorId: 'duan',
    text: '本分：做该做的事，赚该赚的钱。',
    source: '步步高内部讲话',
    tags: ['本分', '长期'],
  },
  {
    id: 'd5',
    categorySlug: 'investing',
    authorId: 'duan',
    text: '长期而言，价值投资是唯一可行的路。',
    source: '雪球问答',
    tags: ['长期主义', '价值'],
  },
  {
    id: 'd6',
    categorySlug: 'investing',
    authorId: 'duan',
    text: '好的生意模式，是用户离不开、对手抢不走。',
    source: '访谈',
    tags: ['护城河', '商业模式'],
  },

  // 张一鸣
  {
    id: 'z1',
    categorySlug: 'internet',
    authorId: 'zhangyiming',
    text: '延迟满足感，是极少数人具备的重要特质。',
    source: '字节内部演讲',
    tags: ['延迟满足', '自我驱动'],
  },
  {
    id: 'z2',
    categorySlug: 'internet',
    authorId: 'zhangyiming',
    text: 'Context, not Control. 给上下文，而不是下指令。',
    source: 'OKR 管理实践',
    tags: ['组织', '管理'],
  },
  {
    id: 'z3',
    categorySlug: 'internet',
    authorId: 'zhangyiming',
    text: 'Ego 越小，格局越大。',
    source: '访谈',
    tags: ['谦逊', '成长'],
  },
  {
    id: 'z4',
    categorySlug: 'internet',
    authorId: 'zhangyiming',
    text: '同理心是地基，想象力是天空。',
    source: '演讲',
    tags: ['产品', '用户'],
  },
  {
    id: 'z5',
    categorySlug: 'internet',
    authorId: 'zhangyiming',
    text: '大力出奇迹——在正确的方向上持续投入。',
    source: '内部分享',
    tags: ['执行', '投入'],
  },
  {
    id: 'z6',
    categorySlug: 'internet',
    authorId: 'zhangyiming',
    text: '信息的流动效率，决定了一个组织的上限。',
    source: '访谈',
    tags: ['信息', '组织'],
  },

  // 黄峥
  {
    id: 'h1',
    categorySlug: 'internet',
    authorId: 'huangzheng',
    text: '后流量时代，供给侧的变革才是真正的机会。',
    source: '股东信',
    tags: ['供给侧', '战略'],
  },
  {
    id: 'h2',
    categorySlug: 'internet',
    authorId: 'huangzheng',
    text: '用科学的方法做正确的事。',
    source: '访谈',
    tags: ['方法', '理性'],
  },
  {
    id: 'h3',
    categorySlug: 'internet',
    authorId: 'huangzheng',
    text: '把资本主义里的“赌”变成“拼”。',
    source: '股东信',
    tags: ['模式', '普惠'],
  },
  {
    id: 'h4',
    categorySlug: 'internet',
    authorId: 'huangzheng',
    text: ' Costco + 迪士尼：既省钱，又快乐。',
    source: '股东信',
    tags: ['模式', '体验'],
  },
  {
    id: 'h5',
    categorySlug: 'internet',
    authorId: 'huangzheng',
    text: '站在巨人的肩膀上，才能看得更远、起步更快。',
    source: '采访',
    tags: ['学习', '战略'],
  },
  {
    id: 'h6',
    categorySlug: 'internet',
    authorId: 'huangzheng',
    text: '把复杂留给自己，把简单留给用户。',
    source: '内部讲话',
    tags: ['产品', '用户'],
  },
];

// ---- Helpers -----------------------------------------------

const CATEGORY_BY_SLUG = new Map(
  INSIGHT_CATEGORIES.map((c) => [c.slug, c]),
);
const AUTHOR_INDEX = new Map<string, InsightAuthor>();
for (const cat of INSIGHT_CATEGORIES) {
  for (const a of cat.authors) AUTHOR_INDEX.set(a.id, a);
}

export function getCategory(
  slug: InsightCategorySlug,
): InsightCategory | undefined {
  return CATEGORY_BY_SLUG.get(slug);
}

export function getAuthor(authorId: string): InsightAuthor | undefined {
  return AUTHOR_INDEX.get(authorId);
}

/** Avatar initials: Latin initials when available, else first glyph. */
export function authorInitials(author: InsightAuthor): string {
  if (author.nameEn) {
    return author.nameEn
      .split(/\s+/)
      .map((w) => w[0])
      .join('')
      .slice(0, 2)
      .toUpperCase();
  }
  return author.name.slice(0, 1);
}

export function insightsForCategory(
  slug: InsightCategorySlug,
): Insight[] {
  return INSIGHTS.filter((i) => i.categorySlug === slug);
}
