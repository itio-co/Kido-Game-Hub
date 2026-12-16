import type { Plugin } from 'vite';
export const GENERATED: string;
export function flowEditorDataPlugin(): Plugin;
export function buildEditorData(): { caseDoc: unknown; worldFiles: { path: string; doc: unknown }[] };
export function renderGenerated(): string;
export function writeGenerated(): boolean;
export function isFresh(): boolean;
