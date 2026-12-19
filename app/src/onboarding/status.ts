import type { AccessState } from "../island/types";

export type TryStatus = "berhasil" | "menunggu" | "mati" | "ditolak";

/// What the "Coba sekarang" step tells the user.
export function tryStatus(a: AccessState, captured: boolean): TryStatus {
  if (captured) return "berhasil";
  const sources = [a.shots, a.clip];
  if (sources.includes("on")) return "menunggu";
  if (sources.includes("denied")) return "ditolak";
  return "mati";
}

export const TRY_TEXT: Record<TryStatus, string> = {
  berhasil: "Berhasil. Buka jemuran kapan saja dengan ⌥Space.",
  menunggu: "Menunggu tangkapan pertama…",
  mati: "Belum ada yang dinyalakan. Kembali ke langkah sebelumnya untuk memilih.",
  ditolak: "Akses ditolak. Buka Pengaturan Sistem untuk mengizinkan.",
};
