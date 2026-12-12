# SATUSEHAT Doc Clipper

Chrome Extension (Manifest V3) berbasis **Side Panel** dengan antarmuka **shadcn/ui (Light & Dark)** untuk mengekstrak dokumentasi playbook **SATUSEHAT Kemenkes** — serta situs dokumentasi web lainnya — menjadi file **Markdown (`.md`)** yang ramah **Obsidian & AI Agent** serta **Plain Text (`.txt`)**.

Dibuat untuk mempercepat workflow developer integrasi SIMRS/Fasyankes saat membaca aturan pengiriman FHIR R4 SATUSEHAT, menyimpannya ke vault **Obsidian**, atau menjadikannya konteks bersih untuk **AI Coding Agent**.

---

## Fitur Utama

- **Chrome Side Panel (shadcn/ui Light & Dark)** — Tetap terbuka di sisi kanan browser saat kamu scroll halaman dokumentasi yang panjang. Preferensi tema tersimpan otomatis.
- **Optimasi Khusus SATUSEHAT + Fallback Generik** — Membuang sidebar, breadcrumb, tombol `Daftar Isi`, dan footer pada `satusehat.kemkes.go.id/platform/docs/*`, sekaligus tetap bisa dipakai di halaman dokumentasi web lainnya.
- **Mode Full Page & Pilih Section (Mode Tree `H2` → `H3` → `H4`)** — Centang bab induk otomatis memilih seluruh sub-bab di bawahnya (dengan dukungan state *indeterminate*), dilengkapi pencarian section, `Select All`, dan `Clear`.
- **Arsitektur 2-Tahap (Lazy On-Demand)** — Scan awal hanya membaca kerangka heading (<5ms) tanpa meng-clone seluruh DOM. Ekstraksi & konversi HTML baru berjalan saat membuka tab **Preview**, klik **Copy**, atau **Download**. Perubahan `#hash` anchor diabaikan agar tetap ringan.
- **Output Markdown (`.md`) Ramah Obsidian & AI Agent**:
  - YAML Frontmatter otomatis (`title`, `source`, `captured`, `last_updated`, dan `tags` otomatis dari URL).
  - Konversi kotak `PENTING` / `TIPS` / `PERINGATAN` menjadi **Obsidian Callouts** (`> [!important]`, `> [!tip]`, `> [!warning]`).
  - Tabel pemetaan FHIR menjadi tabel GFM rapi, blok payload JSON menjadi fenced code block (` ```json `), simbol wajib `*` dan link URL absolut tetap terjaga.
- **Output Plain Text (`.txt`)** — Format teks terstruktur yang ringkas tanpa sintaks Markdown berat.
- **Preview, Estimasi Token AI, Copy & Download** — Lihat hasil konversi beserta nama file slug otomatis dan estimasi jumlah karakter/token sebelum menyalin ke clipboard atau mengunduh file.

---

## Cara Instalasi

### Opsi 1 — Dari GitHub Releases (Paling Cepat)
1. Unduh file `satusehat-doc-clipper-vX.Y.Z.zip` dari halaman **Releases**.
2. Ekstrak file `.zip` tersebut ke sebuah folder lokal.
3. Buka `chrome://extensions` (atau `brave://extensions` / `edge://extensions`).
4. Aktifkan **Developer mode** di pojok kanan atas.
5. Klik **Load unpacked** lalu pilih folder hasil ekstrak.

### Opsi 2 — Build dari Source
Pastikan **Node.js 20+** dan **npm** sudah terpasang:

```bash
git clone https://github.com/naufalhady/satusehat-doc-clipper.git
cd satusehat-doc-clipper
npm install
npm run build
```

Setelah selesai, buka `chrome://extensions` → aktifkan **Developer mode** → klik **Load unpacked** → pilih folder `dist/`.

---

## Cara Pakai

1. Buka halaman playbook SATUSEHAT, misalnya modul Rawat Inap (`https://satusehat.kemkes.go.id/platform/docs/id/interoperability/rawat-inap-new/`).
2. Klik ikon **SATUSEHAT Doc Clipper** di toolbar browser untuk membuka Side Panel.
3. Pilih mode **Full Page** atau **Pilih Section** (gunakan kolom pencarian untuk mencari resource FHIR tertentu, misalnya `MedicationStatement` atau `FamilyMemberHistory`).
4. Pilih format output **`.md`** (disarankan untuk Obsidian & AI Agent) atau **`.txt`**.
5. Klik tab **Preview** untuk mengecek hasil konversi, lalu klik **Copy** untuk langsung ditempel ke AI Agent atau **Download** untuk disimpan ke vault Obsidian.

---

## Perintah Pengembangan

| Perintah | Deskripsi |
|---|---|
| `npm run build` | Cek TypeScript (`tsc --noEmit`) lalu build extension ke folder `dist/` |
| `npm test` | Jalankan unit test converter Markdown, Plain Text, dan slug dengan Vitest |
| `npm run typecheck` | Cek tipe TypeScript tanpa menghasilkan output build |
| `npm run package` | Build produksi lalu kemas folder `dist/` menjadi arsip `.zip` di folder `release/` (siap upload ke GitHub Releases) |

---

## Struktur Project

```text
satusehat-doc-clipper/
├── public/
│   ├── manifest.json             # Chrome Extension Manifest V3
│   └── icons/                    # Icon PNG (16x16, 48x48, 128x128)
├── scripts/
│   ├── generate-icons.mjs        # Generator icon PNG tanpa dependency eksternal
│   └── package-zip.mjs           # Kemas dist/ menjadi file .zip untuk GitHub Releases
├── src/
│   ├── background/
│   │   └── service-worker.ts     # Trigger buka Side Panel saat ikon diklik
│   ├── content/
│   │   └── extractor.ts          # Extractor 2-tahap (Outline ringan + HTML on-demand)
│   ├── lib/
│   │   ├── markdown.ts           # Converter DOM -> Obsidian & AI Markdown (.md)
│   │   ├── plaintext.ts          # Converter DOM -> Structured Plain Text (.txt)
│   │   ├── section-tree.ts       # Logika checklist Mode Tree (H2 -> H3 -> H4)
│   │   ├── slug.ts               # Generator nama file slug otomatis
│   │   └── __tests__/            # Unit tests (Vitest + happy-dom)
│   ├── components/ui/            # Komponen UI gaya shadcn (Button, Tabs, Checkbox, dll.)
│   ├── sidepanel/                # Aplikasi React Side Panel & tema Light/Dark
│   └── types/                    # Definisi tipe TypeScript bersama
├── sidepanel.html
├── package.json
└── vite.config.ts
```

---

## Lisensi

Dirilis di bawah lisensi [MIT](./LICENSE).
