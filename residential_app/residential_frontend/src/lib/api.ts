export const API: string = import.meta.env.VITE_API_URL ?? 'http://localhost:3000';

export class ApiError extends Error {
  constructor(public status: number, public code: string, public fields: string[] = []) { super(code); }
}

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH';
/** The dashboard part of the API. The browser adds the sign-in cookie; this page can't read it. */
export const api = <T = void>(method: Method, path: string, body?: object) => send<T>(method, `/dash${path}`, body);

export async function send<T>(method: Method, path: string, body?: object): Promise<T> {
  const file = body instanceof Blob;
  let response: Response, text: string;
  try {
    response = await fetch(`${API}/v1${path}`, {
      method, credentials: 'include', signal: AbortSignal.timeout(file ? 120_000 : 20_000),
      headers: body ? { 'Content-Type': file ? body.type || 'application/octet-stream' : 'application/json' } : undefined,
      body: file ? body : body && JSON.stringify(body),
    });
    text = await response.text();
  } catch {
    throw new ApiError(0, 'offline');
  }
  let json: unknown;
  try { json = text ? JSON.parse(text) : undefined; } catch { /* an error page from in between */ }
  if (!response.ok) {
    const error = (json as { error?: { code?: string; fields?: string[] } } | undefined)?.error;
    throw new ApiError(response.status, error?.code ?? 'server_error', error?.fields);
  }
  return json as T;
}
export const fileUrl = (id: number) => `${API}/v1/dash/files/${id}`;

/** Asks for a file and saves it on this computer. */
export async function download(path: string, name: string): Promise<void> {
  let response: Response;
  try { response = await fetch(`${API}/v1/dash${path}`, { credentials: 'include', signal: AbortSignal.timeout(60_000) }); } catch { throw new ApiError(0, 'offline'); }
  if (!response.ok) throw new ApiError(response.status, (await response.json().catch(() => null))?.error?.code ?? 'server_error');
  saveFile(await response.blob(), name);
}
export function saveFile(content: Blob, name: string) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(content);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
}
