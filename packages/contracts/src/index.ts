import { defineContract, defineEndpoint } from '@rexezuge/contracts';
import { z } from 'zod';

/**
 * The account endpoints, shared by the worker (which registers them) and the
 * SPA (which calls them through `createContractClient`).
 *
 * The volume, credential and replication endpoints are not contracts yet; they are listed in
 * `docs/agents/contracts-todo.md`.
 */

/**
 * The caller's own account. `email` is the *sign-in* address, not the frozen anchor.
 */
const currentUserSchema = z.object({
  email: z.string(),
  username: z.string().nullable(),
});

export const userContract = defineContract({
  me: defineEndpoint({
    method: 'GET',
    path: '/user/me',
    summary: 'The Signed-In Account',
    tags: ['User'],
    auth: 'access',
    response: currentUserSchema,
  }),
  renameUsername: defineEndpoint({
    method: 'PATCH',
    path: '/user/me/username',
    summary: 'Rename The Account Handle',
    description: 'Moves every volume to the new handle; rolls the rename back if the move fails.',
    tags: ['User'],
    auth: 'access',
    body: z.object({ username: z.string().min(1, 'username is required') }),
    response: currentUserSchema,
    errors: [404, 409],
  }),
  profile: defineEndpoint({
    method: 'GET',
    path: '/users/:username',
    summary: 'Resolve A Handle',
    tags: ['User'],
    auth: 'public',
    params: z.object({ username: z.string() }),
    response: z.object({ username: z.string() }),
    errors: [404],
  }),
});
