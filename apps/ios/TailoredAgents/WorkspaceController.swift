import SwiftUI

// The native workspace lives for the scene's lifetime. Web routes cover it
// temporarily, so closing Mail never reconstructs the native navigation stacks.
final class WorkspaceController: UIViewController {
    private let session = NativeSession()
    private lazy var host = UIHostingController(rootView: NativeWorkspace(session: session))
    private var pages: [AppTab: UINavigationController] = [:]
    private var visible: AppTab?
    private var signingIn = false

    override func viewDidLoad() {
        super.viewDidLoad()
        session.locked = UserDefaults.standard.bool(forKey: "workspaceLock")
        // A child hosting controller cannot set its parent's presentation style.
        session.applyAppearance = { [weak self] palette in
            self?.overrideUserInterfaceStyle = palette == "System" ? .unspecified : palette == "Slate & Blue" ? .light : .dark
            self?.setNeedsStatusBarAppearanceUpdate()
        }
        session.applyAppearance(UserDefaults.standard.string(forKey: "nativePalette") ?? "Charcoal")
        session.close = { [weak self] url in
            guard let self else { return }
            if let url {
                guard let tab = AppPolicy.tab(for: url) else { return }
                self.open(tab, request: URLRequest(url: url))
            } else {
                self.signingIn = self.session.person == nil
                self.open(.dashboard)
            }
        }
        session.showMail = { [weak self] in self?.open(.mail) }
        session.needsSignIn = { [weak self] in
            guard let self, !self.signingIn else { return }
            self.signingIn = true
            self.open(.dashboard)
        }
        session.identityChanged = { [weak self] in
            guard let self else { return }
            self.hidePage()
            self.pages.removeAll()
            self.signingIn = false
        }
        session.authenticated = { [weak self] in
            guard let self, self.signingIn else { return }
            self.signingIn = false
            self.hidePage()
            self.pages[.dashboard] = nil
        }
        PushCoordinator.shared.openDashboard = { [weak self] url in
            guard AppPolicy.tab(for: url) == .dashboard else { return }
            self?.open(.dashboard, request: URLRequest(url: url))
        }
        embed(host)
    }

    private func embed(_ child: UIViewController) {
        addChild(child)
        child.view.frame = view.bounds
        child.view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        view.addSubview(child.view)
        child.didMove(toParent: self)
    }

    private func hidePage() {
        guard let visible, let page = pages[visible] else { return }
        page.view.endEditing(true)
        page.willMove(toParent: nil)
        page.view.removeFromSuperview()
        page.removeFromParent()
        self.visible = nil
        session.inFullView = false
        host.view.accessibilityElementsHidden = false
        host.view.isHidden = false
        UIAccessibility.post(notification: .screenChanged, argument: nil)
    }

    private func open(_ tab: AppTab, request: URLRequest? = nil) {
        if pages[tab] == nil {
            let screen = WebScreenController(tab: tab)
            screen.showNative = { [weak self] in
                guard let self else { return }
                if self.signingIn && tab == .mail {
                    self.open(.dashboard)
                    return
                }
                self.signingIn = false
                self.hidePage()
                if self.session.person != nil { Task { await self.session.activate() } }
            }
            screen.switchPage = { [weak self] other in self?.open(other) }
            screen.openTab = { [weak self] other, request in self?.open(other, request: request) }
            pages[tab] = UINavigationController(rootViewController: screen)
        }
        guard let page = pages[tab], let screen = page.viewControllers.first as? WebScreenController else { return }
        if let request { screen.open(request) }
        guard visible != tab else { return }
        hidePage()
        view.endEditing(true)
        visible = tab
        session.inFullView = true
        host.view.isHidden = true
        host.view.accessibilityElementsHidden = true
        embed(page)
        page.view.isHidden = session.locked
        UIAccessibility.post(notification: .screenChanged, argument: nil)
    }

    func suspendWorkspace() {
        session.locked = true
        if let visible { pages[visible]?.view.isHidden = true }
    }

    func resumeWorkspace() {
        guard session.locked else { return }
        session.checking = true
        session.locked = false
        Task {
            await session.activate()
            if !session.locked, let visible { pages[visible]?.view.isHidden = false }
        }
    }
}
