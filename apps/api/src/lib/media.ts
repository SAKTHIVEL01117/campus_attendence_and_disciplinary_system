import { AppError } from "./errors";

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

export function detectImageType(bytes: Uint8Array): "image/jpeg" | "image/png" | null {
  if (
    bytes.length >= 3 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff
  ) {
    return "image/jpeg";
  }
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "image/png";
  }
  return null;
}

export async function sha256BytesHex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
  );
  return Array.from(new Uint8Array(digest), (b) =>
    b.toString(16).padStart(2, "0")
  ).join("");
}

export async function parseValidatedImageUpload(
  formData: FormData
): Promise<{ bytes: Uint8Array; mime: "image/jpeg" | "image/png"; ext: "jpg" | "png"; sha256: string }> {
  const rawFile = formData.get("file") as unknown;
  if (
    !rawFile ||
    typeof rawFile !== "object" ||
    !("arrayBuffer" in rawFile) ||
    typeof (rawFile as { arrayBuffer: unknown }).arrayBuffer !== "function"
  ) {
    throw new AppError(422, "VALIDATION_ERROR", "Image file is required.");
  }
  const file = rawFile as { size: number; arrayBuffer: () => Promise<ArrayBuffer> };
  if (file.size > MAX_IMAGE_BYTES) {
    throw new AppError(422, "FILE_TOO_LARGE", "Image must be 5 MB or less.");
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes.byteLength > MAX_IMAGE_BYTES) {
    throw new AppError(422, "FILE_TOO_LARGE", "Image must be 5 MB or less.");
  }
  const mime = detectImageType(bytes);
  if (!mime) {
    throw new AppError(422, "INVALID_FILE_TYPE", "Only JPEG or PNG images are allowed.");
  }

  const sha256 = await sha256BytesHex(bytes);
  const ext = mime === "image/png" ? "png" : "jpg";
  return { bytes, mime, ext, sha256 };
}
