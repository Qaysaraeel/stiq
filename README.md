<div align="center">

<img src="site/icon.png" width="96" alt="Ikon Stiq">

# Stiq

**Semua yang kamu salin, dalam satu jemuran.**

Aplikasi menu bar macOS untuk designer: screenshot, teks, dan gambar yang kamu salin<br>
tergantung sebagai kartu di atas layar, siap diseret ke Figma.

[![Rilis](https://img.shields.io/github/v/release/Qaysaraeel/stiq?label=rilis&color=ff6a2b)](https://github.com/Qaysaraeel/stiq/releases/latest)
[![CI](https://github.com/Qaysaraeel/stiq/actions/workflows/ci.yml/badge.svg)](https://github.com/Qaysaraeel/stiq/actions/workflows/ci.yml)
![macOS 13+](https://img.shields.io/badge/macOS-13%2B-0b0b0c)
[![Lisensi MIT](https://img.shields.io/badge/lisensi-MIT-blue)](LICENSE)

**[Coba di website](https://qaysaraeel.github.io/stiq/)** ·
**[Unduh untuk Mac](https://github.com/Qaysaraeel/stiq/releases/latest/download/Stiq.dmg)** ·
[Panduan instalasi](INSTALL.md)

<a href="https://qaysaraeel.github.io/stiq/">
  <img src="docs/preview.jpg" width="900" alt="Pratinjau website Stiq: jemuran berisi kartu di atas judul halaman. Klik untuk mencobanya.">
</a>

<sub>Klik gambar untuk mencoba jemurannya langsung di browser.</sub>

</div>

## Fitur

- **Tangkap otomatis.** Screenshot serta teks dan gambar yang disalin langsung tergantung, tanpa pindah aplikasi.
- **Seret ke mana saja.** Tarik kartu ke Figma atau aplikasi lain.
- **Tandai dan jepit.** Klik penjepit untuk menandai kartu, atau menjepit sampai tiga kartu agar tetap di depan.
- **Filter.** Tampilkan hanya gambar, teks, yang ditandai, atau yang dijepit.
- **Selalu dekat.** Buka jemuran dengan <kbd>⌥</kbd> <kbd>Space</kbd> atau ikon di menu bar.

## Memasang

1. Unduh [`Stiq.dmg`](https://github.com/Qaysaraeel/stiq/releases/latest/download/Stiq.dmg). Untuk Apple Silicon dan Intel.
2. Stiq belum dinotarisasi Apple, jadi macOS akan memblokirnya **dua kali** (DMG, lalu aplikasinya).
   Setiap kali, buka System Settings → Privacy & Security, lalu klik **Open Anyway**.

Langkah lengkap, pembaruan, dan cara menghapus ada di [INSTALL.md](INSTALL.md).

## Privasi

Semua tangkapan disimpan hanya di Mac kamu, di `~/Library/Application Support/dev.stiq.app`.
Stiq tidak mengirim isinya ke server mana pun dan tidak meminta izin Screen Recording atau Accessibility.
Satu-satunya koneksi keluar adalah pemeriksaan versi baru ke GitHub Releases, sekali sehari.

## Membangun dari kode sumber

Butuh Node.js 22, Rust stable, dan Xcode Command Line Tools.

```bash
cd app
npm ci
npx tauri dev
```

| Perintah | Lokasi | Isi |
|---|---|---|
| `npm test` | `app/` | Tes antarmuka (Vitest) |
| `cargo test` | `app/src-tauri/` | Tes backend Rust |
| `node --test 'site/*.test.mjs'` | akar repositori | Tes website |

Dibangun dengan Tauri, Rust, React, dan TypeScript.

## Dukung Stiq

Stiq gratis dan open source. Kalau berguna, kamu bisa
**[traktir kopi di Trakteer](https://trakteer.id/qaysaraqeel.n/tip)**.
Laporan bug dan usulan bisa dikirim lewat [Issues](https://github.com/Qaysaraeel/stiq/issues).

## Lisensi

[MIT](LICENSE)
