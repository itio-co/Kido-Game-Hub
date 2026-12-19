import Foundation

/// Contract version emitted by `@itio/kido-ui` `serializeResolvedTree(snapshot)`.
public let kidoResolvedContractVersion = "kido-ui-resolved/0.1"

public enum KidoDensity: String, Codable, Equatable, Sendable {
    case compact
    case comfortable
}

public enum KidoSize: String, Codable, Equatable, Sendable {
    case sm
    case md
    case lg
}

public enum KidoColorScheme: String, Codable, Equatable, Sendable {
    case light
    case dark
}

public struct KidoValidationError: Codable, Equatable, Sendable {
    public let path: String
    public let message: String
    public let keyword: String?

    public init(path: String, message: String, keyword: String? = nil) {
        self.path = path
        self.message = message
        self.keyword = keyword
    }
}

public struct KidoEventDescriptor: Codable, Equatable, Sendable {
    public let event: String
    public let action: String?
    public let bindPath: String?

    public init(event: String, action: String? = nil, bindPath: String? = nil) {
        self.event = event
        self.action = action
        self.bindPath = bindPath
    }
}

public struct KidoActionEvent: Codable, Equatable, Sendable {
    public let type: String
    public let nodeId: String
    public let component: String
    public let payload: KidoAnyValue?

    public init(
        type: String,
        nodeId: String,
        component: String,
        payload: KidoAnyValue? = nil
    ) {
        self.type = type
        self.nodeId = nodeId
        self.component = component
        self.payload = payload
    }
}

/// Type-safe JSON value container matching dynamic `props`, `value`, and `data` fields
/// in `kido-ui/0.1` resolved snapshots.
public enum KidoAnyValue: Codable, Equatable, Sendable {
    case string(String)
    case int(Int)
    case double(Double)
    case bool(Bool)
    case array([KidoAnyValue])
    case object([String: KidoAnyValue])
    case null

    public init(from decoder: Decoder) throws {
        let container = try decoder.singleValueContainer()
        if container.decodeNil() {
            self = .null
        } else if let boolValue = try? container.decode(Bool.self) {
            self = .bool(boolValue)
        } else if let intValue = try? container.decode(Int.self) {
            self = .int(intValue)
        } else if let doubleValue = try? container.decode(Double.self) {
            self = .double(doubleValue)
        } else if let stringValue = try? container.decode(String.self) {
            self = .string(stringValue)
        } else if let arrayValue = try? container.decode([KidoAnyValue].self) {
            self = .array(arrayValue)
        } else if let objectValue = try? container.decode([String: KidoAnyValue].self) {
            self = .object(objectValue)
        } else {
            throw DecodingError.dataCorruptedError(
                in: container,
                debugDescription: "Unsupported JSON value in KidoAnyValue"
            )
        }
    }

    public func encode(to encoder: Encoder) throws {
        var container = encoder.singleValueContainer()
        switch self {
        case .string(let v): try container.encode(v)
        case .int(let v): try container.encode(v)
        case .double(let v): try container.encode(v)
        case .bool(let v): try container.encode(v)
        case .array(let v): try container.encode(v)
        case .object(let v): try container.encode(v)
        case .null: try container.encodeNil()
        }
    }

    public var stringValue: String? {
        switch self {
        case .string(let v): return v
        case .int(let v): return String(v)
        case .double(let v): return String(v)
        case .bool(let v): return v ? "true" : "false"
        default: return nil
        }
    }

    public var boolValue: Bool? {
        if case .bool(let v) = self { return v }
        return nil
    }

    public var intValue: Int? {
        switch self {
        case .int(let v): return v
        case .double(let v): return Int(v)
        default: return nil
        }
    }

    public var doubleValue: Double? {
        switch self {
        case .double(let v): return v
        case .int(let v): return Double(v)
        default: return nil
        }
    }

    public var arrayValue: [KidoAnyValue]? {
        if case .array(let v) = self { return v }
        return nil
    }

    public var objectValue: [String: KidoAnyValue]? {
        if case .object(let v) = self { return v }
        return nil
    }
}
