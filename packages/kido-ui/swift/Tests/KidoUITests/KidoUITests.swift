import XCTest
@testable import KidoUI

final class KidoUITests: XCTestCase {
    func testDecodeResolvedSnapshotContract() throws {
        let json = """
        {
          "contract": "kido-ui-resolved/0.1",
          "schema": "kido-ui/0.1",
          "schemaId": "swift-smoke",
          "title": "Swift Smoke",
          "density": "comfortable",
          "theme": { "id": "kido-default", "name": "Kido Default", "colorScheme": "light" },
          "tokens": {
            "semantic": {
              "bgCanvas": "#f8fafc",
              "bgSurface": "#ffffff",
              "bgSurfaceSubtle": "#f1f5f9",
              "bgSurfaceElevated": "#ffffff",
              "bgAccent": "#2563eb",
              "bgAccentHover": "#1d4ed8",
              "bgDanger": "#dc2626",
              "bgSuccess": "#16a34a",
              "bgWarning": "#d97706",
              "bgInfo": "#0284c7",
              "textPrimary": "#0f172a",
              "textSecondary": "#475569",
              "textMuted": "#64748b",
              "textOnAccent": "#ffffff",
              "textDanger": "#dc2626",
              "textSuccess": "#16a34a",
              "textWarning": "#d97706",
              "textInfo": "#0284c7",
              "borderDefault": "#e2e8f0",
              "borderStrong": "#cbd5e1",
              "borderAccent": "#2563eb",
              "focusRing": "#3b82f6",
              "fontBody": "system-ui",
              "fontHeading": "system-ui",
              "fontMono": "ui-monospace",
              "radiusSm": "4px",
              "radiusMd": "8px",
              "radiusLg": "12px",
              "radiusPill": "9999px",
              "shadowSm": "0 1px 2px rgba(0,0,0,0.05)",
              "shadowMd": "0 4px 6px rgba(0,0,0,0.1)"
            },
            "component": {
              "controlHeight": "36px",
              "controlPaddingX": "12px",
              "controlPaddingY": "8px",
              "panelPadding": "16px",
              "stackGap": "12px",
              "tableCellPaddingX": "12px",
              "tableCellPaddingY": "8px",
              "fontSizeBody": "14px",
              "fontSizeLabel": "13px",
              "fontSizeHeading": "20px",
              "borderWidth": "1px"
            }
          },
          "styleAdapterId": "css-vars",
          "valid": true,
          "errors": [],
          "data": { "enabled": true },
          "tree": [
            {
              "id": "root",
              "component": "page",
              "visible": true,
              "disabled": false,
              "density": "comfortable",
              "variant": "default",
              "size": "md",
              "props": { "title": "Swift Smoke" },
              "className": "kido-page",
              "styleVars": {},
              "slots": { "root": { "className": "kido-page" } },
              "events": [],
              "children": []
            }
          ],
          "version": 1
        }
        """

        let snapshot = try KidoResolvedSnapshot.decode(from: json)
        XCTAssertEqual(snapshot.schemaId, "swift-smoke")
        XCTAssertEqual(snapshot.tree.count, 1)
        XCTAssertEqual(snapshot.tree[0].component, "page")
        XCTAssertEqual(snapshot.data["enabled"]?.boolValue, true)
    }
}
