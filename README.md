# IamSRC12.github.io

Personal portfolio homepage for **[@IamSRC12](https://github.com/IamSRC12)** — practical, local-first apps and everyday tools for Windows, Android TV, and Fire TV.

- **Live Site:** [https://iamsrc12.github.io/](https://iamsrc12.github.io/)
- **Hosting:** Static single-page HTML (`index.html`) deployed automatically from `main` via **GitHub Pages**
- **Machine-Readable Catalog:** [`data/projects.json`](data/projects.json)

## Featured Projects

- **[RailPipe](https://github.com/IamSRC12/railpipe)** — Zero-cloud multi-path local file transfer (Direct Wi-Fi/LAN + USB ADB) for Windows & Android (`v0.2.0`)
- **[OmniVault TV](https://github.com/IamSRC12/omnivault-tv)** — Offline-first 10-foot file manager, media player, encrypted vault & LAN transfer suite for Fire TV / Android TV (`v7.6`)
- **[AetherPlay](https://github.com/IamSRC12/AetherPlay)** — Lightweight native Windows 11 VLC alternative built with Tauri v2, Rust, Svelte 5 & libmpv (`v1.1.0`)
- **[Clipboard for Windows](https://github.com/IamSRC12/clipboard-for-windows)** — Native Windows 11/10 clipboard manager with Acrylic UI, Rust + Tauri v2, SQLite WAL + FTS5 & `Win+V` override (`v0.5.2`)
- **[OmniBox](https://github.com/IamSRC12/omnibox)** — 100% offline cross-platform desktop toolkit & media downloader (`v1.4.0`)
- **[FireTV-PDF-Viewer](https://github.com/IamSRC12/FireTV-PDF-Viewer)** — Native Kotlin PDF viewer tuned for Fire TV Stick hardware (`v1.2.0`)

Additional tools listed on the page: [GrabTube](https://github.com/IamSRC12/GrabTube), [FireTV-CleanHome](https://github.com/IamSRC12/FireTV-CleanHome), [Quick-Convert-Pro](https://github.com/IamSRC12/Quick-Convert-Pro), [Background-File-Organizer (Sortify)](https://github.com/IamSRC12/Background-File-Organizer), and [Gemini-Multi-Queue](https://github.com/IamSRC12/Gemini-Multi-Queue).

## Weekly Saturday Auto-Sync

[`.github/workflows/sync-portfolio.yml`](.github/workflows/sync-portfolio.yml) runs every **Saturday at 12:00 UTC (5:30 PM IST)** and on manual `workflow_dispatch`. It executes [`scripts/sync_portfolio.mjs`](scripts/sync_portfolio.mjs) (zero dependencies, Node.js native `fetch`) to query **public, non-archived, non-fork** repositories under `@IamSRC12` only, then updates `data/projects.json` and the `AUTO-SYNC` block in `index.html`. Commits are skipped automatically when no real changes exist.

```bash
# Test locally without modifying files
node scripts/sync_portfolio.mjs --dry-run
```

## License

MIT — see [LICENSE](LICENSE).
