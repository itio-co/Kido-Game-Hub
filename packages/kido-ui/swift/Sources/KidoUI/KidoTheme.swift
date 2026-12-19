import Foundation
#if canImport(SwiftUI)
import SwiftUI
#endif

public struct KidoThemeMetadata: Codable, Equatable, Sendable {
    public let id: String
    public let name: String
    public let colorScheme: KidoColorScheme

    public init(id: String, name: String, colorScheme: KidoColorScheme) {
        self.id = id
        self.name = name
        self.colorScheme = colorScheme
    }
}

public struct KidoSemanticTokens: Codable, Equatable, Sendable {
    public let bgCanvas: String
    public let bgSurface: String
    public let bgSurfaceSubtle: String
    public let bgSurfaceElevated: String
    public let bgAccent: String
    public let bgAccentHover: String
    public let bgDanger: String
    public let bgSuccess: String
    public let bgWarning: String
    public let bgInfo: String
    public let textPrimary: String
    public let textSecondary: String
    public let textMuted: String
    public let textOnAccent: String
    public let textDanger: String
    public let textSuccess: String
    public let textWarning: String
    public let textInfo: String
    public let borderDefault: String
    public let borderStrong: String
    public let borderAccent: String
    public let focusRing: String
    public let fontBody: String
    public let fontHeading: String
    public let fontMono: String
    public let radiusSm: String
    public let radiusMd: String
    public let radiusLg: String
    public let radiusPill: String
    public let shadowSm: String
    public let shadowMd: String
}

public struct KidoComponentTokens: Codable, Equatable, Sendable {
    public let controlHeight: String
    public let controlPaddingX: String
    public let controlPaddingY: String
    public let panelPadding: String
    public let stackGap: String
    public let tableCellPaddingX: String
    public let tableCellPaddingY: String
    public let fontSizeBody: String
    public let fontSizeLabel: String
    public let fontSizeHeading: String
    public let borderWidth: String
}

public struct KidoResolvedTokens: Codable, Equatable, Sendable {
    public let semantic: KidoSemanticTokens
    public let component: KidoComponentTokens
}

#if canImport(SwiftUI)
public extension Color {
    /// Parse a CSS hex string (#RGB, #RRGGBB, or #RRGGBBAA) into a SwiftUI Color.
    init(kidoHex: String, fallback: Color = .primary) {
        let trimmed = kidoHex.trimmingCharacters(in: .whitespacesAndNewlines)
        guard trimmed.hasPrefix("#") else {
            self = fallback
            return
        }
        let hex = String(trimmed.dropFirst())
        var value: UInt64 = 0
        guard Scanner(string: hex).scanHexInt64(&value) else {
            self = fallback
            return
        }

        let r, g, b, a: Double
        switch hex.count {
        case 3:
            r = Double((value >> 8) & 0xF) / 15.0
            g = Double((value >> 4) & 0xF) / 15.0
            b = Double(value & 0xF) / 15.0
            a = 1.0
        case 6:
            r = Double((value >> 16) & 0xFF) / 255.0
            g = Double((value >> 8) & 0xFF) / 255.0
            b = Double(value & 0xFF) / 255.0
            a = 1.0
        case 8:
            r = Double((value >> 24) & 0xFF) / 255.0
            g = Double((value >> 16) & 0xFF) / 255.0
            b = Double((value >> 8) & 0xFF) / 255.0
            a = Double(value & 0xFF) / 255.0
        default:
            self = fallback
            return
        }
        self = Color(.sRGB, red: r, green: g, blue: b, opacity: a)
    }
}

public extension KidoResolvedTokens {
    var bgCanvasColor: Color { Color(kidoHex: semantic.bgCanvas, fallback: Color(.systemBackground)) }
    var bgSurfaceColor: Color { Color(kidoHex: semantic.bgSurface, fallback: Color(.secondarySystemBackground)) }
    var bgSurfaceSubtleColor: Color { Color(kidoHex: semantic.bgSurfaceSubtle, fallback: Color(.tertiarySystemBackground)) }
    var bgAccentColor: Color { Color(kidoHex: semantic.bgAccent, fallback: .accentColor) }
    var bgDangerColor: Color { Color(kidoHex: semantic.bgDanger, fallback: .red) }
    var bgSuccessColor: Color { Color(kidoHex: semantic.bgSuccess, fallback: .green) }
    var bgWarningColor: Color { Color(kidoHex: semantic.bgWarning, fallback: .orange) }
    var bgInfoColor: Color { Color(kidoHex: semantic.bgInfo, fallback: .blue) }
    var textPrimaryColor: Color { Color(kidoHex: semantic.textPrimary, fallback: .primary) }
    var textSecondaryColor: Color { Color(kidoHex: semantic.textSecondary, fallback: .secondary) }
    var textMutedColor: Color { Color(kidoHex: semantic.textMuted, fallback: .secondary) }
    var textOnAccentColor: Color { Color(kidoHex: semantic.textOnAccent, fallback: .white) }
    var borderDefaultColor: Color { Color(kidoHex: semantic.borderDefault, fallback: .gray.opacity(0.3)) }

    var stackGapPoints: CGFloat { Self.parsePoints(component.stackGap, defaultValue: 12) }
    var panelPaddingPoints: CGFloat { Self.parsePoints(component.panelPadding, defaultValue: 16) }
    var radiusMdPoints: CGFloat { Self.parsePoints(semantic.radiusMd, defaultValue: 8) }

    static func parsePoints(_ cssLength: String, defaultValue: CGFloat) -> CGFloat {
        let s = cssLength.trimmingCharacters(in: .whitespacesAndNewlines)
        if s.hasSuffix("px"), let n = Double(s.dropLast(2)) {
            return CGFloat(n)
        }
        if s.hasSuffix("rem"), let n = Double(s.dropLast(3)) {
            return CGFloat(n * 16.0)
        }
        if let n = Double(s) {
            return CGFloat(n)
        }
        return defaultValue
    }
}
#endif
