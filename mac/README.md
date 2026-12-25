# Mach for Mac

A small Mac app around the page of the workbench: its own window and Dock icon, the number of open questions, one notification for a new one, motion, and a guide that sets everything up on the first start. Swift, AppKit and WKWebView, no dependencies, macOS 14 or later. The page itself comes from the service on this computer and is the same as in the browser.

## Build

```bash
mac/build.sh                    # → mac/Mach.app
swift test --package-path mac   # the parts without a window
```

Run both in the folder of the workbench. `mac/build.sh` lists what can be set. Building takes Apple's command line tools (`xcode-select --install`); running the tests takes Xcode. Address and folder go into the app as the values for the first start. After that `~/Library/Application Support/Mach/settings.json` counts:

```json
{ "address": "http://127.0.0.1:18924", "program": "/path/to/the/workbench" }
```

## Parts

- `Sources/MachCore`: what works without a window, and has tests. Which addresses are inside, when a notification is due, the number, starting the service, when to load a newer page.
- `Sources/Mach`: the app. `AppDelegate` coordinates, `WebWindow` holds the page, `Outside` is everything that touches the system (Dock, notifications, dialogs, trackpad).
- `Motion/motion.js`: all motion of the page. It runs in a script world of its own, watches what the page has drawn and animates only that. Without this file the app works the same and nothing moves.
- `Guide*.swift` and `Guide/office.png`: the setup guide, 帮助 → 设置引导. It opens by itself only when the workbench is not connected yet, and downloads, writes and starts nothing before a click. `Guide/ART.md` says where the picture comes from.
- `Driver.swift`, `GuideDriver.swift`: the off-screen test mode, only in builds with `DRIVER=1`. It takes commands on standard input and never orders a window in.

## Rules it keeps

- The window loads the workbench and nothing else. Other addresses open in the default browser. The page gets no additional powers. The app's own scripts run apart from it and can ask for three things only: a light tap of the trackpad, moving the window by the empty part of the page's header, and what a double click there does.
- It starts the service only through `bin/ctl.sh start`, only when nothing answers, and never stops it.
- Unsent text is kept in `drafts.json` next to the settings for a day, readable by the user only. Nothing secret is stored.
- Releasing a new version of the workbench: `bin/ctl.sh restart`. The app waits a few seconds before it steps in, and loads the newer page once no field holds unsent text.
- Motion answers events, lasts 150 to 450 ms and never holds an input up. It is off with the system setting for reduced motion or with the menu item 显示 → 动效.
