import XCTest

final class WorkspaceUITests: XCTestCase {
    @MainActor
    func testLiveSignInScreensAndTabState() throws {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launch()
        let mailTab = app.tabBars.buttons["Mail"]
        let dashboardTab = app.tabBars.buttons["Vision"]
        XCTAssertTrue(mailTab.waitForExistence(timeout: 15))
        XCTAssertTrue(dashboardTab.exists)

        XCTAssertTrue(dashboardTab.isSelected)
        XCTAssertTrue(app.navigationBars["Vision"].waitForExistence(timeout: 10))
        XCTAssertTrue(app.webViews.textFields.firstMatch.waitForExistence(timeout: 45))
        mailTab.tap()
        let email = app.webViews.textFields.firstMatch
        XCTAssertTrue(email.waitForExistence(timeout: 45), "Mail sign-in should load from the existing deployment")
        saveScreenshot("Mail sign-in", app: app)
        email.tap()
        email.typeText("mobile-check@example.invalid")
        // iOS covers the native tab bar while typing; Done must make it reachable.
        let hideKeyboard = app.navigationBars.buttons["Hide keyboard"]
        XCTAssertTrue(hideKeyboard.waitForExistence(timeout: 5))
        hideKeyboard.tap()
        dashboardTab.tap()
        let dashboardEmail = app.webViews.textFields.firstMatch
        XCTAssertTrue(dashboardEmail.waitForExistence(timeout: 45), "Dashboard sign-in should load from Render")
        XCTAssertTrue(app.navigationBars["Vision"].waitForExistence(timeout: 10))
        saveScreenshot("Dashboard sign-in", app: app)

        app.navigationBars.buttons["Page options"].tap()
        XCTAssertTrue(app.buttons["Open Vision"].waitForExistence(timeout: 5))
        XCTAssertTrue(app.buttons["Dashboard home"].exists)
        app.buttons["Open Vision"].tap()
        mailTab.tap()
        XCTAssertTrue(app.navigationBars["Mail"].exists)
        XCTAssertEqual(app.webViews.textFields.firstMatch.value as? String, "mobile-check@example.invalid",
                       "Switching tabs should preserve in-progress form input")
        app.navigationBars.buttons["Page options"].tap()
        XCTAssertTrue(app.buttons["Reload"].waitForExistence(timeout: 5))
        XCTAssertTrue(app.buttons["Open in Safari"].exists)
    }

    @MainActor
    func testNativeWorkspaceFromCompanion() throws {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launchArguments = ["-fictional-workspace"]
        app.launch()
        let menu = app.navigationBars.buttons["Page options"]
        XCTAssertTrue(menu.waitForExistence(timeout: 15))
        menu.tap()
        let native = app.buttons["Native workspace"]
        XCTAssertTrue(native.waitForExistence(timeout: 5))
        native.tap()
        func control(_ id: String) -> XCUIElement {
            let target = app.descendants(matching: .any).matching(identifier: id).firstMatch
            XCTAssertTrue(target.waitForExistence(timeout: 20), "Missing " + id + " in " + app.debugDescription)
            return target
        }
        let home = control("desk-Home")
        XCTAssertTrue(app.buttons["Open briefing"].waitForExistence(timeout: 5))
        saveScreenshot("Native Home", app: app)
        control("desk-Inbox").tap()
        let company = control("conversation-demo")
        XCTAssertTrue(company.waitForExistence(timeout: 5))
        company.tap()
        XCTAssertTrue(app.staticTexts["Thursday works for me."].waitForExistence(timeout: 5))
        control("desk-VISION").tap()
        let chat = control("thread-00000000-0000-4000-8000-000000000001")
        XCTAssertTrue(chat.waitForExistence(timeout: 5))
        chat.tap()
        XCTAssertTrue(app.staticTexts["Discuss intake."].waitForExistence(timeout: 5))
        control("desk-Sales").tap()
        XCTAssertTrue(app.staticTexts["Intake automation"].waitForExistence(timeout: 5))
        control("desk-More").tap()
        XCTAssertTrue(control("module-calendar").exists)
        XCTAssertFalse(app.descendants(matching: .any)["module-finance"].exists)
        control("desk-Inbox").tap()
        XCTAssertTrue(app.staticTexts["Thursday works for me."].waitForExistence(timeout: 5))
        home.tap()
        control("close-workspace").tap()
        XCTAssertTrue(menu.waitForExistence(timeout: 5))
    }

    @MainActor
    private func saveScreenshot(_ name: String, app: XCUIApplication) {
        let attachment = XCTAttachment(screenshot: app.screenshot())
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
    }
}
