/**
 * Helpers for browser-native text-to-speech (Web Speech API) reading.
 *
 * We deliberately avoid any cloud TTS dependency: system voices work offline
 * (including PWA offline documents), cost nothing, and support Chinese /
 * English / Japanese out of the box on macOS, Windows, iOS and Android.
 */

export type SpeechLang = 'zh-CN' | 'en-US' | 'ja-JP';

export interface SpeakableBlock {
  /** DOM element id/paragraph key, used to highlight the active block. */
  id: string;
  text: string;
}

export function isSpeechSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof window.SpeechSynthesisUtterance !== 'undefined'
  );
}

/** Rough script detection so bilingual documents switch voice per sentence. */
export function detectSpeechLang(text: string, fallback: SpeechLang = 'zh-CN'): SpeechLang {
  const han = (text.match(/[\u4e00-\u9fff]/g) || []).length;
  const kana = (text.match(/[\u3040-\u30ff]/g) || []).length;
  const latin = (text.match(/[A-Za-z]/g) || []).length;
  if (kana > 0 && kana >= han * 0.3) return 'ja-JP';
  if (han > 0 && han >= latin * 0.35) return 'zh-CN';
  if (latin > 0) return 'en-US';
  return fallback;
}

export function langPrefix(lang: SpeechLang): string {
  return lang === 'zh-CN' ? 'zh' : lang === 'ja-JP' ? 'ja' : 'en';
}

/** Prefer a local, natural-sounding voice matching the requested language. */
export function pickVoice(voices: SpeechSynthesisVoice[], lang: SpeechLang): SpeechSynthesisVoice | null {
  if (!voices.length) return null;
  const prefix = langPrefix(lang);
  const candidates = voices.filter((v) => v.lang.toLowerCase().replace('_', '-').startsWith(prefix));
  if (!candidates.length) return null;
  const score = (v: SpeechSynthesisVoice) => {
    let s = 0;
    if (v.lang.toLowerCase().replace('_', '-') === lang.toLowerCase()) s += 4;
    if (v.localService) s += 2;
    if (/premium|natural|enhanced|neural|ting-ting|xiaoxiao|huihui|meijia|samantha|google/i.test(v.name)) s += 3;
    if (/compact|espeak|festival/i.test(v.name)) s -= 3;
    return s;
  };
  return [...candidates].sort((a, b) => score(b) - score(a))[0];
}

/** Clean text from rendered DOM before handing it to the speech engine. */
function cleanText(raw: string): string {
  return raw
    .replace(/:::lang\s+\S+/gi, '')
    .replace(/^\s*:::\s*$/gm, '')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Collect visible, readable blocks from the reader content container.
 * Because we read from rendered DOM, language filtering (`:::lang`), Markdown
 * rendering and annotations are all respected automatically. Non-body cards
 * (such as the summary) are excluded because they lack speech block attributes.
 */
export function collectSpeakableBlocks(root: HTMLElement): SpeakableBlock[] {
  const nodes = root.querySelectorAll<HTMLElement>(
    '[data-paragraph-id], [data-speech-heading]'
  );
  const blocks: SpeakableBlock[] = [];
  const seen = new Set<string>();

  nodes.forEach((node) => {
    // Skip anything hidden by the current language mode or CSS.
    if (node.closest('[hidden], [aria-hidden="true"]')) return;
    const style = window.getComputedStyle(node);
    if (style.display === 'none' || style.visibility === 'hidden') return;

    const id = node.dataset.paragraphId || node.dataset.speechHeading || `blk-${blocks.length}`;
    if (seen.has(id)) return;

    const textTarget = node.querySelector<HTMLElement>('[data-text-content]') || node;
    const text = cleanText(textTarget.innerText || '');
    if (!text || text.length < 2) return;
    // Skip pure image / video captions and code-heavy noise.
    if (/^!\[.*\]\(.*\)$/.test(text)) return;
    if (/^<\/?(video|img|figure)\b/i.test(text)) return;

    seen.add(id);
    blocks.push({ id, text });
  });

  return blocks;
}

/**
 * Split a block into utterance-sized chunks. Chrome's speechSynthesis can
 * silently stop on very long utterances (~15s+), so keep each chunk short and
 * break on sentence punctuation where possible.
 */
export function splitUtterances(text: string, maxLen = 110): string[] {
  const raw = text
    .split(/(?<=[。！？!?；;：:])\s*|(?<=[.!?])\s+(?=[A-Z"“'(])|\n+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const out: string[] = [];
  for (const piece of raw) {
    if (piece.length <= maxLen) {
      out.push(piece);
      continue;
    }
    let rest = piece;
    while (rest.length > maxLen) {
      // Prefer a natural break near the limit.
      let cut = rest.lastIndexOf('，', maxLen);
      if (cut < maxLen * 0.45) cut = rest.lastIndexOf(',', maxLen);
      if (cut < maxLen * 0.45) cut = rest.lastIndexOf(' ', maxLen);
      if (cut < maxLen * 0.45) cut = maxLen;
      out.push(rest.slice(0, cut + 1).trim());
      rest = rest.slice(cut + 1).trim();
    }
    if (rest) out.push(rest);
  }
  return out;
}
