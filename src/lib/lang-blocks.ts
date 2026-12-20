import type { LangMode } from './types';

// Language codes we treat as Chinese / English / Japanese. The wiki import
// pipeline writes `:::lang chs` / `:::lang eng` / `:::lang jpn`
// (see scripts/import-bookhub4.mjs), but we accept a few common aliases so
// hand-edited pages don't fall through the cracks.
const CHINESE = new Set(['chs', 'ch', 'cn', 'zh', 'zho', 'chi', 'chinese', '中文']);
const ENGLISH = new Set(['eng', 'en', 'english']);
const JAPANESE = new Set(['jpn', 'ja', 'jp', 'japanese', '日本語', '日文']);

const OPEN_RE = /^:::lang\s+([^\s]+)\s*$/;
const OPEN_INLINE_RE = /^:::lang\s+([^\s]+)\s+(.*)$/;
const CLOSE_RE = /^:::\s*$/;

// Shared content (tables, figures, code) is intentionally not tied to one
// language — it must stay visible in every single-language mode.
const SHARED = new Set(['common', 'all', 'shared']);

export function langMatches(lang: string, mode: LangMode): boolean {
  const l = lang.toLowerCase();
  if (mode === 'both') return true;
  if (SHARED.has(l)) return true;
  if (mode === 'chs') return CHINESE.has(l);
  if (mode === 'eng') return ENGLISH.has(l);
  if (mode === 'jpn') return JAPANESE.has(l);
  return false;
}

export function hasLangBlocks(md: string): boolean {
  return /:::lang\s+[^\s]+/i.test(md);
}

/**
 * Strip `:::lang X ... :::` fence markers from raw wiki markdown and keep only the
 * content of the language(s) the reader asked for. Lines outside any `:::lang`
 * block (headings, lists, shared intro…) are always kept. This mirrors the
 * reader's per-paragraph language filtering (chapter-section.tsx) but operates on
 * the raw markdown string the wiki page renders with ReactMarkdown.
 */
export function filterLangMarkdown(md: string, mode: LangMode): string {
  if (!hasLangBlocks(md)) return md;

  const lines = md.split(/\r?\n/);
  const out: string[] = [];
  let inLang = false;
  let skip = false;

  for (const line of lines) {
    const trimmed = line.trim();

    // `:::lang chs` on its own line — opens a block.
    const open = OPEN_RE.exec(trimmed);
    if (open) {
      inLang = true;
      skip = !langMatches(open[1], mode);
      continue; // drop the marker line
    }

    // `:::lang eng some inline text` — marker + content on the same line.
    const openInline = OPEN_INLINE_RE.exec(trimmed);
    if (openInline) {
      inLang = true;
      if (langMatches(openInline[1], mode)) {
        out.push(openInline[2]);
      }
      continue;
    }

    // `:::` closes the current language block.
    if (CLOSE_RE.test(trimmed) && inLang) {
      inLang = false;
      skip = false;
      continue; // drop the closing marker
    }

    if (!skip) out.push(line);
  }

  return out.join('\n');
}
