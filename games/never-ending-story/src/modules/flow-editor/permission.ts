// Who may edit cases and world files in the flow editor (owner decision 2026-12-17, story nes-case01-flow).
// Every case in the editor (Case 01, Case 02 and later ones in CASES) and every world/<dir>/*.yaml file share one permission.
// TODO(nes-god-plane): this becomes the "Case Editor" God tier once God tiers are built (designed in kido story nes-god-plane).
// Until then every God who can open the editor (admin:access + feature:flow-editor, checked before this) may edit everything.
// Keep every edit check behind this one function so the tier can be plugged in here.
export type CaseEditorSubject = { playerId?: string | null; role?: string | null };

export function canEditCases(god: CaseEditorSubject | null | undefined): boolean {
  return !!god;
}
