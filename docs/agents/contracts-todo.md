# Contract adoption: what is left

`packages/contracts` holds `userContract` (`/user/me`, `/user/me/username`, `/users/:username`), registered with `registerContract` and called with `createContractClient`.

Not yet contracts (hand-written Hono routes, `apps/web/src/types.ts` copies):

- `/user/volumes` CRUD and `PATCH` visibility / `hrefPrefixMode` (`VolumeRoutes.ts`)
- `/user/volumes/:owner/:volume/credentials` (`CredentialRoutes.ts`)
- `/user/volumes/:owner/:volume/replications` and conflicts (`ReplicationRoutes.ts`)

Not contract candidates: the WebDAV plane (`/:owner/:volume/*`) and the browser DAV plane (`/user/volumes/:owner/:volume/files/*`), which carry XML and custom verbs.
