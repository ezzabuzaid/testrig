# Containers

The Docker containers of a test, and the engine that runs them. The package owns the start, the wait until ready, the address and the removal. The image, its data and the client of the server belong to the test.

The words owner, reaper, keeper and undo step come from [`@zukhruf/docker-reaper`](https://www.npmjs.com/package/@zukhruf/docker-reaper), and lease from [`@zukhruf/docker-lease`](https://www.npmjs.com/package/@zukhruf/docker-lease). They have the same meaning here.

## Language

### The engine

**Engine**:
The Docker daemon that the environment selects, as the Docker CLI selects it. It is on this machine, or on another one over SSH.
_Avoid_: Daemon, server (a container that a test connects to)

**Engine's host**:
The machine that runs the engine. A bind mount names a path on it, and a published port is on an address of it.
_Avoid_: Docker host, remote

**Testbed**:
The engine as one test process uses it: a `DockerTestbed`. It makes containers, volumes and directories, and marks them with the owner of the process.
_Avoid_: Fixtures (what the testbed gives), environment (the variables that select the engine)

### What a test gets

**Acquisition**:
A call of a testbed that creates something on the engine and gives its handle.
_Avoid_: Setup

**Handle**:
What an acquisition gives. Its disposal removes what the acquisition created. A shared server is the one handle with no disposal.
_Avoid_: Instance, connection

**Body**:
The body of a container create in the Engine API, with the field names of that API.
_Avoid_: Options (the second argument of an acquisition), config

**Service container**:
A container whose published port a test reaches at `host` and `port`. It is a dedicated server or a shared server.
_Avoid_: Server container

**Dedicated server**:
A service container that one handle owns. `serve()` gives it, and its disposal removes it.
_Avoid_: Private server, own server

**Shared server**:
A service container that the processes with the same request use at the same time. `reuse()` gives it. A process uses it until the process exits, and it ends with its last user.
_Avoid_: Global container, singleton

**Request**:
What selects a shared server: the body with the published port. Two bodies that differ only in the order of their keys or of their `Env` entries are one request.
_Avoid_: Fingerprint, configuration

### Ready

**Wait strategy**:
A function that resolves when the server in a container is ready, such as the one that `forLogMessage` gives.
_Avoid_: Healthy (Docker's word for the status of a HEALTHCHECK), readiness check

**Startup time limit**:
The milliseconds that an acquisition gives its wait strategy: `timeout` of `wait`.
_Avoid_: Test timeout (the limit of the whole test, which `t.signal` has)

**Start attempt**:
One container that an acquisition starts. Another attempt follows only when the container exits before it is ready.
_Avoid_: Retry, restart (a restart runs the same container again)

### The end

**Owner**:
What the objects of a test process on an engine belong to: a `DockerOwner`. A process has one for each engine. It ends when the process ends, or when the process loses its connection to the engine.
_Avoid_: Session, run

**Reaper**:
A container on the engine that removes what an owner left, after the owner ended.
_Avoid_: Cleaner, garbage collector

**Keeper**:
A small container beside a shared server. It ends the server when no process uses it.
_Avoid_: Reaper (it belongs to one owner; a keeper belongs to none)

**Lease**:
A container that lives as long as the connection of the process that holds it. It shows the engine that the process lives.
_Avoid_: Lock, heartbeat

**Undo step**:
What the reaper does for a change that has no label, such as a directory, or a database in a shared server. The process records the step on the engine before it makes the change.
_Avoid_: Cleanup hook, record

**Orphan**:
To remove the undo step of a database and keep the database. The shared server then owns it.
_Avoid_: Leak, detach

### Packages of database servers

**Collector**:
What a database package gives for its server: the command that runs SQL in the container, and the SQL that drops a database.
_Avoid_: Driver (the client library of the test), adapter

**Kind**:
The database server that a container runs, as the text of the label `dev.testrig.kind`. Each database package owns the text of its kind.
_Avoid_: Type, flavor

**Engine share**:
An eighth of the memory of the engine. A shared server takes at most this much for each resource that it sizes from the engine.
_Avoid_: Reservation (the share is a limit), quota
