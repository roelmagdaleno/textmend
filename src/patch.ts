/**
 * The shape of a text patch and of what comes back from applying one.
 */

/**
 * A text edit as plain data, safe to store as JSON.
 */
export type TextPatch = {
  /** The original text, normalized. */
  from: string;
  /** The new text as typed, line breaks included. Empty deletes the text. */
  to: string;
  /** Matches only the element that held the text. */
  selector?: string;
  /** The paragraph around the text, up to 200 characters. */
  context?: string;
};

/**
 * Why a patch was left off the page: no node fits it, several do, or another patch in the same
 * call wants its node.
 */
export type UnresolvedReason = 'not-found' | 'ambiguous' | 'conflict';

/**
 * What happened to one patch. `patch` is the caller's own object, extra fields included.
 */
export type PatchResult<Patch extends TextPatch = TextPatch> =
  | {
      status: 'applied';
      patch: Patch;
      node: Text;
      /** The raw node value before the edit. Write it back to undo the patch. */
      originalValue: string;
    }
  | { status: 'already-applied'; patch: Patch }
  | { status: 'unresolved'; patch: Patch; reason: UnresolvedReason }
  | { status: 'skipped'; patch: Patch };
