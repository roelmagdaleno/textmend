/**
 * Builds the sample page's source: the original markup with the visitor's changes made in it.
 */
import { normalizeText } from '../src/index.js';
import type { SourceChange } from './demo-state.js';
import { textNodesOf } from './dom.js';

/**
 * A fresh copy of the source, as a server would send it.
 */
export function buildSource(
  template: HTMLTemplateElement,
  changes: readonly SourceChange[],
): DocumentFragment {
  const source = document.importNode(template.content, true);

  for (const change of changes) {
    makeChange(source, change);
  }

  return source;
}

/**
 * Makes one change on the patch's text: the original, or the new one once the source has it.
 */
function makeChange(source: DocumentFragment, { kind, from, to }: SourceChange): void {
  const originals = nodesWithText(source, from);
  const nodes = originals.length > 0 ? originals : nodesWithText(source, to);
  const block = nodes[0]?.parentElement?.closest('p, h3');

  if (!block) {
    return;
  }

  switch (kind) {
    case 'move':
      moveAcross(source, block);
      return;
    case 'duplicate':
      block.after(block.cloneNode(true));
      return;
    case 'adopt':
      replaceText(nodes, to);
      return;
    case 'remove':
      replaceText(nodes, '');
  }
}

function nodesWithText(source: DocumentFragment, text: string): Text[] {
  const normalized = normalizeText(text);

  if (normalized === '') {
    return [];
  }

  return textNodesOf(source).filter((node) => normalizeText(node.data) === normalized);
}

/**
 * Moves the block to the end of the page, or to the start when it is already the last one.
 */
function moveAcross(source: DocumentFragment, block: Element): void {
  if (source.lastElementChild === block) {
    source.prepend(block);
    return;
  }

  source.append(block);
}

/**
 * Writes the text in every node, keeping the spaces around it.
 */
function replaceText(nodes: readonly Text[], text: string): void {
  for (const node of nodes) {
    node.data = node.data.replace(node.data.trim(), () => text.trim());
  }
}
