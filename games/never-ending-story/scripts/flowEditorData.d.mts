import type { Plugin } from 'vite';
export function flowEditorDataPlugin(): Plugin;
export function buildEditorData(): { caseDoc: unknown; worldFiles: { path: string; doc: unknown }[] };
export function sourceFiles(): string[];
