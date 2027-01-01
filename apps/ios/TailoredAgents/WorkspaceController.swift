import SwiftUI

final class WorkspaceController: UITabBarController {
    private var screens: [AppTab: WebScreenController] = [:]
    private var native: NativeSession?

    override func viewDidLoad() {
        super.viewDidLoad()
        PushCoordinator.shared.openDashboard = { [weak self] url in
            if let native = self?.native { native.close(url) }
            else { self?.open(.dashboard, request: URLRequest(url: url)) }
        }
        viewControllers = AppTab.allCases.map { tab in
            let screen = WebScreenController(tab: tab)
            screen.showNative = { [weak self] in self?.showWorkspace() }
            screen.openTab = { [weak self] tab, request in self?.open(tab, request: request) }
            screens[tab] = screen
            let navigation = UINavigationController(rootViewController: screen)
            navigation.tabBarItem = UITabBarItem(title: tab.title, image: UIImage(systemName: tab.symbol), tag: tab.rawValue)
            return navigation
        }
    }

    private func showWorkspace() {
        guard native == nil else { return }
        let session = NativeSession()
        let host = UIHostingController(rootView: NativeWorkspace(session: session))
        host.modalPresentationStyle = .fullScreen
        session.close = { [weak self, weak session] url in
            guard let self, self.native === session else { return }
            self.native = nil
            self.dismiss(animated: true) {
                guard let url, let tab = AppPolicy.tab(for: url) else { return }
                self.open(tab, request: URLRequest(url: url))
            }
        }
        native = session
        present(host, animated: true)
    }

    func suspendWorkspace() {
        native?.locked = true
    }

    func resumeWorkspace() {
        guard let session = native, session.locked else { return }
        session.locked = false
        session.checking = true
        Task { await session.activate() }
    }

    private func open(_ tab: AppTab, request: URLRequest) {
        selectedIndex = tab.rawValue
        screens[tab]?.open(request)
    }
}
