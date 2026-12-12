# Contributing

Use Node.js 24 and npm. Run these checks from the repository root.

```sh
npm ci
npm run build
npm test
npm run test:browser
npm pack --dry-run
```

Browser tests use an installed stable Google Chrome via Playwright. Tests import the built files. Rebuild after editing TypeScript. Keep each commit focused on one change. Reproduce timing bugs with a short sequence of calls, including the state requested during playback.

For visible changes, attach a recording and check reduced motion. Keep browser globals out of module initialization so server rendering stays safe.

## Releases

The maintainer updates the version and lockfile together. Publish a stable GitHub release with the matching tag, for example `v0.1.0`. [Publish](.github/workflows/publish.yml) checks the tag, builds, tests, packs and publishes the public npm tarball with provenance. Pushes and prereleases do not publish.

For the first publication, configure a short-lived npm token with permission to publish under `@xlsft` as the Actions secret `NPM_TOKEN`. Afterward, configure [npm trusted publishing](https://docs.npmjs.com/trusted-publishers/) for `xlsft/animator` and workflow `publish.yml` with no environment. Remove the secret and revoke the bootstrap token.
