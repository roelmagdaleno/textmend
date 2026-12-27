/**
 * Captures the surrounding text of a node when the node alone is only part of a sentence.
 */
import { joinText, normalizeText, shownText, truncateAround } from './text.js';

const MAX_CONTEXT_LENGTH = 200;

/**
 * Inline elements that only wrap part of a sentence (`Hello <strong>world</strong>`).
 */
const PHRASING_TAGS = new Set([
  'a',
  'abbr',
  'b',
  'cite',
  'code',
  'em',
  'i',
  'kbd',
  'label',
  'mark',
  'q',
  's',
  'small',
  'span',
  'strong',
  'sub',
  'sup',
  'time',
  'u',
]);

/**
 * The text a text node shows, or the text it had before an edit.
 */
export type TextOf = (node: Text) => string;

/**
 * Returns the normalized text around the node, or undefined when it adds nothing to `from`.
 * `textOf` reads each text node, so a caller can read the paragraph without its own edits.
 */
export function surroundingContext(
  node: Text,
  from: string,
  textOf: TextOf = shownText,
): string | undefined {
  const container = contextContainer(node, from, textOf);

  if (!container) {
    return undefined;
  }

  const context = normalizeText(joinText(container, textOf));

  if (context === '' || context === from) {
    return undefined;
  }

  return truncateAround(context, from, MAX_CONTEXT_LENGTH);
}

/**
 * Climbs out of inline wrappers whose whole text is the node itself, such as the `<strong>`.
 */
function contextContainer(node: Text, from: string, textOf: TextOf): Element | null {
  let container = node.parentElement;

  while (container?.parentElement && isWrapperOnly(container, from, textOf)) {
    container = container.parentElement;
  }

  return container;
}

function isWrapperOnly(element: Element, from: string, textOf: TextOf): boolean {
  if (!PHRASING_TAGS.has(element.localName)) {
    return false;
  }

  return normalizeText(joinText(element, textOf)) === from;
}
