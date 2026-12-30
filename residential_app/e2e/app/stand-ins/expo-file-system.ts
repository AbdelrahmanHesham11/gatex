// Files of the app. The marks it leaves for itself are kept in this browser's storage; a picked file is a blob address.
export const Paths = { document: 'document' };
export class File {
  uri: string;
  constructor(...parts: string[]) { this.uri = parts.join('/'); }
  get exists() { return localStorage.getItem(`file:${this.uri}`) !== null; }
  create() { localStorage.setItem(`file:${this.uri}`, ''); }
  async bytes() { return new Uint8Array(await (await globalThis.fetch(this.uri)).arrayBuffer()); }
}
