export type ValidatedImage =
  | { ok: true; ext: "jpg" | "png" | "webp" | "gif"; contentType: string }
  | { ok: false; error: string };

/**
 * 通过文件头魔数校验图片真实格式，拒绝 SVG 等可执行脚本载体。
 */
export function validateImageBuffer(buffer: Buffer, maxBytes: number): ValidatedImage {
  if (buffer.length === 0) {
    return { ok: false, error: "图片文件不能为空。" };
  }
  if (buffer.length > maxBytes) {
    const mb = Math.round((maxBytes / (1024 * 1024)) * 10) / 10;
    return { ok: false, error: `图片不能超过 ${mb}MB。` };
  }

  // JPEG: FF D8 FF
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { ok: true, ext: "jpg", contentType: "image/jpeg" };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { ok: true, ext: "png", contentType: "image/png" };
  }

  // GIF: GIF87a / GIF89a
  if (buffer.length >= 6) {
    const header6 = buffer.subarray(0, 6).toString("ascii");
    if (header6 === "GIF87a" || header6 === "GIF89a") {
      return { ok: true, ext: "gif", contentType: "image/gif" };
    }
  }

  // WebP: RIFF....WEBP
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return { ok: true, ext: "webp", contentType: "image/webp" };
  }

  return { ok: false, error: "仅支持 JPG、PNG、WebP、GIF 格式的图片。" };
}
