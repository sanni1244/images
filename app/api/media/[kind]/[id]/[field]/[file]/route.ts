import { ObjectId } from "mongodb";
import clientPromise from "@/lib/mongodb";
import { decodeDataUrl } from "@/lib/media";
import { MEDIA_SOURCES } from "@/lib/media-sources";

type Params = { kind: string; id: string; field: string; file: string };

const LONG_CACHE = "public, max-age=31536000, s-maxage=31536000, immutable";

export async function GET(request: Request, { params }: { params: Promise<Params> }) {
  const { kind, id, field } = await params;
  const source = MEDIA_SOURCES[kind];
  if (!source || !source.fields.includes(field)) return new Response("Not found", { status: 404 });

  let filter: Record<string, unknown>;
  if (source.fixedId) {
    if (id !== source.fixedId) return new Response("Not found", { status: 404 });
    filter = { _id: source.fixedId };
  } else {
    if (!ObjectId.isValid(id)) return new Response("Not found", { status: 404 });
    filter = { _id: new ObjectId(id) };
  }

  try {
    const client = await clientPromise;
    const doc = await client
      .db(source.db)
      .collection(source.collection)
      .findOne(filter as never, { projection: { [field]: 1 } });
    const value = doc?.[field];
    const decoded = typeof value === "string" ? decodeDataUrl(value) : null;
    if (!decoded) return new Response("Not found", { status: 404 });

    const { type, body } = decoded;
    const size = body.length;
    const range = request.headers.get("range");
    const match = range ? /^bytes=(\d*)-(\d*)$/.exec(range.trim()) : null;

    if (match && !(match[1] === "0" && match[2] === "")) {
      let start = match[1] ? Number(match[1]) : size - Number(match[2]);
      let end = match[1] && match[2] ? Number(match[2]) : size - 1;
      start = Math.max(0, start);
      end = Math.min(size - 1, end);
      if (start > end) {
        return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
      }
      return new Response(new Uint8Array(body.subarray(start, end + 1)), {
        status: 206,
        headers: {
          "Content-Type": type,
          "Content-Length": String(end - start + 1),
          "Content-Range": `bytes ${start}-${end}/${size}`,
          "Accept-Ranges": "bytes",
          // Partial replies stay out of the shared CDN cache.
          "Cache-Control": "private, max-age=31536000, immutable",
        },
      });
    }

    return new Response(new Uint8Array(body), {
      status: 200,
      headers: {
        "Content-Type": type,
        "Content-Length": String(size),
        "Accept-Ranges": "bytes",
        "Cache-Control": LONG_CACHE,
      },
    });
  } catch {
    return new Response("Failed to load media", { status: 500 });
  }
}
