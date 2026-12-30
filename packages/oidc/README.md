# @testrig/oidc

An OAuth 2.1 and OpenID Connect issuer for a test in `node:test`. It runs in a Docker container on your engine, and signs in any email with no login page and no account to prepare. Your API verifies its tokens as it verifies those of a production issuer: with discovery, a key set and signed JWTs.

The issuer is [oidc-provider](https://github.com/panva/node-oidc-provider) 9.16.2. A client uses it as a real one: a browser gets a sign-in page, and a client such as the MCP SDK runs its own authorization code flow.

The words in these documents have one meaning each. See the glossary in [CONTEXT.md](./CONTEXT.md).

## Use it

```sh
npm install --save-dev @testrig/oidc
```

```ts
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { OidcIssuer } from '@testrig/oidc';

const issuers = new OidcIssuer({ environment: process.env });
const resource = 'https://api.test/mcp';

test('a signed-in user has a token for the API', async (t) => {
  await using issuer = await issuers.start(
    {
      resources: [
        { resource, scopes: ['openid', 'email'], identityClaims: ['email'] },
      ],
    },
    { signal: t.signal },
  );

  const { accessToken } = await issuer.signIn(
    { email: 'someone@example.com', resource },
    { signal: t.signal },
  );

  const [, payload = ''] = accessToken.split('.');
  const claims = JSON.parse(Buffer.from(payload, 'base64url').toString());
  assert.equal(claims.iss, issuer.url.href);
  assert.equal(claims.aud, resource);
  assert.equal(claims.sub, 'someone@example.com');
  assert.equal(claims.email, 'someone@example.com');
});
```

The test needs a Docker engine that runs. The `environment` selects the engine, as the Docker CLI does. The README of [`@testrig/containers`](https://github.com/ezzabuzaid/testrig/blob/main/packages/containers/README.md) says how, and what goes when a test process ends. `issuer.server` is the container, for example to read its logs.

The first call on an engine builds the image of the issuer from files of the package. The build downloads its base image and its npm packages, so the engine needs network access. The image stays on the engine for the next run.

`t.signal` aborts only when the runner has a limit. Give one that also covers the build:

```sh
node --test --test-timeout=300000
```

## Read what is in an access token

An access token is a JWT of RFC 9068, signed with RS256: its header has `typ: at+jwt` and the `kid` of the key. Each start of an issuer makes a new key.

| Claim                             | Value                                                                                                             |
| --------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `iss`                             | The origin where the client reached the issuer. From the test, `issuer.url`.                                      |
| `aud`                             | One resource of the settings, as RFC 8707 names it.                                                               |
| `sub`                             | The email that signed in.                                                                                         |
| `client_id`, `azp`                | The URL of the client document.                                                                                   |
| `scope`                           | The scopes that the request asked for and that the resource has.                                                  |
| `exp`                             | 3600 s after `iat`, or `accessTokenTtlSeconds` of the settings.                                                   |
| `email`, `email_verified`, `name` | Only those in `identityClaims` of the resource. `email` and `name` are the email, and `email_verified` is `true`. |

**Each origin is an issuer of its own, on one key.** A test process reaches the issuer at its published port, and a service of a compose file at `http://issuer:8080/`. The `iss` of a token is the origin that its client used, so an API must expect the issuer of the client that calls it. One issuer serves at most 32 origins. A request to one more origin gets the status 421.

## Give your API a token that it must refuse

`issueToken(claims)` signs exactly the claims that you give, with the key of the issuer: an `exp` in the past, a wrong `iss` or `aud`, or no `azp`. So the signature is good, and only the claim is bad. The example verifies with [`jose`](https://www.npmjs.com/package/jose), as an API does.

```ts
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createRemoteJWKSet, errors, jwtVerify } from 'jose';

import { OidcIssuer } from '@testrig/oidc';

const issuers = new OidcIssuer({ environment: process.env });
const audience = 'https://api.test/mcp';

/** The code under test: it gives the email of a bearer token. */
async function authenticate(token: string, issuer: URL): Promise<unknown> {
  const response = await fetch(
    new URL('.well-known/openid-configuration', issuer),
  );
  const { jwks_uri } = await response.json();
  const { payload } = await jwtVerify(
    token,
    createRemoteJWKSet(new URL(jwks_uri)),
    { issuer: issuer.href, audience, typ: 'at+jwt' },
  );
  return payload['email'];
}

test('the API takes a good token and refuses an expired one', async (t) => {
  await using issuer = await issuers.start(
    {
      resources: [
        {
          resource: audience,
          scopes: ['openid', 'email'],
          identityClaims: ['email'],
        },
      ],
    },
    { signal: t.signal },
  );
  const { accessToken } = await issuer.signIn(
    { email: 'someone@example.com', resource: audience },
    { signal: t.signal },
  );
  const now = Math.floor(Date.now() / 1000);
  const expired = await issuer.issueToken(
    {
      iss: issuer.url.href,
      aud: audience,
      sub: 'someone@example.com',
      iat: now - 120,
      exp: now - 60,
    },
    { signal: t.signal },
  );

  assert.equal(
    await authenticate(accessToken, issuer.url),
    'someone@example.com',
  );
  await assert.rejects(authenticate(expired, issuer.url), errors.JWTExpired);
});
```

## Name the clients

The issuer has no client registration. A `client_id` is the URL of a [Client ID Metadata Document](https://datatracker.ietf.org/doc/draft-ietf-oauth-client-id-metadata-document/) (CIMD), which names the redirect URIs of the client. The issuer serves the documents of the settings itself, at `https://localhost:8443/clients/<name>`, and reads them there. `issuer.client(name)` gives the URL.

With no `clients` in the settings, there is one, `test`, that redirects to `http://127.0.0.1/callback` and `http://localhost/callback`. A loopback redirect URI matches on any port.

```ts
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { OidcIssuer } from '@testrig/oidc';

const issuers = new OidcIssuer({ environment: process.env });
const resource = 'https://api.test/mcp';

test('the desktop client gets a token for two minutes', async (t) => {
  await using issuer = await issuers.start(
    {
      resources: [{ resource, scopes: ['openid'] }],
      clients: [
        { name: 'desktop', redirectUris: ['http://127.0.0.1/signed-in'] },
      ],
      accessTokenTtlSeconds: 120,
    },
    { signal: t.signal },
  );

  const token = await issuer.signIn(
    { email: 'someone@example.com', resource, client: 'desktop' },
    { signal: t.signal },
  );

  assert.equal(
    issuer.client('desktop').href,
    'https://localhost:8443/clients/desktop',
  );
  assert.equal(token.expiresIn, 120);
});
```

- **`signIn` uses the first redirect URI** of its client document, and asks for each scope of the resource. `scope` asks for others.
- **A client can bring its own document.** The issuer fetches any other https `client_id`, but not from a private address. It refuses an `http` one.

## Sign in from a client that runs its own flow

A client such as the MCP SDK makes its own authorization URL, and exchanges the code itself. Give the URL to `authorize`. It signs the email in, follows the redirects of the issuer with their cookies, and gives the redirect to the client, with `code`, `state` and `iss`.

```ts
import assert from 'node:assert/strict';
import { hash, randomBytes } from 'node:crypto';
import { test } from 'node:test';

import { OidcIssuer, authorize } from '@testrig/oidc';

const issuers = new OidcIssuer({ environment: process.env });
const resource = 'https://api.test/mcp';

test('the client exchanges its code for a token', async (t) => {
  await using issuer = await issuers.start(
    { resources: [{ resource, scopes: ['openid', 'email'] }] },
    { signal: t.signal },
  );
  const discovery = await fetch(
    new URL('.well-known/openid-configuration', issuer.url),
  );
  const { authorization_endpoint, token_endpoint } = await discovery.json();
  const verifier = randomBytes(32).toString('base64url');
  const client = {
    client_id: issuer.client().href,
    redirect_uri: 'http://127.0.0.1:33418/callback',
    resource,
  };
  const url = new URL(authorization_endpoint);
  url.search = new URLSearchParams({
    ...client,
    response_type: 'code',
    scope: 'openid email',
    code_challenge: hash('sha256', verifier, 'base64url'),
    code_challenge_method: 'S256',
  }).toString();

  const redirect = await authorize(url, {
    email: 'someone@example.com',
    signal: t.signal,
  });
  const response = await fetch(token_endpoint, {
    method: 'POST',
    body: new URLSearchParams({
      ...client,
      grant_type: 'authorization_code',
      code: redirect.searchParams.get('code') ?? '',
      code_verifier: verifier,
    }),
  });

  assert.equal(redirect.port, '33418');
  assert.equal(response.status, 200);
});
```

- **`authorize` sends nothing to the client.** No server must listen at the redirect URI. Your test gives the code to the client.
- **When the issuer refuses the request**, the redirect can have `error` and `error_description` in place of `code`. Check for it.
- **A refresh token needs `prompt=consent`** in the authorization URL, and `offline_access` in its scope and in the scopes of the resource. Without that prompt, the issuer drops `offline_access`. `signIn` sends no prompt, so it gives no refresh token.
- **`fetch` of the options** is what reaches the issuer, when it is not at an address of this machine. The global `fetch` is the default.

## Sign in from a browser

A client in a browser, such as Claude Code, sends no `login_hint`. The issuer then answers with a sign-in page that has one email field. The form signs that email in, and redirects to the client. An empty email gets the page again, with the status 400.

## Run the issuer in a compose file

A compose file builds the image from the folder that the package ships. It needs no registry for the issuer, and it holds the settings itself, as JSON in `OIDC_ISSUER_CONFIG`. Only `resources` is necessary:

```yaml
services:
  issuer:
    build: node_modules/@testrig/oidc/dist/issuer.image
    environment:
      OIDC_ISSUER_CONFIG: >-
        {
          "resources": [{
            "resource": "http://127.0.0.1:3000/mcp",
            "scopes": ["openid", "email"],
            "identityClaims": ["email"]
          }]
        }
    ports: ['127.0.0.1:4100:8080']
  server:
    build: .
    depends_on:
      issuer:
        condition: service_healthy
```

- **The settings have the names of `OidcIssuerSettings`**, with the same defaults. `"clients": []` serves no client document, for a client that brings its own, such as Claude Code.
- **The service is healthy when it serves discovery.** The image has a `HEALTHCHECK`, so `docker compose up --wait` and `condition: service_healthy` wait for it. The issuer listens on port 8080, and then logs `{"event":"issuer.ready",…}`.
- **Settings with no `resources` stop the container**, with an error that names `OIDC_ISSUER_CONFIG` and `resources`.

A program that writes its compose file takes the service from `service(settings)`. It gives `image`, the tag of the image, which it builds when the engine does not have it, and `environment`, with the settings.

## Serve the issuer over https

Some clients refuse an issuer on plain http. The MCP SDK sends a token request over http only to a loopback name. `secureService(name, settings)` gives the service of an issuer that only https reaches, at `https://<name>:8443/`. `name` is the name of the service on its network. Give the certificate to each client of the issuer:

```ts
import { OidcIssuer } from '@testrig/oidc';

const issuers = new OidcIssuer({ environment: process.env });
const secure = await issuers.secureService('issuer', {
  resources: [{ resource: 'https://api.test/mcp', scopes: ['openid'] }],
});

export const compose = {
  configs: { 'issuer-certificate': { content: secure.certificate } },
  services: {
    issuer: { image: secure.image, environment: secure.environment },
    api: {
      image: 'my-api',
      configs: [{ source: 'issuer-certificate', target: '/issuer.pem' }],
      environment: {
        OAUTH_ISSUER: secure.url.href,
        NODE_EXTRA_CA_CERTS: '/issuer.pem',
      },
      depends_on: { issuer: { condition: 'service_healthy' } },
    },
  },
};
```

- **Node.js and Bun read `NODE_EXTRA_CA_CERTS` only as a process starts.** A test process that already runs trusts the certificate with `tls.setDefaultCACertificates([...tls.getCACertificates('default'), secure.certificate])` of `node:tls`. One process can trust the certificates of several services.
- **The certificate is self-signed, for `name` and `localhost`.** Each call makes a new one, which is valid for 365 days. A client that reaches the issuer by another name refuses it.
- **Only https is on the network.** Port 8080 listens on the loopback of the container, for the healthcheck.
- **The private key is in `environment`**, as `OIDC_ISSUER_TLS`. It protects a test issuer only.

## Errors

Each error of this package is an `Error` with a message that says what the issuer answered.

| Error                                                     | When                                                                                                                                                                                         |
| --------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `The issuer has no resource …`                            | `signIn` got a resource that is not in the settings. The message names those that are.                                                                                                       |
| `The issuer serves no client document …`                  | `signIn` or `client` got a name that is not in the settings.                                                                                                                                 |
| `The issuer refused the sign-in of …`                     | The redirect of `signIn` has an `error`. The message has it with its description.                                                                                                            |
| `The token request of … got …`                            | The token endpoint did not answer `signIn` with a token. The message has the status and the body.                                                                                            |
| `The issuer answered … with … and no redirect`            | `authorize` got a page or an error of the issuer, for example for a `redirect_uri` that the client document does not have. The message has the status and the body.                          |
| `The authorization of … did not leave the issuer after …` | `authorize` followed 10 redirects and did not reach the client.                                                                                                                              |
| `BuildFailedError` of `@zukhruf/docker`                   | The build of the image failed. `output` is the output of the step that failed.                                                                                                               |
| `signal.reason`                                           | The signal of the caller aborted. `start()` removes its container.                                                                                                                           |
| The errors of `serve()` of the testbed                    | The engine does not answer, or the issuer was not ready in 60 s. `@testrig/containers` has [the list](https://github.com/ezzabuzaid/testrig/blob/main/packages/containers/README.md#errors). |

The log of the container has the cause of an error of the issuer, as a line of JSON such as `{"event":"authorization.error",…}`. Read it with `await issuer.server.container.logs()`.

## What the package does not do

- **It checks no password.** Any email signs in. Do not use the issuer outside a test: a route of it signs any claims.
- **It has no dynamic client registration.** Use a client document.
- **It copies no vendor.** It has no paths, claims or errors of a product such as Auth0.
- **It takes no other account claims.** `identityClaims` has `email`, `email_verified` and `name`. For another claim in a token, use `issueToken`.
- **It keeps nothing.** A new start has a new key, so it refuses the tokens of the last one.

## The same concepts in other systems

| Concept                      | Other systems                                                                                                                                       |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| A test issuer in a container | [mock-oauth2-server](https://github.com/navikt/mock-oauth2-server) of NAV.                                                                          |
| `issueToken`                 | `issueToken` of mock-oauth2-server.                                                                                                                 |
| A sign-in with no page       | `login_hint` of [OpenID Connect Core](https://openid.net/specs/openid-connect-core-1_0.html#AuthRequest). It fills the login page of other issuers. |

## API

`CancelOptions` is `{ signal?: AbortSignal }`, a type of `@zukhruf/docker`. The package also exports the types `DedicatedServer`, `DockerTestbedOptions` and `ServiceContainer` of `@testrig/containers`.

```ts
export declare class OidcIssuer {
  constructor(options: DockerTestbedOptions);
  /** Starts an issuer, which its disposal removes. */
  start(
    settings: OidcIssuerSettings,
    options?: CancelOptions,
  ): Promise<StartedOidcIssuer>;
  /** The image and the environment of an issuer, for a compose file. */
  service(
    settings: OidcIssuerSettings,
    options?: CancelOptions,
  ): Promise<OidcIssuerService>;
  /** The service of an issuer that only https reaches, at `https://<name>:8443/`. */
  secureService(
    name: string,
    settings: OidcIssuerSettings,
    options?: CancelOptions,
  ): Promise<SecureOidcIssuerService>;
  /** Builds the image when the engine does not have it, and gives its tag. */
  image(options?: CancelOptions): Promise<string>;
}

export interface OidcIssuerSettings {
  readonly resources: readonly ResourceServer[];
  /** By default one, `test`. */
  readonly clients?: readonly ClientMetadataDocument[];
  /** 3600 by default. */
  readonly accessTokenTtlSeconds?: number;
}

export interface ResourceServer {
  /** The resource as clients send it: the `aud` of its access tokens. */
  readonly resource: string;
  readonly scopes: readonly string[];
  /** The account claims in its access tokens. None by default. */
  readonly identityClaims?: readonly IdentityClaim[];
}

export type IdentityClaim = 'email' | 'email_verified' | 'name';

export interface ClientMetadataDocument {
  readonly name: string;
  /** `signIn` uses the first one. */
  readonly redirectUris: readonly [string, ...string[]];
  readonly clientName?: string;
}

export interface StartedOidcIssuer extends AsyncDisposable {
  /** The issuer from this machine: the `iss` of its tokens. */
  readonly url: URL;
  readonly server: DedicatedServer;
  /** The `client_id` of a client document. `test` by default. */
  client(name?: string): URL;
  /** An authorization code flow with PKCE, from the sign-in to the token. */
  signIn(
    request: TokenRequest,
    options?: CancelOptions,
  ): Promise<TokenResponse>;
  /** Signs exactly these claims with the key of the issuer. */
  issueToken(
    claims: Readonly<Record<string, unknown>>,
    options?: CancelOptions,
  ): Promise<string>;
}

export interface TokenRequest {
  readonly email: string;
  /** One of the resources of the settings. */
  readonly resource: string;
  /** The scopes of the resource by default. */
  readonly scope?: string;
  /** The name of a client document. `test` by default. */
  readonly client?: string;
}

export interface TokenResponse {
  readonly accessToken: string;
  /** Absent: `signIn` sends no `prompt=consent`, which a refresh token needs. */
  readonly refreshToken?: string;
  readonly expiresIn: number;
  readonly scope: string;
}

/** Signs `email` in at an authorization URL that a client made, and gives the redirect to the client. */
export declare function authorize(
  authorizationUrl: URL,
  options: AuthorizeOptions,
): Promise<URL>;

export interface AuthorizeOptions extends CancelOptions {
  readonly email: string;
  /** The global `fetch` by default. */
  readonly fetch?: typeof globalThis.fetch;
}

export type OidcIssuerService = {
  /** The tag of the image on the engine. */
  readonly image: string;
  readonly environment: Readonly<Record<string, string>>;
};

export interface SecureOidcIssuerService extends OidcIssuerService {
  /** `https://<name>:8443/`: the `iss` of its tokens on the network. */
  readonly url: URL;
  /** The PEM that a client of the issuer must trust. */
  readonly certificate: string;
}
```

## Documentation

- [ADR 0059](./docs/adr/0059-a-test-oidc-issuer-is-oidc-provider-in-an-image-of-the-package-and-each-origin-that-a-request-reaches-is-an-issuer.md): a test OIDC issuer is oidc-provider in an image of the package, and each origin that a request reaches is an issuer.
