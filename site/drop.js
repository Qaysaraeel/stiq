// What a drag from outside the page carries, decided before anything is read.

/// "image" if any file is an image, "reject" for other files, "text" for plain text, "none" otherwise.
export function classifyDrop(types, files) {
  if (files.length) return files.some((f) => f.type.startsWith("image/")) ? "image" : "reject";
  if (types.includes("Files")) return "reject";
  return types.includes("text/plain") ? "text" : "none";
}
