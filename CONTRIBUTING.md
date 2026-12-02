# Contributing

Thanks for contributing to this project. Your time and input are appreciated. To get the most out of the project, please consider the following.

## Code of Conduct

Please note we have a [Code of Conduct](CODE_OF_CONDUCT.md), please follow it in all your interactions with the project.

## Development

### Set up dev environment

1. Use node.js version specified in `.nvmrc`
2. Set up your access to the private npm registry of Yospace
3. Run `npm ci`
4. Use `npm run start` to run a webpack dev server

### Testing

Unit tests use [Vitest](https://vitest.dev/) with a jsdom environment. Test files are in `test/` and are not part of the build.

- `npm test` runs all tests once
- `npm run test:watch` runs tests in watch mode
- `npm run typecheck` type-checks the sources and the tests

### Principles

- The Bitmovin Player shall not be packaged into the JS file created by the build of this integration. To achieve this, types can be imported and used, but no code must be imported/used (including string enums!)

## Pull Request Process

Pull requests are welcome and pair well with bug reports and feature requests. Here are some tips to follow before submitting your first PR:

- Fork the repository to your own account if you haven't already.
- Use [EditorConfig](https://editorconfig.org) or at least stay consistent to the file formats defined in the `.editorconfig` file.
- Develop in a fix or feature branch (`fix/describe-your-fix`, `feature/describe-your-feature`), not in `main` or `develop`. Branch off the `main` branch.
- The pre-commit hook will cover some tasks, but be sure to run `npm run format` before staging your commits.
- Make your changes in your fork.
- Validate your changes as described in [Validation](#validation).
- If your changes affect library users or end users, add an entry to the [CHANGELOG.md](CHANGELOG.md) file in the `[Unreleased]` section to describe them. Can be done manually or using `npx kacl`. Changes that only affect development (tests, CI, tooling) get no entry.
- Submit a pull request against the `main` branch of the main repository.

The versioning scheme we use is [SemVer](http://semver.org/).

All additions, modifications and fixes that are submitted will be reviewed. The project owners reserve the right to reject any pull request that does not meet our standards. We may not be able to respond to all pull requests immediately and provide no timeframes to do so.

## Validation

Especially when updating the Yospace SDK, this project should be validated following the [Yospace Validation Procedure](https://developer.yospace.com/sdk-documentation/javascript/userguide/yosdk/latest/en/validate-your-app.html). This can be done using the sample page with the following steps:

1. Run `npm start`
2. Open `localhost:8080?validation=true` in a browser
3. Select a source from the list to start playback and the validation logs. Alternatively, you can add the URL parameter `autoLoadSource=1` (to load the first source in the list).
4. Save console logs and upload them to the [Yospace validation tool](https://sdkvalidation.yospace.com/)

## Releases

Releasing a new version is fully automated. It can be triggered using the [Release a new version](https://github.com/bitmovin/bitmovin-player-web-integrations-yospace/actions/workflows/release.yml) Github Action on the `main` branch. The workflow will:

- bump the version automatically based on the current version in `package.json` and changes in the `[Unreleased]` section of the `CHANGELOG.md`
- build the project
- tag the new release in git
- create a new release on GitHub
- publish the update to [npm](https://www.npmjs.com/package/@bitmovin/player-integration-yospace)
