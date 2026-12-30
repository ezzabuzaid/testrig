# TypeScript

The types of a built package, as a project that installed the package sees them. The package under test and the files of the consumer belong to the test.

## Language

**Consumer**:
A project in memory that uses built packages as a project that installed them does, and that a test type-checks.
_Avoid_: Host, type test (the test, not the project)

**Declarations**:
The `.d.ts` files of a built package, which its manifest names as its types.
_Avoid_: Typings, source

**Diagnostic**:
One error that TypeScript gives in a file of a consumer or in the declarations of a workspace package, as data: file, line, code and message. An error that TypeScript gives only when it writes declarations, such as TS2883, is one too.
_Avoid_: Compile error, tsc output

**Workspace package**:
A package that `node_modules` links to a folder of the repository. A change of the repository can fix its declarations.
_Avoid_: Local package

**Third-party package**:
A package of `node_modules` that is not a workspace package. The errors in its declarations are no diagnostics.
_Avoid_: External package

**Not installed**:
Said of a package of `node_modules` that a consumer does not have. Neither the consumer nor the declarations of another package find it there.
_Avoid_: Missing (a name that `node_modules` does not have is an error)
