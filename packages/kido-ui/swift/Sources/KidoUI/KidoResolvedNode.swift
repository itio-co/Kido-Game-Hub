import Foundation

public struct KidoSlotStyle: Codable, Equatable, Sendable {
    public let className: String
    public let styleVars: [String: String]?

    public init(className: String, styleVars: [String: String]? = nil) {
        self.className = className
        self.styleVars = styleVars
    }
}

/// Framework-neutral resolved component node decoded from `serializeResolvedTree(snapshot)`.
public struct KidoResolvedNode: Codable, Identifiable, Equatable, Sendable {
    public let id: String
    public let component: String
    public let visible: Bool
    public let disabled: Bool
    public let density: KidoDensity
    public let variant: String
    public let size: KidoSize
    public let bindPath: String?
    public let value: KidoAnyValue?
    public let props: [String: KidoAnyValue]
    public let className: String
    public let styleVars: [String: String]
    public let slots: [String: KidoSlotStyle]
    public let events: [KidoEventDescriptor]
    public let children: [KidoResolvedNode]

    public func stringProp(_ key: String) -> String? {
        props[key]?.stringValue
    }

    public func intProp(_ key: String) -> Int? {
        props[key]?.intValue
    }

    public func boolProp(_ key: String) -> Bool {
        props[key]?.boolValue ?? false
    }
}

public enum KidoDecodeError: Error, LocalizedError {
    case invalidUTF8
    case unsupportedContract(expected: String, actual: String)

    public var errorDescription: String? {
        switch self {
        case .invalidUTF8:
            return "Unable to encode JSON string as UTF-8."
        case .unsupportedContract(let expected, let actual):
            return "Unsupported Kido resolved contract: expected \(expected), got \(actual)."
        }
    }
}

/// Top-level resolved snapshot decoded from `serializeResolvedTreeToJson(snapshot)`.
public struct KidoResolvedSnapshot: Codable, Equatable, Sendable {
    public let contract: String
    public let schema: String
    public let schemaId: String
    public let title: String?
    public let description: String?
    public let density: KidoDensity
    public let theme: KidoThemeMetadata
    public let tokens: KidoResolvedTokens
    public let styleAdapterId: String
    public let valid: Bool
    public let errors: [KidoValidationError]
    public let data: [String: KidoAnyValue]
    public let tree: [KidoResolvedNode]
    public let version: Int

    public static func decode(from data: Data) throws -> KidoResolvedSnapshot {
        let decoded = try JSONDecoder().decode(KidoResolvedSnapshot.self, from: data)
        guard decoded.contract == kidoResolvedContractVersion else {
            throw KidoDecodeError.unsupportedContract(
                expected: kidoResolvedContractVersion,
                actual: decoded.contract
            )
        }
        return decoded
    }

    public static func decode(from jsonString: String) throws -> KidoResolvedSnapshot {
        guard let data = jsonString.data(using: .utf8) else {
            throw KidoDecodeError.invalidUTF8
        }
        return try decode(from: data)
    }
}
