/**
 * import-skill-library.mjs — 把 registry.json 里的 Skill 导入站内「Skill」板块
 *
 * 每个 Skill 一篇文档：中文介绍（做什么、何时用、安装、来源、许可）
 * + 原文 SKILL.md（只在许可允许再分发时附上，否则只给链接）。
 * 另生成一篇合集：按来源帖子列出 Skill 与相关工具。
 *
 * 原文来自本地克隆目录 --src <dir>（默认 $KIROCREW_SCRATCH/sk）。
 * 用法：node scripts/skill-library/import-skill-library.mjs [--dry] [--refresh] [--src dir]
 */
import { readFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';

const argv = process.argv;
const DRY = argv.includes('--dry');
const REFRESH = argv.includes('--refresh');
const SRC = argv.includes('--src') ? argv[argv.indexOf('--src') + 1] : join(process.env.KIROCREW_SCRATCH || '.', 'sk');
const SEED_USER_ID = '4a05f686-caf3-463d-8aaa-66954a1782da';
const reg = JSON.parse(readFileSync(new URL('./registry.json', import.meta.url), 'utf8'));
const env = Object.fromEntries(readFileSync(new URL('../.env.production', import.meta.url), 'utf8').split('\n')
  .map((l) => l.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/)).filter(Boolean).map((m) => [m[1], m[2].replace(/^["']|["']$/g, '')]));
const U = env.NEXT_PUBLIC_SUPABASE_URL, K = env.SUPABASE_SERVICE_ROLE_KEY;
const H = { apikey: K, Authorization: `Bearer ${K}`, 'Content-Type': 'application/json' };
const sha = (s) => createHash('sha256').update(s, 'utf8').digest('hex');
const today = new Date().toISOString().slice(0, 10);

async function api(path, init = {}) {
  const r = await fetch(`${U}/rest/v1/${path}`, { ...init, headers: { ...H, ...(init.headers || {}) } });
  if (!r.ok) throw new Error(`${path} ${r.status} ${await r.text()}`);
  const t = await r.text();
  return t ? JSON.parse(t) : null;
}

/** 按空行切段，代码块整体算一段；frontmatter 去掉 */
function paragraphs(md) {
  const body = md.replace(/^---\n[\s\S]*?\n---\n/, '');
  const out = []; let buf = []; let fence = null;
  for (const line of body.split('\n')) {
    const m = line.match(/^\s*(`{3,}|~{3,})/);
    if (fence) { buf.push(line); if (m && m[1][0] === fence[0] && m[1].length >= fence.length) { fence = null; out.push(buf.join('\n')); buf = []; } continue; }
    if (m) { if (buf.length) out.push(buf.join('\n')); buf = [line]; fence = m[1]; continue; }
    if (!line.trim()) { if (buf.length) out.push(buf.join('\n')); buf = []; continue; }
    buf.push(line);
  }
  if (buf.length) out.push(buf.join('\n'));
  return out.map((s) => s.trim()).filter(Boolean);
}

function skillDoc(s) {
  const intro = [
    `> ${s.summary}`,
    [
      `- 作者：${s.author}`,
      `- 仓库：[${s.repo.replace(/^https?:\/\//, '')}](${s.repo})`,
      s.version ? `- 版本：${s.version}` : null,
      `- 许可：${s.license}`,
      `- 发现于：[X 帖子](${reg.found_in[s.found_in]})`,
      `- 收录日期：${today}`,
    ].filter(Boolean).join('\n'),
    '## 它能做什么',
    s.what.map((w) => `- ${w}`).join('\n'),
    '## 什么时候用',
    s.when,
    '## 安装',
    '```bash\n' + s.install + '\n```',
    s.install_note || null,
  ].filter(Boolean);
  if (!s.redistribute) {
    intro.push('## 原文', `作者的许可只允许个人非商业使用，不允许公开转载或打包再分发，所以本站不收录 SKILL.md 原文。请到 [GitHub 仓库](${s.repo}) 阅读和安装。`);
    return { chapters: [{ title: '介绍', paragraphs: intro }] };
  }
  const chapters = [{ title: '介绍', paragraphs: [...intro, '## 原文', `下面是 Skill 原文（英文），按 ${s.license} 许可转载，未改动。`] }];
  for (const f of s.source_files) {
    const p = join(SRC, f);
    if (!existsSync(p)) throw new Error(`missing source ${p}`);
    chapters.push({ title: f.split('/').slice(-2).join('/'), paragraphs: paragraphs(readFileSync(p, 'utf8')) });
  }
  return { chapters };
}

function collectionDoc() {
  const bySrc = {};
  for (const s of reg.skills) (bySrc[s.found_in] ||= []).push(s);
  const paras = [
    '> 从 X 上两篇整理帖里提取出的 Agent Skill 与配套工具。每个 Skill 在本站有单独一页（Skill 板块），这里是总目录。',
  ];
  const label = { nanyuan0412: '南鸢 @nanyuan0412：《毫无保留的开源了我的可灵 4.5 动漫导演 Skill》', xulijian1994: '@xulijian1994：《游戏数值策划的祖传手艺，也该炼成焚诀了》' };
  for (const [k, list] of Object.entries(bySrc)) {
    paras.push(`## ${label[k] || k}`, `原帖：[X](${reg.found_in[k]})`);
    paras.push(list.map((s) => `- **${s.title.replace(/^Skill｜/, '')}**：${s.summary}（[仓库](${s.repo})，${s.license.split('（')[0]}）`).join('\n'));
    if (k === 'xulijian1994') {
      paras.push('### 同帖推荐的工具（不是 Skill）');
      paras.push(reg.tools.map((t) => `- **${t.name}**：${t.what}（[链接](${t.repo})，${t.license}）`).join('\n'));
      paras.push('原帖作者的建议：Headless Game Balance 负责验证实际游戏表现，Mechflow 负责数值建模与参数寻优，两者配合使用。');
    }
  }
  return { chapters: [{ title: '目录', paragraphs: paras }] };
}

async function upsert({ fileUrl, title, author, tags, description, chapters }) {
  const total = chapters.reduce((a, c) => a + c.paragraphs.length, 0);
  console.log(`${DRY ? 'DRY ' : ''}${title} · ${total} paragraphs`);
  if (DRY) return;
  const ex = await api(`documents?select=id&file_url=eq.${encodeURIComponent(fileUrl)}`);
  if (ex[0]) {
    if (!REFRESH) { console.log('  skip (exists)'); return; }
    const ann = await fetch(`${U}/rest/v1/annotations?select=id&document_id=eq.${ex[0].id}`, { headers: { ...H, Prefer: 'count=exact', Range: '0-0' } });
    if (Number((ann.headers.get('content-range') || '/0').split('/')[1]) > 0) { console.log('  skip refresh: has annotations'); return; }
    await api(`documents?id=eq.${ex[0].id}`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
  }
  const size = chapters.reduce((a, c) => a + c.paragraphs.reduce((b, p) => b + Buffer.byteLength(p), 0), 0);
  const [doc] = await api('documents', { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify({
    user_id: SEED_USER_ID, title, description, author, format: 'markdown', visibility: 'public', folder: null, tags,
    file_url: fileUrl, file_size: size, language: 'zh', is_parsed: true, chapter_count: chapters.length,
  }) });
  for (let ci = 0; ci < chapters.length; ci++) {
    const ch = chapters[ci];
    const [row] = await api('chapters', { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ document_id: doc.id, order_index: ci, title: ch.title, paragraph_count: ch.paragraphs.length }) });
    const rows = ch.paragraphs.map((content, order_index) => ({ chapter_id: row.id, document_id: doc.id, order_index, content, content_hash: sha(content), word_count: content.length }));
    for (let i = 0; i < rows.length; i += 400) await api('paragraphs', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(rows.slice(i, i + 400)) });
  }
  console.log(`  OK ${doc.id}`);
}

for (const s of reg.skills) {
  await upsert({ fileUrl: `marginia://skills/${s.slug}`, title: s.title, author: s.author, tags: s.tags, description: s.summary, ...skillDoc(s) });
}
await upsert({
  fileUrl: 'marginia://skills/_collection-2026-12-x-posts', title: '合集｜游戏数值与动漫视频 Skill：从 X 整理帖里提取',
  author: 'Marginia', tags: ['Skill', '游戏开发', 'AI 视频', 'AI', 'insight'], description: '两篇 X 整理帖里的 Agent Skill 与工具总目录。', ...collectionDoc(),
});
