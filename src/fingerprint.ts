/**
 * What tells a patch's place on the page: the paragraph saved around its text, or its selector.
 */
import type { TextPatch } from './patch.js';
import { normalizeText } from './text.js';

/**
 * Fewer words than this in an expected paragraph match too much of any page to tell.
 */
const MIN_PARAGRAPH_WORDS = 3;

/**
 * A letter or a digit: a sibling's text must not start or end inside a word.
 */
const WORD_CHARACTER = /[\p{L}\p{N}]/u;

/**
 * Where a patch is recognized on a reloaded page: the paragraph saved around its text when it is
 * usable, else the element its selector names. A patch saved with neither has none.
 *
 * The paragraphs are patterns, so the other patches saved in the same paragraph match whether the
 * site has them or not. The expected paragraphs are the original one with the edit made in it,
 * one for each place the original text shows in it.
 */
export type Fingerprint =
  | { kind: 'paragraph'; original: RegExp; exact: RegExp; expected: ExpectedParagraph[] }
  | { kind: 'selector'; selector: string }
  | { kind: 'none' };

type ExpectedParagraph = {
  pattern: RegExp;
  /** Whether it reads as the original with more text, such as "Learn more" for "Learn". */
  holdsOriginal: boolean;
};

/**
 * A stretch of a saved paragraph that a pattern matches in its own way.
 */
type Span = {
  start: number;
  end: number;
  /** The pattern for the stretch, or null to match the text there as it is. */
  source: string | null;
};

/**
 * The other patches saved in the same paragraph, skipped ones included: each one's text shows
 * as whole words in the other's saved paragraph, before or after its edit.
 */
export function siblingsOf(patch: TextPatch, patches: readonly TextPatch[]): TextPatch[] {
  return patches.filter(
    (other) => other !== patch && mentions(patch.context, other) && mentions(other.context, patch),
  );
}

function mentions(context: string | undefined, patch: TextPatch): boolean {
  return [patch.from, patch.to].some(
    (text) => text !== '' && wordStartsOf(context ?? '', text).length > 0,
  );
}

/**
 * The patch's fingerprint. The saved paragraph is usable when it holds the original text and
 * every expected paragraph keeps enough words to be told apart.
 */
export function fingerprintOf(patch: TextPatch, siblings: readonly TextPatch[]): Fingerprint {
  const original = withoutEllipses(patch.context) ?? '';
  const starts = patch.from === '' ? [] : startsOf(original, patch.from);
  const length = patch.from.length;

  const expected = starts.map((start) =>
    normalizeText(original.slice(0, start) + patch.to + original.slice(start + length)),
  );

  if (expected.length === 0 || expected.some((text) => wordCount(text) < MIN_PARAGRAPH_WORDS)) {
    return patch.selector ? { kind: 'selector', selector: patch.selector } : { kind: 'none' };
  }

  const kept = starts.map((start) => ({ start, end: start + length, source: null }));
  const originalPattern = paragraphPattern(original, kept, siblings);

  return {
    kind: 'paragraph',
    original: originalPattern,
    exact: new RegExp(`^(?:${originalPattern.source})$`),
    expected: starts.map((start, position) => ({
      pattern: paragraphPattern(
        original,
        [{ start, end: start + length, source: escapePattern(patch.to) }],
        siblings,
      ),
      holdsOriginal: (expected[position] ?? '').includes(normalizeText(original)),
    })),
  };
}

/**
 * The paragraph as a pattern: the given spans matched by their own source (a null source keeps
 * the text there exactly), each sibling's text matched as its original or its new text, and the
 * spaces between them optional, since a removed text leaves its spaces behind. The longest sibling
 * texts claim their stretch first, so a short one never splits a longer one.
 */
function paragraphPattern(
  text: string,
  fixed: readonly Span[],
  siblings: readonly TextPatch[],
): RegExp {
  const spans: Span[] = [...fixed];

  const candidates = siblings.flatMap((sibling) => {
    const source = `(?:${loosePattern(sibling.from)}|${loosePattern(sibling.to)})`;

    return [sibling.from, sibling.to]
      .filter((value) => value !== '')
      .flatMap((value) =>
        wordStartsOf(text, value).map((start) => ({ start, end: start + value.length, source })),
      );
  });

  for (const span of candidates.toSorted((a, b) => b.end - b.start - (a.end - a.start))) {
    if (!spans.some((taken) => span.start < taken.end && taken.start < span.end)) {
      spans.push(span);
    }
  }

  let source = '';
  let position = 0;

  for (const span of spans.toSorted((a, b) => a.start - b.start)) {
    const own = span.source ?? escapePattern(text.slice(span.start, span.end));

    source += loosePattern(text.slice(position, span.start)) + own;
    position = span.end;
  }

  return new RegExp(source + loosePattern(text.slice(position)));
}

/**
 * The text as a pattern that matches it exactly.
 */
function escapePattern(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * The text as a pattern that matches it with every space optional.
 */
function loosePattern(text: string): string {
  return escapePattern(text).replace(/ +/g, ' ?');
}

/**
 * A saved paragraph without the ellipses of a shortened one.
 */
export function withoutEllipses(context: string | undefined): string | undefined {
  return context?.replace(/^…|…$/g, '');
}

/**
 * Where each occurrence of the text starts that neither starts nor ends inside a word.
 */
function wordStartsOf(text: string, search: string): number[] {
  return startsOf(text, search).filter((start) => {
    const end = start + search.length;
    const cutsStart = isWordCharacter(text[start]) && isWordCharacter(text[start - 1]);
    const cutsEnd = isWordCharacter(text[end - 1]) && isWordCharacter(text[end]);

    return !cutsStart && !cutsEnd;
  });
}

function isWordCharacter(character: string | undefined): boolean {
  return character !== undefined && WORD_CHARACTER.test(character);
}

/**
 * Where each occurrence of the text starts, overlapping ones included.
 */
function startsOf(text: string, search: string): number[] {
  const starts: number[] = [];

  for (let start = text.indexOf(search); start !== -1; start = text.indexOf(search, start + 1)) {
    starts.push(start);
  }

  return starts;
}

function wordCount(text: string): number {
  return text === '' ? 0 : text.split(' ').length;
}
