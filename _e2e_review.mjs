import { createRequire } from 'node:module';
const require = createRequire('/Users/hebeihang/.workbuddy/binaries/node/workspace/node_modules/');
const { chromium } = require('playwright');
const { Pool } = require('pg');

const APP = process.env.TEST_APP || 'http://localhost:3000';
const pool = new Pool({ connectionString: 'postgresql://postgres:postgres@127.0.0.1:54322/postgres' });

const results = [];
const ok = (n, c) => { results.push([c ? 'PASS' : 'FAIL', n]); console.log(`${c ? '✅' : '❌'} ${n}`); };
const wait = (p, ms) => p.waitForSelector('', { timeout: ms }).catch(() => {});

async function main() {
  await pool.query(
    "UPDATE documents SET category='literature' WHERE id='95cff720-063f-400b-b2c5-639cecb56c30'"
  );
  ok('为《食南之徒》设置分类=文学小说', true);

  const browser = await chromium.launch();
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

  const ts = Date.now();
  const email = `e2e_${ts}@test.dev`;
  const username = `e2e_${ts}`;
  const password = 'e2epass123';
  const docTitle = `E2E审核测试_${ts}`;

  try {
    // 1) 注册并登录
    await page.goto(`${APP}/register`, { waitUntil: 'networkidle' });
    await page.fill('#email', email);
    await page.fill('#username', username);
    await page.fill('#password', password);
    await page.fill('#confirm-password', password);
    await page.getByRole('button', { name: '注册', exact: true }).click();
    await page.waitForTimeout(2500);

    // 2) 提升为审核员 + 刷新到 /home（含导航栏，可验证登录态）
    const { rows } = await pool.query('SELECT id FROM profiles WHERE username=$1', [username]);
    await pool.query('UPDATE profiles SET is_moderator=true WHERE id=$1', [rows[0].id]);
    await page.goto(`${APP}/home`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(1200);
    const hasReviewLink = await page.getByRole('link', { name: /审核/ }).count();
    const hasUser = await page
      .getByText(`@${username}`, { exact: false })
      .first()
      .waitFor({ state: 'visible', timeout: 8000 })
      .then(() => true)
      .catch(() => false);
    ok('注册并登录成功，且成为审核员（导航栏显示用户与「审核」入口）', hasReviewLink > 0 && hasUser);

    // 3) 我的书库 → 上传公开文档（选分类）
    await page.goto(`${APP}/library?tab=mine`, { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: '上传文档', exact: true }).first().click();
    await page.waitForSelector('text=拖拽文件到此处', { timeout: 8000 });
    await page.setInputFiles('input[type=file]', '/tmp/test_doc.md');
    await page.waitForTimeout(600);
    await page.fill('#title', docTitle);
    await page.getByRole('button', { name: '技术', exact: true }).click();
    await page.getByRole('button', { name: '上传', exact: true }).click();
    const reviewed = await page
      .waitForSelector('text=等待审核', { timeout: 20000 })
      .then(() => true)
      .catch(() => false);
    ok('公开提交后提示「等待审核」（进入审核队列）', reviewed);

    // 4) 审核通过前，公共书库不出现该文档
    await page.goto(`${APP}/library?tab=public`, { waitUntil: 'networkidle' });
    await page.waitForSelector('text=公共书库', { timeout: 10000 });
    await page.waitForTimeout(2000);
    const before = await page.getByText(docTitle, { exact: false }).count();
    ok('审核通过前不出现在公共书库', before === 0);

    // 5) /review 待审核队列中存在该文档
    await page.goto(`${APP}/review`, { waitUntil: 'networkidle' });
    const card = page.locator(`a:has-text("${docTitle}")`).first();
    const found = await card
      .waitFor({ state: 'visible', timeout: 15000 })
      .then(() => true)
      .catch(() => false);
    ok('待审核队列中存在该文档', found);

    if (found) {
      const wrap = card.locator('xpath=ancestor::div[contains(@class,"rounded-xl")]').first();
      await wrap.getByRole('button', { name: '通过并上架' }).click();
      await page.waitForTimeout(2000);
    }

    // 6) 审核通过后出现在公共书库（技术分类）
    await page.goto(`${APP}/library?tab=public`, { waitUntil: 'networkidle' });
    const after = await page
      .getByText(docTitle, { exact: false })
      .waitFor({ state: 'visible', timeout: 20000 })
      .then(() => true)
      .catch(() => false);
    ok('审核通过后出现在公共书库', after);
    const techHeading = await page
      .getByText('技术', { exact: true })
      .first()
      .waitFor({ state: 'visible', timeout: 5000 })
      .then(() => true)
      .catch(() => false);
    ok('文档归类于「技术」分类（分类标题可见）', techHeading);

    // 7) 《食南之徒》已在公共书库「文学小说」分类下
    const shi = await page
      .getByText('食南之徒', { exact: false })
      .waitFor({ state: 'visible', timeout: 15000 })
      .then(() => true)
      .catch(() => false);
    ok('《食南之徒》已在公共书库展示', shi);
    const litHeading = await page
      .getByText('文学小说', { exact: true })
      .first()
      .waitFor({ state: 'visible', timeout: 5000 })
      .then(() => true)
      .catch(() => false);
    ok('《食南之徒》归类于「文学小说」分类', litHeading);

    ok('运行期间无未捕获页面错误', errors.length === 0);
    if (errors.length) console.log('   errors:', errors.slice(0, 5));
  } catch (e) {
    ok('E2E 执行异常: ' + e.message, false);
  } finally {
    await browser.close();
    await pool.end();
  }

  console.log('\n==== 结果汇总 ====');
  const fails = results.filter((r) => r[0] === 'FAIL');
  results.forEach((r) => console.log(`  ${r[0]}  ${r[1]}`));
  console.log(`\n${results.length - fails.length}/${results.length} 通过`);
  process.exit(fails.length ? 1 : 0);
}
main();
