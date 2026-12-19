/// What a drop onto the clothesline becomes: an image file first, else non-blank text.
export type Dropped = { kind: "image"; file: File } | { kind: "text"; text: string } | null;

export function pickDrop(files: File[], text: string): Dropped {
  const image = files.find((f) => f.type.startsWith("image/"));
  if (image) return { kind: "image", file: image };
  if (text.trim()) return { kind: "text", text };
  return null;
}
