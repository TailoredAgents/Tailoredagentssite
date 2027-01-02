import SwiftUI
import AVFAudio

struct VisionPage: View {
    var body: some View { NewConversation() }
}

struct VisionLibrary: View {
    @EnvironmentObject var session: NativeSession
    @State private var refresh = UUID()
    @State private var section = "Chats"
    @State private var search = ""
    var body: some View {
        DeskPage(title: "Vision library") {
            Picker("Workspace", selection: $section) {
                ForEach(["Chats","My Work","Files","Activity"], id: \.self) { Text($0) }
            }.pickerStyle(.segmented).frame(minHeight: 44)
            VStack(alignment: .leading, spacing: 12) {
                switch section {
                case "My Work": WorkSection()
                case "Activity":
                    Resource(path: "/api/assistant/work", fallback: "/vision") { (feed: WorkFeed) in
                        if feed.notifications.isEmpty { Text("No recent activity") }
                        ForEach(feed.notifications) { notice in
                            VStack(alignment: .leading) {
                                Text(notice.createdAt.when).font(.caption)
                                Text(notice.title).font(.headline)
                                if let url = PushPolicy.destination(notice.url),
                                   let field = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems?.first,
                                   let id = field.value {
                                    if field.name == "action" { ReviewLink(id: id) }
                                    if field.name == "thread" {
                                        NavigationLink("Open conversation") { Conversation(id: id, title: notice.title) }
                                            .frame(minHeight: 44)
                                    }
                                }
                            }.panel()
                        }
                    }
                case "Files": FileShelf()
                default:
                    NavigationLink { NewConversation() } label: {
                        Label("New conversation", systemImage: "square.and.pencil").frame(minHeight: 44)
                    }
                    Resource(path: "/api/assistant/chat", fallback: "/vision") { (chat: Chat) in
                        TextField("Search conversations", text: $search)
                            .textFieldStyle(.roundedBorder).frame(minHeight: 44)
                        let matches = chat.threads.filter { search.isEmpty || $0.title.localizedCaseInsensitiveContains(search) }
                        if matches.isEmpty { Text(search.isEmpty ? "No conversations yet" : "No matching conversations in recent history.") }
                        ForEach(matches) { thread in
                            NavigationLink { Conversation(id: thread.id, title: thread.title) } label: {
                                Label(thread.title, systemImage: "bubble.left").panel()
                            }.accessibilityIdentifier("thread-" + thread.id)
                        }
                        if chat.hasMore { Jump(title: "More conversations", path: "/vision") }
                    }
                }
            }.id(refresh)
            Menu {
                Button("Access and allowance") { session.open("/dashboard/assistant?view=settings") }
                Button("Advanced tools on the web") { session.open("/vision") }
            } label: { Label("More options", systemImage: "ellipsis").frame(minHeight: 44) }
        }.tint(Ink.teal).toolbar {
            Button("Refresh", systemImage: "arrow.clockwise") { refresh = UUID() }
        }
    }
}

struct WorkSection: View {
    var reviewsOnly = false
    @State private var version = UUID()
    var body: some View {
        Resource(path: "/api/assistant/work", fallback: "/vision") { (feed: WorkFeed) in
            let jobs = feed.work.filter { !reviewsOnly || $0.reviewID != nil }
            Text(reviewsOnly ? "Reviews" : "Assignments").font(.headline)
            if jobs.isEmpty { Text(reviewsOnly ? "No reviews in your work queue." : "No recent assignments.").foregroundStyle(.secondary) }
            ForEach(jobs) { job in
                VStack(alignment: .leading, spacing: 6) {
                    NavigationLink(job.title) { Conversation(id: job.threadId, title: job.title) }.frame(minHeight: 44)
                    Text(job.status.readable).foregroundStyle(job.status == "completed" ? Ink.green : Ink.amber)
                    if let reason = job.reason { Text(reason) }
                    if let id = job.reviewID { ReviewLink(id: id) }
                    if !reviewsOnly {
                        ForEach(job.plan ?? []) { step in
                            Text(step.label + " · " + step.status.readable).font(.subheadline)
                        }
                        AssignmentActions(job: job) { version = UUID() }
                    }
                }.panel()
            }
        }.id(version)
    }
}

struct AssignmentActions: View {
    let job: WorkFeed.Job
    let refresh: () -> Void
    @EnvironmentObject var session: NativeSession
    @State private var pending = false
    @State private var uncertain = false
    @State private var stop = false
    var body: some View {
        if !session.preview && session.person?.viewer == false {
            if uncertain {
                Text("Status unknown. Refresh My Work before continuing.").foregroundStyle(Ink.amber)
                Button("Refresh My Work", action: refresh).frame(minHeight: 44)
            } else if ["queued","running","waiting","waiting_input","paused","blocked","outcome_unknown"].contains(job.status) {
                HStack {
                    if job.managed != true && ["queued","running","waiting"].contains(job.status) {
                        Button("Pause work") { Task { await change(false) } }.frame(minHeight: 44)
                    }
                    Button("Stop work", role: .destructive) { stop = true }.frame(minHeight: 44)
                }.disabled(pending).confirmationDialog("Stop " + job.title + "?", isPresented: $stop, titleVisibility: .visible) {
                    Button("Stop work", role: .destructive) { Task { await change(true) } }
                } message: { Text("Actions already in progress may still finish.") }
            }
        }
    }
    private func change(_ stopping: Bool) async {
        guard !pending, !uncertain else { return }
        pending = true
        var fields = ["id": job.id, "threadId": job.threadId, "operation": stopping ? "stop" : "assignment"]
        if !stopping { fields["action"] = "pause" }
        do {
            _ = try await session.request("/api/assistant/work", body: JSONEncoder().encode(fields))
            refresh()
        } catch { uncertain = true }
    }
}

struct ReviewLink: View {
    let id: String
    var body: some View {
        NavigationLink {
            DeskPage(title: "Review") {
                Resource(path: "/api/assistant/reviews", query: [.init(name: "id", value: id)], fallback: "/vision") { (review: Review) in
                    Text(review.tool.readable).font(.headline)
                    Text(review.stale ? "Out of date" : review.status.readable).foregroundStyle(Ink.amber)
                    if let input = review.input, let to = input.to, let subject = input.subject, let body = input.text {
                        VStack(alignment: .leading, spacing: 10) {
                            Text("Mailbox · " + (input.mailboxId ?? "Check sender in Vision"))
                            Text("To · " + to)
                            Text("Cc · " + (input.cc ?? []).joined(separator: ", "))
                            Text("Bcc · " + (input.bcc ?? []).joined(separator: ", "))
                            Text(subject).font(.headline)
                            Text(verbatim: body)
                            ForEach(input.attachments ?? [], id: \.id) { file in
                                Text("Attachment · \(file.id)\n\(file.hash)").font(.caption.monospaced())
                            }
                            Text("Version · " + review.inputHash).font(.caption.monospaced())
                        }.panel().textSelection(.enabled)
                    }
                    Text("Confirm the current version, recipients and attachments in Vision before approving.")
                    Jump(title: "Review options on the web", path: "/vision?action=" + id)
                }
            }
        } label: { Label("Review draft", systemImage: "doc.text").frame(minHeight: 44) }.tint(Ink.amber)
    }
}
