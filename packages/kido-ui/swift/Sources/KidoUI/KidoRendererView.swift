#if canImport(SwiftUI)
import SwiftUI

public typealias KidoValueChangeHandler = (_ bindPath: String, _ value: KidoAnyValue) -> Void
public typealias KidoActionHandler = (_ event: KidoActionEvent) -> Void

/// Native SwiftUI renderer for a `KidoResolvedSnapshot` emitted by `@itio/kido-ui`.
public struct KidoRendererView: View {
    public let snapshot: KidoResolvedSnapshot
    public let onValueChange: KidoValueChangeHandler
    public let onAction: KidoActionHandler
    public let customComponentBuilder: ((KidoResolvedNode) -> AnyView?)?

    public init(
        snapshot: KidoResolvedSnapshot,
        onValueChange: @escaping KidoValueChangeHandler = { _, _ in },
        onAction: @escaping KidoActionHandler = { _ in },
        customComponentBuilder: ((KidoResolvedNode) -> AnyView?)? = nil
    ) {
        self.snapshot = snapshot
        self.onValueChange = onValueChange
        self.onAction = onAction
        self.customComponentBuilder = customComponentBuilder
    }

    public var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: snapshot.tokens.stackGapPoints) {
                ForEach(snapshot.tree) { node in
                    KidoNodeView(
                        node: node,
                        tokens: snapshot.tokens,
                        data: snapshot.data,
                        onValueChange: onValueChange,
                        onAction: onAction,
                        customComponentBuilder: customComponentBuilder
                    )
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(snapshot.tokens.panelPaddingPoints)
        }
        .background(snapshot.tokens.bgCanvasColor)
        .preferredColorScheme(snapshot.theme.colorScheme == .dark ? .dark : .light)
    }
}

public struct KidoNodeView: View {
    public let node: KidoResolvedNode
    public let tokens: KidoResolvedTokens
    public let data: [String: KidoAnyValue]
    public let onValueChange: KidoValueChangeHandler
    public let onAction: KidoActionHandler
    public let customComponentBuilder: ((KidoResolvedNode) -> AnyView?)?

    public init(
        node: KidoResolvedNode,
        tokens: KidoResolvedTokens,
        data: [String: KidoAnyValue],
        onValueChange: @escaping KidoValueChangeHandler,
        onAction: @escaping KidoActionHandler,
        customComponentBuilder: ((KidoResolvedNode) -> AnyView?)? = nil
    ) {
        self.node = node
        self.tokens = tokens
        self.data = data
        self.onValueChange = onValueChange
        self.onAction = onAction
        self.customComponentBuilder = customComponentBuilder
    }

    public var body: some View {
        if !node.visible {
            EmptyView()
        } else if let customView = customComponentBuilder?(node) {
            customView
        } else {
            renderBuiltinComponent()
        }
    }

    @ViewBuilder
    private func renderBuiltinComponent() -> some View {
        switch node.component {
        case "page":
            VStack(alignment: .leading, spacing: tokens.stackGapPoints) {
                if node.stringProp("title") != nil || node.stringProp("subtitle") != nil || node.stringProp("badge") != nil {
                    HStack(alignment: .top) {
                        VStack(alignment: .leading, spacing: 4) {
                            if let title = node.stringProp("title") {
                                Text(title)
                                    .font(.title.bold())
                                    .foregroundStyle(tokens.textPrimaryColor)
                            }
                            if let subtitle = node.stringProp("subtitle") {
                                Text(subtitle)
                                    .font(.subheadline)
                                    .foregroundStyle(tokens.textSecondaryColor)
                            }
                        }
                        Spacer()
                        if let badge = node.stringProp("badge") {
                            Text(badge)
                                .font(.caption.weight(.semibold))
                                .padding(.horizontal, 10)
                                .padding(.vertical, 4)
                                .background(tokens.bgSurfaceSubtleColor, in: Capsule())
                                .foregroundStyle(tokens.textSecondaryColor)
                        }
                    }
                }
                renderChildren(node.children)
            }

        case "panel":
            VStack(alignment: .leading, spacing: tokens.stackGapPoints) {
                if node.stringProp("title") != nil || node.stringProp("subtitle") != nil {
                    VStack(alignment: .leading, spacing: 2) {
                        if let title = node.stringProp("title") {
                            Text(title)
                                .font(.headline)
                                .foregroundStyle(tokens.textPrimaryColor)
                        }
                        if let subtitle = node.stringProp("subtitle") {
                            Text(subtitle)
                                .font(.caption)
                                .foregroundStyle(tokens.textSecondaryColor)
                        }
                    }
                }
                renderChildren(node.children)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(tokens.panelPaddingPoints)
            .background(tokens.bgSurfaceColor, in: RoundedRectangle(cornerRadius: tokens.radiusMdPoints))
            .overlay(
                RoundedRectangle(cornerRadius: tokens.radiusMdPoints)
                    .stroke(tokens.borderDefaultColor, lineWidth: 1)
            )

        case "stack":
            if node.stringProp("direction") == "horizontal" {
                HStack(spacing: tokens.stackGapPoints) {
                    renderChildren(node.children)
                }
            } else {
                VStack(alignment: .leading, spacing: tokens.stackGapPoints) {
                    renderChildren(node.children)
                }
            }

        case "grid":
            let columnCount = max(1, node.intProp("columns") ?? 2)
            let gridColumns = Array(
                repeating: GridItem(.flexible(), spacing: tokens.stackGapPoints),
                count: columnCount
            )
            LazyVGrid(columns: gridColumns, alignment: .leading, spacing: tokens.stackGapPoints) {
                renderChildren(node.children)
            }

        case "heading":
            let level = node.intProp("level") ?? 2
            let text = node.stringProp("text") ?? ""
            Text(text)
                .font(level == 1 ? .title.bold() : (level == 3 ? .headline : .title2.bold()))
                .foregroundStyle(tokens.textPrimaryColor)

        case "text":
            let content = (node.bindPath != nil ? node.value?.stringValue : nil)
                ?? node.stringProp("text")
                ?? ""
            Text(content)
                .font(.body)
                .foregroundStyle(tokens.textPrimaryColor)

        case "button":
            Button {
                guard !node.disabled else { return }
                onAction(
                    KidoActionEvent(
                        type: node.stringProp("action") ?? "click",
                        nodeId: node.id,
                        component: node.component,
                        payload: node.props["payload"]
                    )
                )
            } label: {
                Text(node.stringProp("label") ?? "Button")
                    .font(.body.weight(.semibold))
                    .padding(.horizontal, 14)
                    .padding(.vertical, 8)
                    .foregroundStyle(buttonForegroundColor)
                    .background(buttonBackgroundColor, in: RoundedRectangle(cornerRadius: tokens.radiusMdPoints))
            }
            .buttonStyle(.plain)
            .disabled(node.disabled)
            .opacity(node.disabled ? 0.5 : 1.0)

        case "text-input":
            let binding = Binding<String>(
                get: { node.value?.stringValue ?? "" },
                set: { next in
                    if let bindPath = node.bindPath {
                        onValueChange(bindPath, .string(next))
                    }
                    if let action = node.stringProp("action") {
                        onAction(
                            KidoActionEvent(
                                type: action,
                                nodeId: node.id,
                                component: node.component,
                                payload: .string(next)
                            )
                        )
                    }
                }
            )
            TextField(node.stringProp("placeholder") ?? "", text: binding)
                .textFieldStyle(.roundedBorder)
                .disabled(node.disabled || node.boolProp("readonly"))

        case "select":
            let options = parseSelectOptions()
            let binding = Binding<String>(
                get: { node.value?.stringValue ?? options.first?.value ?? "" },
                set: { next in
                    if let bindPath = node.bindPath {
                        onValueChange(bindPath, .string(next))
                    }
                    if let action = node.stringProp("action") {
                        onAction(
                            KidoActionEvent(
                                type: action,
                                nodeId: node.id,
                                component: node.component,
                                payload: .string(next)
                            )
                        )
                    }
                }
            )
            Picker(node.stringProp("label") ?? node.id, selection: binding) {
                ForEach(options, id: \.value) { opt in
                    Text(opt.label).tag(opt.value)
                }
            }
            .disabled(node.disabled)

        case "toggle":
            let binding = Binding<Bool>(
                get: { node.value?.boolValue ?? false },
                set: { next in
                    guard !node.disabled else { return }
                    if let bindPath = node.bindPath {
                        onValueChange(bindPath, .bool(next))
                    }
                    if let action = node.stringProp("action") {
                        onAction(
                            KidoActionEvent(
                                type: action,
                                nodeId: node.id,
                                component: node.component,
                                payload: .bool(next)
                            )
                        )
                    }
                }
            )
            Toggle(node.stringProp("label") ?? "", isOn: binding)
                .disabled(node.disabled)

        case "badge":
            let label = (node.bindPath != nil ? node.value?.stringValue : nil)
                ?? node.stringProp("label")
                ?? ""
            Text(label)
                .font(.caption.weight(.semibold))
                .padding(.horizontal, 8)
                .padding(.vertical, 3)
                .background(badgeTintColor.opacity(0.18), in: Capsule())
                .foregroundStyle(badgeTintColor)

        case "table":
            renderTable()

        case "form-field":
            VStack(alignment: .leading, spacing: 6) {
                if let label = node.stringProp("label") {
                    Text(label)
                        .font(.subheadline.weight(.medium))
                        .foregroundStyle(tokens.textPrimaryColor)
                }
                renderChildren(node.children)
                if let hint = node.stringProp("hint") {
                    Text(hint)
                        .font(.caption)
                        .foregroundStyle(tokens.textMutedColor)
                }
            }

        case "tabs":
            let tabItems = parseTabs()
            let activeTab = node.value?.stringValue ?? tabItems.first?.id ?? ""
            let binding = Binding<String>(
                get: { activeTab },
                set: { next in
                    if let bindPath = node.bindPath {
                        onValueChange(bindPath, .string(next))
                    }
                    onAction(
                        KidoActionEvent(
                            type: node.stringProp("action") ?? "tabChange",
                            nodeId: node.id,
                            component: node.component,
                            payload: .string(next)
                        )
                    )
                }
            )
            VStack(alignment: .leading, spacing: tokens.stackGapPoints) {
                Picker("", selection: binding) {
                    ForEach(tabItems, id: \.id) { tab in
                        Text(tab.label).tag(tab.id)
                    }
                }
                .pickerStyle(.segmented)

                let visibleChildren = node.children.filter { child in
                    guard let tabId = child.stringProp("tabId") else { return true }
                    return tabId == activeTab
                }
                renderChildren(visibleChildren)
            }

        default:
            VStack(alignment: .leading, spacing: tokens.stackGapPoints) {
                renderChildren(node.children)
            }
        }
    }

    @ViewBuilder
    private func renderChildren(_ children: [KidoResolvedNode]) -> some View {
        ForEach(children) { child in
            KidoNodeView(
                node: child,
                tokens: tokens,
                data: data,
                onValueChange: onValueChange,
                onAction: onAction,
                customComponentBuilder: customComponentBuilder
            )
        }
    }

    @ViewBuilder
    private func renderTable() -> some View {
        let columns = parseTableColumns()
        let rows = node.value?.arrayValue?.compactMap { $0.objectValue } ?? []
        let rowKey = node.stringProp("rowKey") ?? "id"
        let selectedBind = node.stringProp("selectedBind")

        VStack(alignment: .leading, spacing: 0) {
            HStack {
                ForEach(columns, id: \.key) { col in
                    Text(col.label)
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(tokens.textSecondaryColor)
                        .frame(maxWidth: .infinity, alignment: .leading)
                }
            }
            .padding(.horizontal, 10)
            .padding(.vertical, 8)
            .background(tokens.bgSurfaceSubtleColor)

            if rows.isEmpty {
                Text(node.stringProp("emptyText") ?? "No records")
                    .font(.subheadline)
                    .foregroundStyle(tokens.textMutedColor)
                    .padding(12)
            } else {
                ForEach(Array(rows.enumerated()), id: \.offset) { index, row in
                    Button {
                        if let selectedBind {
                            onValueChange(selectedBind, row[rowKey] ?? .int(index))
                        }
                        onAction(
                            KidoActionEvent(
                                type: node.stringProp("action") ?? "rowSelect",
                                nodeId: node.id,
                                component: node.component,
                                payload: .object(row)
                            )
                        )
                    } label: {
                        HStack {
                            ForEach(columns, id: \.key) { col in
                                Text(formatCellValue(row[col.key]))
                                    .font(.subheadline)
                                    .foregroundStyle(tokens.textPrimaryColor)
                                    .frame(maxWidth: .infinity, alignment: .leading)
                            }
                        }
                        .padding(.horizontal, 10)
                        .padding(.vertical, 8)
                    }
                    .buttonStyle(.plain)
                    Divider()
                }
            }
        }
        .overlay(
            RoundedRectangle(cornerRadius: tokens.radiusMdPoints)
                .stroke(tokens.borderDefaultColor, lineWidth: 1)
        )
    }

    private var buttonBackgroundColor: Color {
        switch node.variant {
        case "primary": return tokens.bgAccentColor
        case "danger": return tokens.bgDangerColor
        case "ghost": return .clear
        default: return tokens.bgSurfaceSubtleColor
        }
    }

    private var buttonForegroundColor: Color {
        switch node.variant {
        case "primary", "danger": return tokens.textOnAccentColor
        default: return tokens.textPrimaryColor
        }
    }

    private var badgeTintColor: Color {
        switch node.variant {
        case "danger": return tokens.bgDangerColor
        case "success": return tokens.bgSuccessColor
        case "warning": return tokens.bgWarningColor
        case "info", "primary": return tokens.bgInfoColor
        default: return tokens.textSecondaryColor
        }
    }

    private func parseSelectOptions() -> [(label: String, value: String)] {
        guard let arr = node.props["options"]?.arrayValue else { return [] }
        return arr.compactMap { item in
            guard let obj = item.objectValue,
                  let label = obj["label"]?.stringValue,
                  let value = obj["value"]?.stringValue else {
                return nil
            }
            return (label: label, value: value)
        }
    }

    private func parseTabs() -> [(id: String, label: String)] {
        guard let arr = node.props["tabs"]?.arrayValue else { return [] }
        return arr.compactMap { item in
            guard let obj = item.objectValue,
                  let id = obj["id"]?.stringValue,
                  let label = obj["label"]?.stringValue else {
                return nil
            }
            return (id: id, label: label)
        }
    }

    private func parseTableColumns() -> [(key: String, label: String)] {
        guard let arr = node.props["columns"]?.arrayValue else { return [] }
        return arr.compactMap { item in
            guard let obj = item.objectValue,
                  let key = obj["key"]?.stringValue,
                  let label = obj["label"]?.stringValue else {
                return nil
            }
            return (key: key, label: label)
        }
    }

    private func formatCellValue(_ value: KidoAnyValue?) -> String {
        guard let value else { return "—" }
        switch value {
        case .null: return "—"
        case .bool(let b): return b ? "Yes" : "No"
        default: return value.stringValue ?? "—"
        }
    }
}
#endif
