# Verify the Node.js 24 LTS update

**Open · 18 December 2026**

Review the [Node.js 24.24.0 security release](https://nodejs.org/en/blog/release/v24.24.0) and check for newer 24.x patches before rollout.

- Test the selected 24.x release with the existing lockfile.
- Run type checks, the production build, integration tests and browser tests.
- Record the tested revision, Node.js version and results before closing.

## 21 December 2026 · Local verification passed

The [upgrade log](../../node24-upgrade-log.md#verification-results) records the 24.24.0 project pin, Mac and Linux comparison, rollback and remaining checks. Keep this finding open until the hosted workflow confirms the pin and deployed environments are accounted for.

## 21 December 2026 · Hosted verification passed

[PR #16 verification](../../node24-upgrade-log.md#hosted-verification) confirmed the runtime pin. The deployed runtime inventory remains outstanding.
