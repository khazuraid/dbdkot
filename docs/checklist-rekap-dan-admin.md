# Checklist Perbaikan: Rekap Surveilans & Modul Admin

> Status pelacakan implementasi berdasarkan `plan_rekap_wilayah_periode.md` + hasil verifikasi codebase.
> Setiap item dicentang (`[x]`) segera setelah kode diperbaiki.

---

## Blok A — Perbaikan Modul Admin, Institusi, Pengguna & Koreksi Wilayah

### A1. Domain & Server Actions
- [x] Perbaiki bug `userCount` selalu `0` di `src/lib/domain/master.ts` + tambah ringkasan Puskesmas tanpa akun aktif
- [x] Tambah dukungan filter `institutionId` di `listManagedAccounts` (`src/lib/domain/accounts.ts`)
- [x] Tambah `listReassignQueue` & `getReassignQueueStats` di `src/lib/domain/reports.ts` (3 kondisi: belum terpetakan termasuk `ASSIGNED` tanpa Puskesmas, ditolak Puskesmas, lintas batas + alasan & pelapor)
- [x] Perbaiki `assignReportByKelurahan` (`assignment.ts`) & `reassignReport` (`lib/domain/actions.ts`) agar menerima `ASSIGNED` dengan `assignedPuskesmasId IS NULL`
- [x] Buka `disposeCrossBorder` (`report-detail.ts`) untuk `ADMIN` & `DINKES` + tambah `disposeCrossBorderQueueAction` (`(dashboard)/actions.ts`)

### A2. Halaman UI Admin
- [x] Perbarui `/admin/institusi/page.tsx`: angka akun nyata, tautan *"Lihat akun"* ke `/admin/pengguna?institusi=...` (ADMIN), dan info Puskesmas tanpa akun aktif
- [x] Perbarui `/admin/pengguna/page.tsx`: dukung query `?institusi=<uuid>` + chip filter aktif & reset
- [x] Perbarui `/admin/koreksi-wilayah/page.tsx` & `reassign-control.tsx`: 3 tab kondisi dengan badge angka, pencarian, statistik seluruh antrean, clamp pagination (`page > lastPage`), kolom Pelapor/Alasan/Usia, tombol Arsipkan Lintas Batas dengan dialog konfirmasi + alasan wajib, toast bertautan
- [x] Perbarui `/admin/page.tsx`: izinkan `ADMIN` & `DINKES`, angka nyata Koreksi Wilayah, faskes aktif (RS & Puskesmas), rincian status akun pengguna

---

## Blok B — Revamp `/laporan/rekap` & Status Keluar RS (`dischargeStatus`)

### B1. Mesin Periode WIB & Form `dischargeStatus`
- [x] Buat `src/lib/domain/report-period.ts` (6 periode: Harian, Mingguan ISO Senin–Minggu 52/53, Bulanan, Triwulan, Semester, Tahunan, batas WIB `Asia/Jakarta`, kompatibel parameter lama `m`/`y`)
- [x] Tambah `dischargeStatus` (`PULANG_SEMBUH`, `MENINGGAL`, `DIRUJUK`, `PULANG_PAKSA`, `MASIH_DIRAWAT`) di `form-contracts.ts`, `report-create.ts`, dan `report-detail.ts` (`ReportDetail`, `getReport`, `updateReport`)
- [x] Tambah dropdown **Status Keluar RS** di `/laporan/baru/report-form.tsx` dan `/laporan/[id]/edit/edit-form.tsx`

### B2. Domain Surveilans & Export Excel
- [x] Perbaiki bug double-count `leftJoin(foggingCycles)`, eksklusi `DRAFT` & `ARCHIVED_CROSS_BORDER`, pencocokan RT/RW integer kanonis, dan prioritas faskes penemu (`sourceInstitutionId → sourceFacilityName → institutionId`) di `src/lib/domain/surveillance-report.ts`
- [x] Implementasikan skeleton wilayah 0 kasus (`kelurahan` + `rtCountsByRw`) untuk drill-down `Kecamatan → Kelurahan → RW → RT` (+ daftar kasus RT), scope Puskesmas, dan tampilan khusus RS per tanggal (`institutionId OR sourceInstitutionId`)
- [x] Implementasikan `getDailyCaseReports` (5 tabel: SO vs DG incl. `> 4 Minggu`, PE vs SO dari PE `SUBMITTED`/`VERIFIED`, Tindak Lanjut, Kepulangan, Faskes Penemu bertingkat RS/Puskesmas/Luar) dengan filter opsional JK & Golongan Umur
- [x] Perbaiki `getEpiWeekReportData` (52/53 minggu ISO dinamis, `admissionDate` WIB, hapus kode unreachable), `getEndemicityStratification` (termasuk kelurahan 0 kasus `Bebas`/`Potensial`), `getPeComplianceReport` (`peDate - admissionDate`, `null` saat 0 kasus), dan `getAvailableReportYears`
- [x] Perbarui semua Excel exporter + tambah `generateDailyWorkbook` (5 sheet / per tabel, angka `0` eksplisit, blok tanda tangan) dan perbarui `/api/export/laporan/rekap/excel/route.ts`

### B3. Halaman & Komponen UI `/laporan/rekap`
- [x] Perbarui `/laporan/rekap/page.tsx` dengan kontrak URL lengkap & daftar tahun/wilayah dinamis
- [x] Pecah & redesain UI rekap sesuai `DESIGN.md` di `src/components/reports/rekap/`:
  - [x] `rekap-toolbar.tsx` (6 periode, dropdown bertingkat Kecamatan→RT, Puskesmas, cari, Excel, `SpringSheet` mobile)
  - [x] `rekap-breadcrumb.tsx` (chip navigasi + tombol Naik + shortcut `Backspace`)
  - [x] `rekap-summary-cards.tsx` (4 kartu KPI + ABJ netral saat null)
  - [x] `age-table.tsx` (mode Ringkas default + Lengkap, sticky opaque, total ikut filter, angka `0`, baris 0 kasus klik-turun, tampilan daftar RT & tampilan RS per tanggal)
  - [x] `epiweek-table.tsx` (W1–W52/53, sticky opaque, total ikut filter)
  - [x] `daily-tables.tsx` (5 tabel, chip loncat tabel, filter JK/Umur, pemilih bulan, cetak landscape + tanda tangan, angka `0`)
  - [x] `endemicity-table.tsx` & `pe-compliance-table.tsx`
- [x] Refactor `surveillance-report-view.tsx` agar state sepenuhnya diturunkan dari URL (fix bug Back/Forward)

---

## Verifikasi & Pengujian
- [x] Tambah unit test: `report-period.test.ts`, `rekap-surveillance.test.ts`, `admin-fixes.test.ts`
- [x] Lolos `npm run typecheck && npx tsc -p tsconfig.worker.json --noEmit`
- [x] Lolos `npm test`
- [x] Lolos `npx eslint` untuk semua berkas diubah/baru
- [x] Lolos `npm run build`
