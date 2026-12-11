export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const TYPES = ["image/jpeg", "image/png", "image/webp"];

/** Quick check before uploading; the server re-checks the real bytes. Returns an error message or null. */
export function validateImage(file: File): string | null {
  if (!TYPES.includes(file.type)) return "Please choose a JPEG, PNG or WebP image";
  if (file.size > MAX_IMAGE_BYTES) return "Image must be 5 MB or smaller";
  return null;
}
