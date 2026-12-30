#!/usr/bin/env node
// .husky/pre-push is a link to this file. Build builds each pushed commit in
// its own snapshot, never the working tree. NODE_ENV is set for the tools, so a
// shell that sets another value builds the same. api-report refuses a public
// API that its committed API Extractor report does not match. NewestRelease
// moves the @zukhruf and @testrig packages to their newest release, with the
// migrations of @zukhruf/nx, in a commit of its own before Build proves it.
import {
  Build,
  MergeUpstream,
  NewestRelease,
  prePush,
} from '@zukhruf/git-hooks';

await prePush([
  new MergeUpstream(),
  new NewestRelease({ scopes: ['@zukhruf', '@testrig'] }),
  new Build({
    targets: ['lint', 'typecheck', 'build', 'api-report'],
    env: { NODE_ENV: 'production' },
  }),
]);
