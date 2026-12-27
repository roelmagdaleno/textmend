/**
 * DOM helpers the demo's parts share.
 */

/**
 * The one element the selector names. Throws when the markup doesn't have it.
 */
export function find<Type extends Element>(
  root: ParentNode,
  selector: string,
  type: new () => Type,
): Type {
  const element = root.querySelector(selector);

  if (!(element instanceof type)) {
    throw new Error(`The demo's markup has no ${selector}.`);
  }

  return element;
}

/**
 * Every text node under the root, in document order.
 */
export function textNodesOf(root: Node): Text[] {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];

  while (walker.nextNode()) {
    nodes.push(walker.currentNode as Text);
  }

  return nodes;
}

/**
 * Fills a select, keeping its position when it still exists.
 */
export function fillSelect(select: HTMLSelectElement, labels: readonly string[]): void {
  const position = Math.min(Math.max(select.selectedIndex, 0), labels.length - 1);

  select.replaceChildren(...labels.map((label, index) => new Option(label, String(index))));
  select.selectedIndex = position;
  select.disabled = labels.length === 0;
}
