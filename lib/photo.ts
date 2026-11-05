"use client";

/**
 * Shrink a photo in the browser before it's uploaded: max 1400px, WebP.
 * Re-encoding through a canvas also drops EXIF — including the GPS position
 * phones embed, which would otherwise publish where the lender lives.
 */
export async function preparePhoto(file: File): Promise<Blob> {
  if (!file.type.startsWith("image/")) throw new Error("Choose an image file (JPEG, PNG or WebP).");
  if (file.size > 25_000_000) throw new Error("That image is very large. Try one under 25 MB.");
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  const scale = Math.min(1, 1400 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  for (const quality of [0.82, 0.7, 0.55]) {
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/webp", quality));
    // Some browsers can't encode WebP and silently hand back PNG; that's allowed too.
    if (blob && blob.size <= 1_900_000) return blob;
  }
  throw new Error("Couldn't make that photo small enough. Try another one.");
}

/** Upload straight to Convex storage; returns the storage id to attach. */
export async function uploadPhoto(uploadUrl: string, blob: Blob): Promise<string> {
  const res = await fetch(uploadUrl, { method: "POST", headers: { "Content-Type": blob.type }, body: blob });
  if (!res.ok) throw new Error("The upload didn't go through. Check your connection and try again.");
  const { storageId } = (await res.json()) as { storageId: string };
  return storageId;
}
