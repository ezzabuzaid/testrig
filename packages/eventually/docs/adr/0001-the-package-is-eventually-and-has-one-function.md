# The package is eventually, and it has one function

Status: accepted by Ezz on 2026-12-30 (backlog #9618).

Decision-makers: Ezz, who chose the split of `@zukhruf/testing` into one package for each part, and asked for a name learned from Go and Rust.

`waitFor` was in `@zukhruf/testing/async`. Ezz: "async is dead for me because it implies shared functionality". A package name must say what is in it ([Package names](https://go.dev/blog/package-names), the Go blog).

| Source                                       | Word                              |
| -------------------------------------------- | --------------------------------- |
| testify and Gomega (Go)                      | `Eventually`                      |
| gotest.tools (Go)                            | package `poll`, function `WaitOn` |
| awaitility (Rust, after the library of Java) | a name of its own                 |
| Vitest, Testing Library                      | `waitFor`                         |

## Decision

- The npm name is `@testrig/eventually`: the promise that the test makes, not how it is kept.
- The function stays `waitFor`, the word of the JavaScript test tools.
- It is the only function. `retryUntilReady` does not move: it wrapped `p-retry` with a limit of its own, for code with no test. Three test files outside zukhruf used it, and `waitFor` does their work.
- The code and the test are those of `packages/testing/src/async` of zukhruf at bbd079407a026a844072128b6b64a71daac2a133.

## Considered Options

- **`wait`**: says what happens, and not for what.
- **`poll`**: names the mechanism, and `@zukhruf/async` has a function `poll`, which this package uses.
- **The function `eventually`**: the import would say the name twice, and 261 imports change for no gain.
