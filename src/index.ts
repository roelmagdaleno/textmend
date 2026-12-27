/**
 * Saves a text edit as plain data and puts it back later on the one text node it belongs to.
 */
export { type ApplyOptions, applyPatches } from './apply-patches.js';
export { type CreateOptions, createPatch } from './create-patch.js';
export type { PatchResult, TextPatch, UnresolvedReason } from './patch.js';
export { stableSelector } from './selector.js';
export { isEditableTextNode, normalizeText } from './text.js';
