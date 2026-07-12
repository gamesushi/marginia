import type { ParsedDocument, ParsedChapter, ParsedParagraph } from '@/lib/types';

/**
 * Chapter heading patterns for auto-detection.
 * Supports English and Chinese conventions.
 */
const CHAPTER_PATTERNS = [
  // English patterns
  /^Chapter\s+\d+[.:：]?\s*(.*)/i,
  /^CHAPTER\s+\d+[.:：]?\s*(.*)/,
  /^Part\s+\d+[.:：]?\s*(.*)/i,
  /^Section\s+\d+[.:：]?\s*(.*)/i,
  /^Book\s+\d+[.:：]?\s*(.*)/i,
  // Roman numeral chapters
  /^Chapter\s+[IVXLCDM]+[.:：]?\s*(.*)/i,
  /^Part\s+[IVXLCDM]+[.:：]?\s*(.*)/i,
  // Chinese patterns
  /^第[一二三四五六七八九十百千零〇\d]+[章节篇回卷部][.:：]?\s*(.*)/,
  /^第[一二三四五六七八九十百千零〇\d]+[章节篇回卷部]\s+(.*)/,
  // Numbered prefix patterns
  /^(\d{1,4})[.、]\s+(.+)/,
  // All-caps single-line heading (e.g., "PROLOGUE", "EPILOGUE")
  /^(PROLOGUE|EPILOGUE|PREFACE|FOREWORD|INTRODUCTION|CONCLUSION|AFTERWORD|APPENDIX)\s*(.*)/i,
];

/**
 * Parse a plain TXT file into a structured ParsedDocument.
 *
 * Strategy:
 * 1. Read full text
 * 2. Detect chapter boundaries using heading patterns
 * 3. Split chapter content by empty lines into paragraphs
 */
export async function parseTxt(file: File): Promise<ParsedDocument> {
  const text = await file.text();
  return parseTxtContent(text, file.name);
}

/**
 * Parse raw text content string.
 * Exported for use by server-side parse API.
 */
export function parseTxtContent(
  text: string,
  filename: string
): ParsedDocument {
  const title = filename.replace(/\.txt$/i, '');
  const language = detectLanguage(text);

  const lines = text.split('\n');
  const chapterBoundaries = detectChapterBoundaries(lines);

  let chapters: ParsedChapter[];

  if (chapterBoundaries.length > 0) {
    chapters = buildChaptersFromBoundaries(lines, chapterBoundaries);
  } else {
    // No chapter pattern detected — auto-split by content length
    chapters = autoSplitChapters(text);
  }

  // Ensure at least one chapter
  if (chapters.length === 0) {
    chapters.push({
      title: title,
      order_index: 0,
      paragraphs: [{
        content: text.trim() || 'Empty document',
        order_index: 0,
      }],
    });
  }

  return {
    title,
    author: '',
    description: '',
    language,
    chapters,
  };
}

/**
 * Detect chapter boundaries in lines using heading patterns.
 * Returns array of { lineIndex, title } objects.
 */
function detectChapterBoundaries(
  lines: string[]
): { lineIndex: number; title: string }[] {
  const boundaries: { lineIndex: number; title: string }[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;

    for (const pattern of CHAPTER_PATTERNS) {
      const match = line.match(pattern);
      if (match) {
        // Construct chapter title from match
        const subtitle = (match[1] || match[2] || '').trim();
        const title = subtitle ? `${line.split(subtitle)[0].trim()} ${subtitle}`.trim() : line;

        // Validate: chapter headings are usually short standalone lines
        // preceded by an empty line (or at the start of file)
        const prevLine = i > 0 ? lines[i - 1].trim() : '';
        const isIsolated = i === 0 || prevLine === '' || prevLine.length < 3;

        if (isIsolated && line.length < 120) {
          boundaries.push({ lineIndex: i, title });
          break;
        }
      }
    }
  }

  return boundaries;
}

/**
 * Build chapters from detected boundaries.
 */
function buildChaptersFromBoundaries(
  lines: string[],
  boundaries: { lineIndex: number; title: string }[]
): ParsedChapter[] {
  const chapters: ParsedChapter[] = [];
  let chapterIndex = 0;

  // Content before first chapter
  if (boundaries[0].lineIndex > 0) {
    const preContent = lines.slice(0, boundaries[0].lineIndex).join('\n').trim();
    if (preContent) {
      const paragraphs = splitIntoParagraphs(preContent);
      if (paragraphs.length > 0) {
        chapters.push({
          title: 'Preface',
          order_index: chapterIndex,
          paragraphs,
        });
        chapterIndex++;
      }
    }
  }

  // Build each chapter
  for (let i = 0; i < boundaries.length; i++) {
    const boundary = boundaries[i];
    const startLine = boundary.lineIndex + 1;
    const endLine =
      i + 1 < boundaries.length ? boundaries[i + 1].lineIndex : lines.length;

    const chapterContent = lines.slice(startLine, endLine).join('\n').trim();
    const paragraphs = splitIntoParagraphs(chapterContent);

    chapters.push({
      title: boundary.title,
      order_index: chapterIndex,
      paragraphs:
        paragraphs.length > 0
          ? paragraphs
          : [{ content: boundary.title, order_index: 0 }],
    });
    chapterIndex++;
  }

  return chapters;
}

/**
 * Auto-split content into chapters when no heading patterns are found.
 * Splits every ~50 paragraphs into a chapter.
 */
function autoSplitChapters(text: string): ParsedChapter[] {
  const allParagraphs = splitIntoParagraphs(text);

  if (allParagraphs.length === 0) return [];

  const PARAGRAPHS_PER_CHAPTER = 50;
  const chapters: ParsedChapter[] = [];

  if (allParagraphs.length <= PARAGRAPHS_PER_CHAPTER) {
    chapters.push({
      title: 'Content',
      order_index: 0,
      paragraphs: allParagraphs,
    });
    return chapters;
  }

  for (let i = 0; i < allParagraphs.length; i += PARAGRAPHS_PER_CHAPTER) {
    const chunkParagraphs = allParagraphs.slice(
      i,
      i + PARAGRAPHS_PER_CHAPTER
    );
    // Re-index paragraph order within this chapter
    const reindexed = chunkParagraphs.map((p, idx) => ({
      ...p,
      order_index: idx,
    }));

    chapters.push({
      title: `Section ${chapters.length + 1}`,
      order_index: chapters.length,
      paragraphs: reindexed,
    });
  }

  return chapters;
}

/**
 * Split text into paragraphs by empty lines.
 * Merges very short consecutive lines that likely form a single paragraph.
 */
function splitIntoParagraphs(text: string): ParsedParagraph[] {
  const paragraphs: ParsedParagraph[] = [];
  let paraIndex = 0;

  // Split by blank lines (one or more empty lines)
  const blocks = text.split(/\n\s*\n/);

  for (const block of blocks) {
    // Join lines within a block, collapsing single newlines to spaces
    const content = block
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l.length > 0)
      .join(' ')
      .trim();

    if (content) {
      paragraphs.push({
        content,
        order_index: paraIndex,
      });
      paraIndex++;
    }
  }

  return paragraphs;
}

/**
 * Simple heuristic to detect if text is primarily Chinese.
 */
function detectLanguage(text: string): string {
  const sample = text.slice(0, 2000);
  const cjkPattern = /[\u4e00-\u9fff\u3400-\u4dbf]/g;
  const cjkMatches = sample.match(cjkPattern);
  const cjkRatio = cjkMatches ? cjkMatches.length / sample.length : 0;

  if (cjkRatio > 0.15) return 'zh';

  // Check for Japanese (Hiragana/Katakana)
  const jpPattern = /[\u3040-\u309f\u30a0-\u30ff]/g;
  const jpMatches = sample.match(jpPattern);
  if (jpMatches && jpMatches.length / sample.length > 0.05) return 'ja';

  return 'en';
}
