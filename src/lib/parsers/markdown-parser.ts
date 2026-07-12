import type { ParsedDocument, ParsedChapter, ParsedParagraph } from '@/lib/types';

/**
 * Parse a Markdown file into a structured ParsedDocument.
 *
 * Strategy:
 * 1. Extract YAML frontmatter for metadata (title, author, etc.)
 * 2. Split by ## headings into chapters
 * 3. Split each chapter's content by double newlines into paragraphs
 */
export async function parseMarkdown(file: File): Promise<ParsedDocument> {
  const text = await file.text();
  return parseMarkdownContent(text, file.name);
}

/**
 * Parse raw markdown content string.
 * Exported for use by server-side parse API.
 */
export function parseMarkdownContent(
  text: string,
  filename: string
): ParsedDocument {
  // Extract frontmatter if present
  const { frontmatter, body } = extractFrontmatter(text);

  const title =
    frontmatter.title ||
    extractFirstHeading(body) ||
    filename.replace(/\.md$/i, '');
  const author = frontmatter.author || '';
  const description = frontmatter.description || '';
  const language = frontmatter.language || frontmatter.lang || 'en';

  // Split by headings (## or #)
  const chapters = splitIntoChapters(body);

  return {
    title,
    author,
    description,
    language,
    chapters,
  };
}

/**
 * Extract YAML-like frontmatter from markdown text.
 * Supports simple key: value pairs between --- delimiters.
 */
function extractFrontmatter(text: string): {
  frontmatter: Record<string, string>;
  body: string;
} {
  const frontmatter: Record<string, string> = {};

  const fmMatch = text.match(/^---\s*\n([\s\S]*?)\n---\s*\n/);
  if (!fmMatch) {
    return { frontmatter, body: text };
  }

  const fmBlock = fmMatch[1];
  const body = text.slice(fmMatch[0].length);

  // Parse simple key: value pairs
  const lines = fmBlock.split('\n');
  for (const line of lines) {
    const colonIdx = line.indexOf(':');
    if (colonIdx > 0) {
      const key = line.slice(0, colonIdx).trim().toLowerCase();
      let value = line.slice(colonIdx + 1).trim();
      // Remove surrounding quotes
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      frontmatter[key] = value;
    }
  }

  return { frontmatter, body };
}

/**
 * Extract the first H1 heading from markdown text.
 */
function extractFirstHeading(text: string): string | null {
  const match = text.match(/^#\s+(.+)$/m);
  return match ? match[1].trim() : null;
}

/**
 * Split markdown content into chapters by ## headings.
 * If no ## headings are found, try # headings.
 * If no headings at all, treat entire content as one chapter.
 */
function splitIntoChapters(body: string): ParsedChapter[] {
  const chapters: ParsedChapter[] = [];

  // Try splitting by ## first
  let headingPattern = /^##\s+(.+)$/gm;
  let matches = [...body.matchAll(headingPattern)];

  // Fall back to # headings if no ## found
  if (matches.length === 0) {
    headingPattern = /^#\s+(.+)$/gm;
    matches = [...body.matchAll(headingPattern)];
  }

  if (matches.length === 0) {
    // No headings found — treat entire content as one chapter
    const paragraphs = splitIntoParagraphs(body.trim());
    if (paragraphs.length > 0) {
      chapters.push({
        title: 'Content',
        order_index: 0,
        paragraphs,
      });
    }
    return chapters;
  }

  // Check for content before the first heading
  const firstMatchIndex = matches[0].index!;
  const preContent = body.slice(0, firstMatchIndex).trim();
  let chapterIndex = 0;

  if (preContent) {
    const paragraphs = splitIntoParagraphs(preContent);
    if (paragraphs.length > 0) {
      chapters.push({
        title: 'Introduction',
        order_index: chapterIndex,
        paragraphs,
      });
      chapterIndex++;
    }
  }

  // Process each heading section
  for (let i = 0; i < matches.length; i++) {
    const match = matches[i];
    const chapterTitle = match[1].trim();
    const startIdx = match.index! + match[0].length;
    const endIdx = i + 1 < matches.length ? matches[i + 1].index! : body.length;
    const chapterContent = body.slice(startIdx, endIdx).trim();

    const paragraphs = splitIntoParagraphs(chapterContent);
    if (paragraphs.length > 0) {
      chapters.push({
        title: chapterTitle,
        order_index: chapterIndex,
        paragraphs,
      });
      chapterIndex++;
    }
  }

  // Ensure at least one chapter
  if (chapters.length === 0) {
    chapters.push({
      title: 'Content',
      order_index: 0,
      paragraphs: [{
        content: body.trim() || 'Empty document',
        order_index: 0,
      }],
    });
  }

  return chapters;
}

/**
 * Split a text block into paragraphs by double newlines.
 * Strips markdown syntax from paragraph content.
 */
function splitIntoParagraphs(text: string): ParsedParagraph[] {
  const paragraphs: ParsedParagraph[] = [];
  let paraIndex = 0;

  // Split by one or more blank lines
  const blocks = text.split(/\n\s*\n/);

  for (const block of blocks) {
    const content = cleanMarkdownBlock(block.trim());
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
 * Clean markdown formatting from a text block for storage.
 * Removes heading markers, bold/italic syntax, link syntax, etc.
 * Preserves the semantic text content.
 */
function cleanMarkdownBlock(text: string): string {
  return (
    text
      // Remove heading markers (### Heading → Heading)
      .replace(/^#{1,6}\s+/gm, '')
      // Remove bold/italic markers
      .replace(/\*{1,3}(.+?)\*{1,3}/g, '$1')
      .replace(/_{1,3}(.+?)_{1,3}/g, '$1')
      // Remove inline code backticks
      .replace(/`([^`]+)`/g, '$1')
      // Convert links [text](url) → text
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      // Convert images ![alt](url) → alt
      .replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1')
      // Remove strikethrough
      .replace(/~~(.+?)~~/g, '$1')
      // Remove horizontal rules
      .replace(/^[-*_]{3,}\s*$/gm, '')
      // Remove list markers
      .replace(/^[\s]*[-*+]\s+/gm, '')
      .replace(/^[\s]*\d+\.\s+/gm, '')
      // Remove blockquote markers
      .replace(/^>\s?/gm, '')
      // Collapse multiple spaces and trim
      .replace(/\s+/g, ' ')
      .trim()
  );
}
