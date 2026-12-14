# @scholarkit/menu

The right-click menu of every app: Polemic, Cursive, Binder, Waypoint, Primer, Rapport and the web home. The same menu shows in the browser and in the desktop apps.

- `src/menu.tsx`: the menu itself (`ContextMenu`), with submenus one level deep, checks, key hints and red destructive items.
- `src/host.tsx`: `ContextMenuHost`, mounted once per app, and `openContextMenu`, which any code calls from a `contextmenu` event.
- `src/edit.ts`: Cut, Copy, Paste and Select all for fields and editable areas (`editEntries`).
- `src/menu.css`: the styles. Import it in the app's CSS. It is plain CSS on the page's own tokens (`--popover`, `--accent`, `--border`, `--destructive`, `--muted-foreground`).

## Using it

Mount the host once, near the root:

```tsx
<ContextMenuHost />
```

Give a row its menu:

```tsx
<li
  onContextMenu={(event) =>
    openContextMenu(event, [
      { label: t("Rename…"), onSelect: rename },
      { label: t("Status"), items: statuses },
      "separator",
      { label: t("Delete…"), destructive: true, onSelect: remove },
    ])
  }
/>
```

- **Opening.** A right-click or Control-click; Shift+F10 or the menu key on a focused row, which opens the menu beside the row; a long-press on a touch screen (the host times it, as iOS sends no event for one). A ⋯ button opens the same items with `showMenu({ x, y, entries })`.
- **Text.** Every field and editable area gets Cut, Copy, Paste and Select all from the host. An editor with actions of its own calls `openContextMenu(event, [...editEntries(event.target), "separator", ...own], { text: true })`.
- **The browser's menu.** Shift+right-click always shows it, for spelling suggestions and the browser's own items.
- **Keys in the menu.** Arrow keys move, Right and Left open and close a submenu, Enter picks, Escape closes, a letter jumps to the next item that starts with it. Focus goes back where it was when the menu closes.
- **Words.** Sentence case; an ellipsis when the item opens a dialog; Delete last, `destructive`. About nine items at most. The package's own text (Cut, Copy, Paste, Select all) goes into each app's catalogs: list `node_modules/@scholarkit/menu/src` in the app's `i18n` script and catalog test.
