// Mirrors src-tauri/src/slots.rs (serde lowercase).
export type Kind = "image" | "text";
export type Mark = "none" | "tandai" | "jepit";
export type Filter = "semua" | "gambar" | "teks" | "dijepit" | "ditandai";

export type Item = {
  id: number;
  kind: Kind;
  path: string | null;
  /// Card-size thumbnail; null for text or when it could not be made.
  thumb: string | null;
  text: string | null;
  created_ms: number;
  last_used_ms: number;
  mark: Mark;
};

export type CycleResult = { mark: Mark; pin_limit_hit: boolean };

export const FILTERS: { value: Filter; label: string }[] = [
  { value: "semua", label: "Semua" },
  { value: "gambar", label: "Gambar" },
  { value: "teks", label: "Teks" },
  { value: "dijepit", label: "Dijepit" },
  { value: "ditandai", label: "Ditandai" },
];

// Mirrors src-tauri/src/access.rs.
export type Access = "off" | "on" | "denied";
export type AccessState = { shots: Access; clip: Access };
