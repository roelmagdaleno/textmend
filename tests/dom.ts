/**
 * Puts markup on the test page and finds text in it.
 */
export function render(html: string): void {
  document.body.innerHTML = html;
}

/**
 * The first child of the element the selector names, read as a text node.
 */
export function textNodeOf(selector: string): Text {
  return document.body.querySelector(selector)?.firstChild as Text;
}
