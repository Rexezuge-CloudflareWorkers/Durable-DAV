import { ServiceError } from '@rexezuge/errors';
import { userContract } from '@durable-dav/contracts';
import { createApiClient, createContractClient, serviceErrorFromResponse } from '@rexezuge/web';
import type { QueryParams } from '@rexezuge/web';

/**
 * The SPA's JSON client: the kit's `createApiClient` over same-origin `fetch`.
 *
 * Failures are `ServiceError`s (status and `type` from the server's
 * `{Exception:{Type,Message}}` envelope), 204 and empty bodies resolve to
 * `undefined`, and a body that is not JSON is a typed error rather than a
 * `SyntaxError`. Bookmarks are off: this worker opens no D1 session per request.
 */
const apiClient = createApiClient((input, init) => fetch(input, init), { bookmarks: false });

/**
The account endpoints, typed from the shared contract, over the same client (so errors are the same `ServiceError`s).
*/
const userApi = createContractClient(userContract, { apiClient });

function getBackendErrorType(error: unknown): string | null {
  return error instanceof ServiceError ? error.type : null;
}

function getBackendErrorStatus(error: unknown): number | null {
  return error instanceof ServiceError ? error.status : null;
}

export async function readDav(response: Response): Promise<string> {
  if (!response.ok && response.status !== 207) throw await serviceErrorFromResponse(response);
  return response.text();
}

export async function apiGet<T>(path: string, params?: QueryParams): Promise<T> {
  return apiClient.get<T>(path, params);
}

export async function apiPost<T>(path: string, body?: unknown, method = 'POST'): Promise<T> {
  return apiClient.request<T>(path, { method, body });
}

export async function apiDelete<T>(path: string): Promise<T> {
  return apiClient.delete<T>(path);
}

export async function apiPatch<T>(path: string, body?: unknown): Promise<T> {
  return apiClient.patch<T>(path, body);
}

export { apiClient, userApi, getBackendErrorStatus, getBackendErrorType };
