# TurboBrowser download site

Buildless distribution website for the TurboBrowser desktop app. Serve `dist/` using any static HTTP server. The desktop browser embeds Chromium through Electron; the website itself is its download and information page.

The verified source repository is [TurboTwitch0/turbo-browser-native](https://github.com/TurboTwitch0/turbo-browser-native). Download links are pinned to the [v0.4.0 Windows installer](https://github.com/TurboTwitch0/turbo-browser-native/releases/download/v0.4.0/TurboBrowser.exe), named exactly `TurboBrowser.exe`. Release notes and checksums link to [the same v0.4.0 release](https://github.com/TurboTwitch0/turbo-browser-native/releases/tag/v0.4.0). Version badges show v0.4.0; the filename intentionally contains no version suffix.

Visitors download `TurboBrowser.exe` and run the installer once. After setup, they launch the installed app from its desktop or Start menu shortcut, rather than rerunning the downloaded installer. First launch opens DuckDuckGo inside TurboBrowser; later launches can restore tab addresses and load background tabs when selected. Downloading does not automatically execute the installer. The release remains unsigned and has no automatic updater.

Device-private tabs use a temporary session and do not save browsing history; they do not hide traffic from websites, internet providers, or the network. Optional Tor private tabs route destination requests through Tor only after connecting and block page requests when the connection fails. The local network can still see Tor in use. Tor may be slower, and this app does not provide the full Tor Browser’s anonymity guarantees. Publish these Tor descriptions only with the verified Tor-enabled release.

The website includes responsive navigation with outside-click and focus dismissal, keyboard-accessible installation tabs, command and download-link copying with manual fallbacks, and native FAQ disclosures. Non-Windows visitors see a device note directing them to save the Windows download link. Installation instructions say to run the installer once, then launch from a shortcut. The release summary shows the verified approximate 137 MB download size. Fonts use Google Fonts with system-font fallbacks. There are no analytics or application network requests.

Check JavaScript syntax with `node --check dist/app.js`. Run all meaningful checks with `node --test tests/*.test.mjs`. No dependency installation or build step is required.

The v0.4.0 release download, filename and SHA-256 were verified on December 1, 2026 (America/Chicago): 137,343,418 bytes; SHA-256 70071d8cec47635ec833a7abc5ebe6d0064034010d23d9bf107a67c5a5109acf. Download, source-build, and checksum links are pinned to that release.

## Shortcut finder

The website includes a searchable Windows keyboard reference for the installed v0.4.0 app. Its 24 entries reflect the existing desktop bindings plus focused-tab reordering and Alt+Home. Search works with action names, aliases, and exact key combinations; category filters intersect with search. Six matches are shown initially, with a control to expand the full list. Printing through the page or the browser’s Print command temporarily expands all matching results into a plain cheat sheet, then restores the previous list size after the print dialog closes. Expanding a list from the page moves keyboard focus to the first added shortcut. The website does not capture or execute the documented desktop shortcuts.

The finder uses the local modules `dist/shortcuts.mjs` and `dist/shortcut-guide.mjs`. Run `node --test tests/shortcuts.test.mjs` for its search and filtering checks, and `node --check` on both modules plus `dist/app.js`. No dependency installation or build is required.

## Usability pass

The source-build command checks out the displayed `v0.4.0` release and names its Node.js 24 LTS prerequisite. Optional Windows development Tor preparation is described separately from the regular build. Late clipboard responses are ignored after switching installation tabs, so an old copy request cannot reveal a hidden fallback field or move focus. The download panel stays useful without JavaScript, with a direct source-guide link.

Styles use one responsive cascade, with 16px body copy, 14px controls/status labels, larger touch targets, and navigation that switches to a menu at 800px. Decorative arrows and section numbering have been removed while preserving the green brand and clearly labelled browser illustration. This website update was checked with syntax, structural checks, and Node controller tests. Manual website browser QA was not performed.

The download panel includes an optional native disclosure showing a folder-relative PowerShell `Get-FileHash` command and the publisher’s SHA-256 for the pinned installer. Keep the hash, installer link, and checksum-file link on the same release when updating them.

Version 0.4.0 adds pinned and reorderable tabs, an audio indicator and mute button, and local-only address suggestions. Suggestions match open tabs, bookmarks, and regular browsing history without network requests while typing. Private modes omit regular history and tabs from other modes. Session restoration reopens the selected regular tab and defers background tabs until selected.
