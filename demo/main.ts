/**
 * Wires the demo: edit a text, change the sample page's source, reload, read the results.
 */
import { normalizeText, type PatchResult } from '../src/index.js';
import {
  emptyState,
  isSourceChangeKind,
  loadState,
  type SavedPatch,
  saveState,
} from './demo-state.js';
import { fillSelect, find } from './dom.js';
import { describeResult, renderPatches } from './patch-list.js';
import { SamplePage } from './sample-page.js';
import { buildSource } from './sample-source.js';

const sampleRoot = find(document, '#sample', HTMLElement);
const editor = find(document, '#editor', HTMLFormElement);
const textSelect = find(document, '#text', HTMLSelectElement);
const newText = find(document, '#new-text', HTMLInputElement);
const saveSecond = find(document, '#save-second', HTMLButtonElement);
const sourceForm = find(document, '#source', HTMLFormElement);
const targetSelect = find(document, '#target', HTMLSelectElement);
const announcement = find(document, '#announcement', HTMLElement);
const patchList = find(document, '#patches', HTMLUListElement);
const unsaved = find(document, '#unsaved', HTMLElement);
const reloadButton = find(document, '#reload', HTMLButtonElement);
const noPatches = find(document, '#no-patches', HTMLElement);
const sampleTemplate = find(document, '#sample-source', HTMLTemplateElement);
const patchTemplate = find(document, '#patch-item', HTMLTemplateElement);

const page = new SamplePage(sampleRoot);
let state = loadState();
let results: PatchResult<SavedPatch>[] = [];

/**
 * Loads the sample page from its source, as a browser reload would.
 */
function reload(): void {
  results = page.load(buildSource(sampleTemplate, state.sourceChanges), state.patches);

  fillSelect(
    textSelect,
    page.texts().map((node) => normalizeText(node.data)),
  );

  showPickedText();
  showPatches();
  announce(summary());
}

function summary(): string {
  if (results.length === 0) {
    return 'No patches: the page shows its source as it is.';
  }

  return results
    .map((result) => `“${result.patch.from}”: ${describeResult(result).status.toLowerCase()}.`)
    .join(' ');
}

/**
 * Saves the state and drops the results, which describe the page before the change.
 */
function waitForReload(message: string): void {
  results = [];
  store();
  showPatches();
  announce(`${message} Reload the sample page to see what happens.`);
}

function store(): void {
  unsaved.hidden = saveState(state);
}

function announce(message: string): void {
  announcement.textContent = message;
}

function showPatches(): void {
  renderPatches({
    list: patchList,
    template: patchTemplate,
    patches: state.patches,
    results,
    onSkip: skipPatch,
    onDelete: deletePatch,
  });

  noPatches.hidden = state.patches.length > 0;

  fillSelect(
    targetSelect,
    state.patches.map((patch) => `${patch.from} → ${patch.to || '(deleted)'}`),
  );

  for (const button of sourceForm.querySelectorAll('button')) {
    button.disabled = state.patches.length === 0;
  }
}

function pickedText(): Text | undefined {
  return page.texts()[textSelect.selectedIndex];
}

/**
 * The text under the pointer. A link followed with the keyboard has no point, so it gives its
 * first text.
 */
function clickedText(target: Element, { clientX, clientY }: MouseEvent): Text | undefined {
  const text = page.textAt(target, clientX, clientY);

  return text ?? (target instanceof HTMLAnchorElement ? page.firstTextIn(target) : undefined);
}

/**
 * Puts the picked text in the field and marks it on the page.
 */
function showPickedText(): void {
  const node = pickedText();

  newText.value = node ? normalizeText(node.data) : '';
  saveSecond.hidden = !node || !page.patchOn(node);
  page.markPicked(node);
}

/**
 * Saves the edit. It replaces the patch already on the text, unless a second one was asked for.
 */
function saveEdit(isSecond: boolean): void {
  const node = pickedText();

  if (!node) {
    return;
  }

  const patch = page.describe(node, newText.value);

  if (normalizeText(patch.to) === patch.from) {
    announce(
      page.patchOn(node)
        ? 'That is the original text. Delete the patch to go back to it.'
        : 'That is the original text. Type a different one.',
    );

    return;
  }

  const replaced = isSecond ? undefined : page.patchOn(node);
  const saved: SavedPatch = { ...patch, id: crypto.randomUUID(), isSkipped: false };

  state.patches = [...state.patches.filter((other) => other.id !== replaced?.id), saved];
  store();
  reload();
  targetSelect.selectedIndex = state.patches.length - 1;
}

function skipPatch(patch: SavedPatch, isSkipped: boolean): void {
  state.patches = state.patches.map((other) =>
    other.id === patch.id ? { ...other, isSkipped } : other,
  );

  waitForReload(isSkipped ? 'The patch will be skipped.' : 'The patch will be applied again.');

  // The list was drawn again, so the focus goes back to the same checkbox.
  const position = state.patches.findIndex((other) => other.id === patch.id);

  patchList.children[position]?.querySelector('input')?.focus();
}

function deletePatch(patch: SavedPatch): void {
  state.patches = state.patches.filter((other) => other.id !== patch.id);
  waitForReload('Patch deleted.');
  reloadButton.focus();
}

function changeSource(kind: string): void {
  const patch = state.patches[targetSelect.selectedIndex];

  if (!patch || !isSourceChangeKind(kind)) {
    return;
  }

  const sourceChanges = [...state.sourceChanges, { kind, from: patch.from, to: patch.to }];
  const current = buildSource(sampleTemplate, state.sourceChanges);

  if (buildSource(sampleTemplate, sourceChanges).isEqualNode(current)) {
    announce('Nothing changed: the source already has this change, or no longer has the text.');
    return;
  }

  state.sourceChanges = sourceChanges;
  waitForReload('Source changed.');
}

reloadButton.addEventListener('click', reload);

find(document, '#reset', HTMLButtonElement).addEventListener('click', () => {
  state = emptyState();
  store();
  reload();
});

textSelect.addEventListener('change', showPickedText);

editor.addEventListener('submit', (event) => {
  event.preventDefault();
  saveEdit(event.submitter === saveSecond);

  // Two patches in conflict leave the text without one, which hides the focused button.
  if (saveSecond.hidden) {
    newText.focus();
  }
});

sourceForm.addEventListener('submit', (event) => {
  event.preventDefault();

  if (event.submitter instanceof HTMLButtonElement) {
    changeSource(event.submitter.value);
  }
});

sampleRoot.addEventListener('click', (event) => {
  event.preventDefault();

  const node = event.target instanceof Element ? clickedText(event.target, event) : undefined;

  if (!node) {
    return;
  }

  textSelect.selectedIndex = page.texts().indexOf(node);
  showPickedText();
  newText.focus();
  newText.select();
});

reload();
