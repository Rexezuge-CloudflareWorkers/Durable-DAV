import { ServiceError } from '@rexezuge/errors';
import { userContract } from '@durable-dav/contracts';
import { HttpStatusError, createApiClient, createContractClient } from '@rexezuge/web';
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

function extractErrorMessage(payloadText: string, status: number): { message: string; type: string | null } {
  if (!payloadText) return { message: `HTTP ${status}`, type: null };
  const MAX_MESSAGE_CHARS = 500;
  const truncate = (s: string): string => (s.length > MAX_MESSAGE_CHARS ? `${s.slice(0, MAX_MESSAGE_CHARS)}…` : s);
  try {
    const data = JSON.parse(payloadText) as {
      Exception?: { Type?: string; Message?: string };
      error?: string;
      message?: string;
    };
    const type =
      typeof data?.Exception?.Type === 'string' && data.Exception.Type.length > 0
        ? data.Exception.Type
        : // Legacy `{error, message}` shape. The type used to be read only
          // from `Exception.Type`, so a legacy error body produced a correct
          // message but a `null` type — which sent it through the generic
          // fallback and lost the specific localized wording.
          typeof data?.error === 'string' && data.error.length > 0
          ? data.error
          : null;
    // AWS envelope first, then legacy `{error,message}`, then raw text.
    const exceptionMessage = data?.Exception?.Message;
    if (typeof exceptionMessage === 'string' && exceptionMessage.length > 0) return { message: truncate(exceptionMessage), type };
    const legacy = data?.message ?? data?.error;
    if (typeof legacy === 'string' && legacy.length > 0) return { message: truncate(legacy), type };
    if (type) return { message: `${type} (HTTP ${status})`, type };
  } catch {
    // Plain-text body: surface truncated as-is so an Access-login HTML page
    // cannot become an unbounded error string.
  }
  return { message: truncate(payloadText) || `HTTP ${status}`, type: null };
}

/**
 * A failed non-JSON response (the DAV plane) as the same error the JSON client throws.
 *
 * TODO(sdk): `@rexezuge/web` decodes error bodies inside `createApiClient` and exports neither the decoder nor
 * `toServiceError`, so this keeps a local copy of the three-dialect parser for responses the client cannot read
 * (the XML multistatus plane). Proposed fix: export `serviceErrorFromResponse(response, { maxErrorMessageLength })`.
 */
export async function failureFrom(response: Response): Promise<ServiceError> {
  const text = await response.text().catch(() => '');
  const { message, type } = extractErrorMessage(text, response.status);
  return new HttpStatusError(response.status, message, type);
}

export async function readDav(response: Response): Promise<string> {
  if (!response.ok && response.status !== 207) throw await failureFrom(response);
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

export { apiClient, userApi, extractErrorMessage, getBackendErrorStatus, getBackendErrorType };
