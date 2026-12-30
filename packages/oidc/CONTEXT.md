# OIDC issuer

A sign-in server for one test, in a Docker container. The package owns the issuer, its image, the sign-in and the tokens. The API that verifies a token, and the client that asks for one, belong to the test.

The word engine has the meaning that it has in the glossary of [`@testrig/containers`](https://github.com/ezzabuzaid/testrig/blob/main/packages/containers/CONTEXT.md).

## Language

### The issuer

**Issuer**:
The OAuth 2.1 and OpenID Connect authorization server that signs a user in and gives tokens. Each origin that a request reaches is an issuer of its own, and all of them have one key. The `iss` of a token is the origin that its client used.
_Avoid_: Mock issuer, fake Auth0 (it runs a real authorization code flow, and copies no vendor), provider

**Issuer image**:
The image that the package builds on the engine from its folder `issuer.image`. Its tag has the hash of those files. A compose file builds the same image.
_Avoid_: Issuer container (a container runs the image)

**Settings**:
What an issuer knows at its start: the resources, the client documents, and the lifetime of an access token.
_Avoid_: Options (they have the signal of a call), configuration

**Service**:
The image and the environment that a compose file needs to run an issuer.
_Avoid_: Started issuer (its container runs already)

**Secure service**:
The service of an issuer that only https reaches, at the name of the service on its network. It has a self-signed certificate of its own, which each client must trust.
_Avoid_: TLS mode, https option

### The clients and the tokens

**Resource**:
The identifier of an API that takes access tokens, as RFC 8707 defines it. It is the `aud` of the tokens.
_Avoid_: Audience (the claim that has the resource), scope

**Client document**:
A Client ID Metadata Document (CIMD): the JSON at an https `client_id` that names the redirect URIs of a client. The issuer serves each client document of its settings.
_Avoid_: Registered client, client registration (the issuer has none)

**Sign-in**:
An authorization code flow that ends with a user who has a token. With a `login_hint` it has no page. Without one, the issuer shows its sign-in page.
_Avoid_: Login (a word of a database server)

**Identity claim**:
An account claim that a resource gets in its access tokens: `email`, `email_verified` or `name`.
_Avoid_: Profile, scope (a scope is what a client asks for)

**Test token**:
A JWT that `issueToken` signs with the key of the issuer, with exactly the claims of the test. An API must refuse it when a claim is bad.
_Avoid_: Fake token (its signature is real)
