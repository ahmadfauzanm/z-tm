# Agent Working Guidelines & Workflow

Dokumen ini berisi pedoman dan alur kerja (workflow) standar untuk Agent dalam mengelola dan mengembangkan kode pada repository ini.

---

## 1. Aturan Wajib Sinkronisasi Git (Git Synchronization Rule)

> **PENTING (MANDATORY)**  
> Setiap kali akan memulai pengerjaan tugas baru, perubahan kode, atau perbaikan bug:
> **WAJIB melakukan fetch dan pull versi terbaru dari remote repository terlebih dahulu** sebelum mulai menulis kode atau memodifikasi file.

### Alur Sebelum Mulai Pengerjaan:
1. Periksa status repository:
   ```bash
   git status
   ```
2. Ambil update terbaru dari remote:
   ```bash
   git fetch origin
   git pull origin main
   ```
3. Jika terdapat perubahan lokal yang belum di-commit saat perlu sinkronisasi, simpan terlebih dahulu ke stash atau pisahkan ke branch tersendiri:
   ```bash
   git stash
   git pull origin main
   git stash pop
   ```

---

## 2. Alur Pengembangan & Modifikasi (Development Workflow)

1. **Pull Versi Terbaru**: Pastikan branch lokal up-to-date dengan `origin/main`.
2. **Implementasi Fitur/Fix**:
   - Selalu pertahankan fitur-fitur yang sudah ada (backward compatibility).
   - Pastikan header Tampermonkey (`@version`, `@description`, dll.) diperbarui jika ada rilis fitur baru.
3. **Pengujian & Validasi**:
   - Lakukan pengecekan sintaks (contoh: `node --check <file>`).
   - Lakukan verifikasi integrasi logika data dan DOM.
   - Pastikan fitur sebelumnya (misal: kontrol filter, sortir, ekspor web snapshot/XLSX, kolom custom) tetap berfungsi bersamaan dengan fitur baru.
4. **Pemeriksaan Konflik Sebelum Commit/Push**:
   - Pastikan tidak ada konflik dengan remote (`git status`, `git fetch origin`).
   - Review perubahan dengan `git diff`.
5. **Commit & Push**:
   - Tulis pesan commit yang deskriptif dan terstruktur (conventional commits, contoh: `feat: ...`, `fix: ...`).
   - Lakukan push ke remote repository.
