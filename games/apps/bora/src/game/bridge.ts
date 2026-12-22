import { readJson, writeJson } from "@travelle/core";

/** What the page around the game and the game itself tell each other. */
export type Chapter = "depo" | "sahil";

export interface Shared {
  muted: boolean;
  chapter: Chapter;
}

const SOUND_KEY = "bora:muted:v1";
const listeners = new Set<() => void>();
let shared: Shared = { muted: readJson<boolean>(SOUND_KEY) === true, chapter: "depo" };

export const snapshot = (): Shared => shared;

export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function set(next: Partial<Shared>): void {
  shared = { ...shared, ...next };
  for (const listener of listeners) listener();
}

export function toggleMuted(): void {
  set({ muted: !shared.muted });
  writeJson(SOUND_KEY, shared.muted);
}

export const setChapter = (chapter: Chapter): void => set({ chapter });

/** Where the game's canvas is in the window. Pointers and sizes are measured against it. */
export const view = { x: 0, y: 0, w: 1, h: 1 };

export function measure(canvas: Element): void {
  const box = canvas.getBoundingClientRect();
  view.x = box.left;
  view.y = box.top;
  view.w = Math.max(1, box.width);
  view.h = Math.max(1, box.height);
}

/** A dialog (the account, the help) is over the game: the keyboard is the dialog's. */
export const modalOpen = (): boolean => document.querySelector('[aria-modal="true"], dialog[open]') !== null;
