/**
 * Text helpers: normalization, and the rules for which text nodes can be edited.
 */

/**
 * Elements whose text never shows on the page, such as JSON in a script.
 */
export const UNRENDERED_ELEMENTS = 'script, style, noscript, template';

/**
 * Elements whose text must never be edited: code, form controls and non-rendered content.
 */
const IGNORED_ANCESTORS = `${UNRENDERED_ELEMENTS}, textarea, input, select, option`;

/**
 * Trims the text and collapses every run of whitespace into one space.
 */
export function normalizeText(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

/**
 * Joins the text of every text node under the root, each one read through `read`.
 */
export function joinText(root: Node, read: (node: Text) => string): string {
  const ownerDocument = root.ownerDocument ?? (root as Document);
  const walker = ownerDocument.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let text = '';

  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    text += read(node as Text);
  }

  return text;
}

/**
 * The text a node shows on the page.
 */
export function shownText(node: Text): string {
  return node.nodeValue ?? '';
}

/**
 * Puts the text in place of the value's content, keeping the value's leading and trailing
 * whitespace, so "Hello " before a <strong> stays apart.
 */
export function withEdgeWhitespace(value: string, text: string): string {
  const leading = value.slice(0, value.length - value.trimStart().length);
  const trailing = value.slice(value.trimEnd().length);

  return `${leading}${text.trim()}${trailing}`;
}

/**
 * Tells whether a node is a text node with visible words that a patch may edit.
 */
export function isEditableTextNode(node: Node): node is Text {
  return isText(node) && normalizeText(shownText(node)) !== '' && hasEditableParent(node);
}

export function isText(node: Node): node is Text {
  return node.nodeType === Node.TEXT_NODE;
}

/**
 * Tells whether the node sits in the document, in an element whose text may be edited.
 */
export function hasEditableParent(node: Text): boolean {
  // Text inside a shadow root or a detached element is out of reach.
  if (node.getRootNode() !== node.ownerDocument) {
    return false;
  }

  const parent = node.parentElement;

  if (!parent || parent.isContentEditable) {
    return false;
  }

  return parent.closest(IGNORED_ANCESTORS) === null;
}

/**
 * Shortens text to a maximum length, keeping the window around the focus string.
 */
export function truncateAround(text: string, focus: string, maxLength: number): string {
  if (text.length <= maxLength) {
    return text;
  }

  const focusStart = Math.max(text.indexOf(focus), 0);
  const room = Math.max(maxLength - focus.length, 0);
  const start = Math.max(Math.min(focusStart - Math.floor(room / 2), text.length - maxLength), 0);
  const end = start + maxLength;
  const prefix = start > 0 ? '…' : '';
  const suffix = end < text.length ? '…' : '';
  const body = text.slice(start + prefix.length, end - suffix.length);

  return `${prefix}${body.trim()}${suffix}`;
}
