# Msw

The HTTP requests of a test, answered by the handlers of the test. The package owns which handlers get a request, the record of the requests, and the connections that the process may make. The handlers and their matching belong to msw.

## Language

**Interception**:
A set of handlers of a test on the one msw network of the process, from the call of `intercept()` to its disposal. It answers and records the requests of the test that opened it, and of a child process that loads its preload.
_Avoid_: Mock server (no server listens for the requests of the test)

**Handler**:
A function of msw that matches a request and answers it, such as `http.get(url, …)`.
_Avoid_: Mock, stub, route

**Pass through**:
To send a request to its real address. A handler does it with `passthrough()` of msw.
_Avoid_: Bypass

**Refused connection**:
A connection that the process tried to make to an address that is not a loopback address and not in the container list. It fails before a byte leaves.
_Avoid_: Unanswered request (a request that no handler answers, which fails before a connection)

**Loopback address**:
An address of this machine that no other machine can reach: `127.0.0.0/8` and `::1`.
_Avoid_: Local address (it can also mean an address of the local network)

**Container list**:
The addresses on another machine that `@testrig/containers` gives to the process: each published port of a container that the process uses, and the SSH address of the Docker engine. A connection to one of them is not refused.
_Avoid_: Allowlist (a test cannot add to it)

**Preload**:
A module that Node.js runs in a child process before the entry point of the child, from the `--import` flag. The preload of an interception sends each HTTP request of the child to the interception.
_Avoid_: Loader, shim

**Channel**:
The connection from a preload to its interception: HTTP over a Unix socket, or over a named pipe on Windows. The interception refuses a channel request that does not have its token.
_Avoid_: Bridge, tunnel, remote server
