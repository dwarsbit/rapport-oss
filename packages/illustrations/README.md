# @scholarkit/illustrations

The Scholarkit drawings, in the style we call **Line and tint**: one everyday object in ink, filled with paper so it covers what is behind it, with one shape of the Kit icon behind it as its only color. They show in the apps' empty views, on the website, in the docs and on top of emails.

- `src/drawings.ts`: the drawings as data, each 240 × 180.
- `src/Illustration.tsx`: `<Illustration name="folder" />`, for React. It draws in the page's own tokens: the line in `--foreground`, the paper in `--background` and the shape in `--primary`, so each app shows it in its own color and in dark mode. Pass `tint`, `line` or `paper` to choose other colors. Drawings are decorative and hidden from screen readers.
- `src/svg.ts` (`@scholarkit/illustrations/svg`): a drawing as an SVG file with fixed colors, for pictures that can't follow a theme. `scripts/email-illustrations.mjs` at the root uses it to write the emails' PNG files.

- `src/KitLoader.tsx`: `<KitLoader />`, the loader on the apps' loading screens: the four shapes of the Kit icon going round its grid, each place changing into the next shape. It is for a whole app or project on its way, at 24 px or more; small waits next to text keep the one-color ring. Its styles are `src/kit-loader.css` (`@scholarkit/illustrations/kit-loader.css`), which the editor's `tokens.css` and Polemic's `index.css` import. On dark it uses the apps' lighter colors, and it stands still when less motion is asked for.

The editor's `EmptyState` takes a drawing with `illustration="…"`. The website wraps it in `components/site/drawing.tsx`.

| Drawing      | Where it goes                                   |
| ------------ | ----------------------------------------------- |
| `lamp`       | Welcome, getting started, Binder's reading list |
| `pages`      | No projects, notes or courses yet               |
| `mug`        | Waiting, nothing new today                      |
| `envelope`   | Emails, invites                                 |
| `folder`     | No binders yet, storage, your files             |
| `badges`     | Teams                                           |
| `magnifier`  | No results, Binder's suggestions                |
| `plane`      | Shared, sent, published                         |
| `plant`      | All done: an empty inbox, nothing to check      |
| `calendar`   | No deadlines (Waypoint)                         |
| `timeline`   | Nothing on the timeline (Binder)                |
| `cards`      | No cards or topics (Primer, Binder, Waypoint)   |
| `microphone` | No recordings (Rapport)                         |
| `easel`      | Posters and sites (Cursive)                     |
| `padlock`    | Passwords, two-step, your account               |
| `plug`       | Links between things, something went wrong      |
| `hourglass`  | A limit reached, wait a moment                  |
| `signpost`   | Page not found, go elsewhere                    |
| `window`     | Open source, website scenes                     |
| `cloud`      | Sync between the desktop and the browser        |
| `laptop`     | The desktop apps, where you download them       |
| `phone`      | The phone apps, where you download them         |

## Drawing a new one

1. **One object**, everyday and concrete. No people, and no academic clichés: no caps, owls, diplomas, book stacks, chalkboards or apples.
2. **Line**: 3 px at 240 × 180, round ends and corners. Details such as lines of text are 2.25 px.
3. **Paper**: the object is filled (`solid`) so it covers the shape behind it. Small flat details may be grey: a picture on a page, sand, calendar days.
4. **One Kit shape** (`tint`): a square, circle, quarter circle or arch with the icon's 10% corners. Flat, behind the object, shifted up and to one side so that about a third of it shows. Never a second shape, an outline or color inside the object.
5. **Up to three marks**: steam, light, a dotted path. No gradients, shadows or textures.
6. **A floor line** under things that stand; none under things that float.

Inside an app a drawing takes only that app's color. The website and emails may use any of the icon's colors, one per drawing. In dark mode the line turns light (mist-100), the paper dark and the shape takes the light step of its color.

The test checks that every drawing has exactly one Kit shape. After changing a drawing an email uses, run `node scripts/email-illustrations.mjs`.

The package is MIT, as Polemic is, so the GPL-3.0 apps can use it too.
