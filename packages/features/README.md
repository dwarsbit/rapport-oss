# @scholarkit/features

Feature flags: the features that aren't for everyone yet. An admin sets each one to Hidden, Testers or Everyone on Features in the admin portal. How to add one, use it and take it out: [docs/feature-flags.md](https://github.com/dwarsbit/scholarkit/blob/main/docs/feature-flags.md).

- `src/registry.ts`: the list of features, and who sees one that needs another. The API reads it from `@scholarkit/features/node`, its build.
- `src/phones.ts`: the features that phone apps have, since app stores allow nothing hidden.
- `src/client.ts`: `startFeatures`, which each app awaits before it loads its screens, and `isShown`.
- `src/vite.ts`: `inBuild`, for the constants that keep a feature out of phone builds.
