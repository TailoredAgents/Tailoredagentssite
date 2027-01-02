import XCTest
import Network

final class WorkspaceUITests: XCTestCase {
    @MainActor
    func testSignedOutVisionAndIndependentMail() throws {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launch()
        XCTAssertTrue(app.navigationBars["Vision"].waitForExistence(timeout: 20))
        XCTAssertFalse(app.tabBars.buttons["Mail"].exists)
        XCTAssertTrue(app.webViews.textFields.firstMatch.waitForExistence(timeout: 45))
        let menu = app.navigationBars.buttons["Page options"]
        menu.tap()
        app.buttons["Open Mail"].tap()
        XCTAssertTrue(app.navigationBars["Mail"].waitForExistence(timeout: 10))
        let email = app.webViews.textFields.firstMatch
        XCTAssertTrue(email.waitForExistence(timeout: 45))
        email.tap()
        email.typeText("mobile-check@example.invalid")
        let hide = app.navigationBars.buttons["Hide keyboard"]
        XCTAssertEqual(email.value as? String, "mobile-check@example.invalid")
        // Some simulators keep the hardware keyboard attached. Only require
        // the dismissal control when iOS presents a software keyboard.
        if hide.waitForExistence(timeout: 8) {
            hide.tap()
            let hidden = XCTNSPredicateExpectation(predicate: NSPredicate(format: "exists == false"), object: app.keyboards.firstMatch)
            XCTAssertEqual(XCTWaiter.wait(for: [hidden], timeout: 8), .completed)
        } else {
            XCTAssertFalse(app.keyboards.firstMatch.exists, "Software keyboard needs a dismissal control")
        }
        let close = app.navigationBars.buttons["Close full view"]
        close.tap()
        XCTAssertTrue(app.navigationBars["Vision"].waitForExistence(timeout: 10))
        menu.tap()
        app.buttons["Open Mail"].tap()
        XCTAssertTrue(app.navigationBars["Mail"].waitForExistence(timeout: 10))
        XCTAssertEqual(app.webViews.textFields.firstMatch.value as? String, "mobile-check@example.invalid")
        menu.tap()
        XCTAssertTrue(app.buttons["Reload"].exists)
        XCTAssertTrue(app.buttons["Open in Safari"].exists)
    }

    @MainActor
    func testCommunicationReceiptsAndFreshReview() {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launchArguments = ["-fictional-workspace", "-fictional-review", "-fictional-receipts"]
        app.launch()
        func tap(_ identifier: String) {
            let item = app.descendants(matching: .any).matching(identifier: identifier).firstMatch
            XCTAssertTrue(item.waitForExistence(timeout: 10), identifier)
            item.tap()
        }
        for identifier in ["desk-VISION", "vision-library", "My Work", "Communication receipts"] { tap(identifier) }
        XCTAssertTrue(app.staticTexts["Needs your review"].waitForExistence(timeout: 10))
        XCTAssertFalse(app.buttons["Approve and send email"].exists)
        let search = app.textFields["Find a reference or status"]
        search.tap()
        search.typeText("00000008\n")
        XCTAssertTrue(app.staticTexts["Mail accepted · Delivery unconfirmed"].waitForExistence(timeout: 5))
        let pending = "receipt-review-00000000-0000-4000-8000-000000000007"
        XCTAssertFalse(app.descendants(matching: .any)[pending].exists)
        XCTAssertFalse(app.staticTexts["Delivered"].exists)
        tap("Clear receipt search")
        tap(pending)
        XCTAssertTrue(app.staticTexts["guest@example.test"].waitForExistence(timeout: 10))
        app.navigationBars.buttons.element(boundBy: 0).tap()
        XCTAssertTrue(app.staticTexts["Receipts unavailable. Check your Vision connection and access before trying again."].waitForExistence(timeout: 10))
        XCTAssertFalse(app.staticTexts["Needs your review"].exists)
        XCTAssertFalse(app.staticTexts["Mail accepted · Delivery unconfirmed"].exists)
    }

    @MainActor
    func testMeetingNotesAndRevokedAccess() {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launchArguments = ["-fictional-workspace", "-fictional-meetings"]
        app.launch()
        for identifier in ["desk-More", "module-meetings", "meeting-00000000-0000-4000-8000-000000000071"] {
            let control = app.descendants(matching: .any).matching(identifier: identifier).firstMatch
            XCTAssertTrue(control.waitForExistence(timeout: 12), identifier)
            control.tap()
        }
        XCTAssertTrue(app.staticTexts["Check sample timing."].waitForExistence(timeout: 8))
        XCTAssertTrue(app.staticTexts["Shared with team"].exists)
        XCTAssertTrue(app.staticTexts["Partial transcript. Findings cover only the speech that was recognized."].exists)
        let evidence = app.descendants(matching: .any).matching(identifier: "meeting-evidence-0").firstMatch
        for _ in 0..<3 where !evidence.exists || !evidence.isHittable { app.swipeUp() }
        XCTAssertTrue(evidence.exists && evidence.isHittable)
        evidence.tap()
        XCTAssertTrue(app.staticTexts["Tuesday works for me."].waitForExistence(timeout: 5))
        app.navigationBars.buttons["Refresh meeting"].tap()
        XCTAssertTrue(app.staticTexts["Meeting unavailable. Refresh to check access and retention."].waitForExistence(timeout: 8))
        XCTAssertFalse(app.staticTexts["Check sample timing."].exists)
        XCTAssertFalse(app.staticTexts["Tuesday works for me."].exists)
        XCTAssertFalse(app.webViews.firstMatch.exists && app.webViews.firstMatch.isHittable)
    }

    @MainActor
    func testNativeWorkspaceLaunchLiveAudio() throws {
        continueAfterFailure = false
        let relay = try FixtureRelay()
        defer { relay.close() }
        wait(for: [relay.ready], timeout: 8)
        let app = XCUIApplication()
        app.launchArguments = ["-fictional-workspace"]
        app.launchEnvironment["FICTIONAL_LIVE_PORT"] = relay.port
        app.launch()
        for id in ["desk-VISION", "vision-library", "thread-00000000-0000-4000-8000-000000000001", "Talk to Vision"] {
            let control = app.descendants(matching: .any).matching(identifier: id).firstMatch
            XCTAssertTrue(control.waitForExistence(timeout: 10), id)
            control.tap()
        }
        let consent = app.buttons["Start live voice"]
        XCTAssertTrue(consent.waitForExistence(timeout: 6))
        XCTAssertTrue(app.buttons["Use local speech"].exists)
        XCTAssertEqual(relay.count, 0)
        consent.tap()
        let interrupt = app.buttons["Interrupt"]
        XCTAssertTrue(interrupt.waitForExistence(timeout: 12), app.debugDescription)
        saveScreenshot("Native Speaking", app: app)
        interrupt.tap()
        wait(for: [relay.resumed], timeout: 10)
        XCTAssertTrue(app.staticTexts["Call ended"].waitForExistence(timeout: 8))
        XCTAssertFalse(interrupt.exists)
        app.buttons["Return to chat"].tap()
        XCTAssertTrue(app.staticTexts["Discuss intake."].waitForExistence(timeout: 8))
        XCTAssertEqual(relay.count, 1)
    }

    @MainActor
    func testNativeWorkspaceLaunch() throws {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launchArguments = ["-fictional-workspace"]
        app.launch()
        func control(_ id: String) -> XCUIElement {
            let target = app.descendants(matching: .any).matching(identifier: id).firstMatch
            XCTAssertTrue(target.waitForExistence(timeout: 20), "Missing " + id + " in " + app.debugDescription)
            return target
        }
        checkDock(app)
        XCTAssertFalse(app.tabBars.buttons["Mail"].exists)
        XCTAssertTrue(app.buttons["Open briefing"].waitForExistence(timeout: 5))
        saveScreenshot("Native Home", app: app)
        control("desk-Inbox").tap()
        control("inbox-mail").tap()
        XCTAssertTrue(app.navigationBars["Mail"].waitForExistence(timeout: 10))
        app.navigationBars.buttons["Close full view"].tap()
        XCTAssertTrue(control("desk-Inbox").isSelected)
        let company = control("conversation-demo")
        XCTAssertTrue(company.waitForExistence(timeout: 5))
        company.tap()
        XCTAssertTrue(app.staticTexts["Thursday works for me."].waitForExistence(timeout: 5))
        control("desk-VISION").tap()
        XCTAssertTrue(app.staticTexts["What’s on your mind?"].waitForExistence(timeout: 8))
        checkVoiceHeader(app)
        saveScreenshot("Native Vision", app: app)
        control("vision-library").tap()
        let chat = control("thread-00000000-0000-4000-8000-000000000001")
        XCTAssertTrue(chat.waitForExistence(timeout: 5))
        chat.tap()
        XCTAssertTrue(app.staticTexts["Discuss intake."].waitForExistence(timeout: 5))
        checkVoiceHeader(app)
        saveScreenshot("Native Chat", app: app)
        app.buttons["Talk to Vision"].tap()
        let read = app.buttons["Read reply"]
        XCTAssertTrue(read.waitForExistence(timeout: 8))
        read.tap()
        XCTAssertTrue(app.staticTexts["Speaking"].waitForExistence(timeout: 6))
        saveScreenshot("Local Speaking", app: app)
        app.buttons["Stop speaking"].tap()
        XCTAssertTrue(read.waitForExistence(timeout: 5))
        XCTAssertFalse(app.staticTexts["Speaking"].exists)
        XCTAssertTrue(app.staticTexts["Output measured"].waitForExistence(timeout: 4))
        app.buttons["End conversation"].tap()
        control("desk-Sales").tap()
        XCTAssertTrue(app.staticTexts["Intake automation"].waitForExistence(timeout: 5))
        control("desk-More").tap()
        XCTAssertTrue(control("module-calendar").exists)
        XCTAssertFalse(app.descendants(matching: .any)["module-finance"].exists)
        control("desk-Inbox").tap()
        XCTAssertTrue(app.staticTexts["Thursday works for me."].waitForExistence(timeout: 5))
        XCUIDevice.shared.press(.home)
        app.activate()
        XCTAssertTrue(app.staticTexts["Thursday works for me."].waitForExistence(timeout: 10))
        control("desk-Home").tap()
        XCTAssertTrue(app.buttons["Open briefing"].exists)
    }

    @MainActor
    func testSystemSpeechAndUnavailableOutput() {
        continueAfterFailure = false
        for mode in ["-fictional-no-output", "-fictional-device-speech"] {
            let app = XCUIApplication()
            app.launchArguments = ["-fictional-workspace", mode]
            app.launch()
            let center = app.buttons["desk-VISION"]
            XCTAssertTrue(center.waitForExistence(timeout: 15))
            center.tap()
            let library = app.descendants(matching: .any).matching(identifier: "vision-library").firstMatch
            XCTAssertTrue(library.waitForExistence(timeout: 10))
            library.tap()
            let thread = app.descendants(matching: .any).matching(identifier: "thread-00000000-0000-4000-8000-000000000001").firstMatch
            XCTAssertTrue(thread.waitForExistence(timeout: 10))
            thread.tap()
            let answer = app.staticTexts["Discuss intake."]
            XCTAssertTrue(answer.waitForExistence(timeout: 10))
            app.buttons["Talk to Vision"].tap()
            let read = app.buttons["Read reply"]
            XCTAssertTrue(read.waitForExistence(timeout: 10))
            read.tap()
            let unavailable = app.staticTexts["Voice unavailable. You can still read the reply here."]
            if mode == "-fictional-no-output" {
                XCTAssertTrue(unavailable.waitForExistence(timeout: 8))
                print("VOICE_RESULT empty output returned to transcript")
            } else {
                XCTAssertTrue(read.waitForExistence(timeout: 25))
                if unavailable.exists {
                    print("VOICE_RESULT simulator system voice unavailable")
                } else {
                    XCTAssertTrue(app.staticTexts["Output measured"].waitForExistence(timeout: 5))
                    print("VOICE_RESULT system speech mixer signal verified")
                }
            }
            app.buttons["End conversation"].tap()
            XCTAssertTrue(answer.waitForExistence(timeout: 8))
            XCTAssertFalse(app.buttons["Stop speaking"].exists)
            app.terminate()
        }
    }

    @MainActor
    func testVisionAccessChangedDuringSetup() {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launchArguments = ["-fictional-workspace", "-fictional-owner", "-fictional-connect", "-fictional-connection-race"]
        app.launch()
        for title in ["desk-VISION", "Set up text chat", "Allow chat"] {
            let button = app.buttons[title]
            XCTAssertTrue(button.waitForExistence(timeout: 12), title)
            button.tap()
        }
        // The fixture rejects a second POST. Only a read can recover the connection.
        XCTAssertTrue(app.buttons["Talk to Vision"].waitForExistence(timeout: 12))
        XCTAssertFalse(app.buttons["Set up text chat"].exists)
        XCTAssertFalse(app.staticTexts["Listening"].exists)
        XCTAssertFalse(app.buttons["Check connection"].exists)
    }

    @MainActor
    private func checkVoiceHeader(_ app: XCUIApplication) {
        let calls = app.buttons.matching(identifier: "Talk to Vision")
        let button = calls.firstMatch
        XCTAssertTrue(button.waitForExistence(timeout: 8))
        XCTAssertEqual(calls.count, 1)
        XCTAssertTrue(button.isHittable)
        XCTAssertGreaterThan(button.frame.midX, app.frame.maxX - 90)
        XCTAssertLessThan(button.frame.midY, app.frame.minY + 130)
        XCTAssertGreaterThanOrEqual(button.frame.width, 44)
        XCTAssertGreaterThanOrEqual(button.frame.height, 44)
        XCTAssertFalse(app.staticTexts["Listening"].exists)
    }

    @MainActor
    func testVoiceAgentReturnsToExactReview() {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launchArguments = ["-fictional-workspace", "-fictional-review", "-fictional-agent-review",
                               "-fictional-connect", "-fictional-dialogue"]
        app.launch()
        func tap(_ label: String) {
            let button = app.buttons[label]
            XCTAssertTrue(button.waitForExistence(timeout: 12), label)
            button.tap()
        }
        tap("desk-VISION")
        tap("Talk to Vision")
        XCTAssertTrue(app.staticTexts["This needs your review. Return to chat to check the details."].waitForExistence(timeout: 12))
        XCTAssertFalse(app.staticTexts["Speaking"].exists)
        XCTAssertFalse(app.buttons["Resume"].exists)
        XCTAssertFalse(app.buttons["Resume listening"].exists)
        tap("Back to chat")
        let review = app.descendants(matching: .any).matching(identifier: "chat-review-00000000-0000-4000-8000-000000000007").firstMatch
        XCTAssertTrue(review.waitForExistence(timeout: 12))
        review.tap()
        XCTAssertTrue(app.staticTexts["Needs your review"].waitForExistence(timeout: 12))
        XCTAssertTrue(app.staticTexts["guest@example.test"].exists)
        XCTAssertFalse(app.staticTexts["Listening"].exists)
    }

    @MainActor
    func testVoiceTurnsAndInterruption() {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launchArguments = ["-fictional-workspace", "-fictional-owner", "-fictional-connect", "-fictional-dialogue"]
        app.launch()
        func tap(_ label: String) {
            let button = app.buttons[label]
            XCTAssertTrue(button.waitForExistence(timeout: 12), label)
            button.tap()
        }
        tap("desk-VISION")
        tap("Talk to Vision")
        tap("Cancel")
        XCTAssertFalse(app.staticTexts["Listening"].exists)
        tap("Talk to Vision")
        tap("Allow and talk")
        XCTAssertTrue(app.staticTexts["Listening"].waitForExistence(timeout: 10))
        XCTAssertFalse(app.buttons["Start voice"].exists)
        XCTAssertTrue(app.staticTexts["Speaking"].waitForExistence(timeout: 12))
        tap("Interrupt")
        let correction = app.staticTexts.containing(NSPredicate(format: "label CONTAINS %@", "Thursday at 3 Eastern")).firstMatch
        XCTAssertTrue(correction.waitForExistence(timeout: 12))
        tap("Pause")
        XCTAssertTrue(app.staticTexts["Paused"].waitForExistence(timeout: 6))
        tap("End conversation")
        XCTAssertTrue(app.staticTexts["Unsent — Jeffrey, review Thursday at 3 Eastern."].waitForExistence(timeout: 8))
        XCTAssertTrue(app.staticTexts["Jeffrey, please review the sample Tuesday at 2 Eastern. Unsent."].exists)
        XCTAssertFalse(app.staticTexts["Listening"].exists)
        let library = app.descendants(matching: .any).matching(identifier: "vision-library").firstMatch
        XCTAssertTrue(library.waitForExistence(timeout: 8))
        library.tap()
        let thread = app.descendants(matching: .any).matching(identifier: "thread-00000000-0000-4000-8000-000000000001").firstMatch
        XCTAssertTrue(thread.waitForExistence(timeout: 8))
        thread.tap()
        XCTAssertTrue(app.staticTexts["Discuss intake."].waitForExistence(timeout: 8))
        tap("Talk to Vision")
        XCTAssertTrue(app.staticTexts["Listening"].waitForExistence(timeout: 8))
        XCTAssertFalse(app.buttons["Start voice"].exists)
        tap("Pause")
        XCTAssertTrue(app.staticTexts["Paused"].waitForExistence(timeout: 6))
        XCUIDevice.shared.press(.home)
        app.activate()
        XCTAssertTrue(app.buttons["Talk to Vision"].waitForExistence(timeout: 10))
        XCTAssertFalse(app.staticTexts["Listening"].exists)
    }

    @MainActor
    func testPrivateRequestLostResponse() {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launchArguments = ["-fictional-workspace", "-fictional-requests"]
        app.launch()
        func control(_ id: String) -> XCUIElement {
            let item = app.descendants(matching: .any).matching(identifier: id).firstMatch
            XCTAssertTrue(item.waitForExistence(timeout: 12), id)
            return item
        }
        control("desk-VISION").tap()
        control("vision-library").tap()
        control("My Work").tap()
        control("Team handoffs").tap()
        XCTAssertTrue(app.staticTexts["Check the sample"].waitForExistence(timeout: 12))
        app.navigationBars.buttons.element(boundBy: 0).tap()
        control("Private requests").tap()
        control("private-00000000-0000-4000-8000-000000000010").tap()
        let editor = control("private-editor")
        editor.tap()
        editor.typeText("Checked")
        control("Review private message").tap()
        XCTAssertTrue(app.staticTexts["Only to Taylor"].waitForExistence(timeout: 10))
        control("Send privately").tap()
        control("Check message status").tap()
        XCTAssertTrue(app.staticTexts["Private message saved."].waitForExistence(timeout: 10))
        XCTAssertEqual(app.staticTexts.matching(identifier: "Checked").count, 1)
        XCTAssertFalse(app.buttons["Retry same message"].exists)
    }

    @MainActor
    func testReviewLostResponseAndRejection() {
        continueAfterFailure = false
        for lost in [true, false] {
            let app = XCUIApplication()
            app.launchArguments = ["-fictional-workspace", "-fictional-review"] + (lost ? ["-fictional-lost-response"] : [])
            app.launch()
            func reveal(_ item: XCUIElement) {
                for _ in 0..<6 {
                    if item.exists && item.isHittable { return }
                    app.swipeUp()
                }
                XCTFail("Review control unavailable")
            }
            func tap(_ title: String) {
                let button = app.buttons[title]
                XCTAssertTrue(button.waitForExistence(timeout: 10), title)
                button.tap()
            }
            tap("desk-VISION")
            let library = app.descendants(matching: .any).matching(identifier: "vision-library").firstMatch
            XCTAssertTrue(library.waitForExistence(timeout: 10))
            library.tap()
            tap("My Work")
            let review = app.descendants(matching: .any).matching(identifier: "work-review-00000000-0000-4000-8000-000000000007").firstMatch
            XCTAssertTrue(review.waitForExistence(timeout: 10))
            reveal(review)
            review.tap()
            XCTAssertTrue(app.staticTexts["Needs your review"].waitForExistence(timeout: 10))
            XCTAssertTrue(app.staticTexts["sales@example.test"].exists)
            XCTAssertTrue(app.staticTexts["guest@example.test"].exists)
            XCTAssertTrue(app.staticTexts["archive@example.test"].exists)
            let consent = app.buttons["review-consent"]
            reveal(consent)
            let approve = app.buttons["Approve and send email"]
            XCTAssertFalse(approve.isEnabled)
            consent.tap()
            let button = lost ? approve : app.buttons["Reject proposal"]
            reveal(button)
            let enabled = XCTNSPredicateExpectation(predicate: NSPredicate(format: "enabled == true"), object: button)
            XCTAssertEqual(XCTWaiter.wait(for: [enabled], timeout: 5), .completed)
            button.tap()
            tap(lost ? "Send email" : "Cancel proposal")
            if lost {
                XCTAssertTrue(app.staticTexts["Couldn’t confirm the result. Refresh this proposal. Do not resend."].waitForExistence(timeout: 10))
                XCTAssertFalse(approve.exists)
                reveal(app.buttons["Refresh review"])
                tap("Refresh review")
            }
            XCTAssertTrue(app.staticTexts[lost ? "Delivery unconfirmed" : "Proposal cancelled"].waitForExistence(timeout: 10))
            XCTAssertFalse(approve.exists)
            app.terminate()
        }
    }

    @MainActor
    func testOwnerExitAndMemberRelaunch() {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launchArguments = ["-fictional-workspace", "-fictional-owner"]
        app.launch()
        let more = app.buttons["desk-More"]
        XCTAssertTrue(more.waitForExistence(timeout: 12))
        more.tap()
        let signOut = app.buttons["Sign out of Vision"]
        for _ in 0..<5 {
            if signOut.exists && signOut.isHittable && signOut.frame.maxY < more.frame.minY { break }
            app.swipeUp()
        }
        XCTAssertTrue(app.descendants(matching: .any)["module-finance"].exists)
        XCTAssertTrue(signOut.isHittable)
        signOut.tap()
        let confirm = app.alerts.buttons["Sign out"]
        XCTAssertTrue(confirm.waitForExistence(timeout: 10))
        confirm.tap()
        XCTAssertTrue(app.navigationBars["Vision"].waitForExistence(timeout: 10))
        XCTAssertFalse(app.buttons["desk-More"].exists)
        app.terminate()
        app.launchArguments = ["-fictional-workspace", "-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXL"]
        app.launch()
        checkDock(app)
        more.tap()
        XCTAssertTrue(app.descendants(matching: .any)["module-calendar"].waitForExistence(timeout: 5))
        XCTAssertFalse(app.descendants(matching: .any)["module-finance"].exists)
    }

    @MainActor
    private func checkDock(_ app: XCUIApplication) {
        let names = ["Home", "Inbox", "VISION", "Sales", "More"]
        let buttons = names.map { app.buttons["desk-" + $0] }
        XCTAssertTrue(buttons[0].waitForExistence(timeout: 15))
        var edge: CGFloat = 0
        for (index, button) in buttons.enumerated() {
            XCTAssertEqual(button.label, names[index])
            XCTAssertTrue(button.isHittable)
            XCTAssertGreaterThanOrEqual(button.frame.width, 44)
            XCTAssertGreaterThanOrEqual(button.frame.height, 44)
            XCTAssertGreaterThanOrEqual(button.frame.minX, edge - 1)
            edge = button.frame.maxX
        }
        XCTAssertEqual(buttons[2].frame.midX, app.frame.midX, accuracy: 3)
        XCTAssertLessThan(buttons[2].frame.minY, buttons[1].frame.minY)
    }

    @MainActor
    private func saveScreenshot(_ name: String, app: XCUIApplication) {
        let attachment = XCTAttachment(screenshot: app.screenshot())
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
    }
}


// Runs inside the UI test runner. Only loopback accepts connections. This peer
// holds no secrets and never opens a connection to TA or an upstream provider.
private final class FixtureRelay: @unchecked Sendable {
    private let queue = DispatchQueue(label: "test.live.loopback")
    private let listener: NWListener
    private var client: NWConnection?
    let ready = XCTestExpectation(description: "Loopback ready")
    let resumed = XCTestExpectation(description: "Generation one played after cutoff")
    private var started = false
    private var interrupted = false
    private var firstInput = false
    private var lastPlayed = 0
    private var resumedInput = false
    private var connections = 0
    var count: Int { queue.sync { connections } }

    init() throws {
        let params = NWParameters.tcp
        params.requiredLocalEndpoint = .hostPort(host: "127.0.0.1", port: .any)
        let options = NWProtocolWebSocket.Options()
        options.autoReplyPing = true
        params.defaultProtocolStack.applicationProtocols.insert(options, at: 0)
        listener = try NWListener(using: params)
        listener.stateUpdateHandler = { [weak self] state in
            if case .ready = state { self?.ready.fulfill() }
            if case .failed(let error) = state { XCTFail("Loopback unavailable \(error)") }
        }
        listener.newConnectionHandler = { [weak self] socket in
            guard let self else { return }
            self.connections += 1
            self.client = socket
            socket.start(queue: self.queue)
            self.read(socket)
        }
        listener.start(queue: queue)
    }

    var port: String { String(listener.port!.rawValue) }

    func close() {
        queue.sync {
            client?.cancel()
            listener.cancel()
        }
    }

    private func send(_ bytes: Data, text: Bool = false) {
        let metadata = NWProtocolWebSocket.Metadata(opcode: text ? .text : .binary)
        let context = NWConnection.ContentContext(identifier: "live", metadata: [metadata])
        client?.send(content: bytes, contentContext: context, isComplete: true, completion: .idempotent)
    }

    private func signal(_ type: String, _ generation: Int) {
        send(Data(#"{"type":"\#(type)","generation":\#(generation)}"#.utf8), text: true)
    }

    private func tone(_ generation: UInt8, milliseconds: Int) {
        var data = Data([0,0,0,generation])
        for i in 0..<(24 * milliseconds) {
            var value = Int16(3100 * sin(Double(i) * .pi / 60)).littleEndian
            withUnsafeBytes(of: &value) { data.append(contentsOf: $0) }
        }
        send(data)
    }

    private func read(_ connection: NWConnection) {
        connection.receiveMessage { [weak self] bytes, context, _, error in
            guard let self, error == nil, let bytes,
                  let frame = context?.protocolMetadata(definition: NWProtocolWebSocket.definition) as? NWProtocolWebSocket.Metadata else { return }
            if frame.opcode == .binary {
                XCTAssertTrue(self.started)
                XCTAssertEqual(bytes.count, 964)
                if bytes.prefix(4) == Data(count: 4), !self.firstInput {
                    XCTAssertTrue(bytes.dropFirst(4).contains { $0 != 0 })
                    self.firstInput = true
                    self.tone(0, milliseconds: 500)
                } else if bytes.prefix(4) == Data([0,0,0,1]), !self.resumedInput {
                    XCTAssertTrue(self.interrupted)
                    self.resumedInput = true
                    self.tone(0, milliseconds: 50)
                    self.signal("ready", 1)
                    self.tone(1, milliseconds: 350)
                }
            } else if frame.opcode == .text {
                guard let fields = (try? JSONSerialization.jsonObject(with: bytes)) as? [String:Any] else { XCTFail(); return }
                let generation = fields["generation"] as? Int
                let played = fields["playedMs"] as? Int ?? -1
                switch fields["type"] as? String {
                case "start":
                    XCTAssertFalse(self.started)
                    XCTAssertEqual(fields.count, 4)
                    XCTAssertEqual(fields["threadId"] as? String, "00000000-0000-4000-8000-000000000001")
                    XCTAssertNotNil(UUID(uuidString: fields["requestId"] as? String ?? ""))
                    XCTAssertEqual(fields["consent"] as? Bool, true)
                    self.started = true
                    self.signal("ready", 0)
                case "played":
                    if generation == 0 && !self.interrupted {
                        XCTAssertGreaterThan(played, self.lastPlayed)
                        self.tone(0, milliseconds: played - self.lastPlayed)
                        self.lastPlayed = played
                    } else if generation == 1 {
                        XCTAssertTrue(self.resumedInput && played > 0 && played <= 350)
                        self.resumed.fulfill()
                        connection.cancel()
                        return
                    }
                case "interrupt":
                    XCTAssertEqual(generation, 0)
                    XCTAssertTrue(self.firstInput && played > 0 && played >= self.lastPlayed && played <= self.lastPlayed + 500)
                    self.interrupted = true
                    self.signal("muted", 1)
                default: XCTFail("Unexpected live command")
                }
            }
            self.read(connection)
        }
    }
}
