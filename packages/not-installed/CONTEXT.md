# Not installed

The absence of an installed package, in a child process of a test. The package owns the preload that hides a name. The test owns the child process and what runs in it.

## Language

**Preload**:
A module that Node.js runs in a process before the entry point, from the `--import` flag. The preload of this package is a file of the package. Its URL gives it its settings.
_Avoid_: Loader, shim

**Child**:
The Node.js process that a test starts with the preload. Only its resolution changes, not the resolution of the test process.
_Avoid_: Sandbox, worker

**Hidden package**:
An installed package that the preload makes look not installed, with each of its subpaths.
_Avoid_: Mocked package, removed package (its files stay)

**Specifier**:
The text of an import or a require, such as `pg/lib/client`.
_Avoid_: Path, module name

**Importer**:
The module that has the import or the require.
_Avoid_: Parent, caller

**Optional peer**:
A package that a project installs only when it uses the part that needs it: a peer dependency that `peerDependenciesMeta` marks as optional.
_Avoid_: Optional dependency (npm installs it by default)
