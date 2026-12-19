# Stiq fase 1 — uji manual

Test otomatis: `cd app/src-tauri && cargo test` (58) dan `cd app && npm test` (17).

Build bundle (app/DMG) butuh kunci updater di environment:
`export TAURI_SIGNING_PRIVATE_KEY="$(cat ~/.stiq-release/stiq-updater.key)" TAURI_SIGNING_PRIVATE_KEY_PASSWORD="$(cat ~/.stiq-release/updater-password.txt)"`

Tutup dulu Stiq Spike (⌘Q dari jendela log-nya) supaya tidak ada dua jemuran dan dua ikon. Lalu buka:

```bash
open "app/src-tauri/target/debug/bundle/macos/Stiq.app"
```

Pratinjau UI di browser tanpa app: `npm --prefix app run dev`, buka `http://localhost:1420/preview.html`, lalu di console `__emit('toggle-jemuran')` dan `__add('teks')`.

## Checklist

### Dasar
- [ ] Tidak ada ikon Dock; ikon tali ada di menu bar.
- [ ] Klik ikon = buka/tutup jemuran. ⌥Space juga. Tidak ada tombol × di jemuran.
- [ ] Menu ikon (klik kanan): "Jeda capture" ↔ "Lanjutkan capture", "Keluar".

### Capture
- [ ] Salin teks → kartu teks baru. Jemuran tertutup: pil muncul ±4 detik, tetap selama di-hover, klik pil = buka.
- [ ] Salin gambar dari browser → kartu gambar.
- [ ] ⌘⇧4 → kartu screenshot (±6 detik bila thumbnail melayang aktif).
- [ ] Saat dijeda, salinan baru tidak masuk.

### Kartu
- [ ] Hover: kursor tangan, kartu naik, tombol Salin + Hapus.
- [ ] Klik kartu → "Tersalin", ⌘V di Figma berhasil, tidak muncul kartu duplikat.
- [ ] Setelah disalin dan kursor keluar, kartu pindah ke kiri (setelah Jepit).
- [ ] Klik penjepit: abu → kuning → oranye → abu. Jepit pindah paling kiri setelah kursor keluar.
- [ ] Jepit ke-4 ditolak: "Maksimal 3 jepit", penjepit kembali abu.
- [ ] Hapus → toast "Item dihapus · Urungkan"; Urungkan mengembalikan kartu.
- [ ] Drag kartu gambar ke Figma → gambar masuk.

### Jemuran
- [ ] Buka: tali turun halus, kartu menyusul. Tutup: tali menegang, kartu diam sebentar lalu terbang ke atas.
- [ ] Item baru saat terbuka: kartu terbang dari tengah atas, berayun; tali memantul sekali.
- [ ] Filter (penjepit + label di ujung kiri): Semua / Gambar / Teks / Dijepit / Ditandai; menu di atas kartu dan klik tidak tembus.
- [ ] Lebih banyak kartu dari lebar layar: geser dua jari di tali atau kartu; kartu meluncur di tali dan memudar di ujung.
- [ ] Area kosong di bawah tali tembus klik ke aplikasi di bawahnya.
- [ ] Figma tetap aktif saat mengklik kartu; tampil di Space lain dan di atas fullscreen.
- [ ] Activity Monitor: CPU Stiq < 2 % saat jemuran terbuka dan diam.
- [ ] System Settings → Accessibility → Display → Reduce motion: tidak ada ayun/terbang.

## Fase 2 — data dan penyimpanan

- [ ] Salin beberapa item, jepit satu, keluar dari Stiq (menu ikon → Keluar), buka lagi → item, urutan, dan jepit sama.
- [ ] Salin teks yang sama dua kali → tetap satu kartu, kartu itu pindah ke depan, tanpa pil kedua.
- [ ] Jeda capture, keluar, buka lagi → masih dijeda (menu: "Lanjutkan capture"), salinan baru tidak masuk.
- [ ] Menu ikon → Bersihkan item sementara → toast "N item sementara dibersihkan · Urungkan"; Urungkan mengembalikan semuanya; Jepit tidak tersentuh.
- [ ] Hapus kartu lalu langsung keluar dari Stiq → setelah dibuka lagi kartu itu tetap hilang.
- [ ] Drag gambar dari Finder atau browser ke tali → kartu gambar baru; tali berwarna oranye selama drag.
- [ ] Drag teks dari editor ke tali → kartu teks baru. Drag PDF → "Hanya gambar atau teks".
- [ ] Drag kartu teks sedikit lalu lepas → clipboard tidak berubah (tidak ada "Tersalin").
- [ ] Activity Monitor: memori Stiq dengan banyak screenshot di jemuran tetap wajar (kartu memakai thumbnail).

## Fase 3 — siap rilis

- [ ] Pengguna lama: buka build baru → jendela onboarding muncul sekali; item lama tetap ada di jemuran.
- [ ] Onboarding: Mulai → nyalakan "Tangkap screenshot" → prompt akses folder Desktop muncul saat itu (bukan sebelumnya). Nyalakan juga yang disalin → Lanjut → ambil screenshot → "Berhasil!" → Selesai → jemuran terbuka.
- [ ] Tutup onboarding dengan tombol merah tanpa Selesai → buka Stiq lagi → onboarding muncul lagi.
- [ ] Tolak akses Desktop → toggle menampilkan "Akses ditolak." dan menu ikon menampilkan "⚠ Akses folder screenshot ditolak". Izinkan di System Settings → dalam ±5 detik screenshot tertangkap lagi tanpa restart.
- [ ] Jemuran kosong menampilkan pesan yang sesuai; saat akses ditolak ada tombol "Buka Pengaturan Sistem" yang membuka halaman yang benar.
- [ ] Menu ikon: matikan/nyalakan "Tangkap screenshot" dan "Tangkap teks dan gambar yang disalin" → capture berhenti/jalan sesuai.
- [ ] Ganti lokasi screenshot (`defaults write com.apple.screencapture location ~/Pictures` lalu `killall SystemUIServer`) → screenshot di folder baru tertangkap dalam ±5 detik.
- [ ] Rename atau anotasi screenshot lama di Desktop → tidak muncul sebagai kartu baru.
- [ ] Dua monitor: buka jemuran (⌥Space) dengan kursor di layar kedua → jemuran muncul di layar itu, selebar layar itu. Pil capture muncul di layar kursor. Ulangi dengan MacBook Retina + monitor eksternal non-Retina. Cabut monitor kedua → jemuran kembali ke layar utama.
- [ ] App fullscreen (mis. Figma fullscreen) dan Space lain → pil dan jemuran tetap tampil di atas.
- [ ] "Jalankan saat login" menyala → restart Mac → Stiq jalan. Pindahkan Stiq.app ke folder lain, buka sekali, restart → tetap jalan.
- [ ] Buka Stiq.app lagi saat Stiq sudah jalan → jemuran terbuka, tidak ada ikon kedua di menu bar.
- [ ] Salin kata sandi dari pengelola kata sandi (1Password/Keychain) → tidak masuk jemuran (uji ulang `ConcealedType`).
- [ ] Drop file bukan gambar yang berekstensi .png, atau drop ke folder tanpa izin → pesan yang sesuai, app tidak macet.
- [ ] `scripts/soak.sh 60` (keluar dari Stiq dulu; clipboard akan ditimpa) → PASS.
