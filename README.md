# Link Deck

[简体中文](README_CN.md)

A clean, modern start page for the links you open every day.

Link Deck turns scattered bookmarks into a focused personal launchpad. Group your favorite sites, search them instantly, and keep the whole experience local in your browser.

![Link Deck home screen](public/preview/link-deck-home-en.png)

## What It Is

Link Deck is designed for people who want a beautiful, low-friction home for frequently used links. It is not trying to be a heavy bookmark database or a social sharing platform. It is a calm page that opens fast, looks polished, and keeps your most important destinations one keyboard shortcut away.

Use it as:

- A browser home page or new-tab companion.
- A personal dashboard for work, research, learning, and daily tools.
- A lightweight alternative to messy bookmark folders.
- A local-first link collection that does not require an account.

## Product Highlights

- **Clean by default**: A quiet layout with generous spacing, simple cards, and clear grouping.
- **Modern visual style**: Refined surfaces, compact controls, crisp icon treatment, and three built-in styles: Paper, Slate, and Cobalt.
- **Fast daily access**: Search, open, add, and delete links with keyboard shortcuts.
- **Organized collections**: Keep links in categories such as tools, social, video, discovery, or your own custom groups.
- **Friendly link cards**: Each link can include a title, URL, notes, category, and icon.
- **Flexible icons**: Use automatic favicons, built-in brand icons, image URLs, or local icon files.
- **Personal display settings**: Switch theme color, language, display density, visual style, and link ordering.
- **Portable local data**: Export and import JSON backups whenever you want to move or protect your setup.
- **Offline-ready**: Install it as a PWA and keep using the app even without a network connection.

## Design Advantages

Link Deck emphasizes the experience of repeated daily use:

- **Minimal visual noise**: The interface avoids heavy decoration and keeps attention on the links.
- **Readable at a glance**: Category headings and card structure make the page easy to scan.
- **Consistent rhythm**: Cards align predictably across the grid, making large collections feel manageable.
- **Polished but restrained**: The design feels modern without turning the start page into a marketing landing page.
- **Comfortable density**: Compact, normal, and spacious modes let the interface match different screens and habits.

## Local-First Privacy

Link Deck does not require a backend service or user account. Your links, categories, settings, and uploaded icon files stay in the current browser by default. You decide when to export a backup.

Clearing browser site data, switching browsers, or using private browsing can remove local data. Export a backup after important changes.

## Keyboard Shortcuts

| Action | macOS | Windows / Linux |
| --- | --- | --- |
| Search | `Cmd + K` | `Ctrl + K` |
| Open selected link | `Cmd + Enter` | `Ctrl + Enter` |
| Edit selected link | `Cmd + Shift + E` | `Ctrl + Shift + E` |
| Create link | `Cmd + Shift + O` | `Ctrl + Shift + O` |
| Delete selected link | `Cmd + Shift + Backspace` | `Ctrl + Shift + Backspace` |
| Undo link deletion | `Cmd + Z` | `Ctrl + Z` |
| Show shortcuts | `Cmd + /` | `Ctrl + /` |

## Development

Link Deck is built with React, TypeScript, Vite+, Tailwind CSS, Radix UI, dnd-kit, i18next, IndexedDB, and Vite PWA.

```bash
pnpm install
pnpm dev
```

Run formatting, lint, and type checks.

```bash
pnpm check
```

Run tests from the project root. Install Chromium before the first end-to-end run.

```bash
pnpm test

pnpm exec playwright install chromium
pnpm test:e2e
```

Production build:

```bash
pnpm build
pnpm preview
```

## Private Sites build

The default `pnpm build` and GitHub Pages keep all data in the browser. A private Sites deployment syncs categories, links, manual order, and uploaded icons for the signed-in account. Preferences such as theme, language, density, and sort mode stay on each device.

To migrate, export a JSON backup from the original page and import it once in the private Site's settings. When the cloud has no data, the Site shows examples until you edit or import. Importing, resetting, and clearing replace the entire cloud deck.

- Uploads start 10 seconds after the last edit. Closing the page triggers a best-effort upload. Reopen the Site in the same browser to retry unconfirmed edits before clearing site data.
- Opening the page, returning to the tab, or reconnecting checks for updates. The last successful upload wins, so an offline device can overwrite edits from another device. Keep backups of important data. There is no cloud revision history.
- Snapshots exclude image bytes. Inline image URLs become files, while HTTP/HTTPS URLs remain unchanged. Unreferenced R2 objects are not immediately deleted.

Build the Worker and run isolated browser tests with Node.js 26.

```bash
pnpm build:sites
pnpm test:sites
```

Both builds replace `dist/`. Use the `build:sites` command as the build step in a separate Sites checkout. Publish `dist/server/index.js` with the migrations in `drizzle/`. Keep the Site ID in that checkout's `.openai/hosting.json`, bind D1 as `DB` and R2 as `BUCKET`, and omit `static`. The Worker trusts identity verified by Sites. Never expose it through a server that accepts identity headers supplied by visitors.
