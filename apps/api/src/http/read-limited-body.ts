/** Reads a response body and cancels it when it goes over the limit. Returns null for a too large body. */
export async function readLimitedBody(
  response: Response,
  maxBytes: number,
): Promise<Buffer | null> {
  if (!response.body) return Buffer.alloc(0);

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;

  for (;;) {
    const { done, value } = await reader.read();

    if (done) return Buffer.concat(chunks, size);

    size += value.byteLength;

    if (size > maxBytes) {
      await reader.cancel();

      return null;
    }

    chunks.push(value);
  }
}
