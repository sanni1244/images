import type { Document } from "mongodb";

// Stored media is kept as data: URLs in MongoDB. Lists send a short
// /api/media/... link instead, and the media route streams the bytes once,
// so the CDN and browser can cache them.

export const MEDIA_PREFIX = "/api/media/";

type MediaMeta = { head: string; len: number; tail: string } | null;

const metaKey = (field: string) => `__media_${field}`;

// Aggregation stages that swap large data: URL fields for small metadata,
// so the blobs never leave the database on list reads.
export function mediaStages(fields: readonly string[]): Document[] {
  const meta: Document = {};
  const blank: Document = {};
  for (const f of fields) {
    const value = { $ifNull: [`$${f}`, ""] };
    const isData = {
      $and: [{ $eq: [{ $type: `$${f}` }, "string"] }, { $eq: [{ $substrCP: [value, 0, 5] }, "data:"] }],
    };
    const len = { $strLenCP: value };
    meta[metaKey(f)] = {
      $cond: [
        isData,
        {
          head: { $substrCP: [value, 0, 80] },
          len,
          tail: { $substrCP: [value, { $max: [0, { $subtract: [len, 64] }] }, 64] },
        },
        null,
      ],
    };
    blank[f] = { $cond: [{ $ne: [`$${metaKey(f)}`, null] }, "", `$${f}`] };
  }
  return [{ $addFields: meta }, { $addFields: blank }];
}

function hash(s: string) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

function extFromHead(head: string) {
  const mime = /^data:([^;,]+)/.exec(head)?.[1] ?? "application/octet-stream";
  const sub = mime.split("/")[1] ?? "bin";
  const ext = sub.split("+")[0].replace(/[^a-z0-9]/gi, "").toLowerCase();
  return ext === "jpeg" ? "jpg" : ext || "bin";
}

// Replaces each data: field with its /api/media/... link and drops the metadata.
export function withMediaLinks<T extends Document>(doc: T, kind: string, id: string, fields: readonly string[]): T {
  const out: Document = { ...doc };
  for (const f of fields) {
    const meta = out[metaKey(f)] as MediaMeta | undefined;
    delete out[metaKey(f)];
    if (meta) {
      const version = `${meta.len.toString(36)}${hash(meta.tail)}`;
      out[f] = `${MEDIA_PREFIX}${kind}/${encodeURIComponent(id)}/${f}/${version}.${extFromHead(meta.head)}`;
    }
  }
  return out as T;
}

// Drops fields that still hold a media link, so saving a form that was
// filled from a list never overwrites the stored media with its link.
export function withoutMediaLinks<T extends Document>(data: T, fields: readonly string[]): T {
  const out: Document = { ...data };
  for (const f of fields) {
    if (typeof out[f] === "string" && (out[f] as string).startsWith(MEDIA_PREFIX)) delete out[f];
  }
  return out as T;
}

export function decodeDataUrl(value: string): { type: string; body: Buffer } | null {
  const comma = value.indexOf(",");
  if (!value.startsWith("data:") || comma < 0) return null;
  const meta = value.slice(5, comma);
  const parts = meta.split(";");
  const type = parts[0] || "text/plain";
  const isBase64 = parts.includes("base64");
  const data = value.slice(comma + 1);
  const body = isBase64 ? Buffer.from(data, "base64") : Buffer.from(decodeURIComponent(data), "utf8");
  return { type, body };
}
