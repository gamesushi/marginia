'use client';

import { useState, useEffect, useCallback } from 'react';
import type { TextSelection } from '@/lib/types';

export function useTextSelection() {
  const [selection, setSelection] = useState<TextSelection | null>(null);

  const clearSelection = useCallback(() => {
    setSelection(null);
    const sel = window.getSelection();
    if (sel) sel.removeAllRanges();
  }, []);

  // Pure read of the current window.getSelection() → TextSelection | null.
  // Returns null when the selection is collapsed / empty / not inside a
  // [data-paragraph-id]. Pulled out of the old rAF callback so it can be
  // called from any trigger (selectionchange debounce, mouseup, touchend)
  // and so we read the selection synchronously — no requestAnimationFrame,
  // which in WebKit can run before the selection is committed after mouseup.
  const computeSelection = useCallback((): TextSelection | null => {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || !sel.rangeCount) return null;

    const selectedText = sel.toString().trim();
    if (!selectedText) return null;

    const range = sel.getRangeAt(0);

    // Find the parent paragraph element of the selection start.
    let node: Node | null = range.startContainer;
    let startParagraph: HTMLElement | null = null;

    while (node) {
      if (
        node instanceof HTMLElement &&
        node.hasAttribute('data-paragraph-id')
      ) {
        startParagraph = node;
        break;
      }
      node = node.parentNode;
    }

    if (!startParagraph) return null;

    // Find the paragraph the selection *ends* in (may differ when the
    // drag crosses several paragraphs).
    let endNode: Node | null = range.endContainer;
    let endParagraph: HTMLElement | null = null;
    while (endNode) {
      if (
        endNode instanceof HTMLElement &&
        endNode.hasAttribute('data-paragraph-id')
      ) {
        endParagraph = endNode;
        break;
      }
      endNode = endNode.parentNode;
    }
    if (!endParagraph) endParagraph = startParagraph;

    // All [data-paragraph-id] elements in document order, then keep the
    // slice the drag spans. A drag across bookhub's thousands of
    // micro-paragraphs therefore yields one range per covered paragraph.
    const allParagraphs = Array.from(
      startParagraph.ownerDocument.querySelectorAll('[data-paragraph-id]')
    ) as HTMLElement[];
    const sIdx = allParagraphs.indexOf(startParagraph);
    const eIdx = allParagraphs.indexOf(endParagraph);
    const covered = allParagraphs.slice(
      Math.min(sIdx, eIdx),
      Math.max(sIdx, eIdx) + 1
    );

    const ranges: {
      paragraphId: string;
      startOffset: number;
      endOffset: number;
      text: string;
    }[] = [];

    covered.forEach((para, i) => {
      const paragraphId = para.getAttribute('data-paragraph-id');
      if (!paragraphId) return;

      const textContainer =
        para.querySelector('[data-text-content]') || para;
      const textLength = (textContainer.textContent || '').length;

      let s: number;
      let e: number;

      if (i === 0) {
        s = getTextOffset(textContainer, range.startContainer, range.startOffset);
        e =
          covered.length === 1
            ? getTextOffset(textContainer, range.endContainer, range.endOffset)
            : textLength;
      } else if (i === covered.length - 1 && covered.length > 1) {
        s = 0;
        e = getTextOffset(textContainer, range.endContainer, range.endOffset);
      } else {
        s = 0;
        e = textLength;
      }

      // End unresolved (outside this paragraph) → clamp to full length so
      // the in-paragraph portion is still highlighted.
      if (e === -1) e = textLength;
      if (s === -1 || s >= e) return;

      ranges.push({
        paragraphId,
        startOffset: s,
        endOffset: e,
        text: (textContainer.textContent || '').slice(s, e),
      });
    });

    if (ranges.length === 0) return null;

    const rect = range.getBoundingClientRect();

    return { ranges, selectedText, rect };
  }, []);

  // Trigger strategy:
  //
  // Primary: `selectionchange` + short debounce. This event fires whenever the
  // selection actually changes/commits, on every engine. Crucially it fires
  // AFTER the selection is committed — unlike `mouseup`, which in Safari/WebKit
  // can fire BEFORE the selection is finalized (so reading getSelection() in a
  // mouseup/rAF handler returns a collapsed selection and the menu never shows).
  // The debounce resets while the user is actively dragging (selectionchange
  // fires continuously), so the menu only appears once the selection stabilizes
  // (~250ms after the last change), and hides when the selection collapses.
  //
  // Fast path: `mouseup` (capture phase) immediately shows the menu if the
  // selection is already committed — keeps Chrome/Blink feeling instant. It
  // only ever SETS (never clears), so clicking a menu button can't dismiss the
  // menu before the click handler runs. The selectionchange debounce still runs
  // as the source of truth for both show and clear.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const scheduleCommit = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        setSelection(computeSelection());
      }, 250);
    };

    const onMouseUp = () => {
      const s = computeSelection();
      if (s) setSelection(s);
    };

    document.addEventListener('selectionchange', scheduleCommit);
    document.addEventListener('mouseup', onMouseUp, true);
    document.addEventListener('touchend', scheduleCommit, true);

    return () => {
      document.removeEventListener('selectionchange', scheduleCommit);
      document.removeEventListener('mouseup', onMouseUp, true);
      document.removeEventListener('touchend', scheduleCommit, true);
      if (timer) clearTimeout(timer);
    };
  }, [computeSelection]);

  return { selection, clearSelection };
}

/**
 * Calculate the character offset of a position within a container's textContent.
 * Walks the DOM tree in document order, summing text node lengths until
 * reaching the target node + offset.
 */
function getTextOffset(
  container: Node,
  targetNode: Node,
  targetOffset: number
): number {
  let offset = 0;
  const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);

  let current = walker.nextNode();
  while (current) {
    if (current === targetNode) {
      return offset + targetOffset;
    }
    offset += (current.textContent || '').length;
    current = walker.nextNode();
  }

  // targetNode might be the container itself or a non-text node
  // In that case, targetOffset refers to child index
  if (targetNode === container || container.contains(targetNode)) {
    // Walk children to find the position
    let charCount = 0;
    const childNodes = Array.from(
      targetNode.nodeType === Node.TEXT_NODE
        ? [targetNode]
        : targetNode.childNodes
    );
    for (let i = 0; i < targetOffset && i < childNodes.length; i++) {
      charCount += (childNodes[i].textContent || '').length;
    }
    return charCount;
  }

  return -1;
}
