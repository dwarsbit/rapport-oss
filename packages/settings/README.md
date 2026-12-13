# @scholarkit/settings

The settings dialog of every app: Polemic, Cursive and Binder. The sections are listed on the left, with a search that finds a setting in any of them, and the section's cards are on the right. Every setting is one row: a label on the left, the control on the right. A row's explanation (`description`) waits behind an info button after the label; a `note` stays in view under it, for a state, a warning or where the reader's text goes.

- `src/Settings.tsx`: the dialog's body (`Settings`), and `SettingsCard` and `SettingsRow` for a section that draws its own cards.
- `src/sections.ts`: the section, card and row definitions, the shared order and the search.
- `src/controls.tsx`: the controls a row needs that the apps don't share otherwise: `Switch`, `Segmented` and `ThemeTiles`. Selects and text fields stay each app's own.
- `src/settings.css`: the styles. Import it in the app's CSS. It is plain CSS on the page's own tokens (`--popover`, `--card`, `--muted`, `--border`, `--input`, `--tint`, `--tint-soft`, `--tint-foreground`), so each app shows the dialog in its own tint and in dark mode.

## Using it

An app describes its sections and the package draws them:

```tsx
<Dialog>
  <Settings
    sections={sections}
    section={section}
    onSectionChange={setSection}
    app={{ name: "Polemic", icon: <PolemicMark /> }}
    footer="Polemic 0.29.0"
    onClose={close}
  />
</Dialog>
```

- The shared sections come first in every app, in one order: `general`, `appearance`, `assistant`, `sources`, `account`, `updates` (`SHARED_SECTIONS`). An app leaves out the ones it doesn't have.
- A section with `own: true` is the app's own. They follow under the app's name, in the order the app gives them.
- `hidden` leaves a section, card or row out of this build, such as a desktop setting in the browser.
- A card with `content` draws that instead of its rows; its rows then only feed the search. A `bare` card's content draws its own cards.
- The app's own dialog holds the body and gives it its size, the backdrop, Escape and the focus trap, so the app's selects and menus open over it as they do elsewhere.
- Under about 640px wide the list of sections is the first screen, and a section opens over it with a back arrow. `startOnSection` opens on the section instead, for a menu item that opens settings on one section.

The apps translate with the active language. Each app's `pnpm i18n` and catalog test read `node_modules/@scholarkit/settings/src` for the messages.

The package is MIT, as Polemic is, so Cursive and Binder (GPL-3.0) can use it too.
