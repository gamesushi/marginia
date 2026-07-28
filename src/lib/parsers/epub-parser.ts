import type { ParsedDocument, ParsedChapter, ParsedParagraph } from '@/lib/types';
import ePub from 'epubjs';
import type Section from 'epubjs/types/section';

/**
 * Parse an EPUB file into a structured ParsedDocument.
 *
 * Uses epubjs which requires browser APIs (DOMParser, XMLSerializer).
 * This parser should only be called client-side.
 */
export async function parseEpub(file: File): Promise<ParsedDocument> {
  const arrayBuffer = await file.arrayBuffer();
  const book = ePub(arrayBuffer);
  await book.ready;

  // Extract metadata
  const metadata = book.packaging.metadata;
  const title = metadata.title || file.name.replace(/\.epub$/i, '');
  const author = metadata.creator || '';
  const description = metadata.description || '';
  const language = metadata.language || 'en';

  // Load the navigation (TOC)
  const navigation = await book.loaded.navigation;
  const tocTitles = new Map<string, string>();
  if (navigation?.toc) {
    for (const item of navigation.toc) {
      // Normalize href: strip fragment and leading slashes
      const href = item.href?.split('#')[0]?.replace(/^\//, '') || '';
      if (href) {
        tocTitles.set(href, item.label?.trim() || '');
      }
    }
  }

  // Process spine items (ordered reading sections).
  // NOTE: `book.spine.items` is the *raw* spine array (href objects from the
  // OPF); the real Section instances — which carry the `.load()` method — live
  // in `book.spine.spineItems`. Iterating `items` throws "load is not a
  // function" on every entry and silently skips the whole book.
  const spine = book.spine as unknown as { spineItems: Section[] };
  const chapters: ParsedChapter[] = [];
  let chapterIndex = 0;

  for (const section of spine.spineItems) {
    try {
      // Load the section's document
      const doc = await section.load(book.load.bind(book));
      if (!doc) continue;

      // epubjs 0.3.x resolves Section.load() with the <html> *Element*
      // (xml.documentElement), not a Document — so `.body` / `.documentElement`
      // are undefined on it. Grab the <body> off that element instead.
      const root = doc as unknown as Element;
      const body = (root.querySelector('body') as Element | null) ?? root;
      if (!body) continue;

      const textContent = extractTextFromElement(body);
      if (!textContent.trim()) continue;

      // Determine chapter title from TOC or heading elements
      const sectionHref = section.href?.split('#')[0]?.replace(/^\//, '') || '';
      let chapterTitle = tocTitles.get(sectionHref) || '';

      if (!chapterTitle) {
        // Try to extract from first heading in the document
        const heading = body.querySelector('h1, h2, h3');
        chapterTitle = heading?.textContent?.trim() || '';
      }

      if (!chapterTitle) {
        chapterTitle = `Chapter ${chapterIndex + 1}`;
      }

      // Split content into paragraphs
      const paragraphs = splitIntoParagraphs(body);

      if (paragraphs.length > 0) {
        chapters.push({
          title: chapterTitle,
          order_index: chapterIndex,
          paragraphs,
        });
        chapterIndex++;
      }
    } catch {
      // Skip sections that fail to load
      continue;
    }
  }

  // If no chapters were extracted, create a single chapter
  if (chapters.length === 0) {
    chapters.push({
      title: title,
      order_index: 0,
      paragraphs: [{
        content: 'Content could not be extracted from this EPUB file.',
        order_index: 0,
      }],
    });
  }

  book.destroy();

  return {
    title,
    author,
    description,
    language,
    chapters,
  };
}

/**
 * Extract clean text from a DOM element, preserving paragraph structure.
 */
function extractTextFromElement(element: Element): string {
  const walker = document.createTreeWalker(
    element,
    NodeFilter.SHOW_TEXT,
    null
  );

  const parts: string[] = [];
  let node: Node | null;
  while ((node = walker.nextNode())) {
    const text = node.textContent?.trim();
    if (text) {
      parts.push(text);
    }
  }

  return parts.join(' ');
}

/**
 * Split a document body into paragraph objects.
 * Looks for <p>, <div>, and heading elements to create logical paragraphs.
 */
function splitIntoParagraphs(body: Element): ParsedParagraph[] {
  const paragraphs: ParsedParagraph[] = [];
  let paraIndex = 0;

  // Collect all block-level elements that could be paragraphs.
  // NOTE: avoid the `:has()` pseudo-class — it isn't supported by every
  // browser engine and would throw on querySelectorAll for the whole chapter.
  // The div-with-child-<p> case is already filtered out in JS just below.
  const blockElements = body.querySelectorAll('p, div, h1, h2, h3, h4, h5, h6, blockquote, li');

  if (blockElements.length > 0) {
    for (const el of blockElements) {
      const text = el.textContent?.trim();
      if (text && text.length > 0) {
        // Skip if this is a div that contains child paragraphs we already capture
        if (el.tagName === 'DIV' && el.querySelector('p')) {
          continue;
        }

        paragraphs.push({
          content: text,
          order_index: paraIndex,
        });
        paraIndex++;
      }
    }
  }

  // Fallback: if no block elements found, split by double newlines
  if (paragraphs.length === 0) {
    const fullText = body.textContent?.trim() || '';
    if (fullText) {
      const textBlocks = fullText.split(/\n\s*\n/).filter(b => b.trim());
      for (const block of textBlocks) {
        const trimmed = block.trim();
        if (trimmed) {
          paragraphs.push({
            content: trimmed,
            order_index: paraIndex,
          });
          paraIndex++;
        }
      }
    }
  }

  // Final fallback: treat entire text as one paragraph
  if (paragraphs.length === 0) {
    const fullText = body.textContent?.trim();
    if (fullText) {
      paragraphs.push({
        content: fullText,
        order_index: 0,
      });
    }
  }

  return paragraphs;
}
