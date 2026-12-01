# Checklist Perbaikan: Error #441, Hak Akses (RBAC), & Notifikasi WhatsApp Laporan

> Status pelacakan implementasi berdasarkan `plan_notif_wa_laporan.md`.
> Setiap item dicentang (`[x]`) segera setelah kode diperbaiki.

---

## Bagian 1 — Perbaikan `Minified React error #441` (Startup Schema Guard & Error Boundary)
- [x] Idempotenisasi `drizzle/0009_report_form_and_kelurahan_rtrw.sql` (`ADD COLUMN IF NOT EXISTS`, guard `pg_constraint`)
- [x] Buat `src/db/ensure-schema.ts` (startup migration + guard idempoten kolom `0009`, skip saat build/tanpa `DATABASE_URL`)
- [x] Buat `src/instrumentation.ts` (panggil `ensureDatabaseSchema()` sekali saat `NEXT_RUNTIME === 'nodejs'`)
- [x] Buat `src/app/(dashboard)/error.tsx` (error boundary di dalam layout dashboard agar navigasi tetap utuh)

---

## Bagian 2 — Audit & Perbaikan Hak Akses (RBAC) Seluruh Peran & Halaman
- [x] #1 Buka `/laporan/lintas-wilayah`, tautan di `/laporan/page.tsx` & `/laporan/[id]/page.tsx` untuk `ADMIN` & `DINKES`
- [x] #2 Izinkan `ADMIN` pada seluruh transisi status di `report-detail.ts` (`ALLOWED_TRANSITIONS` & `transitionReport`, bebaskan `assignedPuskesmasId` untuk `ADMIN`)
- [x] #3 Aktifkan aksi kasus untuk `ADMIN` di `laporan/[id]/page.tsx` & `report-split-view.tsx` + perluas `canReassign` untuk `ASSIGNED` tanpa Puskesmas
- [x] #4 Izinkan `ADMIN` pada `/tindak-lanjut/page.tsx` (`canExecute`) & `fogging.ts` (`executeFoggingCycle`)
- [x] #5 Izinkan `ADMIN` & `PUSKESMAS` pada `/pe/baru/page.tsx` & `pe.ts` (`createPe`, fallback `report.assignedPuskesmasId ?? report.institutionId`)
- [x] #6 Izinkan `ADMIN`, `DINKES`, & `PUSKESMAS` pada `mayWriteAssets` (`master.ts`) dan tampilkan tombol "Kelola Master Aset" di `/logistik/page.tsx`
- [x] #7 Ekstrak helper tunggal `reportTenantScopeSql(actor)` dan samakan scope RS/Puskesmas/Dinkes/Admin di `reports.ts`, `queries.ts`, `report-detail.ts`, `notify.ts`, dan `pe.ts`
- [x] #8 Tambah `requireRole('ADMIN', 'DINKES', 'PUSKESMAS')` di `/pe/page.tsx` dan tampilkan Edit/Hapus `PeActionToolbar` hanya bila aktor berhak (`canManagePeRow`)
- [x] #9 Tampilkan peringatan `uncoveredKelurahan` juga untuk `ADMIN` di `/dasbor/page.tsx` & `dasbor-workspace.tsx`
- [x] #10 Lengkapi `NAV.ADMIN` di `src/lib/nav.ts` & `needActionStatusesFor('ADMIN')` di `src/lib/domain/report-labels.ts`
- [x] #11 Verifikasi konsistensi seluruh matriks RBAC & tambah unit test `src/lib/__tests__/rbac-access.test.ts`

---

## Bagian 3 — Notifikasi WhatsApp Laporan (Nama Pasien, Hybrid Pintar, Log & Kirim Ulang)
- [x] Buat `src/lib/domain/wa-templates.ts` (`resolveAppOrigin`, `buildAppUrl`, `WA_EVENT_LABELS`, `formatWaWilayah`, formatter semua event dengan Nama Pasien & tanpa NIK/alamat detail/HP pasien)
- [x] Perbarui `src/lib/whatsapp.ts` (`CLUSTER_ALERT` cooldown 1 jam, `bypassCooldown`, `retryable`/`retryAfterSeconds`/`errorDetail`, `isRetryableGatewayFailure`, `extractWaErrorSummary`)
- [x] Perbarui `src/lib/queue/index.ts` & `src/worker/index.ts` (Redis heartbeat `wali-epi:worker:wa:heartbeat`, `isWaWorkerAlive()`, retryable throw pada `handleWhatsAppDispatch`, `CLUSTER_ALERT` pada `handleClusterDetector`, seluruh pesan worker memakai `wa-templates.ts` + Nama Pasien)
- [x] Perbarui `src/lib/domain/notify.ts` (`resolveWaRecipients`, log `NO_RECIPIENT_PHONE`, `dispatchWaJobDirect`, Hybrid Pintar pada `enqueueWaSafe`, real-time hasil `sendManualNotification`, `retryWaDispatch`)
- [x] Perbarui pemanggil event WA di `report-create.ts`, `report-detail.ts`, `pe.ts`, `fogging.ts`, dan `actions.ts` agar meneruskan `patientName`, `rt`, `rw`, `sourceFacilityName`
- [x] Perluas `waDispatches` di `report-detail.ts` + tambah `retryWaDispatchAction` di `(dashboard)/actions.ts`
- [x] Buat `src/components/reports/wa-dispatch-log.tsx` & perbarui `manual-notify-button.tsx` + `laporan/[id]/page.tsx`

---

## Bagian 4 — Verifikasi & Pengujian
- [x] Tambah/perluas unit test: `wa-templates.test.ts`, `whatsapp.test.ts`, `rbac-access.test.ts`
- [x] Lolos `npm run typecheck && npx tsc -p tsconfig.worker.json --noEmit`
- [x] Lolos `npm test` (9 suite, 64 tes lolos)
- [x] Lolos `npx eslint` untuk semua berkas diubah/baru (0 error, 0 warning)
- [x] Lolos `npm run build` (Next.js 16.4.6 Turbopack + `instrumentation.ts`)
