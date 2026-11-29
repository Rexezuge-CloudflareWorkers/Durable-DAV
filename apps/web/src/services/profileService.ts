import type { UserProfile } from '../types';
import { userApi } from '../lib/api';

export async function loadProfile(username: string): Promise<UserProfile> {
  return userApi.profile({ params: { username } });
}
