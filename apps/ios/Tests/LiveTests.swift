import Foundation

extension PolicyTests {
    static func liveChecks() throws {
        let room = UUID().uuidString.lowercased()
        let request = try LiveWire.request(cookie: Data("fixture=1".utf8))
        precondition(request.url?.absoluteString == "wss://www.tailoredagents.com/api/assistant/live")
        precondition(request.value(forHTTPHeaderField: "Origin") == NativePolicy.origin)
        precondition(request.value(forHTTPHeaderField: "X-TA-Voice") == "1" && !request.httpShouldHandleCookies)
        precondition(request.value(forHTTPHeaderField: "Cookie") == "fixture=1")
        precondition((try? LiveWire.request(cookie: Data("foo\nbar".utf8))) == nil)
        precondition((try? LiveWire.start(thread: room, consent: false)) == nil)
        precondition((try? LiveWire.start(thread: "", consent: true)) == nil)
        let start = try LiveWire.start(thread: room, consent: true)
        let second = try LiveWire.start(thread: room, consent: true)
        let json = try JSONSerialization.jsonObject(with: Data(start.utf8)) as! [String: Any]
        precondition(json.count == 4 && json["type"] as? String == "start" && json["consent"] as? Bool == true)
        precondition(json["threadId"] as? String == room && UUID(uuidString: json["requestId"] as! String) != nil && start != second)
        let media = LiveMedia()
        func push(_ generation: UInt32, _ count: Int = 960) {
            Data(repeating: 1, count: count).withUnsafeBytes { media.capture($0, generation: generation) }
        }
        func message() throws -> String? {
            if case .string(let text) = try media.next() { return text }
            return nil
        }
        let ready = #"{"type":"ready","generation":0}"#
        let packet = Data([0,0,0,0] + Array(repeating: [UInt8(0),64], count: 480).flatMap { $0 })
        var samples = [Float](repeating: 0, count: 247)
        func render(_ time: Double) -> Double { samples.withUnsafeMutableBufferPointer { media.render($0, at: time) } }
        push(0)
        try media.receive(packet)
        precondition(media.captureGeneration == nil && render(1) == 0)
        precondition((try? media.signal(#"{"type":"ready","generation":1}"#)) == nil)
        precondition((try? media.signal(ready)) == true)
        precondition((try? media.signal(ready)) == nil)
        precondition((try? media.next()) == nil)
        push(0, 400)
        precondition((try? media.next()) == nil)
        push(0, 600)
        guard case .data(let bytes) = try media.next() else { fatalError() }
        precondition(bytes == Data(count: 4) + Data(repeating: 1, count: 960))
        try media.receive(Data(count: 52))
        precondition(render(2) == 0 && media.firstRender == nil)
        precondition((try? message()) == #"{"type":"played","generation":0,"playedMs":1}"#)
        try media.receive(packet)
        precondition(media.firstRender == nil && render(3) == 0.5 && media.firstRender == 3)
        media.interrupt()
        precondition(render(4) == 0 && !media.hasOutput && media.captureGeneration == nil)
        precondition((try? message()) == #"{"type":"interrupt","generation":0,"playedMs":11}"#)
        precondition((try? media.signal(#"{"type":"muted","generation":1}"#)) == false)
        try media.receive(packet)
        try media.receive(Data([0,0,0,1,0,64]))
        precondition(render(5) == 0 && media.captureGeneration == 1)
        push(0)
        push(1)
        guard case .data(let next) = try media.next() else { fatalError() }
        precondition(next.prefix(4) == Data([0,0,0,1]) && (try? media.next()) == nil)
        precondition((try? media.signal(#"{"type":"ready","generation":1}"#)) == false)
        try media.receive(packet)
        precondition(render(6) == 0)
        try media.receive(Data([0,0,0,1,0,128]))
        precondition(render(7) == 1 && samples[0] == -1 && samples[1] == 0)
        precondition((try? media.receive(Data(count: 7))) == nil)
        precondition((try? media.signal(#"{"type":"muted","generation":2}"#)) == false)
        push(2, 12_002)
        do { _ = try media.next(); fatalError() } catch LiveFault.overflow {}
        media.stop()
        precondition(media.captureGeneration == nil && render(8) == 0)
        precondition((try? media.signal(ready)) == nil && LiveWire.stop == #"{"type":"stop"}"#)
        print("Live audio framing, consent, generation, cutoff and render checks passed")
    }
}
