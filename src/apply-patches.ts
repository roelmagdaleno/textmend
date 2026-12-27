/**
 * Finds saved patches on a freshly loaded page and applies them again, only on the one node that
 * holds the original text where the patch was made.
 */
import { surroundingContext } from './context.js';
import { type Fingerprint, fingerprintOf, siblingsOf, withoutEllipses } from './fingerprint.js';
import type { PatchResult, TextPatch, UnresolvedReason } from './patch.js';
import { isInsideSelector, selectElements } from './selector.js';
import {
  isEditableTextNode,
  joinText,
  normalizeText,
  shownText,
  UNRENDERED_ELEMENTS,
  withEdgeWhitespace,
} from './text.js';

/**
 * Groups the editable text nodes under the root by their normalized text.
 */
export function indexTextNodes(root: Node): Map<string, Text[]> {
  const ownerDocument = root.ownerDocument ?? (root as Document);
  const walker = ownerDocument.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const index = new Map<string, Text[]>();

  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!isEditableTextNode(node)) {
      continue;
    }

    const text = normalizeText(shownText(node));
    const nodes = index.get(text) ?? [];

    nodes.push(node);
    index.set(text, nodes);
  }

  return index;
}

/**
 * The page the patches are decided on: the root and its whole text.
 */
type Page = {
  root: ParentNode;
  /** The root's rendered text, normalized. Read once, and only when a patch needs it. */
  text: () => string;
};

type Plan =
  | { status: 'applied'; node: Text }
  | { status: 'already-applied' }
  | { status: 'unresolved'; reason: UnresolvedReason }
  | { status: 'skipped' };

/**
 * A patch with its fingerprint and the nodes that fit it.
 */
type Candidacy = { patch: TextPatch; fingerprint: Fingerprint; nodes: Text[] };

export type ApplyOptions<Patch extends TextPatch = TextPatch> = {
  /**
   * Leaves a patch undecided and off the page. It still counts as a neighbour of the patches in
   * its paragraph.
   */
  skip?: (patch: Patch) => boolean;
};

/**
 * Applies each patch on the one node that holds its original text and fits its fingerprint, when
 * no other patch claims that node. Returns one result per patch, in the same order.
 *
 * Every patch is decided on the untouched page first, so one patch never decides another.
 */
export function applyPatches<Patch extends TextPatch>(
  root: ParentNode,
  patches: readonly Patch[],
  { skip = () => false }: ApplyOptions<Patch> = {},
): PatchResult<Patch>[] {
  const plans = planPatches(
    root,
    patches,
    patches.map((patch) => skip(patch)),
  );

  return patches.map((patch, position) => {
    const plan = plans[position] ?? { status: 'skipped' };

    return plan.status === 'applied' ? write(patch, plan.node) : { ...plan, patch };
  });
}

/**
 * Decides every patch without writing. The new text is normalized here; `from` already is.
 */
function planPatches(
  root: ParentNode,
  patches: readonly TextPatch[],
  isSkipped: readonly boolean[],
): Plan[] {
  const index = indexTextNodes(root);
  const normalized = patches.map((patch) => ({ ...patch, to: normalizeText(patch.to) }));
  let text: string | undefined;
  const page: Page = { root, text: () => (text ??= renderedText(root)) };

  const candidacies = normalized.map((patch, position): Candidacy | null => {
    if (isSkipped[position]) {
      return null;
    }

    const fingerprint = fingerprintOf(patch, siblingsOf(patch, normalized));

    return {
      patch,
      fingerprint,
      nodes: fittingNodes(patch, fingerprint, index.get(patch.from) ?? []),
    };
  });

  const claims = countBy(
    candidacies.flatMap((candidacy) => (candidacy?.nodes.length === 1 ? candidacy.nodes : [])),
  );

  return candidacies.map((candidacy) =>
    candidacy ? decide(candidacy, claims, page) : { status: 'skipped' },
  );
}

/**
 * Takes the only node that fits, when no other patch claims it. Without one, the patch may
 * already be on the page.
 */
function decide(
  { patch, fingerprint, nodes }: Candidacy,
  claims: ReadonlyMap<Text, number>,
  page: Page,
): Plan {
  const [node] = nodes;
  const isOnlyMatch = nodes.length === 1;

  if (node && isOnlyMatch && claims.get(node) === 1) {
    return { status: 'applied', node };
  }

  if (isAlreadyApplied(patch, fingerprint, page)) {
    return { status: 'already-applied' };
  }

  if (!node) {
    return { status: 'unresolved', reason: 'not-found' };
  }

  return { status: 'unresolved', reason: isOnlyMatch ? 'conflict' : 'ambiguous' };
}

/**
 * Writes the new text on the node, as typed.
 */
function write<Patch extends TextPatch>(patch: Patch, node: Text): PatchResult<Patch> {
  const originalValue = shownText(node);

  node.nodeValue = withEdgeWhitespace(originalValue, patch.to);

  return { status: 'applied', patch, node, originalValue };
}

/**
 * The nodes with the patch's original text that fit its fingerprint: they sit in the saved
 * paragraph or inside an element the selector names. A patch without a fingerprint has nothing to
 * check, so all of them fit.
 */
function fittingNodes(patch: TextPatch, fingerprint: Fingerprint, matches: Text[]): Text[] {
  if (fingerprint.kind === 'none') {
    return matches;
  }

  return matches.filter((node) => fitsPatch(node, patch, fingerprint));
}

/**
 * Tells whether the node is where the patch was saved: inside its selector, or in a paragraph
 * that reads as the saved one, all of it, the other patches in it either way. A paragraph too
 * short to be a fingerprint still counts when it reads exactly as saved.
 */
function fitsPatch(node: Text, patch: TextPatch, fingerprint: Fingerprint): boolean {
  if (isInsideSelector(node, patch.selector)) {
    return true;
  }

  if (fingerprint.kind === 'paragraph') {
    const context = withoutEllipses(surroundingContext(node, patch.from));

    return context !== undefined && fingerprint.exact.test(context);
  }

  return patch.context !== undefined && surroundingContext(node, patch.from) === patch.context;
}

/**
 * Tells whether the page already shows the patch. With the paragraph, an expected paragraph
 * shows and the original one is gone, unless the expected one holds it. With the selector, an
 * element it names holds the new text and no longer the original; a deletion needs only the
 * second. A patch without a fingerprint can't be told apart from other text, and one that
 * keeps its text changes nothing, so neither is ever already applied.
 */
function isAlreadyApplied(patch: TextPatch, fingerprint: Fingerprint, page: Page): boolean {
  if (keepsOriginalText(patch)) {
    return false;
  }

  if (fingerprint.kind === 'paragraph') {
    const text = page.text();

    return fingerprint.expected.some(
      ({ pattern, holdsOriginal }) =>
        pattern.test(text) && (holdsOriginal || !fingerprint.original.test(text)),
    );
  }

  if (fingerprint.kind === 'selector') {
    return selectElements(page.root, fingerprint.selector).some((element) =>
      showsInstead(normalizeText(element.textContent ?? ''), patch.from, patch.to),
    );
  }

  return false;
}

/**
 * Tells whether the text shows the new text in place of the original. A new text that holds the
 * original, such as "Learn more" for "Learn", needs only to show.
 */
function showsInstead(text: string, from: string, to: string): boolean {
  return text.includes(to) && (to.includes(from) || !text.includes(from));
}

/**
 * Tells whether the patch keeps its original text, as one used as an anchor does.
 */
function keepsOriginalText(patch: TextPatch): boolean {
  return patch.to === patch.from;
}

/**
 * The text a reader sees under the root, normalized: script, style and template text left out.
 */
function renderedText(root: ParentNode): string {
  return normalizeText(
    joinText(root, (node) =>
      node.parentElement?.closest(UNRENDERED_ELEMENTS) ? '' : shownText(node),
    ),
  );
}

function countBy<T>(values: readonly T[]): Map<T, number> {
  const counts = new Map<T, number>();

  for (const value of values) {
    counts.set(value, (counts.get(value) ?? 0) + 1);
  }

  return counts;
}
