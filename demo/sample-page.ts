/**
 * The sample page as the visitor sees it: loads its source, applies the patches and finds the
 * text under a click.
 */
import {
  applyPatches,
  createPatch,
  isEditableTextNode,
  type PatchResult,
  type TextPatch,
} from '../src/index.js';
import type { SavedPatch } from './demo-state.js';
import { textNodesOf } from './dom.js';

export class SamplePage {
  private results: PatchResult<SavedPatch>[] = [];

  constructor(private readonly root: HTMLElement) {}

  /**
   * Replaces the page with the source and applies the patches to it.
   */
  load(source: DocumentFragment, patches: readonly SavedPatch[]): PatchResult<SavedPatch>[] {
    this.root.replaceChildren(source);
    this.results = applyPatches(this.root, patches, { skip: (patch) => patch.isSkipped });

    const applied = this.results.flatMap((result) =>
      result.status === 'applied' ? [result.node] : [],
    );

    highlight('patched', applied);

    return this.results;
  }

  /**
   * The texts a patch can edit, in reading order.
   */
  texts(): Text[] {
    return textNodesOf(this.root).filter(isEditableTextNode);
  }

  /**
   * The text drawn at the point, inside the clicked element.
   */
  textAt(target: Element, x: number, y: number): Text | undefined {
    return this.texts().find((node) => node.parentElement === target && isDrawnAt(node, x, y));
  }

  firstTextIn(element: Element): Text | undefined {
    return this.texts().find((node) => element.contains(node));
  }

  /**
   * Describes an edit of the page as its source has it, without the patches already applied.
   */
  describe(node: Text, to: string): TextPatch {
    return createPatch(node, to, {
      originalTextOf: (text) => this.resultFor(text)?.originalValue ?? text.data,
    });
  }

  /**
   * The patch applied on the text, if any.
   */
  patchOn(node: Text): SavedPatch | undefined {
    return this.resultFor(node)?.patch;
  }

  /**
   * Marks the text picked for editing.
   */
  markPicked(node: Text | undefined): void {
    highlight('picked', node ? [node] : []);
  }

  private resultFor(
    node: Text,
  ): Extract<PatchResult<SavedPatch>, { status: 'applied' }> | undefined {
    return this.results
      .filter((result) => result.status === 'applied')
      .find((result) => result.node === node);
  }
}

function isDrawnAt(node: Text, x: number, y: number): boolean {
  return [...rangeOf(node).getClientRects()].some(
    (rect) => x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom,
  );
}

/**
 * Marks the nodes with a CSS highlight, which adds no markup to the page. Browsers without
 * highlights show the page unmarked.
 */
function highlight(name: string, nodes: readonly Text[]): void {
  if (!('highlights' in CSS)) {
    return;
  }

  CSS.highlights.set(name, new Highlight(...nodes.map(rangeOf)));
}

function rangeOf(node: Text): Range {
  const range = document.createRange();

  range.selectNodeContents(node);

  return range;
}
