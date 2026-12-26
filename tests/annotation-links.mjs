// Start Next with the loopback Supabase URL documented in README.md.
// No credentials or database are needed. All data requests are intercepted.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chromium } from 'playwright';

const base = 'http://127.0.0.1:36379';
const api = 'http://127.0.0.1:59430';
const id = n => '10000000-0000-0000-0000-' + String(n).padStart(12, '0');
const profile = { display_name: '测试作者', username: 'user', id: id(500), is_moderator: true };
const stamp = '2026-07-21T22:14:25Z';
const wiki = {
  id: id(50), space_id: id(51), slug: 'example', title: '需求确定性', updated_at: stamp,
  body_markdown: '## 共笔试读\n\n原文证据在这里也出现过。\n\n' +
    '这是一段用于测试的长文。\n\n'.repeat(60) + '案例中的**原文证据**值得核对。',
  author: profile,
};
const space = { id: id(51), title: '学习', slug: 'learning' };
const doc = {
  id: id(60), title: '供给侧', format: 'markdown', visibility: 'public', tags: [], author: '某作者',
};
const pdf = { ...doc, id: id(61), format: 'pdf', file_url: profile.id + '/fixture.pdf' };
const chapters = [1, 2, 3].map(n => ({
  id: id(n), title: '第' + n + '章', document_id: doc.id, order_index: n, paragraph_count: 40,
}));
const note = {
  id: id(81), highlighted_text: '原文证据', type: 'comment', comment: '这就是待核对的批注',
  profile, user_id: profile.id, likes_count: 0, replies_count: 1, created_at: stamp,
  color: '#FBBF24', visibility: 'public',
};
const offset = wiki.body_markdown.lastIndexOf(note.highlighted_text);
const wikiNote = {
  ...note, document_id: null, locator_type: 'wiki_text', wiki_page_id: wiki.id,
  start_offset: offset, end_offset: offset + 4,
  wiki_page: { slug: wiki.slug, wiki_spaces: { slug: space.slug } },
};
const textNote = {
  ...note, id: id(82), locator_type: 'text_offset', paragraph_id: id(339),
  document_id: doc.id, paragraph: { chapter_id: id(3) }, start_offset: 0, end_offset: 4,
};
const pdfNote = {
  ...note, id: id(83), locator_type: 'pdf_rect', page_number: 5, document_id: pdf.id,
  rect_json: { x: 0.25, y: 0.72, w: 0.3, h: 0.04, space: 'norm' },
};

async function mockApi(page, fixture) {
  const views = [];
  let saves = 0;
  await page.route('**/*', async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin === base) return route.continue();
    if (url.origin !== api) return route.abort();
    const key = url.pathname.split('/').pop();
    const q = url.searchParams;
    const headers = { 'access-control-allow-origin': '*' };
    if (key === 'fixture.pdf') return route.fulfill({ body: fixture, contentType: 'application/pdf', headers });
    const ch = Number(q.get('chapter_id')?.slice(-2));
    const isPdf = q.get('document_id') === 'eq.' + pdf.id;
    if (key === 'annotations' && request.method() === 'POST') {
      assert.equal(request.postDataJSON().visibility, 'private');
      if (++saves === 1) return route.fulfill({ status: 503, json: { message: 'offline' }, headers });
      return route.fulfill({ json: { ...wikiNote, ...request.postDataJSON(), id: id(101) }, headers });
    }
    const data = {
      user: { id: profile.id },
      profiles: q.has('id') ? profile : [],
      wiki_spaces: q.has('document_id') ? null : space,
      wiki_pages: q.has('slug') ? wiki : [wiki],
      documents: !q.has('id') ? [] : q.get('id') === 'eq.' + pdf.id ? pdf : doc,
      chapters,
      paragraphs: Array.from({ length: 40 }, (_, i) => ({
        id: id(ch * 100 + i), chapter_id: id(ch),
        content: ch === 3 && i === 39 ? '原文证据出现在文献最后一段。' : '第' + i + '段阅读测试。',
      })),
      annotations: q.has('document_id') ? (isPdf ? [pdfNote] : [textNote]) : [wikiNote],
      annotation_replies: [{ id: id(111), profile, created_at: stamp, content: '回复了这段' }],
    };
    if (key === 'annotations' && q.has('id')) {
      data.annotations = data.annotations.filter(a => 'eq.' + a.id === q.get('id'));
    }
    if (key === 'increment_annotation_view') views.push(request.postDataJSON().ann_id);
    return route.fulfill({ json: data[key] ?? [], headers });
  });
  return views;
}

async function checkTarget(page, selector) {
  await page.getByText(note.comment, { exact: true }).first().waitFor();
  await page.waitForFunction(css => {
    const el = document.querySelector(css);
    const rect = el?.getBoundingClientRect();
    const sheet = document.querySelector('[data-slot="sheet-content"]');
    return rect && rect.top >= 0 && rect.bottom < (sheet?.getBoundingClientRect().top ?? innerHeight);
  }, selector);
}

for (const width of [1440, 390]) {
  test('annotation navigation at ' + width + 'px', async t => {
    const browser = await chromium.launch();
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width, height: 820 } });
    page.setDefaultTimeout(30000);
    const errors = [];
    page.on('pageerror', err => errors.push(err.message));
    await page.setContent('<p style="break-after:page">Test</p>'.repeat(5));
    const views = await mockApi(page, await page.pdf());
    const wikiUrl = base + '/wiki/learning/example';
    await page.goto(wikiUrl + '?annotation=' + wikiNote.id);
    await checkTarget(page, '.wiki-prose strong mark[data-active-quote]');
    await page.getByRole('button', { name: '回复', exact: true }).click();
    await page.getByText('回复了这段').waitFor();
    if (width < 768) await page.keyboard.press('Escape');
    else await page.getByRole('button', { name: '关闭讨论' }).click();
    await page.getByText(note.comment, { exact: true }).waitFor({ state: 'hidden' });
    await page.locator('.wiki-prose strong mark').click();
    await page.getByText(note.comment, { exact: true }).waitFor();

    await page.goto(wikiUrl);
    await page.getByRole('button', { name: '讨论', exact: true }).click();
    await page.getByText('点击展开批注').click();
    await checkTarget(page, '.wiki-prose strong mark[data-active-quote]');

    const docUrl = base + '/document/' + doc.id;
    for (const prefix of ['?annotation=', '#annotation-']) {
      await page.goto(docUrl + prefix + textNote.id);
      await checkTarget(page, '[data-paragraph-id="' + textNote.paragraph_id + '"] mark[data-annotation-id]');
    }
    await page.goto(base + '/document/' + pdf.id + '?annotation=' + pdfNote.id);
    await checkTarget(page, '[data-pdf-page="5"] [data-annotation-id="' + pdfNote.id + '"]');
    // Toasts are transient; observe from document start so a fast production
    // render cannot dismiss the invalid-link message before goto() resolves.
    await page.addInitScript(() => {
      window.__invalidAnnotationToastSeen = false;
      const check = () => {
        if (document.body?.innerText.includes('批注不存在或无权查看')) {
          window.__invalidAnnotationToastSeen = true;
        }
      };
      new MutationObserver(check).observe(document, {
        subtree: true,
        childList: true,
        characterData: true,
      });
    });
    await page.goto(docUrl + '?annotation=' + wikiNote.id);
    await page.waitForFunction(() => window.__invalidAnnotationToastSeen === true);
    assert.deepEqual(views, [wikiNote.id, textNote.id, textNote.id, pdfNote.id]);
    // Search results must navigate to the Wiki, even without a document id.
    await page.goto(wikiUrl);
    await page.getByRole('button', { name: '搜索文献、作者、批注或用户' }).click();
    await page.getByPlaceholder('搜索文献、作者、用户或批注…').fill('原文证据');
    await page.getByRole('option').filter({ hasText: note.comment }).click();
    await page.waitForURL(wikiUrl + '?annotation=' + wikiNote.id);
    await checkTarget(page, '.wiki-prose strong mark[data-active-quote]');

    // A synthetic session exists only in the browser, against our mock API.
    await page.addInitScript(user => {
      const session = {
        user, access_token: 'offline', refresh_token: 'offline',
        expires_at: Math.floor(Date.now() / 1000) + 3600,
      };
      document.cookie = 'sb-127-auth-token=' + encodeURIComponent(JSON.stringify(session)) + '; path=/';
    }, { id: profile.id });
    await page.goto(wikiUrl);
    await page.getByRole('button', { name: '编辑', exact: true }).waitFor();
    const quote = page.locator('.wiki-prose strong mark');
    await quote.scrollIntoViewIfNeeded();
    await quote.evaluate(el => {
      const range = document.createRange();
      range.selectNodeContents(el);
      window.getSelection().removeAllRanges();
      window.getSelection().addRange(range);
    });
    await page.getByText('讨论这段', { exact: true }).click();
    const draft = page.getByPlaceholder('写下你的想法...');
    await draft.fill('保留草稿再重试');
    const publish = page.getByRole('button', { name: '保存私密批注', exact: true });
    await publish.click();
    await page.getByText('讨论未保存，请重试').first().waitFor();
    assert.equal(await draft.inputValue(), '保留草稿再重试');
    await publish.click();
    await page.getByText('保留草稿再重试', { exact: true }).waitFor();
    await page.locator('.wiki-prose strong mark[data-active-quote]').waitFor();
    assert.deepEqual(errors, []);
  });
}
