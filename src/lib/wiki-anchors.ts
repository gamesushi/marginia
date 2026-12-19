import type { Root, RootContent } from 'hast';
import type { Annotation } from './types';
import { rehypeAnnotate } from './rehype-annotate';

function occurrences(text: string, quote: string) {
  const positions: number[] = [];
  if (!quote) return positions;
  for (let i = text.indexOf(quote); i >= 0; i = text.indexOf(quote, i + 1)) positions.push(i);
  return positions;
}

// Existing wiki offsets refer to Markdown. Resolve repeated quotes by occurrence
// only when source and rendered text agree. Never guess the first of several.
export function wikiOffset(source: string, rendered: string, quote: string, start: number) {
  const from = occurrences(source, quote);
  const to = occurrences(rendered, quote);
  if (to.length === 1 && from.length <= 1) return to[0];
  if (from.length !== to.length) return null;
  return to[from.indexOf(start)] ?? null;
}

export function selectedWikiOffset(root: HTMLElement, range: Range, source: string, quote: string) {
  const prefix = range.cloneRange();
  prefix.selectNodeContents(root);
  prefix.setEnd(range.startContainer, range.startOffset);
  const start = prefix.toString().length + range.toString().indexOf(quote);
  const visible = root.textContent ?? '';
  const offset = wikiOffset(visible, source, quote, start);
  // Old records use a page-level offset when formatting splits a unique
  // quote across several text nodes. Its visible text still resolves it.
  if (offset === null && !source.includes(quote) && occurrences(visible, quote).length === 1) return 0;
  return offset;
}

// Markdown formatting is absent from the browser's visible text. Build ranges
// in the same text-node order as the document reader's shared highlighter.
export function rehypeWikiAnnotations(options: { source: string; annotations: Annotation[] }) {
  return (tree: Root) => {
    const chunks: string[] = [];
    function visit(node: RootContent) {
      if (node.type === 'text') chunks.push(node.value);
      if (node.type === 'element') node.children.forEach(visit);
    }
    tree.children.forEach(visit);
    const visible = chunks.join('');
    const ranges = options.annotations.flatMap(ann => {
      const quote = ann.highlighted_text;
      if (!quote) return [];
      const start = wikiOffset(options.source, visible, quote, ann.start_offset ?? -1);
      if (start === null) return [];
      return [{ id: ann.id, start, end: start + quote.length, color: ann.color }];
    });
    rehypeAnnotate(ranges)(tree);
  };
}
