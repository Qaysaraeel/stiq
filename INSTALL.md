# Memasang Stiq

Kebutuhan: macOS 13 Ventura atau lebih baru, Mac Apple Silicon atau Intel.

## Langkah

1. **Unduh** [`Stiq.dmg`](https://github.com/Qaysaraeel/stiq/releases/latest/download/Stiq.dmg) dari rilis terbaru.
2. **Buka DMG-nya**, lalu seret Stiq ke folder Applications.
3. **Buka Stiq dari Applications.** macOS akan menolak membukanya. Tutup peringatannya, lalu buka
   System Settings → Privacy & Security, gulir ke bagian Security, dan klik **Open Anyway**.
   Konfirmasi sekali lagi, dan Stiq terbuka.
4. **Ikuti onboarding.** Pilih apa yang boleh ditangkap (screenshot, teks dan gambar yang disalin),
   lalu coba tekan ⇧⌘4 atau salin sesuatu. Jemuran bisa dibuka kapan saja dengan ⌥Space atau ikon di menu bar.

## Kenapa ada langkah Open Anyway?

Stiq adalah proyek open source yang tidak terdaftar di Apple Developer Program, jadi aplikasinya tidak dinotarisasi Apple.
macOS menahan aplikasi seperti ini saat pertama kali dibuka, dan Open Anyway adalah cara resmi untuk mengizinkannya.
Kode sumbernya terbuka di repositori ini, dan setiap rilis dibangun otomatis oleh GitHub Actions dari kode tersebut.

## Pembaruan

Stiq memeriksa versi baru sekali sehari. Saat ada, menu bar menampilkan "Perbarui ke …"; klik untuk memasangnya.
Kamu tidak perlu mengulang Open Anyway, dan izin yang sudah diberikan tetap ada.
Pembaruan hanya bisa dipasang bila Stiq dijalankan dari folder Applications.

## Menghapus Stiq

1. Pilih **Keluar** dari menu Stiq di menu bar.
2. Hapus Stiq dari folder Applications.
3. Untuk menghapus semua kartu dan pengaturan, hapus juga folder
   `~/Library/Application Support/dev.stiq.app`.

## Jika muncul "Stiq rusak dan tidak bisa dibuka"

Pesan ini kadang muncul pada unduhan yang ditandai karantina oleh macOS, walaupun aplikasinya utuh.
Coba dulu langkah Open Anyway di atas. Bila tetap gagal, jalankan perintah ini di Terminal sebagai jalan terakhir:

```bash
xattr -dr com.apple.quarantine /Applications/Stiq.app
```

Perintah ini menghapus tanda karantina dari Stiq saja, sehingga macOS berhenti memeriksanya saat dibuka.
Lakukan hanya untuk Stiq yang kamu unduh dari halaman rilis resmi.
