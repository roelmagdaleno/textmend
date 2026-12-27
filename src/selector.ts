/**
 * Builds a CSS selector for the exact element that holds the edited text: it starts at the
 * closest stable hook (an id, a name, a data attribute or a distinctive class) and descends to
 * the element by tag and stable classes, with :nth-of-type only to break ties.
 */

/**
 * How many elements to look at for a hook, the element itself included. Page builders nest
 * deeply, so the nearest hook can be several wrappers up.
 */
const MAX_DEPTH = 12;

const MAX_DATA_VALUE_LENGTH = 60;

/**
 * Classes kept per element, the rarest on the page first, so a utility-class soup does not
 * become the selector.
 */
const MAX_CLASSES = 2;

/**
 * Data attributes made for finding elements, preferred over any other data attribute.
 */
const PREFERRED_DATA_ATTRIBUTES = ['data-testid', 'data-test', 'data-cy', 'data-qa', 'data-id'];

/**
 * Names that frameworks generate at runtime: long numbers, React's useId, YUI and Ember ids,
 * CSS-in-JS prefixes.
 */
const GENERATED_NAME = /\d{4,}|^:|[«»]|^yui_|^ember\d|^(css|sc|jsx|svelte|emotion)-/;

/**
 * Characters that only utility classes use (`md:flex`, `w-1/2`, `top-[3px]`, `!mt-0`).
 */
const UTILITY_CLASS = /[:/[\]!@]/;

/**
 * Classes that change with the element's state, such as the active tab.
 */
const STATE_CLASS =
  /^(active|current|selected|open|focus|focused|hover|disabled|expanded|collapsed)$|^(is|has)-|-(active|current|selected|open|focus|hover|disabled)$/;

/**
 * Returns a selector that matches only the given element, or undefined when no hook is close
 * enough or no selector built from one matches it alone.
 */
export function stableSelector(target: Element | null): string | undefined {
  if (!target) {
    return undefined;
  }

  const root = queryRoot(target);
  const countClass = classCounter(root);

  const path = pathUp(target).map((element) => ({
    element,
    segment: segment(element, countClass),
  }));

  for (const [index, { element }] of path.entries()) {
    const hook = hookFor(element, countClass);

    if (!hook) {
      continue;
    }

    const below = path.slice(0, index);

    const selector =
      shortCandidates(hook, below).find((candidate) => matchesOnly(candidate, target, root)) ??
      reducedChain(hook, below, root);

    if (selector) {
      return selector;
    }
  }

  return undefined;
}

/**
 * Tells whether an id, class or data value looks written by a person rather than generated.
 */
export function isStableName(name: string): boolean {
  return name.trim() !== '' && !GENERATED_NAME.test(name) && !hasHashToken(name);
}

/**
 * Tells whether the node sits in an element the selector names: its own element or an ancestor.
 * A selector the browser cannot parse names nothing.
 */
export function isInsideSelector(node: Node, selector: string | undefined): boolean {
  if (!selector) {
    return false;
  }

  try {
    return Boolean(node.parentElement?.closest(selector));
  } catch {
    return false;
  }
}

/**
 * The elements under the root that the selector names. None for a selector the browser can't
 * parse.
 */
export function selectElements(root: ParentNode, selector: string): Element[] {
  try {
    return [...root.querySelectorAll(selector)];
  } catch {
    return [];
  }
}

/**
 * The element and its ancestors, closest first, up to MAX_DEPTH and never body or html.
 */
function pathUp(target: Element): Element[] {
  const path: Element[] = [];

  for (
    let element: Element | null = target;
    element && !isDocumentRoot(element) && path.length < MAX_DEPTH;
    element = element.parentElement
  ) {
    path.push(element);
  }

  return path;
}

/**
 * The short selectors to try first: the hook and the target, then with one ancestor between
 * them, closest to the target first. `below` holds the target and its ancestors under the hook,
 * closest to the target first.
 */
function shortCandidates(hook: string, below: readonly PathEntry[]): string[] {
  const [target, ...between] = below.map((entry) => entry.segment);

  if (!target) {
    return [hook];
  }

  return [`${hook} ${target}`, ...between.map((ancestor) => `${hook} ${ancestor} ${target}`)];
}

/**
 * An element on the way up from the target, with its tag and rarest classes.
 */
type PathEntry = { element: Element; segment: string };

type Step = PathEntry & { isKept: boolean; isPositioned: boolean };

/**
 * Starts from the full child chain with every position, which names one element when anything
 * does, then drops the wrappers and positions it does not need, the ones nearest the hook first.
 */
function reducedChain(
  hook: string,
  below: readonly PathEntry[],
  root: ParentNode,
): string | undefined {
  const target = below[0]?.element;

  if (!target) {
    return undefined;
  }

  const steps: Step[] = below
    .toReversed()
    .map((entry) => ({ ...entry, isKept: true, isPositioned: true }));

  const isUnique = (): boolean => matchesOnly(joinSteps(hook, steps), target, root);

  if (!isUnique()) {
    return undefined;
  }

  for (const step of steps.slice(0, -1)) {
    step.isKept = false;
    step.isKept = !isUnique();
  }

  for (const step of steps.filter((candidate) => candidate.isKept)) {
    step.isPositioned = false;
    step.isPositioned = !isUnique();
  }

  return joinSteps(hook, steps);
}

/**
 * Writes the kept steps after the hook: a child combinator after the step's parent, a
 * descendant one after a dropped wrapper.
 */
function joinSteps(hook: string, steps: readonly Step[]): string {
  let selector = hook;
  let isParentKept = true;

  for (const step of steps) {
    if (!step.isKept) {
      isParentKept = false;
      continue;
    }

    const position = step.isPositioned ? `:nth-of-type(${positionOfType(step.element)})` : '';

    selector += `${isParentKept ? ' > ' : ' '}${step.segment}${position}`;
    isParentKept = true;
  }

  return selector;
}

/**
 * The element's tag and its rarest stable classes.
 */
function segment(element: Element, countClass: ClassCounter): string {
  const classes = stableClasses(element)
    .toSorted((first, second) => countClass(first) - countClass(second))
    .slice(0, MAX_CLASSES)
    .map((className) => `.${CSS.escape(className)}`)
    .join('');

  return `${element.localName}${classes}`;
}

function positionOfType(element: Element): number {
  let position = 1;

  for (
    let sibling = element.previousElementSibling;
    sibling;
    sibling = sibling.previousElementSibling
  ) {
    if (sibling.localName === element.localName) {
      position++;
    }
  }

  return position;
}

/**
 * The element's own stable hook: an id, a name, a data attribute, or a class no other element
 * on the page has.
 */
function hookFor(element: Element, countClass: ClassCounter): string | undefined {
  const id = element.getAttribute('id');

  if (id && isStableName(id)) {
    return `#${CSS.escape(id)}`;
  }

  const name = element.getAttribute('name');

  if (name && isStableName(name)) {
    return `${element.localName}[name=${quoted(name)}]`;
  }

  const data = stableDataAttribute(element);

  if (data) {
    return `[${CSS.escape(data.name)}=${quoted(data.value)}]`;
  }

  const distinctive = stableClasses(element).find((className) => countClass(className) === 1);

  return distinctive ? `${element.localName}.${CSS.escape(distinctive)}` : undefined;
}

type ClassCounter = (className: string) => number;

/**
 * Counts the elements in the root that have a class, querying each class once.
 */
function classCounter(root: ParentNode): ClassCounter {
  const counts = new Map<string, number>();

  return (className) => {
    const count =
      counts.get(className) ?? root.querySelectorAll(`.${CSS.escape(className)}`).length;

    counts.set(className, count);

    return count;
  };
}

function stableClasses(element: Element): string[] {
  return Array.from(element.classList).filter(
    (className) =>
      isStableName(className) && !UTILITY_CLASS.test(className) && !STATE_CLASS.test(className),
  );
}

function stableDataAttribute(element: Element): Attr | undefined {
  const candidates = Array.from(element.attributes).filter(isUsefulDataAttribute);

  const preferred = candidates.find((attribute) =>
    PREFERRED_DATA_ATTRIBUTES.includes(attribute.name),
  );

  return preferred ?? candidates[0];
}

function isUsefulDataAttribute(attribute: Attr): boolean {
  if (!attribute.name.startsWith('data-')) {
    return false;
  }

  const value = attribute.value.trim();

  if (value === '' || value.length > MAX_DATA_VALUE_LENGTH) {
    return false;
  }

  if (value.startsWith('{') || value.startsWith('[')) {
    return false;
  }

  // Test ids name the element on purpose, record ids included.
  return PREFERRED_DATA_ATTRIBUTES.includes(attribute.name) || isStableName(value);
}

/**
 * Tells whether a part of the name mixes letters and digits like a hash (`3xK9a`, `a1b2c3`).
 */
function hasHashToken(name: string): boolean {
  return name.split(/[-_]+/).some((token) => {
    const digits = token.match(/\d/g)?.length ?? 0;

    return token.length >= 5 && digits >= 2 && /[a-z]/i.test(token);
  });
}

/**
 * Writes the value as a CSS string, escaping only what ends or breaks the string.
 */
function quoted(value: string): string {
  return `"${value.replace(/["\\]/g, '\\$&').replace(/\n/g, '\\a ')}"`;
}

function matchesOnly(selector: string, target: Element, root: ParentNode): boolean {
  try {
    const found = root.querySelectorAll(selector);

    return found.length === 1 && found[0] === target;
  } catch {
    return false;
  }
}

/**
 * The shadow root that holds the element, or its document.
 */
function queryRoot(element: Element): ParentNode {
  const root = element.getRootNode();

  return root instanceof ShadowRoot ? root : element.ownerDocument;
}

function isDocumentRoot(element: Element): boolean {
  return element.localName === 'body' || element.localName === 'html';
}
