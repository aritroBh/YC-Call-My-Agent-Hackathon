export function getFormatFromContentType(contentType: string): string | null {
  const lower = contentType.toLowerCase();
  if (lower.includes("mulaw") || lower.includes("ulaw") || lower.includes("pcmu")) return "ulaw";
  if (lower.includes("opus")) return "opus";
  if (lower.includes("pcm") || lower.includes("l16")) return "pcm16";
  if (lower.includes("speex")) return "speex";
  return null;
}

export function audioBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}
