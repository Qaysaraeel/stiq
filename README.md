# Stiq

Stiq adalah aplikasi menu bar macOS untuk designer. Setiap screenshot dan setiap teks atau gambar yang kamu salin
langsung tertangkap dan digantung sebagai kartu di jemuran yang turun dari tengah atas layar. Kumpulkan referensi
selama satu sesi kerja tanpa berpindah aplikasi, lalu seret kartunya langsung ke Figma atau aplikasi lain.

**[Unduh Stiq untuk Mac](https://github.com/Qaysaraeel/stiq/releases/latest/download/Stiq.dmg)** ·
macOS 13 atau lebih baru · Apple Silicon dan Intel

Stiq belum dinotarisasi Apple, jadi pembukaan pertama butuh satu langkah tambahan.
Ikuti [panduan instalasi](INSTALL.md).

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

Tes: `npm test` di `app/` dan `cargo test` di `app/src-tauri/`.

## Lisensi

[MIT](LICENSE)
