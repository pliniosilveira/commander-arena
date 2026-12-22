/** The JSON body of an upload within a size limit, or why it is refused. */
export type Refusal = { readonly status: number; readonly refused: string };

export async function readJson(
  request: Request,
  maxBytes: number,
): Promise<{ readonly body: unknown } | Refusal> {
  if (!(request.headers.get('content-type') ?? '').includes('application/json'))
    return { status: 415, refused: 'send JSON' };
  const declared = Number(request.headers.get('content-length') ?? '0');
  if (declared > maxBytes) return { status: 413, refused: 'the upload is too large' };
  const raw = await request.text();
  if (new TextEncoder().encode(raw).length > maxBytes)
    return { status: 413, refused: 'the upload is too large' };
  try {
    return { body: JSON.parse(raw) };
  } catch {
    return { status: 400, refused: 'not JSON' };
  }
}
