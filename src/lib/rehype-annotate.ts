/** Offset range covered by an annotation, into the paragraph's *visible* text. */
export interface AnnRange {
  id: string;
  color: string;
  start: number;
  end: number;
}

/**
 * rehype plugin: wrap annotation ranges in <mark> elements.
 *
 * The annotation offsets are computed (at selection time, see
 * `use-text-selection.ts` / `getTextOffset`) against the paragraph's rendered
 * *visible* text in document order. This plugin walks the hast text nodes in
 * the same document order, so the offsets line up regardless of the markdown
 * markup around them.
 */
export function rehypeAnnotate(ranges: AnnRange[]) {
  return (tree: unknown) => {
    if (!ranges || ranges.length === 0) return;
    let offset = 0;

    const walk = (node: { children?: unknown[] } & Record<string, unknown>) => {
      const children = node.children;
      if (!Array.isArray(children) || children.length === 0) return;
      const next: unknown[] = [];

      for (const raw of children) {
        const child = raw as {
          type?: string;
          value?: string;
          children?: unknown[];
        } & Record<string, unknown>;

        if (child.type === 'text') {
          const value = child.value ?? '';
          const nodeStart = offset;
          const nodeEnd = offset + value.length;
          const overlapping = ranges.some(
            (r) => r.start < nodeEnd && r.end > nodeStart
          );

          if (!overlapping) {
            next.push(child);
          } else {
            // Collect cut points inside this text node.
            const pts = new Set<number>([0, value.length]);
            for (const r of ranges) {
              if (r.start < nodeEnd && r.end > nodeStart) {
                pts.add(Math.max(0, r.start - nodeStart));
                pts.add(Math.min(value.length, r.end - nodeStart));
              }
            }
            const cuts = [...pts].sort((a, b) => a - b);
            for (let k = 0; k < cuts.length - 1; k++) {
              const a = cuts[k];
              const b = cuts[k + 1];
              if (b <= a) continue;
              const segText = value.slice(a, b);
              const absStart = nodeStart + a;
              const absEnd = nodeStart + b;
              const cover = ranges.filter(
                (r) => r.start < absEnd && r.end > absStart
              );
              if (cover.length === 0) {
                next.push({ type: 'text', value: segText });
              } else {
                next.push({
                  type: 'element',
                  tagName: 'mark',
                  properties: {
                    dataAnnIds: cover.map((r) => r.id).join(','),
                    dataColor: cover[0].color || '#FBBF24',
                  },
                  children: [{ type: 'text', value: segText }],
                });
              }
            }
          }
          offset = nodeEnd;
        } else if (child.type === 'element') {
          walk(child);
          next.push(child);
        } else {
          next.push(child);
        }
      }

      node.children = next;
    };

    walk(tree as { children?: unknown[] } & Record<string, unknown>);
  };
}
