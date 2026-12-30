# The package is @testrig/chaos, in the testrig repo

Status: accepted by Ezz on 2026-12-30 (backlog #9618).

Decision-makers: Ezz, who chose the scope and the repo.

The test packages leave zukhruf for a repo of their own, whose first package is [`@testrig/parameterized`](../../../parameterized/docs/adr/0005-the-package-is-testrig-parameterized-in-a-repo-of-its-own.md).

## Decision

- The npm name is `@testrig/chaos`. The name `chaos` of ADR 0002 stays.
- The code, the tests and the ADRs are those of `packages/chaos` of zukhruf at a25c50eca0734498396dced910b830804c5ab09d. The behavior is the same.
- `@zukhruf/chaos` gets no more releases and no alias. Its last version stays on npm. The migration `move-chaos-to-testrig` of `@zukhruf/nx` changes the imports and the manifests of a repo.

## Consequences

- The package takes `@zukhruf/async` and `@zukhruf/net` from npm. A repo can have a second copy of them, such as zukhruf itself, whose workspace has its own. That is safe here: from outside, a proxy takes only the types `Handler` and `Clock`, which are structural.
- A change of `@zukhruf/net` that breaks a proxy shows here at the next bump, not in the commit of zukhruf.
