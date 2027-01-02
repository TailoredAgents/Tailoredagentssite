import SwiftUI

// More keeps its navigation stack when another tab opens. Drop the loaded
// record and request it again when the employee returns.
private struct MeetingAccess<Content: View>: View {
    @EnvironmentObject private var session: NativeSession
    @State private var active = false
    @ViewBuilder let content: (ReviewActor) -> Content

    var body: some View {
        ZStack(alignment: .leading) {
            if active, session.tab == .more, let actor = session.workActor {
                content(actor).id(actor.epoch)
            }
        }
        .frame(maxWidth: .infinity, minHeight: 1, alignment: .leading)
        .onAppear { active = UIApplication.shared.applicationState == .active }
        .onDisappear { active = false }
        .onReceive(NotificationCenter.default.publisher(for: UIApplication.willResignActiveNotification)) { _ in active = false }
        .onReceive(NotificationCenter.default.publisher(for: UIApplication.didBecomeActiveNotification)) { _ in active = true }
    }
}

struct MeetingDirectory: View {
    let search: String
    @Binding var selection: UUID?
    @State private var page = 1

    var body: some View {
        MeetingAccess { _ in
            Resource(path: "/api/meetings", query: [
                .init(name: "q", value: String(search.prefix(120))),
                .init(name: "page", value: String(page))
            ], fallback: "/dashboard/meetings") { (data: MeetingList) in
                if data.items.isEmpty { Text("No matching meetings on this page") }
                ForEach(data.items) { meeting in
                    Button { selection = meeting.id } label: {
                        VStack(alignment: .leading, spacing: 6) {
                            Text(verbatim: meeting.title).font(.headline)
                            Text(meeting.status.readable + " · " + meeting.created_at.when)
                                .font(.subheadline).foregroundStyle(.secondary)
                            if let warning = MeetingNotes.caution(meeting.error_code) {
                                Text(warning).font(.footnote).foregroundStyle(Ink.amber)
                            }
                            Label("View notes", systemImage: "doc.text").foregroundStyle(Ink.blue)
                        }.panel()
                    }
                    .buttonStyle(.plain)
                    .accessibilityIdentifier("meeting-" + meeting.id.uuidString.lowercased())
                }
                if data.page > 1 || data.hasMore {
                    HStack {
                        Button("Previous") { page = data.page - 1 }.disabled(data.page <= 1)
                        Spacer()
                        Text("Page \(data.page)")
                        Spacer()
                        Button("Next") { page = data.page + 1 }.disabled(!data.hasMore || data.page >= 1000)
                    }.frame(minHeight: 44).controlSize(.large).buttonStyle(.bordered)
                }
            }
            .id([search, String(page)])
        }
        .onChange(of: search) { _, _ in page = 1 }
    }
}

struct MeetingDetail: View {
    let id: UUID
    var body: some View {
        MeetingAccess { actor in
            MeetingReader(id: id, actor: actor)
        }
    }
}

private struct MeetingReader: View {
    @EnvironmentObject private var session: NativeSession
    let id: UUID
    let actor: ReviewActor
    @State private var record: MeetingNotes?
    @State private var issue: String?
    @State private var request = UUID()

    var body: some View {
        DeskPage(title: "Meeting notes") {
            if let record {
                header(record)
                if !record.review_notes.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                    VStack(alignment: .leading, spacing: 8) {
                        Text("Review notes").font(.headline).accessibilityAddTraits(.isHeader)
                        Text(verbatim: record.review_notes)
                    }.panel()
                } else {
                    Text("No review notes saved.").foregroundStyle(.secondary)
                }
                if let analysis = record.findings {
                    findings(analysis)
                } else {
                    Text("No saved AI summary.").foregroundStyle(.secondary)
                }
                Jump(title: "Recording and review in dashboard", path: "/dashboard/meetings/" + id.uuidString.lowercased())
            } else if let issue {
                Text(issue)
                Button("Try again") { refresh() }.frame(minHeight: 44)
                Jump(title: "Open meetings in dashboard", path: "/dashboard/meetings")
            } else {
                ProgressView("Loading meeting")
            }
        }
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Button("Refresh meeting", systemImage: "arrow.clockwise") { refresh() }
            }
        }
        .task(id: request) { await load(request) }
    }

    private func header(_ item: MeetingNotes) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(verbatim: item.title).font(.title2.bold()).accessibilityAddTraits(.isHeader)
            Text(item.owner_name + " · " + item.created_at.when).foregroundStyle(.secondary)
            Label(item.visibility == "private" ? "Private to you" : "Shared with team",
                  systemImage: item.visibility == "private" ? "lock" : "person.2")
            Text(item.status.readable).font(.subheadline.bold())
            if let warning = MeetingNotes.caution(item.error_code) {
                Text(warning).foregroundStyle(Ink.amber)
            }
        }
    }

    @ViewBuilder private func findings(_ analysis: MeetingNotes.Analysis) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("AI summary for review").font(.headline).accessibilityAddTraits(.isHeader)
            Text(verbatim: analysis.summary)
        }.panel()
        if !analysis.findings.isEmpty {
            Text("AI findings").font(.headline).accessibilityAddTraits(.isHeader)
            ForEach(analysis.findings.indices, id: \.self) { index in
                let finding = analysis.findings[index]
                VStack(alignment: .leading, spacing: 8) {
                    Text(finding.category.readable + " · " + finding.label)
                        .font(.subheadline.bold()).foregroundStyle(Ink.teal)
                    Text(verbatim: finding.detail)
                    if !finding.evidence.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                        DisclosureGroup("Transcript evidence") {
                            Text(verbatim: finding.evidence).padding(.vertical, 8)
                        }.frame(minHeight: 44)
                        .accessibilityIdentifier("meeting-evidence-\(index)")
                    }
                }.panel()
            }
        }
    }

    private func refresh() {
        record = nil
        issue = nil
        request = UUID()
    }

    private func load(_ ticket: UUID) async {
        do {
            try await session.verifyWorkActor(actor)
            try Task.checkCancellation()
            let value: MeetingNotes = try await session.get("/api/meetings", query: [
                .init(name: "id", value: id.uuidString.lowercased())
            ])
            guard !Task.isCancelled, request == ticket, actor == session.workActor, session.tab == .more else { return }
            guard value.visible(requested: id, user: actor.user, workspace: actor.workspace),
                  let expiry = value.expiry else { throw DeskError.denied }
            record = value
            try await Task.sleep(for: .seconds(max(0, expiry.timeIntervalSinceNow)))
            guard !Task.isCancelled, request == ticket else { return }
            record = nil
            issue = "This meeting has expired."
        } catch {
            guard !Task.isCancelled, request == ticket else { return }
            record = nil
            issue = (error as? DeskError) == .unavailable
                ? error.localizedDescription : "Meeting unavailable. Refresh to check access and retention."
        }
    }
}
