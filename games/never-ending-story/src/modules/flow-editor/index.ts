// flow-editor public entry (client-safe; the Worker entry is server.ts): the pure editor model (frames by chapter, labelled arrows, trees, map cameras, inspector)
// and the God gate. The app itself is editor.html -> main.ts (served by the Worker at /never/editor).
export { buildModel, frameOfKey, pathTo, th, FRAME_W, FRAME_H } from './model.ts';
export type { EditorData, EditorModel, Frame, FlowEdge, EdgeKind, Section, TreeNode, Inspect, InspectSection, Row, Placement, FileFlags, MapCamera } from './model.ts';
export { EDITOR_FLAG, canOpenEditor } from './gate.ts';
