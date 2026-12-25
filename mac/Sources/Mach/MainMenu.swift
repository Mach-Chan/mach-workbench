import AppKit

/// The menu bar. Commands without a target travel the responder chain: editing reaches the text field that has
/// the focus, reloading and zooming reach the window in front.
@MainActor
enum MainMenu {
    static func build() -> NSMenu {
        let bar = NSMenu()
        func menu(_ title: String, _ items: [NSMenuItem]) -> NSMenu {
            let m = NSMenu(title: title), top = NSMenuItem(title: title, action: nil, keyEquivalent: "")
            items.forEach(m.addItem)
            top.submenu = m
            bar.addItem(top)
            return m
        }
        func item(_ title: String, _ action: Selector?, _ key: String = "", _ mods: NSEvent.ModifierFlags = .command, tag: Int = 0) -> NSMenuItem {
            let i = NSMenuItem(title: title, action: action, keyEquivalent: key)
            i.keyEquivalentModifierMask = mods
            i.tag = tag
            return i
        }
        let line = NSMenuItem.separator

        let services = NSMenu(title: "服务"), servicesItem = item("服务", nil)
        servicesItem.submenu = services
        NSApp.servicesMenu = services
        _ = menu("Mach", [
            item("关于 Mach", #selector(NSApplication.orderFrontStandardAboutPanel(_:))), line(),
            item("有新问题时通知", #selector(AppDelegate.toggleNotifications(_:))),
            item("打开设置文件", #selector(AppDelegate.openSettings(_:))), line(),
            servicesItem, line(),
            item("隐藏 Mach", #selector(NSApplication.hide(_:)), "h"),
            item("隐藏其他", #selector(NSApplication.hideOtherApplications(_:)), "h", [.command, .option]),
            item("全部显示", #selector(NSApplication.unhideAllApplications(_:))), line(),
            item("退出 Mach", #selector(NSApplication.terminate(_:)), "q"),
        ])
        _ = menu("文件", [
            item("新建任务", #selector(AppDelegate.newTask(_:)), "n"), line(),
            item("关闭窗口", #selector(NSWindow.performClose(_:)), "w"),
        ])
        _ = menu("编辑", [
            item("撤销", Selector(("undo:")), "z"),
            item("重做", Selector(("redo:")), "z", [.command, .shift]), line(),
            item("剪切", #selector(NSText.cut(_:)), "x"),
            item("拷贝", #selector(NSText.copy(_:)), "c"),
            item("粘贴", #selector(NSText.paste(_:)), "v"),
            item("粘贴并匹配样式", #selector(NSTextView.pasteAsPlainText(_:)), "v", [.command, .option, .shift]),
            item("删除", #selector(NSText.delete(_:))),
            item("全选", #selector(NSText.selectAll(_:)), "a"), line(),
            item("搜索", #selector(AppDelegate.searchPage(_:)), "f"),
        ])
        // ⌘= is what the key says without Shift.
        let plus = item("放大", #selector(WebWindow.zoomIn(_:)), "="), hidden = item("放大", #selector(WebWindow.zoomIn(_:)), "+")
        plus.isHidden = true
        plus.allowsKeyEquivalentWhenHidden = true
        _ = menu("显示", [
            item("重新载入", #selector(WebWindow.reloadPage(_:)), "r"), line(),
            hidden, plus,
            item("缩小", #selector(WebWindow.zoomOut(_:)), "-"),
            item("实际大小", #selector(WebWindow.zoomReset(_:)), "0"), line(),
            item("动效", #selector(AppDelegate.toggleMotion(_:))), line(),
            item("返回", #selector(WebWindow.pageBack(_:)), "["),
            item("前进", #selector(WebWindow.pageForward(_:)), "]"), line(),
            item("进入全屏幕", #selector(NSWindow.toggleFullScreen(_:)), "f", [.command, .control]),
        ])
        NSApp.windowsMenu = menu("窗口", [
            item("最小化", #selector(NSWindow.performMiniaturize(_:)), "m"),
            item("缩放", #selector(NSWindow.performZoom(_:))), line(),
            item("工作台", #selector(AppDelegate.showMainWindow(_:)), "1"), line(),
            item("前置全部窗口", #selector(NSApplication.arrangeInFront(_:))),
        ])
        NSApp.helpMenu = menu("帮助", [item("设置引导", #selector(AppDelegate.showGuide(_:))), line(), item("打开服务日志", #selector(AppDelegate.openLog(_:)))])
        return bar
    }
}
