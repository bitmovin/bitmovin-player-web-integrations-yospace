# Agent instructions

## Documentation

- `README.md` is for library users: installation, usage, configuration, limitations.
- Development information goes into `CONTRIBUTING.md`: dev environment, testing, tooling, branching, validation, releases. `README.md` only points to it.

## Changelog

- Add an entry to the `[Unreleased]` section of `CHANGELOG.md` only for changes that affect library users or end users. Examples: public API, behaviour, bug fixes, dependencies of the published package, bundle contents.
- Do not add entries for changes that only affect development of this project. Examples: tests, CI workflows, linting, dev tooling, dev dependencies that do not change the build output.
- The release workflow derives the next version from the `[Unreleased]` section: `Added`, `Changed` or `Removed` entries cause a minor bump, `Fixed`, `Security` or `Deprecated` entries a patch bump. Without entries, no release is possible.
