import { createRequire } from 'node:module';
const require = createRequire('/Users/hebeihang/.workbuddy/binaries/node/workspace/node_modules/');
const { chromium } = require('playwright');
const { Pool } = require('pg');
const APP = 'http://localhost:3000';
const pool = new Pool({ connectionString: 'postgresql://postgres:postgres@127.0.0.1:54322/postgres' });

const ts = Date.now();
const email = `dbg_${ts}@test.dev`, username = `dbg_${ts}`, password = 'dbgpass123';

const browser = await chromium.launch();
const page = await browser.newPage();
page.on('pageerror', (e) => console.log('PAGEERR', String(e)));
page.on('console', (m) => { if (m.type()==='error') console.log('CONSOLE.ERR', m.text()); });

await page.goto(`${APP}/register`, { waitUntil: 'networkidle' });
await page.fill('#email', email); await page.fill('#username', username);
await page.fill('#password', password); await page.fill('#confirm-password', password);
await page.getByRole('button', { name: '注册', exact: true }).click();
await page.waitForTimeout(2500);
console.log('after register url =', page.url());

const { rows } = await pool.query('SELECT id FROM profiles WHERE username=$1', [username]);
await pool.query('UPDATE profiles SET is_moderator=true WHERE id=$1', [rows[0].id]);
await page.goto(`${APP}/home`, { waitUntil: 'networkidle' });
await page.waitForTimeout(1000);

// PUBLIC LIBRARY
await page.goto(`${APP}/library?tab=public`, { waitUntil: 'networkidle' });
await page.waitForSelector('text=公共书库', { timeout: 10000 }).catch(()=>console.log('no 公共书库 heading'));
await page.waitForTimeout(3000);
const docLinks = await page.locator('a[href^="/document/"]').count();
const bodyText = await page.locator('body').innerText();
console.log('--- PUBLIC LIBRARY ---');
console.log('doc card links:', docLinks);
console.log('contains 食南之徒:', bodyText.includes('食南之徒'));
console.log('contains 文学小说:', bodyText.includes('文学小说'));
console.log('contains 天涯神贴:', bodyText.includes('天涯神贴'));
console.log('snippet (first 600):', JSON.stringify(bodyText.slice(0,600)));

// REVIEW
await page.goto(`${APP}/review`, { waitUntil: 'networkidle' });
await page.waitForTimeout(2500);
const rbody = await page.locator('body').innerText();
console.log('--- REVIEW ---');
console.log('contains 无审核权限:', rbody.includes('无审核权限'));
console.log('contains 待审核队列已清空:', rbody.includes('待审核队列已清空'));
console.log('review body snippet:', JSON.stringify(rbody.slice(0,400)));

await browser.close(); await pool.end();
