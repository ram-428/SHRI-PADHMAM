import { db } from "./db";
import { newPublicId } from "./crypto";

/** URL for a stored image, or null. */
export function fileUrl(fileId: string | null | undefined): string | null {
  return fileId ? `/api/files/${fileId}` : null;
}

/** Stores an uploaded image (already validated by the form schema) and returns its id. */
export async function saveFile(file: File): Promise<string> {
  const data = Buffer.from(await file.arrayBuffer());
  const publicId = newPublicId("fil");
  await (await db()).files.insertOne({ publicId, contentType: file.type || "application/octet-stream", data, size: data.length, createdAt: new Date() });
  return publicId;
}

export async function deleteFile(fileId: string | null | undefined): Promise<void> {
  if (fileId) await (await db()).files.deleteOne({ publicId: fileId });
}
