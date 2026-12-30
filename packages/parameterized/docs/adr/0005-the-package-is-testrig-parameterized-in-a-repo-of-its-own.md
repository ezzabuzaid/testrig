# The package is @testrig/parameterized, in a repo of its own

Status: accepted by Ezz on 2026-12-30 (backlog #9618).

Decision-makers: Ezz, who chose the scope, the name and the repo.

zukhruf holds packages that a program runs with, such as locks, queues and SQL. This package serves only tests. Ezz wants the test packages under a name of their own, and created the npm organization `testrig` for them.

## Decision

- The npm name is `@testrig/parameterized`, the folder is `packages/parameterized`, and the Nx project is `parameterized`. The scope says that the package is for tests, so the name does not say it again.
- The code, the tests and the ADRs are those of `packages/parameterized-test` of zukhruf at b72dea6a760414c68c5e8cb6082abd517ed3b61a. The behavior is the same.
- `@zukhruf/parameterized-test` gets no more releases and no alias. Its last version stays on npm. The migration `move-parameterized-test-to-testrig` of `@zukhruf/nx` changes the imports and the manifests of a repo.

## Considered Options

- **`@testrig/parameterized-test`**: says "test" twice.
- **Both scopes from the zukhruf repo**: a change of a test package and of its users in zukhruf stays one commit. Refused: Ezz wants a repo of its own.

## Consequences

- A change that zukhruf needs is released from testrig first. zukhruf then takes the new version.
- The package still imports nothing of zukhruf when it runs. Its tests use `TemporaryFiles` of `@zukhruf/fs`, which was a cycle in the zukhruf repo and is none here.
