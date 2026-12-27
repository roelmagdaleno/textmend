/**
 * What the demo remembers between visits: the saved patches and the changes made to the source.
 */
import type { TextPatch } from '../src/index.js';

export type SavedPatch = TextPatch & { id: string; isSkipped: boolean };

const SOURCE_CHANGE_KINDS = ['move', 'duplicate', 'adopt', 'remove'] as const;

type SourceChangeKind = (typeof SOURCE_CHANGE_KINDS)[number];

/**
 * A change to the sample page's source, made on the text of one patch.
 */
export type SourceChange = { kind: SourceChangeKind; from: string; to: string };

export type DemoState = { patches: SavedPatch[]; sourceChanges: SourceChange[] };

const STORAGE_KEY = 'textmend-demo';

/**
 * Reads the saved state, or an empty one when there is none or it can't be read.
 */
export function loadState(): DemoState {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');

    return isDemoState(saved) ? saved : emptyState();
  } catch {
    return emptyState();
  }
}

/**
 * Saves the state. Returns false when the browser has no storage to give.
 */
export function saveState(state: DemoState): boolean {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));

    return true;
  } catch {
    return false;
  }
}

export function emptyState(): DemoState {
  return { patches: [], sourceChanges: [] };
}

export function isSourceChangeKind(value: unknown): value is SourceChangeKind {
  return SOURCE_CHANGE_KINDS.some((kind) => kind === value);
}

function isDemoState(value: unknown): value is DemoState {
  return (
    isRecord(value) &&
    Array.isArray(value.patches) &&
    value.patches.every(isSavedPatch) &&
    Array.isArray(value.sourceChanges) &&
    value.sourceChanges.every(isSourceChange)
  );
}

function isSavedPatch(value: unknown): value is SavedPatch {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.isSkipped === 'boolean' &&
    typeof value.from === 'string' &&
    typeof value.to === 'string' &&
    isOptionalString(value.selector) &&
    isOptionalString(value.context)
  );
}

function isSourceChange(value: unknown): value is SourceChange {
  return (
    isRecord(value) &&
    isSourceChangeKind(value.kind) &&
    typeof value.from === 'string' &&
    typeof value.to === 'string'
  );
}

function isOptionalString(value: unknown): boolean {
  return value === undefined || typeof value === 'string';
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}
