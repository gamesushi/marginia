import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chromium } from 'playwright';

const base = 'http://127.0.0.1:36379';
const titles = [
  '张一鸣新浪微博摘录',
  '19660712 Letter RR',
  '19621101 Letter RR',
  '如何给公司估值',
  '如何看待市场波动',
  '投资 vs 投机：为什么大多数人在赌博',
  '价值投资',
  '卖出的逻辑：段永平为什么很少卖',
];
const docs = titles.map((title, i) => ({
  title,
  id: 'd' + i,
  format: 'markdown',
  description: i
    ? ''
    : '张一鸣 2010–2012 年新浪微博摘录，按年份整理，记录其在创业、人才、产品、自我管理等方面的思考。',
  author: i === 0 ? '张一鸣' : i < 3 ? '沃伦·巴菲特' : '段永平',
  annotation_count: Math.max(4, 12 - i * 3),
  reader_count: 2,
}));
const notes = [
  { highlighted_text: '长期', comment: '哪些决策需要用更长的时间来检验？', document: docs[0] },
  {
    highlighted_text: '我做的是投资，不是预测股市涨跌或经济波动',
    comment: '把价格变化和企业本身的变化分开看。',
    document: docs[4],
  },
  { highlighted_text: '如何给公司估值', comment: '先列出估值所依赖的假设。', document: docs[3] },
].map((a, i) => ({
  ...a,
  id: 'a' + i,
  document_id: a.document.id,
  profile: { display_name: ['林间', '青禾', '小舟'][i] },
}));

test('discovery, global search and public library', async (t) => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ reducedMotion: 'reduce' });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route('**/api/categories', (route) => route.fulfill({ json: { categories: [] } }));
  await page.route('**/rest/v1/**', (route) => {
    const url = new URL(route.request().url());
    const table = url.pathname.split('/').pop();
    const q = url.searchParams;
    let rows = [];
    if (table === 'annotations') rows = notes;
    if (table === 'documents') {
      assert.equal(q.get('visibility'), 'eq.public');
      assert.equal(q.get('status'), 'eq.published');
      if (q.has('or')) {
        assert.match(q.get('or'), /author.ilike.*段永平/);
        rows = [docs[3]];
      } else if (q.has('offset')) {
        const offset = Number(q.get('offset'));
        rows =
          offset === 500
            ? docs
            : Array.from({ length: 250 }, (_, i) => ({ ...docs[0], id: 'f' + (offset + i) }));
      } else rows = q.get('order').startsWith('created_at') ? [...docs].reverse() : docs;
    }
    return route.fulfill({ json: rows, headers: { 'access-control-allow-origin': '*' } });
  });
  await page.goto(base + '/discover');
  await page.getByText('开始阅读').waitFor();
  assert.equal(
    await page.locator('#popular-notes a').first().getAttribute('href'),
    '/document/d0?annotation=a0',
  );
  for (const width of [1440, 1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 920 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
    if (process.env.UI_SHOTS && [1440, 390].includes(width)) {
      await page.screenshot({
        path: process.env.UI_SHOTS + '/' + width + '.png',
        style: 'nextjs-portal { display:none }',
      });
    }
  }
  await page.getByRole('button', { name: '切换主题' }).click();
  await page.getByRole('button', { name: '深色' }).click();
  await page.keyboard.press('Escape');
  await page.locator('html.dark').waitFor();
  await page.setViewportSize({ width: 1440, height: 920 });
  if (process.env.UI_SHOTS) {
    await page.screenshot({path:process.env.UI_SHOTS+'/dark.png',style:'nextjs-portal { display:none }'});
  }
  await page.setViewportSize({width:320, height:920});
  await page.getByLabel('下一篇精选').click();
  assert.equal(await page.locator('h1 a').getAttribute('href'), '/document/d1');
  await page.getByText('最新收录').click();
  assert.equal(await page.locator('main h2').first().innerText(), titles.at(-1));
  await page.getByLabel('搜索文献、作者、批注或用户').click();
  await page.getByPlaceholder('搜索文献、作者、用户或批注…').fill('段永平');
  await page.getByRole('option').filter({ hasText: '段永平' }).waitFor();
  await page.keyboard.press('Escape');
  await page.goto(base + '/library?tab=public');
  await page.getByLabel('筛选公共书库').fill('巴菲特');
  await page.getByText(/找到 2 篇/).waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 320);
  await page.getByText('我的书库', { exact: true }).click();
  await page.getByText('登录后即可上传文献，管理个人书库。').waitFor();
  await page.goto(base + '/library?tab=mine');
  assert.equal(new URL(page.url()).pathname, '/login');
  assert.equal(new URL(page.url()).searchParams.get('redirect'), '/library?tab=mine');
  await page.locator('html.dark').waitFor();
  assert.deepEqual(errors, []);
});
