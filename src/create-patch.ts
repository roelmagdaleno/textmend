/**
 * Describes an edit of a text node, so it can be stored and applied again later.
 */
import { surroundingContext, type TextOf } from './context.js';
import type { TextPatch } from './patch.js';
import { stableSelector } from './selector.js';
import { hasEditableParent, isText, normalizeText, shownText } from './text.js';

export type CreateOptions = {
  /**
   * Returns a node's text before any edit. Pass it when the page already shows other edits, so
   * the patch describes the original page.
   */
  originalTextOf?: TextOf;
};

/**
 * Describes the change of the node's text to `to`, without changing the page. Throws a TypeError
 * when the node isn't editable or never had visible text.
 */
export function createPatch(
  node: Text,
  to: string,
  { originalTextOf = shownText }: CreateOptions = {},
): TextPatch {
  const from = isText(node) ? normalizeText(originalTextOf(node)) : '';

  if (from === '' || !hasEditableParent(node)) {
    throw new TypeError(
      'createPatch needs an editable text node. Check it with isEditableTextNode.',
    );
  }

  return {
    from,
    to,
    selector: stableSelector(node.parentElement),
    context: surroundingContext(node, from, originalTextOf),
  };
}
