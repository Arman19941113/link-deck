# Link Deck

[简体中文](README_CN.md)

Link Deck is a browser start page for organizing, finding, and opening your everyday links.

![Link Deck home screen](public/preview/link-deck-home-en.png)

## Features

- Drag links to reorder them within a category or move them between categories.
- Search titles, notes, and URLs, with pinyin support for Chinese text.
- Use site favicons, built-in icons, image URLs, or uploaded files.
- Choose a language, color theme, card size, and visual style.
- Export and restore JSON backups that include uploaded icons.

## Data and privacy

The default build and the GitHub Pages version store your links, categories, and uploaded icons in your browser. You can install Link Deck as a PWA and use it offline without an account. Your browser may contact other sites to load favicons and external images.

Export a backup from **Settings → Data** before clearing site data or switching browsers.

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

Use Node.js 26 and pnpm 12. Run these commands from the project root.

```bash
pnpm install
pnpm dev
```

| Task | Command |
| --- | --- |
| Check formatting, lint, and types | `pnpm check` |
| Run tests | `pnpm test` |
| Run local browser tests | `pnpm test:e2e` |
| Build and preview locally | `pnpm build && pnpm preview` |
| Refresh both README screenshots | `pnpm exec vp run capture:readme` |

README screenshots use the installed Google Chrome by default. To use a different browser channel, set `PLAYWRIGHT_CHANNEL`. Before running browser tests for the first time, run `pnpm exec playwright install chromium`.

## Private Sites build

The private Sites build requires an internet connection and a ChatGPT account. Links, categories, and uploaded icons are shared across your devices. Display preferences stay on each device.

- Wait for **Saving…** to disappear before leaving. If you disconnect or close the tab, interrupted saves won’t retry automatically.
- Import a local backup under **Settings → Data**. Importing, resetting, or clearing replaces the entire account’s deck. Imports allow 1,900,000 bytes for the list and icon metadata, excluding image files.
- Deleting a link leaves its uploaded icon in cloud storage so you can undo the deletion.

Build and test the Worker in the separate Sites checkout. Both builds overwrite `dist/`.

```bash
pnpm build:sites
pnpm test:sites
```

Deploy `dist/server/index.js` with the migrations in `drizzle/`. Keep the project ID in `.openai/hosting.json`, bind D1 as `DB` and R2 as `BUCKET`, and omit `static`. The Worker requires Sites to verify the user’s identity.
