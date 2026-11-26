# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.1.0] - Unreleased

### Added

- Backendless OpenAI-compatible translation of selected text via context menu,
  keyboard shortcut, and popup input.
- HTTPS-by-default endpoint validation with HTTP and private-network opt-ins.
- Optional host permissions scoped to the configured API origin.
- API key isolation in the background service worker with masked editing.
- Translation styles (General, Natural, Formal, Technical, Custom).
- Custom headers with strict validation.
- Connection test that does not expose credentials.
- Unit, integration, and component test suites plus Playwright E2E scaffolding.
- GitHub Actions CI, dependency audit, CodeQL, and E2E workflows.
- Translation benchmark fixtures.
- MIT license added (selected by the project owner).
