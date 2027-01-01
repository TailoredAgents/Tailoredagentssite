import SwiftUI
import PhotosUI

struct FileShelf: View {
    @EnvironmentObject var session: NativeSession
    @State private var refresh = UUID()
    @State private var picker = false
    @State private var photo: PhotosPickerItem?
    @State private var pending: Package?
    @State private var download: URL?
    @State private var notice: String?
    @State private var working = false
    @State private var uncertain = false
    private struct Package { let name: String; let bytes: Data }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            if let notice { Text(notice).foregroundStyle(Ink.amber) }
            if working { ProgressView() }
            if let url = download {
                ShareLink(item: url) { Label("Share " + url.lastPathComponent, systemImage: "square.and.arrow.up") }.frame(minHeight: 44)
            }
            if session.person?.viewer == false && !session.preview && !uncertain {
                HStack {
                    Button("Choose file") { picker = true }.frame(minHeight: 44)
                    Spacer()
                    PhotosPicker("Choose photo", selection: $photo, matching: .images).frame(minHeight: 44)
                }.disabled(working)
                if let pending {
                    Text(pending.name + " · " + pending.bytes.count.formatted() + " bytes")
                    Button("Upload to Vision") { Task { await upload(pending) } }.disabled(working).frame(minHeight: 44)
                    Button("Cancel") { self.pending = nil }.disabled(working).frame(minHeight: 44)
                }
            }
            Resource(path: "/api/assistant/documents", fallback: "/vision") { (files: Documents) in
                if files.items.isEmpty { Text("No files yet") }
                ForEach(files.items) { file in
                    VStack(alignment: .leading) {
                        Text(file.name).font(.headline)
                        Text(file.status.readable).foregroundStyle(.secondary)
                        if file.status == "ready" {
                            Button("Download") { Task { await fetch(file) } }
                                .frame(minHeight: 44).disabled(working || session.preview)
                        }
                    }.panel()
                }
            }.id(refresh)
        }
        .fileImporter(isPresented: $picker, allowedContentTypes: [.pdf,.plainText,.commaSeparatedText,.png,.jpeg,
            UTType(filenameExtension: "xlsx")!, UTType(filenameExtension: "docx")!]) { result in
            do {
                let url = try result.get()
                guard url.startAccessingSecurityScopedResource() else { throw DeskError.denied }
                defer { url.stopAccessingSecurityScopedResource() }
                let handle = try FileHandle(forReadingFrom: url)
                defer { try? handle.close() }
                guard let data = try handle.read(upToCount: 10_000_001), data.count <= 10_000_000 else { throw DeskError.denied }
                pending = Package(name: url.lastPathComponent, bytes: data)
                notice = nil
            } catch { notice = "Choose a readable file up to 10 MB." }
        }
        .onChange(of: photo) { _, item in
            guard let item else { return }
            Task {
                working = true
                defer { working = false; photo = nil }
                guard let bytes = try? await item.loadTransferable(type: Data.self),
                      let image = UIImage(data: bytes), let data = image.jpegData(compressionQuality: 0.88),
                      data.count <= 10_000_000 else { notice = "Choose a smaller photo."; return }
                pending = Package(name: "Photo.jpg", bytes: data)
                notice = nil
            }
        }
        .onDisappear { if let download { AttachmentStore.remove(download) } }
    }
    private func upload(_ file: Package) async {
        guard !working, !uncertain else { return }
        working = true
        defer { working = false }
        do {
            _ = try await session.request("/api/assistant/documents", body: file.bytes, upload: file.name)
            pending = nil
            notice = "Upload received. Check processing status before attaching."
        } catch {
            uncertain = true
            notice = "Upload unconfirmed. Check Files for the original before uploading again."
        }
        refresh = UUID()
    }
    private func fetch(_ file: Documents.File) async {
        guard !working, UUID(uuidString: file.id) != nil else { return }
        working = true
        defer { working = false }
        do {
            let data = try await session.request("/api/assistant/documents/" + file.id + "?download=1", binary: true)
            let url = try AttachmentStore.destination(for: file.name)
            try data.write(to: url, options: [.atomic,.completeFileProtection])
            if let download { AttachmentStore.remove(download) }
            download = url
        } catch { notice = "Download unavailable. Refresh your files." }
    }
}
