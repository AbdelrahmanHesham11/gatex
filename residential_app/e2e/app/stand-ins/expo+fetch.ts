import { File } from 'expo-file-system';

// The phone sends a file straight from its storage. A browser has to read it first.
export const fetch = async (url: string, init: RequestInit & { body?: unknown }) =>
  globalThis.fetch(url, { ...init, credentials: 'omit', body: init.body instanceof File ? await (init.body as File).bytes() as BodyInit : init.body });
