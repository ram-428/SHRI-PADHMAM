import { NextResponse, type NextRequest } from "next/server";

import { db } from "@/server/db";
import { getActor } from "@/server/session";

/** Serves an uploaded image (company logo, profile photo) to signed-in users. */
export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!(await getActor())) return new NextResponse(null, { status: 401 });
  const { id } = await params;
  const file = await (await db()).files.findOne({ publicId: id });
  if (!file) return new NextResponse(null, { status: 404 });
  // The driver returns stored bytes as a BSON Binary whose `buffer` holds the data.
  const raw = file.data as unknown as Uint8Array | { buffer: Uint8Array };
  const bytes = raw instanceof Uint8Array ? raw : raw.buffer;
  return new NextResponse(new Uint8Array(bytes), {
    headers: { "Content-Type": file.contentType, "Cache-Control": "private, max-age=3600", "X-Content-Type-Options": "nosniff" },
  });
}
