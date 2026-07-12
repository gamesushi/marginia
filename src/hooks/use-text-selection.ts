'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import type { TextSelection } from '@/lib/types';

export function useTextSelection() {
  const [selection, setSelection] = useState<TextSelection | null>(null);
  const isSelectingRef = useRef(false);

  const clearSelection = useCallback(() => {
    setSelection(null);
    const sel = window.getSelection();
    if (sel) sel.removeAllRanges();
  }, []);

  const handleSelectionEnd = useCallback(() => {
    // Small delay to ensure selection is fully committed
    requestAnimationFrame(() => {
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed || !sel.rangeCount) {
        return;
      }

      const selectedText = sel.toString().trim();
      if (!selectedText) return;

      const range = sel.getRangeAt(0);

      // Find the parent paragraph element
      let node: Node | null = range.startContainer;
      let paragraphEl: HTMLElement | null = null;

      while (node) {
        if (
          node instanceof HTMLElement &&
          node.hasAttribute('data-paragraph-id')
        ) {
          paragraphEl = node;
          break;
        }
        node = node.parentNode;
      }

      if (!paragraphEl) return;

      const paragraphId = paragraphEl.getAttribute('data-paragraph-id');
      if (!paragraphId) return;

      // Calculate offset within the paragraph's text content
      // We need to find the text-content element within the paragraph
      const textContainer =
        paragraphEl.querySelector('[data-text-content]') || paragraphEl;

      const startOffset = getTextOffset(
        textContainer,
        range.startContainer,
        range.startOffset
      );
      const endOffset = getTextOffset(
        textContainer,
        range.endContainer,
        range.endOffset
      );

      if (startOffset === -1 || endOffset === -1 || startOffset >= endOffset)
        return;

      const rect = range.getBoundingClientRect();

      setSelection({
        paragraphId,
        startOffset,
        endOffset,
        selectedText,
        rect,
      });
    });
  }, []);

  useEffect(() => {
    const handleMouseDown = () => {
      isSelectingRef.current = true;
    };

    const handleMouseUp = () => {
      if (isSelectingRef.current) {
        isSelectingRef.current = false;
        handleSelectionEnd();
      }
    };

    const handleTouchEnd = () => {
      // Longer delay for touch devices
      setTimeout(() => {
        handleSelectionEnd();
      }, 200);
    };

    document.addEventListener('mousedown', handleMouseDown);
    document.addEventListener('mouseup', handleMouseUp);
    document.addEventListener('touchend', handleTouchEnd);

    return () => {
      document.removeEventListener('mousedown', handleMouseDown);
      document.removeEventListener('mouseup', handleMouseUp);
      document.removeEventListener('touchend', handleTouchEnd);
    };
  }, [handleSelectionEnd]);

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
