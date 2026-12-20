/**
 * A campaign's state and its scenes travel and are stored packed: JSON, gzipped with the browser's own `CompressionStream` (also in
 * Node 18+, which the unit tests run on), in base64url. The Worker checks only the size of a packed text (`worker/campaigns/rules.ts`).
 */

function toBase64url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64url(text: string): Uint8Array<ArrayBuffer> {
  const padded = text.replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(padded + '='.repeat((4 - (padded.length % 4)) % 4));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export async function pack(value: unknown): Promise<string> {
  const stream = new Blob([JSON.stringify(value)])
    .stream()
    .pipeThrough(new CompressionStream('gzip'));
  return toBase64url(new Uint8Array(await new Response(stream).arrayBuffer()));
}

/** The value a packed text holds; throws when it is not one. Its shape is the caller's to check. */
export async function unpack(text: string): Promise<unknown> {
  const stream = new Blob([fromBase64url(text)])
    .stream()
    .pipeThrough(new DecompressionStream('gzip'));
  return JSON.parse(await new Response(stream).text()) as unknown;
}
