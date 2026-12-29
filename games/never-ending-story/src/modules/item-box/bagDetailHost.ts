/**
 * Lets tab content that Item Box renders from a snippet (the ตัวช่วย and Season tabs) open a detail
 * view inside the box, so every tab uses the same detail style and the same back handling
 * (Android back / Escape close the detail first). item-box 1.6.0.
 */
import type { Snippet } from 'svelte';

export type BagDetailView = {
  title: string;
  description: string;
  /** Image URL; ignored when `art` is given. */
  imageUrl?: string;
  /** Custom art, e.g. an inline SVG from the owning module. */
  art?: Snippet;
  /** Extra lines under the description (e.g. «ใช้ได้ใน: …», rarity, count). */
  lines?: readonly string[];
  testid?: string;
};

type Host = {
  open(view: BagDetailView): void;
  /** The tab tells the box its detail was closed by other means (e.g. the tab unmounted). */
  closed(): void;
};

let host: Host | null = null;

export function setBagDetailHost(next: Host | null): void {
  host = next;
}

/** True when an Item Box is mounted and can host a detail view. */
export function bagDetailHostReady(): boolean {
  return host !== null;
}

export function openBagDetail(view: BagDetailView): void {
  host?.open(view);
}
