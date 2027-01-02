import SwiftUI

extension NativeSession {
    var workActor: ReviewActor? {
        guard !locked, !inFullView, let person else { return nil }
        return ReviewActor(user: person.id, workspace: person.workspace, role: person.role, epoch: epoch)
    }
    func verifyWorkActor(_ expected: ReviewActor) async throws {
        guard expected == workActor else { throw DeskError.signedOut }
        let employee: Employee = try await get("/api/mobile/v1?view=profile")
        let latest = ReviewActor(user: employee.id, workspace: employee.workspace, role: employee.role, epoch: epoch)
        guard latest == expected, latest == workActor else {
            if epoch == expected.epoch { await activate() }
            throw DeskError.denied
        }
    }
}

struct MyTeamWork: View {
    @EnvironmentObject private var session: NativeSession
    var body: some View {
        if session.workActor?.eligible == true {
            NavigationLink { PrivateRequests() } label: {
                Label("Private requests", systemImage: "lock.bubble").frame(minHeight: 44)
            }
        }
        NavigationLink { TeamHandoffs() } label: {
            Label("Team handoffs", systemImage: "person.2").frame(minHeight: 44)
        }
    }
}

private struct TeamHandoffs: View {
    @EnvironmentObject private var session: NativeSession
    @State private var direction = "incoming"
    @State private var version = UUID()
    var body: some View {
        DeskPage(title: "Team handoffs") {
            Picker("Direction", selection: $direction) {
                Text("Incoming").tag("incoming")
                Text("Outgoing").tag("outgoing")
            }.pickerStyle(.segmented).frame(minHeight: 44)
            if session.workActor != nil && session.tab == .vision {
                Resource(path: "/api/assistant/work", fallback: "/dashboard") { (feed: WorkFeed) in
                    if let handoffs = feed.handoffs {
                        let rows = handoffs.filter { $0.direction == direction }
                        let open = rows.filter(\.open)
                        let closed = rows.filter { !$0.open }
                        Text("\(open.count) open").font(.headline)
                        ForEach(open) { handoff($0) }
                        if !closed.isEmpty {
                            DisclosureGroup("Previous handoffs (\(closed.count))") {
                                ForEach(closed) { handoff($0) }
                            }
                        }
                    } else {
                        Text("Handoffs couldn’t load. Refresh to check your access.")
                        Jump(title: "Open Home", path: "/dashboard")
                    }
                }.id(version)
            }
            Button("Refresh handoffs", systemImage: "arrow.clockwise") { version = UUID() }.frame(minHeight: 44)
        }
        .onReceive(NotificationCenter.default.publisher(for: UIApplication.didBecomeActiveNotification)) { _ in version = UUID() }
    }
    private func handoff(_ row: WorkHandoff) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            Text(row.status.readable).font(.subheadline.bold()).foregroundStyle(row.open ? Ink.amber : .secondary)
            Text(verbatim: row.summary).font(.headline)
            Text((row.direction == "incoming" ? "From " : "To ") + row.person)
            Text(row.relationship + " · Due " + row.dueAt.when).foregroundStyle(.secondary)
            if let outcome = row.outcome { Text(verbatim: outcome) }
            if let thread = row.threadId, UUID(uuidString: thread) != nil {
                NavigationLink("Original chat") { Conversation(id: thread, title: row.relationship) }.frame(minHeight: 44)
            }
            if let path = row.record {
                Jump(title: row.open ? "Review handoff on the record" : "Open record", path: path)
            }
        }.panel()
    }
}

struct ReadNotice: View {
    @EnvironmentObject private var session: NativeSession
    let notice: WorkFeed.Notice
    let refresh: () -> Void
    @State private var working = false
    @State private var unknown = false
    var body: some View {
        if notice.read {
            Text("Read").font(.caption).foregroundStyle(.secondary)
        } else if unknown {
            Text("Read status unconfirmed. Refresh Activity to check.").foregroundStyle(Ink.amber)
            Button("Refresh Activity", action: refresh).frame(minHeight: 44)
        } else if !session.preview, session.workActor?.eligible == true, UUID(uuidString: notice.id) != nil {
            Button("Mark as read") { Task { await mark() } }
                .frame(minHeight: 44).disabled(working)
                .accessibilityHint("Marks only this notification. The assignment stays unchanged.")
        }
    }
    private func mark() async {
        guard !working, !unknown, let user = session.workActor, user.eligible, !session.preview else { return }
        working = true
        defer { working = false }
        do {
            try await session.verifyWorkActor(user)
            guard user == session.workActor, session.tab == .vision, !Task.isCancelled,
                  UIApplication.shared.applicationState == .active else { return }
            let body = try JSONEncoder().encode(["operation":"read", "id":notice.id])
            _ = try await session.request("/api/assistant/work", body: body)
            if user == session.workActor { refresh() }
        } catch { unknown = true }
    }
}
