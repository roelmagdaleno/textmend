/**
 * The list of saved patches: each one's result in words, its JSON and its controls.
 */
import type { PatchResult } from '../src/index.js';
import type { SavedPatch } from './demo-state.js';
import { find } from './dom.js';

type PatchListEvents = {
  onSkip: (patch: SavedPatch, isSkipped: boolean) => void;
  onDelete: (patch: SavedPatch) => void;
};

type PatchList = PatchListEvents & {
  list: HTMLUListElement;
  template: HTMLTemplateElement;
  patches: readonly SavedPatch[];
  results: readonly PatchResult<SavedPatch>[];
};

type ResultWords = { kind: string; status: string; reason: string };

const WORDS = {
  applied: { status: 'Applied', reason: 'The edit is on the page.' },
  'already-applied': { status: 'Already applied', reason: 'The source has the edit now.' },
  skipped: { status: 'Skipped', reason: 'You asked to leave it out.' },
  'not-found': {
    status: 'Unresolved: not found',
    reason: 'The original text isn’t there anymore.',
  },
  ambiguous: { status: 'Unresolved: ambiguous', reason: 'Several texts fit, so none was changed.' },
  conflict: { status: 'Unresolved: conflict', reason: 'Another patch wants the same text.' },
};

const WAITING: ResultWords = {
  kind: 'waiting',
  status: 'Waiting',
  reason: 'Reload the sample page to see the result.',
};

/**
 * Says what happened to a patch. A patch without a result waits for a reload.
 */
export function describeResult(result: PatchResult | undefined): ResultWords {
  if (!result) {
    return WAITING;
  }

  const kind = result.status === 'unresolved' ? result.reason : result.status;

  return { kind, ...WORDS[kind] };
}

/**
 * Draws one item per patch, with the result it has in the last reload.
 */
export function renderPatches({ list, template, patches, results, ...events }: PatchList): void {
  const items = patches.map((patch) => {
    const item = document.importNode(template.content, true);

    showPatch(item, patch, results);
    connectControls(item, patch, events);

    return item;
  });

  list.replaceChildren(...items);
}

function showPatch(
  item: DocumentFragment,
  patch: SavedPatch,
  results: readonly PatchResult<SavedPatch>[],
): void {
  const words = describeResult(results.find((result) => result.patch.id === patch.id));
  const { id: _id, isSkipped: _isSkipped, ...textPatch } = patch;

  find(item, 'li', HTMLLIElement).dataset.result = words.kind;
  find(item, '.patch-status', HTMLElement).textContent = words.status;
  find(item, '.patch-reason', HTMLElement).textContent = words.reason;
  find(item, 'del', HTMLElement).textContent = patch.from;
  find(item, 'ins', HTMLElement).textContent = patch.to || '(deleted)';
  find(item, 'code', HTMLElement).textContent = JSON.stringify(textPatch, null, 2);
}

/**
 * Sets up the checkbox and the button, each named after its patch.
 */
function connectControls(
  item: DocumentFragment,
  patch: SavedPatch,
  { onSkip, onDelete }: PatchListEvents,
): void {
  const skip = find(item, 'input', HTMLInputElement);
  const remove = find(item, 'button', HTMLButtonElement);

  skip.checked = patch.isSkipped;
  skip.ariaLabel = `Skip this patch: “${patch.from}”`;
  skip.addEventListener('change', () => onSkip(patch, skip.checked));

  remove.ariaLabel = `Delete the patch for “${patch.from}”`;
  remove.addEventListener('click', () => onDelete(patch));
}
