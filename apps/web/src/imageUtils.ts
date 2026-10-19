import type { GeneratedImage } from "@imaginate/shared";

/** File extension for a generated image, based on its media type. */
export function extensionFor(image: GeneratedImage): string {
  switch (image.mediaType) {
    case "image/jpeg":
      return "jpg";
    case "image/webp":
      return "webp";
    case "image/svg+xml":
      return "svg";
    default:
      return "png";
  }
}