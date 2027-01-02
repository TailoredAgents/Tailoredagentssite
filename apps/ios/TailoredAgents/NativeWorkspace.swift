import SwiftUI

enum Ink {
    static func pair(_ dark: Int, _ light: Int) -> Color {
        Color(uiColor: UIColor { traits in
            let n = traits.userInterfaceStyle == .dark ? dark : light
            return UIColor(red: CGFloat(n >> 16) / 255, green: CGFloat(n >> 8 & 255) / 255,
                           blue: CGFloat(n & 255) / 255, alpha: 1)
        })
    }
    static let canvas = pair(0x0a111b, 0xf2f5fa)
    static let card = pair(0x131f2d, 0xffffff)
    static let blue = pair(0x90b6ff, 0x1851ad)
    static let teal = pair(0x65ded2, 0x00675f)
    static let amber = pair(0xffca70, 0x875200)
    static let green = pair(0x76deb0, 0x11643d)
}
extension View {
    func panel(_ color: Color = Ink.card) -> some View {
        padding(16).frame(maxWidth: .infinity, alignment: .leading)
            .background(color, in: RoundedRectangle(cornerRadius: 18))
            .overlay(RoundedRectangle(cornerRadius: 18).stroke(.secondary.opacity(0.18)))
    }
}
extension String {
    var readable: String { replacingOccurrences(of: "_", with: " ").capitalized }
    var instant: Date? {
        let iso = ISO8601DateFormatter()
        iso.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return iso.date(from: self) ?? ISO8601DateFormatter().date(from: self)
    }
    var when: String { instant?.formatted(date: .abbreviated, time: .shortened) ?? self }
}

struct DeskPage<Content: View>: View {
    let title: String
    @ViewBuilder let content: () -> Content
    var body: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: 16, content: content)
                .padding(.horizontal, 18).padding(.vertical, 12)
        }
        .background(Ink.canvas).navigationTitle(title)
        .toolbarBackground(Ink.canvas, for: .navigationBar)
        .scrollDismissesKeyboard(.interactively)
    }
}

struct Jump: View {
    @EnvironmentObject var session: NativeSession
    let title: String
    let path: String
    var icon = "arrow.up.right"
    var body: some View {
        Button { session.open(path) } label: {
            Label(title, systemImage: icon).frame(minHeight: 44)
        }
    }
}

struct Resource<Value: Decodable, Content: View>: View {
    @EnvironmentObject var session: NativeSession
    let path: String
    var query: [URLQueryItem] = []
    var fallback = "/dashboard"
    @ViewBuilder let content: (Value) -> Content
    @State private var result: Value?
    @State private var issue: String?
    @State private var loading = false
    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            if let result { content(result) }
            if loading { ProgressView("Refreshing") }
            if let issue {
                VStack(alignment: .leading) {
                    Text(issue).foregroundStyle(.secondary)
                    Button("Try again") { Task { await load() } }.frame(minHeight: 44)
                    Jump(title: "Open full view", path: fallback)
                }.panel()
            }
        }.task(id: path + query.description) { await load() }
    }
    private func load() async {
        issue = nil
        result = nil
        loading = true
        if query.contains(where: { $0.name == "q" && $0.value != "" }) {
            do { try await Task.sleep(for: .milliseconds(350)) } catch { return }
        }
        do {
            let value: Value = try await session.get(path, query: query)
            if !Task.isCancelled { result = value }
        } catch { if !Task.isCancelled { issue = error.localizedDescription } }
        if !Task.isCancelled { loading = false }
    }
}

struct NativeWorkspace: View {
    @ObservedObject var session: NativeSession
    @AppStorage("nativePalette") var palette = "Charcoal"
    @State private var visited: Set<Desk> = [.home]

    var body: some View {
        VStack(spacing: 0) {
            if session.person != nil {
                ZStack {
                    ForEach(Desk.allCases) { desk in
                        if visited.contains(desk) || session.tab == desk {
                            NavigationStack {
                                switch desk {
                                case .home: TodayPage()
                                case .inbox: InboxPage()
                                case .vision: VisionPage()
                                case .sales: SalesPage()
                                case .more: DirectoryPage()
                                }
                            }
                            .opacity(session.tab == desk ? 1 : 0)
                            .allowsHitTesting(session.tab == desk)
                            .accessibilityHidden(session.tab != desk)
                        }
                    }
                }.id(session.epoch)
                .onChange(of: session.tab) { _, tab in visited.insert(tab) }
                WorkspaceDock(session: session)
            } else {
                Spacer()
                Image(systemName: "lock.shield").font(.largeTitle).foregroundStyle(Ink.teal)
                Text("Tailored Agents").font(.title.bold()).padding()
                if !session.checking {
                    Text(session.error ?? "Sign in to continue.").multilineTextAlignment(.center).padding()
                    Button("Check again") { Task { await session.activate() } }.frame(minHeight: 44)
                    Button("Open Vision sign-in") { session.close(nil) }.frame(minHeight: 44)
                    Button("Open Mail") { session.showMail() }.frame(minHeight: 44)
                }
                Spacer()
            }
        }.frame(maxWidth: .infinity, maxHeight: .infinity).background(Ink.canvas)
            .disabled(session.locked || session.checking)
            .accessibilityHidden(session.locked || session.checking)
            .overlay {
                if session.locked || session.checking {
                    ZStack {
                        Ink.canvas.ignoresSafeArea()
                        ProgressView("Checking your session")
                    }
                }
            }
            .environmentObject(session).tint(Ink.blue)
            .onChange(of: palette) { _, choice in session.applyAppearance(choice) }
            .onChange(of: session.epoch) { _, _ in visited = [.home] }
            .task { await session.activate() }
    }
}

private struct WorkspaceDock: View {
    @ObservedObject var session: NativeSession
    @Environment(\.dynamicTypeSize) private var size

    var body: some View {
        HStack(alignment: .bottom, spacing: 0) {
            ForEach(Desk.allCases) { desk in
                let center = desk == .vision
                let active = session.tab == desk
                Button {
                    UIApplication.shared.sendAction(#selector(UIResponder.resignFirstResponder), to: nil, from: nil, for: nil)
                    session.tab = desk
                } label: {
                    VStack(spacing: 4) {
                        if center {
                            Text("V").font(.system(size: 22, weight: .bold, design: .rounded))
                                .foregroundStyle(active ? Ink.canvas : Ink.teal)
                                .frame(width: 54, height: 54)
                                .background(active ? Ink.teal : Ink.pair(0x1b414b, 0xdaf5f2), in: Circle())
                                .overlay(Circle().stroke(Ink.teal, lineWidth: 1.2))
                                .shadow(color: Ink.teal.opacity(active ? 0.26 : 0.10), radius: 8)
                        } else {
                            Image(systemName: desk.icon).font(.system(size: 21, weight: active ? .semibold : .regular))
                                .symbolVariant(active ? .fill : .none).frame(height: 30)
                        }
                        if !size.isAccessibilitySize {
                            Text(center ? "Vision" : desk.rawValue).font(.caption.weight(.semibold)).lineLimit(1).minimumScaleFactor(0.75)
                        }
                    }.frame(maxWidth: .infinity, minHeight: 50, alignment: .bottom)
                        .contentShape(Rectangle())
                }.buttonStyle(.plain)
                    .foregroundStyle(center ? Ink.teal : active ? Ink.blue : Ink.pair(0xa5b6cb, 0x465971))
                    .accessibilityLabel(desk.rawValue).accessibilityIdentifier("desk-" + desk.rawValue)
                    .accessibilityAddTraits(active ? .isSelected : [])
            }
        }.padding(.horizontal, 6).padding(.bottom, 5)
            .background {
                Ink.card.overlay(alignment: .top) { Divider() }
                    .padding(.top, 13).ignoresSafeArea(edges: .bottom)
            }
    }
}

struct TodayPage: View {
    @EnvironmentObject var session: NativeSession
    @State private var refresh = UUID()
    @State private var briefing = false
    var body: some View {
        DeskPage(title: "Home") {
            if let user = session.person {
                let first = user.name.split(separator: " ").first.map(String.init) ?? user.name
                let hour = Calendar.current.component(.hour, from: Date())
                Text("Good \(hour < 12 ? "morning" : hour < 18 ? "afternoon" : "evening"), \(first)")
                    .font(.title2.bold())
                Text(Date.now.formatted(.dateTime.weekday(.wide).month().day()) + " · " + user.role.readable)
                    .foregroundStyle(.secondary).font(.subheadline)
                Resource(path: "/api/mobile/v1?view=home") { (agenda: Agenda) in
                    DayCards(agenda: agenda, user: user, briefing: $briefing)
                }.id(refresh)
                WorkSection(reviewsOnly: true).id("reviews-" + refresh.uuidString)
                if !user.viewer { Jump(title: "Quick capture", path: "/dashboard/capture", icon: "plus.circle") }
            }
        }.navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .principal) {
                HStack {
                    Image("vision.png").renderingMode(.original).resizable().frame(width: 26, height: 26)
                        .clipShape(RoundedRectangle(cornerRadius: 7)).accessibilityHidden(true)
                    Text("Tailored Agents").font(.subheadline.bold()).lineLimit(1)
                }
            }
            ToolbarItem(placement: .topBarTrailing) {
                Button("Refresh", systemImage: "arrow.clockwise") { refresh = UUID() }
            }
        }
    }
}

struct DayCards: View {
    let agenda: Agenda
    let user: Employee
    @Binding var briefing: Bool
    @EnvironmentObject var session: NativeSession
    private var meetings: [Agenda.Entry] {
        agenda.items.filter { $0.kind == "meeting" && ($0.due?.instant ?? .distantFuture) >= Date() }
    }
    private var priorities: [Agenda.Entry] { agenda.items.filter { ["task","lead","project"].contains($0.kind) } }
    var body: some View {
        let next = user.viewer ? meetings.first ?? priorities.first : priorities.first ?? meetings.first
        VStack(alignment: .leading, spacing: 10) {
            Text("VISION / DAILY BRIEFING").font(.caption.bold()).foregroundStyle(Ink.teal)
            Text(next?.title ?? (user.viewer ? "Review your calendar" : "Check your work queue"))
                .font(.title3.bold())
            Text(next?.detail ?? "No upcoming priority in the available records.").foregroundStyle(.secondary)
            Button(briefing ? "Close briefing" : "Open briefing") { briefing.toggle() }
                .buttonStyle(.borderedProminent).tint(Ink.teal).foregroundStyle(Ink.canvas)
                .controlSize(.large)
            if briefing {
                Text("From your calendar and assigned work").font(.caption)
                ForEach((meetings + priorities).prefix(6)) { entry in EntryRow(entry: entry) }
                Button("Open Vision") { session.tab = .vision }.frame(minHeight: 44)
            }
        }.panel(Ink.pair(0x162a39, 0xe0f5f4))
            .overlay(RoundedRectangle(cornerRadius: 18).stroke(Ink.teal.opacity(0.38)))
        if user.role == "owner" || user.role == "admin" {
            Jump(title: "Team priorities", path: "/dashboard?scope=team", icon: "person.2")
        }
        if !agenda.unavailable.isEmpty {
            Text("Partial results · Unavailable: " + agenda.unavailable.joined(separator: ", ")).foregroundStyle(Ink.amber)
        } else {
            Text("Upcoming work · Current list").font(.caption).foregroundStyle(.secondary)
            HStack {
                counter("Meetings", meetings.count)
                counter("My tasks", priorities.filter { $0.kind == "task" }.count)
                counter("Leads due", priorities.filter { $0.kind == "lead" }.count)
            }.accessibilityElement(children: .combine)
        }
        if let meeting = meetings.first {
            Text("Next on your calendar").font(.headline)
            VStack(alignment: .leading) {
                EntryRow(entry: meeting)
                HStack {
                    Jump(title: "View details", path: meeting.path)
                    NavigationLink("Ask Vision") { NewConversation(context: meeting) }.frame(minHeight: 44)
                }
            }.panel()
        }
        Text("Your priorities").font(.headline)
        if priorities.isEmpty { Text("No assigned priorities in this view.").foregroundStyle(.secondary) }
        ForEach(priorities.prefix(5)) { entry in EntryRow(entry: entry).panel() }
    }
    func counter(_ name: String, _ count: Int) -> some View {
        VStack(alignment: .leading) {
            Text(count.formatted()).font(.title2.bold())
            Text(name).font(.caption).foregroundStyle(.secondary)
        }.panel()
    }
}
struct EntryRow: View {
    @EnvironmentObject var session: NativeSession
    let entry: Agenda.Entry
    var body: some View {
        Button { session.open(entry.path) } label: {
            VStack(alignment: .leading, spacing: 5) {
                if let due = entry.due { Text(["lead","project"].contains(entry.kind) ? String(due.prefix(10)) : due.when).font(.caption.bold()).foregroundStyle(Ink.blue) }
                Text(entry.title).font(.headline).foregroundStyle(.primary)
                Text(entry.detail).font(.subheadline).foregroundStyle(.secondary)
            }.frame(maxWidth: .infinity, minHeight: 44, alignment: .leading).contentShape(Rectangle())
        }.buttonStyle(.plain)
    }
}
