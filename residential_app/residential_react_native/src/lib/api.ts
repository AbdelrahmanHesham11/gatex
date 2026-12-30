import { fetch } from 'expo/fetch';
import Constants from 'expo-constants';
import type { File } from 'expo-file-system';
import { Platform } from 'react-native';
import { session } from './session';
import { appVersion, markTooOld } from './version';

/** While developing without a setting, the computer that runs Metro. */
function address(name: string, set: string | undefined, port: number) {
  if (!__DEV__) {
    if (!set?.startsWith('https://')) throw new Error(`${name} must be an https address`);
    return set.replace(/\/$/, '');
  }
  const url = (set ?? `http://${Constants.expoConfig?.hostUri?.split(':')[0] ?? 'localhost'}:${port}`).replace(/\/$/, '');
  // To an Android emulator, localhost is the emulator itself
  return Platform.OS === 'android' ? url.replace(/\/\/(localhost|127\.0\.0\.1)/, '//10.0.2.2') : url;
}
export const API = address('EXPO_PUBLIC_API_URL', process.env.EXPO_PUBLIC_API_URL, 3000);
/** The website with the terms and the privacy policy. */
export const SITE = address('EXPO_PUBLIC_WEB_URL', process.env.EXPO_PUBLIC_WEB_URL, 3001);

export class ApiError extends Error {
  constructor(public status: number, public code: string, public fields: string[] = []) {
    super(code);
  }
}
/** The request never reached the server, or the answer never came back. */
export class OfflineError extends Error {}

type Body = object | File | undefined;
const isFile = (body: Body): body is File => !!body && 'bytes' in body;

async function send<T>(method: string, path: string, body: Body, token: string | null, signal?: AbortSignal, key?: string): Promise<T> {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), isFile(body) ? 120_000 : 20_000);
  const leave = () => stop.abort();
  signal?.addEventListener('abort', leave);
  try {
    const headers: Record<string, string> = { 'X-GateX-App': appVersion };
    if (token) headers.Authorization = `Bearer ${token}`;
    if (key) headers['Idempotency-Key'] = key;
    if (body) headers['Content-Type'] = isFile(body) ? body.type || 'application/octet-stream' : 'application/json';
    let status: number, text: string;
    try {
      const response = await fetch(API + path, { method, headers, signal: stop.signal, body: body && (isFile(body) ? body : JSON.stringify(body)) });
      status = response.status;
      text = await response.text();
    } catch {
      throw new OfflineError();
    }
    let json: unknown;
    try { json = text ? JSON.parse(text) : undefined; } catch { /* an error page from in between */ }
    if (status >= 400) {
      const error = (json as { error?: { code?: string; fields?: string[] } } | undefined)?.error;
      if (error?.code === 'update_required') markTooOld();
      throw new ApiError(status, error?.code ?? 'server_error', error?.fields);
    }
    return json as T;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', leave);
  }
}

export interface Tokens { access_token: string; expires_in: number; refresh_token: string }
let access: { token: string; until: number } | null = null;
let refreshing: Promise<string> | null = null;

export function keepTokens(tokens: Tokens) {
  session.save(tokens.refresh_token); // first: the old one is already used up
  access = { token: tokens.access_token, until: Date.now() + (tokens.expires_in - 30) * 1000 };
}
export function forgetTokens() {
  unsure.clear();
  access = null;
  refreshing = null;
}

/** Everyone waits for the same refresh. If its answer gets lost, the old token keeps working until the new one is used. */
function refresh() {
  refreshing ??= (async () => {
    const old = session.token();
    try {
      if (!old) throw new ApiError(401, 'sign_in_required');
      const tokens = await send<Tokens>('POST', '/v1/auth/refresh', { refresh_token: old }, null);
      if (session.token() !== old) throw new ApiError(401, 'sign_in_required'); // signed out meanwhile
      keepTokens(tokens);
      return tokens.access_token;
    } catch (error) {
      if (error instanceof ApiError && error.status === 401 && session.token() === old) session.end();
      throw error;
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

export const freshToken = async () => (access && access.until > Date.now() ? access.token : refresh());

/**
 * Changes whose answer never arrived, so nobody knows if they were saved. Sending the same thing again uses the same key,
 * and the server then gives back its first answer instead of, for example, making a second guest pass.
 */
const unsure = new Map<string, { key: string; at: number }>();
const HOUR = 3_600_000;
// Only has to differ from this person's other keys, so it needn't be a secret
const newKey = () => 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => Math.floor(Math.random() * 16).toString(16));

async function change<T>(method: string, path: string, body?: Body): Promise<T> {
  const same = `${method} ${path} ${isFile(body) ? body.uri : JSON.stringify(body)}`;
  const before = unsure.get(same);
  const key = before && before.at > Date.now() - HOUR ? before.key : newKey();
  unsure.set(same, { key, at: Date.now() });
  try {
    const answer = await call<T>(method, path, body, undefined, key);
    unsure.delete(same);
    return answer;
  } catch (error) {
    if (error instanceof ApiError && error.status < 500) unsure.delete(same); // refused, so nothing was saved
    throw error;
  }
}

async function call<T>(method: string, path: string, body?: Body, signal?: AbortSignal, key?: string): Promise<T> {
  const token = await freshToken();
  try {
    return await send<T>(method, path, body, token, signal, key);
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 401) throw error;
    if (access?.token === token) access = null; // refused before its time, so get another one
    return send<T>(method, path, body, await freshToken(), signal, key);
  }
}

/** Signs out a session this phone has already left. True = done, or it was over anyway. */
export async function endSession(token: string, keep: (next: string) => void): Promise<boolean> {
  try {
    const tokens = await send<Tokens>('POST', '/v1/auth/refresh', { refresh_token: token }, null);
    keep(tokens.refresh_token);
    await send('POST', '/v1/auth/sign-out', {}, tokens.access_token);
    return true;
  } catch (error) {
    return error instanceof ApiError && error.status === 401;
  }
}

export const api = {
  get: <T>(path: string, signal?: AbortSignal) => call<T>('GET', path, undefined, signal),
  post: <T = void>(path: string, body: object = {}) => change<T>('POST', path, body),
  patch: <T = void>(path: string, body: object) => change<T>('PATCH', path, body),
  put: <T = void>(path: string, body: object) => change<T>('PUT', path, body),
  delete: <T = void>(path: string, body?: object) => change<T>('DELETE', path, body),
  upload: (file: File) => change<{ id: number }>('POST', '/v1/files', file),
  /** Before there is a session. */
  open: <T>(path: string, body: object) => send<T>('POST', path, body, null),
};
