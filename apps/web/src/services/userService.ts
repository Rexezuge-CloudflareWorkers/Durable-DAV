import type { CurrentUser } from '../types';
import { userApi } from '../lib/api';

export async function renameCurrentUsername(username: string): Promise<CurrentUser> {
  return userApi.renameUsername({ body: { username } });
}

export async function loadCurrentUser(): Promise<CurrentUser> {
  return userApi.me();
}
