import SwiftUI
import LocalAuthentication

struct InboxPage: View {
    @EnvironmentObject var session: NativeSession
    @State private var search = ""
    @State private var filter = "team"
    @State private var channel = "all"
    @State private var page = 1
    @State private var refresh = UUID()
    private var query: [URLQueryItem] {
        [.init(name: "filter", value: filter), .init(name: "q", value: String(search.prefix(120))),
         .init(name: "page", value: String(page))]
    }
    var body: some View {
        DeskPage(title: "Inbox") {
            HStack {
                Picker("View", selection: $filter) {
                    Text("Team").tag("team")
                    Text("Mine").tag("mine")
                    Text("Unread").tag("unread")
                    Text("Needs reply").tag("needs_reply")
                }
                Picker("Channel", selection: $channel) {
                    Text("All channels").tag("all")
                    Text("Email").tag("email")
                    Text("SMS").tag("sms")
                    Text("Calls").tag("call")
                }
            }.frame(minHeight: 44)
            if channel != "all" { Text("Filtering this page by channel").font(.footnote) }
            Resource(path: "/api/mobile/v1?view=inbox", query: query, fallback: "/dashboard/inbox") { (list: Conversations) in
                if !list.unavailable.isEmpty { Text("Limited access · " + list.unavailable.joined(separator: ", ")).foregroundStyle(Ink.amber) }
                let rows = list.items.filter { channel == "all" || $0.channels.contains(channel) }
                if rows.isEmpty { Text("No matching conversations on this page") }
                ForEach(rows) { row in
                    NavigationLink { MessageHistory(summary: row) } label: {
                        VStack(alignment: .leading, spacing: 6) {
                            Text(row.title).font(.headline)
                            Text((row.unread ? "Unread · " : "") + row.channels.joined(separator: " / ").uppercased() + " · " + row.status.readable)
                                .font(.caption).foregroundStyle(Ink.blue)
                            Text(verbatim: row.preview).lineLimit(2).foregroundStyle(.secondary)
                        }.panel()
                    }.buttonStyle(.plain).accessibilityIdentifier("conversation-" + row.id)
                }
                if list.pages > 1 {
                    HStack {
                        Button("Previous") { page -= 1 }.disabled(page == 1)
                        Spacer()
                        Text("\(page) / \(list.pages)")
                        Spacer()
                        Button("Next") { page += 1 }.disabled(page >= list.pages)
                    }.frame(minHeight: 44)
                }
            }.id(refresh)
            Jump(title: "All conversations and drafts", path: "/dashboard/inbox")
        }.toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Button { session.showMail() } label: {
                    Label("Mail", systemImage: "envelope").labelStyle(.titleAndIcon)
                }.accessibilityIdentifier("inbox-mail")
            }
        }.searchable(text: $search, prompt: "Search conversations")
            .onChange(of: search) { _, _ in page = 1 }
            .onChange(of: filter) { _, _ in page = 1 }
            .toolbar { Button("Refresh", systemImage: "arrow.clockwise") { refresh = UUID() } }
    }
}

struct MessageHistory: View {
    let summary: Conversations.Summary
    @EnvironmentObject var session: NativeSession
    private var path: String { "/dashboard/inbox?conversation=" + summary.id }
    var body: some View {
        DeskPage(title: summary.title) {
            Resource(path: "/api/mobile/v1?view=inbox", query: [.init(name: "conversation", value: summary.id)], fallback: "/dashboard/inbox") { (record: Conversations) in
                if let selected = record.selected, selected.id == summary.id {
                    Text(selected.status.readable + " · " + (selected.ownerName ?? "Unassigned"))
                    if let lead = selected.leadId { Jump(title: "Related lead", path: "/dashboard/leads/" + lead) }
                    ForEach(record.timeline) { message in
                        VStack(alignment: .leading, spacing: 6) {
                            Text(message.channel.uppercased() + " · " + (message.direction ?? "internal").readable).foregroundStyle(Ink.blue)
                            Text(message.createdAt.when).font(.caption)
                            if let subject = message.subject { Text(verbatim: subject).bold() }
                            Text(verbatim: message.text).textSelection(.enabled)
                            if let status = message.status { Text(status.readable).font(.caption) }
                            if message.attachments > 0 { Jump(title: "Attachments (\(message.attachments))", path: path) }
                        }.panel()
                    }
                    ForEach(record.drafts ?? []) { draft in
                        VStack(alignment: .leading) {
                            Text("Unsent · " + draft.channel.uppercased()).foregroundStyle(Ink.amber)
                            Text("To · " + draft.to)
                            if let subject = draft.subject { Text(verbatim: subject).bold() }
                            Text(verbatim: draft.text)
                        }.panel()
                    }
                    if session.person?.viewer == false {
                        Jump(title: "Review reply or company callback", path: path)
                    }
                } else { Text("Conversation unavailable") }
            }
            Jump(title: "Full history and voicemail", path: path)
        }.navigationBarTitleDisplayMode(.inline)
    }
}

struct SalesPage: View {
    @State private var refresh = UUID()
    @State private var page = 1
    var body: some View {
        DeskPage(title: "Sales") {
            Text("Social Opportunities").font(.title2.bold())
            Resource(path: "/api/intelligence", query: [.init(name: "page", value: String(page))], fallback: "/dashboard/intelligence") { (data: SocialFeed) in
                if let accepted = data.grokAccepted, let confirmed = data.health?.grok?.delivered {
                    Text("\(accepted) accepted overall · \(confirmed) confirmed deliveries in 7 days").font(.subheadline)
                    Text("Delivery does not confirm a conversation or booking.").font(.footnote).foregroundStyle(.secondary)
                }
                if data.matches.isEmpty { Text("No newly qualified matches on this page.") }
                ForEach(data.matches) { post in
                    VStack(alignment: .leading, spacing: 8) {
                        Text(post.source_name).font(.caption.bold())
                        if let time = post.event_at?.instant {
                            Text(time, style: .relative).font(.caption)
                            Text(time.formatted()).font(.caption)
                        } else { Text("Freshness unverified").foregroundStyle(Ink.amber) }
                        if post.source_held == true { Text("Coverage on hold").foregroundStyle(Ink.amber) }
                        Text(post.qualification?.title ?? "Opportunity").font(.headline)
                        Text("Priority \(post.score ?? 0) · " + post.status.readable).foregroundStyle(Ink.blue)
                        DisclosureGroup("Original evidence") {
                            Text(verbatim: post.original_text).textSelection(.enabled)
                            if let quote = post.qualification?.evidence { Text(verbatim: quote).font(.callout) }
                            Text(post.time_verified == true ? (post.posted_at?.when ?? "Post time unavailable") : "Post time unverified")
                        }.frame(minHeight: 44)
                        if let alert = post.alert_status { Text("Internal SMS · " + alert.readable) }
                        ForEach(post.receipts, id: \.kind) { receipt in
                            Text(receipt.kind.readable + " · " + receipt.recorded.when).foregroundStyle(Ink.green)
                        }
                        Jump(title: "Review opportunity", path: "/dashboard/intelligence?opportunity=" + post.id)
                    }.panel()
                }
                if data.count > 30 {
                    HStack {
                        Button("Previous") { page -= 1 }.disabled(page == 1)
                        Spacer()
                        Button("Next") { page += 1 }.disabled(page * 30 >= data.count)
                    }.frame(minHeight: 44)
                }
            }.id(refresh)
            Jump(title: "Full opportunity queue", path: "/dashboard/intelligence")
            Text("Your pipeline and follow-ups").font(.headline)
            Resource(path: "/api/mobile/v1?view=home", fallback: "/dashboard/sales") { (data: Agenda) in
                ForEach(data.items.filter { ["deal","lead","task"].contains($0.kind) }) { entry in EntryRow(entry: entry).panel() }
                if !data.unavailable.isEmpty { Text("Some records unavailable").foregroundStyle(Ink.amber) }
            }.id("pipeline" + refresh.uuidString)
            Jump(title: "Leads and prospects", path: "/dashboard/leads")
            Jump(title: "Deal pipeline", path: "/dashboard/sales")
            Jump(title: "Check availability and book", path: "/dashboard/calendar")
        }.toolbar { Button("Refresh", systemImage: "arrow.clockwise") { refresh = UUID() } }
    }
}

struct DirectoryPage: View {
    @EnvironmentObject var session: NativeSession
    @AppStorage("nativePalette") private var palette = "Charcoal"
    @AppStorage("workspaceLock") private var lock = false
    @State private var search = ""
    @State private var lockError = false
    @State private var signingOut = false
    @State private var confirmSignOut = false
    @State private var signOutIssue = false
    private var modules: [String] {
        var items = ["Team calendar","Meetings and notes","My work and files","Clients","Projects","Services","Partners","Smart Cards","Sites","SEO","Outreach","Analytics","Activity","Settings"]
        if session.person?.finance == true { items += ["Agreements","Finance"] }
        return items.filter { search.isEmpty || $0.localizedCaseInsensitiveContains(search) }
    }
    var body: some View {
        DeskPage(title: "More") {
            ForEach(modules, id: \.self) { module in
                let slug = ["Team calendar":"calendar","Meetings and notes":"meetings","Smart Cards":"smart-cards"][module] ?? module.lowercased()
                if module == "My work and files" {
                    NavigationLink {
                        DeskPage(title: "My work and files") { WorkSection(); FileShelf() }
                    } label: { Label(module, systemImage: "folder").frame(minHeight: 44) }
                } else if ["clients","projects","calendar","meetings","services","partners","finance","agreements"].contains(slug) {
                    NavigationLink { ModulePage(title: module, slug: slug) } label: {
                        HStack {
                            Image(systemName: ["calendar":"calendar","meetings":"waveform","clients":"person.2",
                                "projects":"square.stack","services":"gearshape","partners":"link",
                                "finance":"chart.bar","agreements":"doc.text"][slug] ?? "folder")
                                .frame(width: 36, height: 36).background(Ink.blue.opacity(0.1), in: RoundedRectangle(cornerRadius: 10))
                            Text(module).font(.headline)
                            Spacer()
                            Image(systemName: "chevron.right").font(.footnote)
                        }.panel()
                    }.accessibilityIdentifier("module-" + slug)
                } else { Jump(title: module, path: "/dashboard/" + slug) }
            }
            if search.isEmpty {
                Picker("Appearance", selection: $palette) {
                    ForEach(["Charcoal","Slate & Blue","System"], id: \.self) { Text($0) }
                }.frame(minHeight: 44)
                if !session.preview {
                    Button(lock ? "Disable app lock" : "Enable Face ID or passcode lock") {
                        Task {
                            if (try? await LAContext().evaluatePolicy(.deviceOwnerAuthentication, localizedReason: "Change Tailored Agents app lock")) == true {
                                lock.toggle()
                            } else { lockError = true }
                        }
                    }.frame(minHeight: 44)
                    if lockError { Text("Device authentication was not completed.") }
                }
                Group {
                    Button("Sign out of Vision", role: .destructive) { confirmSignOut = true }
                        .disabled(signingOut).frame(minHeight: 44)
                        .confirmationDialog("End this dashboard session? Mail stays signed in separately.", isPresented: $confirmSignOut, titleVisibility: .visible) {
                            Button("Sign out", role: .destructive) {
                                signingOut = true
                                Task {
                                    do { try await session.signOut() }
                                    catch { signOutIssue = true; await session.activate() }
                                    signingOut = false
                                }
                            }
                        }
                    if signOutIssue { Text("Sign-out unconfirmed. Check your dashboard account.").foregroundStyle(Ink.amber) }
                }
                Jump(title: "Dashboard account", path: "/dashboard")
                Button("Advanced Vision tools on the web") { session.close(nil) }.frame(minHeight: 44)
            }
        }.searchable(text: $search, prompt: "Find a workspace")
    }
}

struct ModulePage: View {
    let title: String
    let slug: String
    @State private var search = ""
    @State private var day = Date()
    @State private var span = "week"
    private var path: String { slug == "agreements" ? "/dashboard/finance/agreements" : "/dashboard/" + slug }
    private var dateKey: String {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.timeZone = TimeZone(identifier: "America/New_York")
        formatter.dateFormat = "yyyy-MM-dd"
        return formatter.string(from: day)
    }
    var body: some View {
        DeskPage(title: title) {
            if slug == "meetings" {
                Resource(path: "/api/meetings", query: [.init(name: "q", value: String(search.prefix(120)))], fallback: "/dashboard/meetings") { (data: MeetingList) in
                    if data.items.isEmpty { Text("No matching meetings") }
                    ForEach(data.items) { meeting in
                        VStack(alignment: .leading) {
                            Text(meeting.title).font(.headline)
                            Text(meeting.status.readable + " · " + meeting.created_at.when)
                            Jump(title: "Notes and recording review", path: "/dashboard/meetings/" + meeting.id)
                        }.panel()
                    }
                }
            } else {
                if slug == "calendar" {
                    DatePicker("Eastern date", selection: $day, displayedComponents: .date)
                        .environment(\.timeZone, TimeZone(identifier: "America/New_York")!)
                    Picker("Range", selection: $span) { Text("Day").tag("day"); Text("Week").tag("week") }.pickerStyle(.segmented)
                }
                Resource(path: "/api/mobile/v1?view=" + slug, query: [.init(name: "q", value: String(search.prefix(120))), .init(name: "date", value: dateKey), .init(name: "span", value: span)], fallback: path) { (data: Agenda) in
                    if data.items.isEmpty { Text("No matching records in this view") }
                    if !data.unavailable.isEmpty { Text(data.unavailable.joined(separator: ", ")).foregroundStyle(Ink.amber) }
                    ForEach(data.items) { entry in EntryRow(entry: entry).panel() }
                }
            }
            Jump(title: "Full " + title, path: path)
        }.searchable(text: $search)
    }
}
