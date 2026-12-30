import { SocketAddress, isIPv6 } from 'node:net';

/** Each list of the process, by its name. */
type Lists = Map<string, Set<string>>;

/**
 * The slot of the process for the lists. `@testrig/containers` writes them and
 * `@testrig/msw` reads them, and neither package installs the other: both name
 * this slot, as each copy of `@opentelemetry/api` finds the one global of the
 * process by its registered symbol. docs/copied-code.md records the copy.
 */
const SLOT = Symbol.for('@testrig/container-endpoints');

/** Only the copies of this file write the slot, and each writes a map of sets. */
const isLists = (value: unknown): value is Lists => value instanceof Map;

/** The lists of the process, which the first package that asks for them makes. */
function lists(): Lists {
  const found: unknown = Reflect.get(globalThis, SLOT);
  if (isLists(found)) return found;
  const made: Lists = new Map();
  Reflect.set(globalThis, SLOT, made);
  return made;
}

/** A list of `host:port` on another machine that a test may connect to. */
class HostPorts {
  readonly #keys: Set<string>;

  constructor(name: string) {
    const all = lists();
    this.#keys = all.get(name) ?? new Set();
    all.set(name, this.#keys);
  }

  add({ host, port }: { host: string; port: number }): void {
    this.#keys.add(key(host, port));
  }

  delete({ host, port }: { host: string; port: number }): void {
    this.#keys.delete(key(host, port));
  }

  has(address: string, port: number): boolean {
    return this.#keys.has(key(address, port));
  }
}

/** One text for each address: `SocketAddress` writes an IPv6 address in its short form, in lower case. */
function key(address: string, port: number): string {
  const { address: canonical } = new SocketAddress({
    address,
    family: isIPv6(address) ? 'ipv6' : 'ipv4',
  });
  return `${canonical} ${port}`;
}

/** Each published port of a container that this process started, for as long as the process uses it. */
export const publishedPorts = new HostPorts('published-ports');

/** Each address where this process connects over SSH to the machine of its Docker engine. */
export const engineEndpoints = new HostPorts('engine-endpoints');
