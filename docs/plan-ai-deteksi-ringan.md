# Rencana Implementasi: Sistem AI Deteksi 100% Lokal & Sangat Ringan Server (VEKTORIS Radar AI)

> **Status:** Perencanaan Teknis (siap dieksekusi bertahap)  
> **Lingkup:** DBD, GHPR (Rabies), PAGHBTB, Leptospirosis, ABJ, PE, Fogging, Logistik Vektor (Abate/Insektisida/Fogger), dan Stok VAR/SAR/SABU  
> **Prinsip Utama:** 100% Lokal (Rp 0/bulan), Zero External API, Zero PII Leakage (UU PDP), dan Ultra-Ringan untuk VPS Hemat Daya

---

## 1. Ringkasan Eksekutif & Prinsip "Sangat Ringan"

Dokumen ini merancang **VEKTORIS Radar AI** — rangkaian mesin deteksi dini epidemiologi, proyeksi tren, *smart triage*, penjaga kesalahan penginputan data, *auto-routing* wilayah, pengawasan kualitas data lapangan, asisten keputusan PE, asisten tanya-jawab lokal, OCR hasil lab/KDRS, dikte suara lapangan, dan identifikasi hewan berbisa (PAGHBTB) yang dirancang **pas dengan batas memori kontainer di `compose.yaml`**:

| Layanan (`compose.yaml`) | Batas RAM Saat Ini | Target Tambahan RAM AI | Catatan Beban |
| :--- | :---: | :---: | :--- |
| `app` (Next.js 16) | `512 MB` | **`< 2–3 MB`** | Hanya baca snapshot Redis (`< 2 ms`) + `/api/ai/triage` (`< 30 ms`, termasuk cek kesalahan input, *clinical warning signs*, & saran *auto-routing*) |
| `worker` (BullMQ) | `384 MB` | **`< 12–14 MB`** | Menjalankan `ai-radar-sweep` tiap 15 menit (target `< 100 ms` per sweep, termasuk *Endemic Channel*, proyeksi tren, logistik vektor, audit pasca-input non-PII, & *Security Behavior Guard*) |
| `postgres` (PG 18) | `384 MB` | **`< 5 MB`** | Hanya 1 tabel kecil `ai_alerts` (+ `ai_webhook_endpoints`) + query agregasi `COUNT/GROUP BY` terindeks |
| `redis` (Redis 8) | `192 MB` | **`< 1 MB`** | Menyimpan 1 JSON snapshot `wali-epi:ai:radar:v1` (TTL 10 menit) |
| Browser Petugas | — | `0 MB` di server | `Input Error Guard` (`< 5 ms`), Asisten Keputusan PE, Dikte Suara (Web Speech API), OCR (`tesseract.js` WASM), & klasifikasi foto PAGHBTB **100% client-side** |

### Larangan Arsitektur (Anti-Beban Server)

Agar server VPS tetap dingin dan stabil saat digunakan bersamaan oleh banyak Puskesmas dan Rumah Sakit, aturan berikut **wajib dipatuhi**:

- **DILARANG** menambah layanan Python, FastAPI, PyTorch, TensorFlow, Ollama, atau kontainer Docker baru.
- **DILARANG** melakukan dekripsi PII massal (`decryptPii`) di dalam `ai-radar-sweep` — seluruh analitik radar dan audit pasca-input memakai kolom agregat/non-PII dan `patientNikHash`.
- **DILARANG** menyimpan plaintext NIK, nama, atau alamat hasil dekode NIK dari `input-error-guard` ke database, Redis, `ai_alerts`, `audit_logs`, atau webhook — dekode NIK hanya hidup sementara di memori sesaat.
- **DILARANG** menghitung ulang EARS/klaster/skor risiko/proyeksi tren setiap kali user membuka `/dasbor` atau `/radar-ai` — semua tampilan membaca Redis snapshot.
- **DILARANG** memasukkan `tesseract.js` ke *initial bundle* halaman atau *server bundle* — wajib `await import('tesseract.js')` (lazy-load hanya saat klik tombol Scan).
- **DILARANG** memuat model `tessdata` dari CDN eksternal — file `ind.traineddata.gz` & `eng.traineddata.gz` (~4–6 MB) disimpan lokal di `public/ai/tessdata/`.
- **WAJIB** mengkonsolidasikan seluruh temuan kesalahan penginputan ke tabel tunggal `ai_alerts` (tidak menghidupkan tabel legacy `data_quality_alerts` yang tidak terpakai di `src/db/schema.ts` agar skema & memori tetap ramping).
- **WAJIB** membatasi jendela query analitik maksimal **90 hari** (kecuali baseline mingguan / *Endemic Channel* yang diagregasi di SQL) dan menjalankan **auto-purge** baris `ai_alerts` yang berstatus `RESOLVED` atau berusia `> 90 hari`.

---

## 2. Arsitektur Sistem & Alur Data

```mermaid
flowchart TD
    subgraph Client["Browser Petugas (0% CPU/RAM Server)"]
        OCR["Tesseract.js WASM OCR (Lazy-Load + tessdata lokal /public/ai)"]
        GUARD["Input Error Guard (<5 ms: Dekode NIK, Salah Satuan, Kronologi, 1-Klik Perbaiki)"]
        PE_ASSIST["Asisten Keputusan PE & Dikte Suara (Web Speech API)"]
        VENOM["PAGHBTB Visual-Clinical Classifier (Canvas + Bayesian Rules)"]
        UI["Kartu Dasbor AI · Halaman /radar-ai · Smart Triage & Error Banner · Tanya Data"]
    end

    subgraph App["Next.js App Container (Limit 512 MB)"]
        API["POST /api/ai/triage (Duplikat, Warning Signs, GPS/RT-RW, Auto-Routing, <30 ms)"]
        ASK["POST /api/ai/ask (Local Intent Parser, <10 ms)"]
        WH_IN["POST /api/webhooks/openwa (2-Way WA: RADAR/TANYA/AKSI/ACK)"]
        CACHE["Baca Redis Snapshot (<2 ms)"]
    end

    subgraph Worker["BullMQ Worker Container (Limit 384 MB)"]
        SWEEP["ai-radar-sweep (Tiap 15 mnt / Debounce 60 dtk)"]
        P1["Pilar 1: EARS C1-C3 · Risk Score 0-100 · Endemic Channel & Tren 2-4 Mgg · Klaster 4 Modul · Stok VAR/SAR/SABU · Logistik Vektor/Fogging"]
        EX["Deteksi Cerdas: Silent Area · SLA Risk · Multi-Hazard · Rebound · VAR Drop-Out · Perbatasan · Sarang Jentik ABJ · Audit Kesalahan Input (Auto-Resolve) · Security Guard"]
        NLG["NLG Eksekutif & Top 5 Prioritas Aksi per Role"]
        ALERT["In-App & WA Alert (Matriks Role & Hak Akses)"]
        WH_OUT["Outbound Webhook (HMAC-SHA256, antrean notification)"]
    end

    subgraph Store["PostgreSQL + Redis"]
        PG[("PostgreSQL: Query Agregasi + ai_alerts + ai_webhook_endpoints")]
        RD[("Redis: wali-epi:ai:radar:v1 + Single-Flight Lock")]
    end

    subgraph External["Sistem Pemda / Command Center / Bot (Opsional)"]
        EXT["Webhook Receiver (n8n / Telegram / Dashboard Kota)"]
    end

    OCR --> GUARD
    GUARD --> UI
    PE_ASSIST --> UI
    VENOM --> UI
    UI --> API
    UI --> ASK
    UI --> CACHE
    API --> PG
    ASK --> RD
    WH_IN --> RD
    WH_IN --> PG
    CACHE --> RD
    SWEEP --> P1
    SWEEP --> EX
    P1 --> PG
    EX --> PG
    P1 --> NLG
    EX --> NLG
    NLG --> RD
    SWEEP --> ALERT
    SWEEP --> WH_OUT
    WH_OUT --> EXT
```

### Tabel Estimasi Dampak Resource

| Komponen | Lokasi Eksekusi | RAM Server | CPU Server | Biaya API |
| :--- | :--- | :---: | :---: | :---: |
| EWS KLB, Skor Risiko, *Endemic Channel* & Tren 2–4 Mgg, Klaster 4 Modul, Prediksi Stok VAR/SAR/SABU & Logistik Vektor/Anggaran Fogging | BullMQ Worker (terjadwal + cache Redis) | `< 8 MB` | ~25–50 ms / 15 mnt | Rp 0 |
| Deteksi Cerdas (Silent Area, SLA, Multi-Hazard, Rebound, VAR Drop-Out, Perbatasan, Sarang Jentik ABJ, Kualitas Data, Audit Kesalahan Input Non-PII, *Security Guard*) | BullMQ Worker (batch yang sama) | `< 4 MB` | ~20–45 ms / 15 mnt | Rp 0 |
| NLG Ringkasan Eksekutif & Prioritas Aksi per Role | BullMQ Worker | `< 1 MB` | `< 5 ms` / 15 mnt | Rp 0 |
| Tanya Data VEKTORIS (Indonesian Intent Parser) | App (membaca Redis Snapshot) | `~0 MB` | `< 10 ms` / tanya | Rp 0 |
| Dasbor AI Card & Halaman `/radar-ai` | App (membaca Redis Snapshot) | `~0 MB` | `< 2 ms` / request | Rp 0 |
| Smart Triage (Duplikat Fuzzy, *Clinical Warning Signs*, GPS/Reverse-Polygon, RT/RW, *Auto-Routing*) | App (`POST /api/ai/triage`) | `< 2–3 MB` | `< 30 ms` / submit | Rp 0 |
| Webhook Inbound WA 2-Arah (`RADAR`/`TANYA`/`AKSI`/`ACK`/`SELESAI`) | App (`/api/webhooks/openwa`) | `~0 MB` | `< 15 ms` / perintah | Rp 0 |
| Webhook Outbound Alert AI (HMAC-SHA256, timeout 5 dtk) | BullMQ Worker (antrean `notification`) | `< 1 MB` | Asinkron (0 blokir web) | Rp 0 |
| `Input Error Guard` Pra-Simpan, Asisten Keputusan PE & Dikte Suara (Web Speech API) | **100% Browser Petugas** | **`0 MB`** | **`0%`** | Rp 0 |
| OCR Lab/KDRS (`tesseract.js` WASM + `tessdata` lokal) | **100% Browser Petugas** | **`0 MB`** | **`0%`** | Rp 0 |
| Identifikasi Hewan Berbisa PAGHBTB (Canvas + Bayesian) | **100% Browser Petugas** | **`0 MB`** | **`0%`** | Rp 0 |

---

## 3. Spesifikasi Lengkap Seluruh Mesin Deteksi & Fitur

Total terdiri dari **21 mesin deteksi analitik, validasi & triage lokal**, **4 asisten operasional lokal**, dan **3 fitur pemrosesan foto & suara 100% di browser** (**28 kapabilitas terpadu**).

### Pilar 1 — EWS KLB, Proyeksi Tren, Klaster Multi-Modul & Prediksi Logistik (`src/lib/ai/`)

1. **EWS Lonjakan KLB — CDC EARS (C1, C2, C3) & Z-Score (`ears-klb.ts`)**
   - Baseline 8 minggu bergerak per kelurahan × modul (`DBD`, `GHPR`, `PAGHBTB`, `LEPTO`).
   - Rumus C1 (baseline 7 periode tepat sebelumnya), C2 (dengan jeda guard 2 periode untuk mencegah bias lonjakan berturut-turut), dan C3 (akumulasi deviasi 3 periode terakhir) dengan ambang adaptif `mean + k * max(stddev, 0.5)`.
   - Output: `level` (`NORMAL | WATCH | ALERT | KLB_CANDIDATE`), nilai `zScore`, kasus minggu ini vs rata-rata historis.

2. **Skor Risiko Kelurahan 0–100 (`ears-klb.ts`) — *Explainable AI***
   - Setiap poin disertai daftar alasan transparan (`factors[]`) yang tampil di tooltip peta dan kartu alert:
     - Laju kasus 14 hari + lonjakan EARS: **maks 35 poin**
     - Status **ABJ terbaru**: `< 85%` (+25 poin), `85–94.9%` (+15 poin)
     - Klaster spasial aktif di kelurahan: **+20 poin**
     - Kasus berat / kematian / KLB (DSS, Lyssa, Envenomasi Berat, Lepto KLB): **+15 poin**
     - Tunggakan SLA PE / verifikasi aktif: **+5 poin**
   - Kategori: `0–29 LOW`, `30–54 MEDIUM`, `55–74 HIGH`, `75–100 CRITICAL`.

3. **Kurva *Endemic Channel* (P50/P75/P90) & Proyeksi Tren 2–4 Minggu (`trend-forecast.ts`)**
   - Mengagregasi data minggu epidemiologi (`M1–M52`) selama 3 tahun terakhir dari query SQL terindeks untuk membentuk pita ambang **P50 (median normal)**, **P75 (waspada)**, dan **P90 (siaga/KLB)** sesuai standar Kemenkes RI.
   - Menghitung proyeksi jumlah kasus **2–4 minggu ke depan** dengan metode *Double Exponential Smoothing* (Holt) ringan beserta rentang *low–high*.
   - Output: `endemicZone` (`BELOW_MEDIAN | NORMAL | WATCH | ABOVE_P90`), `forecastWeeks[]`, dan arah tren (`NAIK | STABIL | TURUN`).

4. **Klaster Spasial-Temporal Multi-Modul (`spatial-cluster.ts`)**
   - Memperluas deteksi klaster Haversine yang saat ini baru ada di DBD (`worker/index.ts`) ke seluruh 4 modul:
     - **DBD**: radius `≤ 100 m`, rentang `14 hari`
     - **GHPR**: radius `≤ 500 m`, rentang `30 hari` *(indikasi hewan penular rabies berkeliaran → alert Dinkes, Puskesmas & **DKPPP**)*
     - **Leptospirosis**: radius `≤ 300 m`, rentang `21 hari` *(fokus lingkungan/genangan/banjir)*
     - **PAGHBTB**: radius `≤ 500 m`, rentang `30 hari` *(indikasi habitat hewan berbisa berulang)*
   - Menggunakan *grid bucketing* sederhana (sel ~500m) sebelum Haversine agar kompleksitas tetap mendekati `O(n)` dan sangat cepat di server.

5. **Prediksi Stok Kritis VAR / SAR / SABU & Saran Realokasi (`stock-forecast.ts`)**
   - Menghitung laju pemakaian harian tertimbang (EMA 30 hari terakhir) per faskes dari tabel stok & mutasi (`ghprSerumStocks`).
   - Memprediksi **Days-of-Supply (DoS)**: `≤ 7 hari` (`CRITICAL`), `8–14 hari` (`HIGH`), `15–21 hari` (`MEDIUM`).
   - Deteksi batch mendekati kadaluarsa (`≤ 30 hari`).
   - **Rekomendasi Realokasi Otomatis**: memasangkan faskes berstatus kritis dengan faskes surplus di Kota Cirebon (mempertimbangkan sisa stok ≥ 30 hari di faskes donor).

6. **Prediksi Stok Logistik Vektor & Proyeksi Anggaran Fogging (`vector-logistics-forecast.ts`)**
   - Membaca stok **Abate/larvasida**, **insektisida fogging**, dan kesiapan **mesin fogger** dari tabel `assets`, lalu memadukannya dengan historis pemakaian `abateUsedKg`, `insecticideUsedLiter`, serta `totalBudget` di `fogging_cycles` dan proyeksi kasus DBD 30 hari ke depan.
   - Menghitung **Days-of-Supply (DoS)** logistik vektor (`≤ 14 hari` → alert `LOGISTICS_LOW`) dan estimasi kebutuhan bahan + **anggaran fogging 2 siklus** untuk bulan berikutnya.

### Pilar 2 — Smart Triage, Penjaga Kesalahan Penginputan & Auto-Routing Real-Time (`src/lib/ai/`)

7. **Deteksi Duplikat Fuzzy Lintas Faskes (4 Modul) (`triage-anomaly.ts`)**
   - Melengkapi cek NIK eksak (`src/lib/domain/report-nik.ts`) dengan pencocokan *fuzzy* berbasis:
     - Kecocokan `patientNikHash` eksak (prioritas tertinggi), atau
     - Jaro-Winkler nama pasien (`≥ 0.86`, dihitung sementara di memori tanpa menyimpan plaintext baru) + kecocokan kelurahan/4-digit akhir NIK/HP + selisih tanggal masuk `≤ 14 hari`.
   - **Privasi ketat (UU PDP):** bila kandidat duplikat berasal dari faskes lain, respons API **hanya** mengembalikan `{ similarityScore, reportNumberMasked, admissionDate, isCrossFacility: true }` tanpa nama lengkap, NIK, atau alamat pasien.

8. **Validasi Anomali Klinis & Skor Tanda Bahaya Klinis (*Clinical Warning Signs* — RS) (`triage-anomaly.ts`)**
   - Validasi kelengkapan & kewajaran klinis per modul:
     - **DBD**: `DSS` / trombosit kritis namun belum prioritas, atau inkonsistensi tanggal mulai sakit vs tanggal dirawat.
     - **GHPR**: Pajanan Kategori III / luka risiko tinggi namun VAR/SAR belum tercatat, atau HPR mati/hilang tanpa tindak lanjut DKPPP.
     - **PAGHBTB**: Envenomasi berat/sistemik namun SABU belum diberikan atau belum dirujuk ke RS.
     - **Leptospirosis**: Gejala berat/ikterik/riwayat banjir namun belum ditandai prioritas PE `≤ 24 jam`.
   - **Skor Tanda Bahaya Klinis (WHO/Kemenkes)**: menilai kombinasi parameter yang sudah diinput untuk menandai eskalasi prioritas verifikasi & akselerasi PE `≤ 24 jam`:
     - **DBD**: trombosit `< 50.000` + hematokrit `≥ 45%` + perdarahan/syok/hepatomegali → risiko tinggi DSS.
     - **Leptospirosis**: `symJaundice` + `symAnuriaAlogoria` / `symRenalFailure` / `symCoughBlood` → suspek *Weil's Disease*.
     - **PAGHBTB**: envenomasi sistemik/berat → prioritas penanganan & pemantauan SABU.

9. **Validasi Point-in-Polygon GPS, Reverse-Kelurahan & Koreksi Koordinat (`spatial-cluster.ts`)**
   - Algoritma **Ray Casting** ringan terhadap `BoundaryGeoJson` di tabel `kelurahan` untuk memberi peringatan non-blocking bila pin GPS berada di luar poligon kelurahan yang dipilih.
   - **Deteksi Salah Koordinat**: menangkap *Swapped Lat/Lng* (`lat ~108.55, lng ~-6.71`), lupa tanda minus (`lat > 0` di wilayah Cirebon), dan *Null Island* `(0, 0)`.
   - **Reverse Point-in-Polygon**: otomatis menebak kelurahan/kecamatan yang sebenarnya dari pin GPS beserta perkiraan jarak meleset & tombol saran koreksi 1-klik.

10. **Deteksi & Koreksi Kesalahan Penginputan Data Real-Time Pra-Simpan (`input-error-guard.ts`)**
    - Berjalan sebagai modul ***isomorphic* Pure TS** (`< 5 ms` instan di browser dengan `0 MB` RAM server, serta verifikasi lintas-master di `POST /api/ai/triage`), melengkapi validasi Zod dasar dengan 6 kelompok pemeriksaan:
      - **Dekode & Cross-Check Struktur NIK 16 Digit (Permendagri — 100% di memori, 0 PII tersimpan)**: memverifikasi kode tanggal lahir (`DDMMYY`) & jenis kelamin (`DD + 40` untuk perempuan) terhadap `patientBirthDate`/`patientAge`/`patientGender`, mendeteksi NIK placeholder (`0000...`, `1111...`, `1234...`) & tanggal lahir mustahil, serta memberi peringatan lunak bila kode wilayah bukan `3274xx` (Kota Cirebon) agar petugas memastikan KTP vs domisili aktual / jalur `CROSS_BORDER`.
      - **Placeholder & Kewajaran Demografi**: menandai nama/alamat dummy (`test`, `tes`, `anonim`, `xxx`, `---`, angka saja), nomor HP digit berulang, selisih `patientAge` vs `patientBirthDate > 1 tahun`, umur ekstrem (`> 110 th`), atau usia anak (`< 5 th`) dengan pekerjaan dewasa.
      - **Kronologi Tanggal & Salah Ketik Tahun (4 Modul + PE + Fogging)**: menangkap urutan tanggal terbalik (`symptomOnsetDate > admissionDate`, `diagnosisDate < symptomOnsetDate`, `dischargeDate < diagnosisDate`, `peDate < admissionDate` di DBD; `treatmentDate/administeredAt < incidentAt` & dosis VAR `H7 < H0` di GHPR; `treatmentDate/antivenomAdministeredAt < incidentAt` di PAGHBTB; `admissionDate/outcomeDate/medicationDate/peDate < onsetDate` di Lepto; `executedAt < admissionDate` di Fogging) serta jeda ekstrem (`> 30 hari` onset→dirawat atau typo tahun).
      - **Salah Satuan, Salah Nol & Kontradiksi Numerik/Terapi**:
        - Trombosit DBD/Lepto `1–999` → tawaran **1-klik `× 1.000`** (`85 → 85.000 /µL`); `> 1.000.000` → peringatan kelebihan nol.
        - Hematokrit `< 10%` atau `> 75%` (`4.2 → 42%`), serta cek format/rentang fisiologis lab Lepto (`labLeukocyte`, `labBilirubin`, `labCreatinine`, `labSgotSgptMax`).
        - GHPR: `varGiven = true` tapi `varRegimen = 'NONE'`; `sarGiven = true` tanpa detail `sarType`/`sarDate`/`sarDose`; `KATEGORI_1` diberi `SAR`; `animalType = 'LAINNYA'` tanpa `animalTypeOther`.
        - PAGHBTB: `antivenomGiven = true` dengan `antivenomVialCount` kosong/`0` atau `> 20` vial; `antivenomTotalVials < antivenomVialCount`; `biteCount > 20`.
        - ABJ & PE: kontradiksi `housesPositive > 0` tapi `containersPositive = 0` (atau sebaliknya); `housesPositive > housesInspected` / `containersPositive > containersInspected` pada PE; `abateDistributed = true` dengan `abateGram = 0` atau `> 50.000 g`; `housesInspected > 500` untuk 1 PE fokus.
        - Fogging: `status = 'DONE'` tanpa `executedAt`, `insecticideUsedLiter = 0` atau `> 100 L`, `abateUsedKg > 50 kg`. *(Catatan: tidak perlu cek mismatch `totalBudget` karena `src/lib/domain/fogging.ts` sudah menghitung `totalBudget` otomatis di server).*
        - Stok VAR/SAR/SABU: `expiryDate` sudah lewat saat tambah batch baru atau `> 10 tahun` ke depan (typo tahun); `SAR` tanpa `sarSubtype` (atau non-SAR dengan `sarSubtype` terisi); lonjakan mutasi `> 10×` median historis.
      - **Hierarki Wilayah & Batas RT/RW**: validasi pasangan `kelurahan ↔ kecamatan ↔ kota` terhadap `wilayah_master`/`kelurahan`, cek nomor RT/RW terhadap `kelurahan.rtCountsByRw`, dan deteksi salah jalur `CROSS_BORDER`.
      - **Tingkat Severitas & Kebijakan Simpan (*Soft-Block* vs *Non-Blocking*)**:
        - `CRITICAL_ERROR`: memunculkan konfirmasi wajib (*Soft-Block*) dengan tombol **"Perbaiki Otomatis (1-Klik)"** atau **"Tetap Simpan dengan Alasan"** (alasan dicatat ke `audit_logs`, tidak pernah memblokir pelaporan darurat klinis).
        - `WARNING`: tampil inline *non-blocking* agar petugas dapat meninjau tanpa menghambat alur kerja.

11. **AI Auto-Routing & Saran Koreksi Wilayah/Puskesmas (`auto-routing.ts`)**
    - Mencegah penolakan berulang `PUSKESMAS_REJECTED` (`OUT_OF_AREA` / `WRONG_DATA`) dengan menggabungkan:
      - *Reverse Point-in-Polygon* dari pin GPS pasien,
      - *Fuzzy token matching* teks alamat terhadap master `kelurahan`, dan
      - Pola koreksi wilayah yang pernah berhasil di `entity_history`.
    - Menampilkan saran transparan *"Wilayah Puskesmas X (Kel. Y — keyakinan NN%)"* disertai tombol **1-klik Disposisi/Re-assign** untuk analis Dinkes.

### Pilar 3 — Deteksi Tambahan Epidemiologi, Entomologi, Kualitas Data & Keamanan (`src/lib/ai/extra-detectors.ts`)

12. **Silent Area / Under-Reporting Faskes**
    - Membandingkan rata-rata pelaporan 90 hari RS/Puskesmas dengan 14–30 hari terakhir ketika kelurahan di sekitarnya justru mengalami kenaikan kasus → mendeteksi potensi keterlambatan input atau *blind spot* surveilans.

13. **Prediksi Dini Risiko Keterlambatan SLA**
    - Memprediksi laporan DBD/GHPR/Lepto yang berisiko melewati batas **24 jam (terima tugas)** atau **72 jam (selesai PE)** sebelum waktu habis, berdasarkan rasio antrean aktif Puskesmas dan median waktu respons historis 30 hari Puskesmas tersebut.

14. **Korelasi Multi-Hazard Lingkungan**
    - Mendeteksi kelurahan dengan kombinasi **ABJ `< 95%` + kasus DBD meningkat + kasus Leptospirosis aktif** dalam 30 hari → rekomendasi intervensi sanitasi & PSN terpadu untuk **Dinkes Linsek**.

15. **Deteksi "Fogging / Intervensi Tidak Efektif" (Rebound Focus — DBD)**
    - Mendeteksi radius `≤ 150 m` (atau kelurahan sama) yang **sudah menjalani Fogging Siklus 1–2**, namun masih memunculkan kasus DBD baru dalam **14–45 hari** pasca-fogging atau ABJ tetap `< 95%`.
    - Rekomendasi otomatis: *audit ulang PSN/abatisasi & evaluasi resistensi insektisida*, bukan sekadar fogging berulang.

16. **Prediksi Risiko "Putus Dosis VAR" (Drop-Out Predictor — GHPR)**
    - Menilai risiko putus jadwal VAR (`H7`, `H21`, `H28`) terutama pada pasien Kategori III / luka risiko tinggi berdasarkan: dosis sebelumnya terlambat `≥ 1 hari`, belum ada konfirmasi H-1, atau status lintas wilayah/jarak jauh.
    - Dilengkapi tombol cepat 1 klik menuju pengiriman WA pengingat pasien (menggunakan modal Kirim WA manual yang sudah ada).

17. **Deteksi Lonjakan Perbatasan / Kasus Impor Lintas Wilayah**
    - Memanfaatkan data `CROSS_BORDER` dari 4 modul: bila `≥ 3` kasus dalam 14 hari berasal dari kabupaten/kota/kecamatan tetangga yang sama, sistem menerbitkan **Alert Risiko Perbatasan** ke kelurahan perbatasan terkait dan **Dinkes Linsek**.

18. **AI Intelijen Sarang Jentik per Kelurahan (*Container Breeding Intelligence* — ABJ)**
    - Menganalisis `abj_surveys.container_breakdown` per kelurahan untuk memetakan **Top-3 jenis TPA/sarang jentik dominan** (dalam vs luar rumah) dan menghasilkan saran edukasi PSN 3M yang spesifik per kelurahan, bukan generik.

19. **Deteksi Anomali Kualitas Data Lapangan (ABJ Kontradiktif & GPS Duplikat)**
    - **ABJ Kontradiktif**: menandai survei ABJ yang dilaporkan `100%` (bebas jentik) di kelurahan yang justru sedang berstatus `HIGH`/`CRITICAL` DBD atau punya klaster aktif dalam 30 hari terakhir.
    - **GPS Duplikat / Static Pin**: menandai bila `≥ 4` laporan PE/ABJ berbeda memakai koordinat `(lat, lng)` identik hingga 5 desimal (`~1 m`) — indikasi input titik kantor/default, bukan koordinat lapangan.

20. **Audit Pasca-Input Kesalahan Data & Antrean Perbaikan Otomatis (`INPUT_DATA_ERROR`)**
    - Pemindaian berkala di `ai-radar-sweep` (jendela 30–90 hari, **0 dekripsi PII**) untuk menangkap laporan yang terlanjur tersimpan dengan anomali input non-PII serta pola penolakan berulang `rejectionCategory = 'WRONG_DATA'`.
    - Menghitung **Skor Kualitas Input Faskes (0–100)**, menampilkan tab **Kesalahan Input & Koreksi** di `/radar-ai` dengan tombol **"Buka & Perbaiki"** langsung ke halaman edit laporan terkait, serta **Auto-Resolve otomatis** ketika data laporan diperbaiki.

21. **Deteksi Anomali Keamanan & Akses PII (*Security Behavior Guard* — Super Admin)**
    - Memindai `audit_logs` & `cross_border_referrals.failedPinAttempts` secara berkala di worker untuk mendeteksi akses/ekspor detail pasien massal di luar jam kerja atau lonjakan percobaan PIN gagal pada rujukan lintas wilayah → menerbitkan alert `SECURITY_ANOMALY` **khusus Super Admin (`ADMIN`)**.

### 4 Asisten Operasional (100% Lokal)

22. **Ringkasan Eksekutif AI — NLG Deterministik Lokal (`src/lib/ai/nlg-summary.ts`)**
    - Merangkai narasi Bahasa Indonesia baku khas Dinas Kesehatan: Status Kewaspadaan Kota (`AMAN`, `WASPADA`, `SIAGA`, `KLB / KRITIS`), 3 kelurahan prioritas + faktor penyebab, **proyeksi tren 2–4 minggu & posisi *Endemic Channel***, klaster aktif, prediksi stok kritis VAR/SAR/SABU + **status logistik vektor**, *silent area*, rebound fogging, **jumlah temuan kesalahan input menunggu koreksi**, serta rekomendasi aksi 24–72 jam ke depan.
    - **0 PII pasien**, siap tombol **Salin Briefing WA** dan **Kirim Ringkasan ke WA** (khusus Dinkes/Admin).

23. **"Tanya Data VEKTORIS" (`src/lib/ai/local-qa.ts` + `POST /api/ai/ask`)**
    - Kotak tanya-jawab Bahasa Indonesia langsung di `/radar-ai`, berbasis **Indonesian Intent & Entity Parser** (normalisasi sinonim + pencocokan kelurahan/modul/stok + template jawaban dari Redis Snapshot).
    - Contoh pertanyaan:
      - *"Kelurahan mana paling rawan DBD?"*
      - *"Bagaimana proyeksi tren DBD 2 minggu ke depan?"*
      - *"Stok VAR, SABU, abate, atau insektisida fogging mana yang mau habis?"*
      - *"Sarang jentik paling banyak di kelurahan X apa?"*
      - *"Ada klaster rabies bulan ini?"*
      - *"Puskesmas mana yang SLA-nya berisiko telat?"*
      - *"Ada fogging yang kasusnya muncul lagi?"*
      - *"Mana pasien GHPR yang berisiko putus VAR?"*
      - *"Ada laporan yang salah input atau perlu diperbaiki?"* / *"Faskes mana yang paling banyak salah input?"*
    - Latensi **`< 10 ms`**, **nol halusinasi**, **0 PII**, **Rp 0**.

24. **Daftar "Prioritas Aksi Cerdas Hari Ini" per Role (`src/lib/ai/priority-actions.ts`)**
    - Mengubah seluruh temuan AI menjadi **Top 5 tindakan terurut urgensi** sesuai role yang login:
      - **Dinkes / Super Admin**: KLB & lonjakan proyeksi tren, rekomendasi **1-klik re-assign wilayah**, realokasi stok kritis VAR/SAR/SABU & **logistik vektor**, rebound fogging, faskes dengan error input tinggi, kualitas ABJ/GPS, silent area, dan **`SECURITY_ANOMALY` (khusus Super Admin)**.
      - **Puskesmas**: Prediksi telat SLA, **antrean koreksi PE/ABJ/GPS/RT-RW**, putus dosis VAR, klaster wilayah kerja, fogging rebound, dan **kesiapan stok logistik fogging** di wilayahnya.
      - **Rumah Sakit**: **Kasus dengan *Clinical Warning Signs***, **antrean koreksi lab/tanggal/alamat**, dugaan duplikat lintas faskes, kelengkapan terapi (SAR/SABU), dan silent area bila pelaporan menurun.
      - **DKPPP**: Klaster GHPR `≤ 500 m`, HPR mati/hilang tanpa tindak lanjut observasi 14 hari.
      - **Dinkes Linsek**: Korelasi multi-hazard lingkungan (ABJ + DBD + Lepto) & lonjakan kasus perbatasan.

25. **AI Asisten Keputusan PE/Fogging & Draf Kesimpulan Resmi Kemenkes (`src/lib/ai/pe-decision-assistant.ts`)**
    - **100% di browser petugas (`0 MB` server)**: *rule-engine* pedoman Kemenkes RI yang membaca indikator `ABJ`, `HI`, `CI`, `BI`, `otherFeverCasesCount`, dan jenis TPA dominan dari formulir PE.
    - Otomatis menyarankan keputusan intervensi (**Fogging fokus 2 siklus** vs **PSN 3M + abatisasi**) serta menyusun **draf teks `conclusion` & `recommendation` baku** siap edit 1-klik untuk PDF resmi ke Kadinkes/Camat/Lurah.

### Pilar 4 — Fitur Foto & Suara 100% Client-Side di Browser (0% Beban Server)

26. **AI OCR Scan Hasil Lab / Form KDRS (`src/lib/ai/lab-ocr-parser.ts` + `src/components/ai/lab-ocr-scanner.tsx`)**
    - Menggunakan `tesseract.js` yang **di-import secara dinamis** hanya saat petugas menekan tombol *"Scan Foto Hasil Lab / KDRS"*.
    - File worker & model ringan `ind.traineddata.gz` + `eng.traineddata.gz` (~4–6 MB) disajikan lokal dari `public/ai/tessdata/` sehingga bekerja **100% offline/intranet**.
    - Pra-pemrosesan ringan via HTML5 Canvas (grayscale + *contrast boost* + resize maks 1600 px) agar hasil OCR tajam dan cepat di HP petugas.
    - Parser Regex/NLP Indonesia mengekstrak: **NIK 16 digit**, **Nama Pasien**, **Tanggal Periksa/Dirawat**, **Trombosit**, **Hematokrit**, **Leukosit**, **NS1**, **IgM/IgG Dengue**, dan **RDT Leptospira**, lengkap dengan tingkat keyakinan.
    - **Gerbang Validasi Pasca-OCR**: seluruh nilai hasil OCR otomatis dilewatkan ke **`input-error-guard.ts`** sebelum tombol *"Terapkan ke Formulir"* aktif agar salah baca angka/desimal OCR (`O` vs `0`, koma hilang) langsung disorot beserta saran perbaikannya.

27. **Asisten Identifikasi Hewan Berbisa PAGHBTB (`src/lib/ai/venomous-classifier.ts` + `src/components/ai/venomous-identifier.tsx`)**
    - **100% di browser petugas tanpa GPU**: ekstraksi fitur warna dominan/kontras/pola lokal dari foto via Canvas + 3 ciri cepat (bentuk/pola/habitat) + sindrom klinis gigitan Kemenkes RI (hemotoksik / neurotoksik / sitotoksik lokal).
    - Pemetaan Bayesian/bobot transparan ke spesies berbisa utama Jawa Barat/Cirebon (*Trimeresurus albolabris*, *Calloselasma rhodostoma*, *Naja sputatrix*, *Bungarus candidus*, kalajengking, kelabang, tawon/lebah).
    - Menampilkan **Top-3 dugaan spesies**, cakupan **SABU Polivalen (Biosave)**, saran penanganan awal Kemenkes RI, **disclaimer medis wajib**, dan tombol *"Isi ke Form PAGHBTB"*.

28. **Dikte Suara Lapangan (*Voice-to-Form* — Web Speech API `id-ID`, `src/components/ai/voice-dictation-button.tsx`)**
    - **100% di browser petugas (`0 MB` server, Rp 0)**: tombol mikrofon opsional untuk mendiktekan catatan PE, kronologi kejadian GHPR/PAGHBTB, maupun pertanyaan di *"Tanya Data VEKTORIS"* menggunakan Web Speech API Bahasa Indonesia (`id-ID`).
    - Menggunakan deteksi fitur otomatis (`SpeechRecognition` / `webkitSpeechRecognition`) sehingga tombol otomatis tersembunyi rapi bila browser/perangkat petugas tidak mendukung.

---

## 4. Desain Database, Index & Cache Redis

### Tabel Baru: `ai_alerts` (`src/db/schema.ts` + migrasi Drizzle)

```sql
CREATE TABLE IF NOT EXISTS ai_alerts (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    alert_key       text NOT NULL,         -- unik per kategori+target+hari untuk deduplikasi 24 jam
    category        text NOT NULL,         -- KLB_ANOMALY | CLUSTER_MULTI | STOCK_CRITICAL | LOGISTICS_LOW | SILENT_FACILITY | SLA_RISK | MULTI_HAZARD | FOGGING_REBOUND | VAR_DROPOUT | CROSS_BORDER_SURGE | DATA_QUALITY | INPUT_DATA_ERROR | SECURITY_ANOMALY
    program         text NOT NULL,         -- DBD | GHPR | PAGHBTB | LEPTO | ALL
    severity        text NOT NULL,         -- LOW | MEDIUM | HIGH | CRITICAL
    entity_type     text,                  -- REPORT_RS | REPORT_PE | ABJ_SURVEY | GHPR_REPORT | PAGHBTB_REPORT | LEPTO_REPORT | FOGGING_CYCLE | GHPR_SERUM_STOCK | ASSET
    entity_id       uuid,                  -- referensi non-PII untuk deep-link "Buka & Perbaiki" dan auto-resolve
    kelurahan       text,
    institution_id  uuid REFERENCES institutions(id) ON DELETE SET NULL,
    title           text NOT NULL,
    summary         text NOT NULL,
    factors_json    jsonb NOT NULL DEFAULT '[]'::jsonb,
    status          text NOT NULL DEFAULT 'ACTIVE', -- ACTIVE | ACKNOWLEDGED | RESOLVED
    notified_at     timestamptz,
    acknowledged_by text,
    acknowledged_at timestamptz,
    created_at      timestamptz NOT NULL DEFAULT now(),
    updated_at      timestamptz NOT NULL DEFAULT now(),
    UNIQUE (alert_key)
);

CREATE INDEX IF NOT EXISTS ai_alerts_status_severity_idx
    ON ai_alerts (status, severity, created_at DESC);
CREATE INDEX IF NOT EXISTS ai_alerts_inst_program_idx
    ON ai_alerts (institution_id, program, status);
CREATE INDEX IF NOT EXISTS ai_alerts_entity_status_idx
    ON ai_alerts (entity_type, entity_id, status);
```

> **Catatan Konsolidasi:** Seluruh alert kesalahan penginputan dan kualitas data dikonsolidasikan ke tabel tunggal **`ai_alerts`** (tidak memakai tabel legacy `data_quality_alerts` yang belum terpakai di `src/db/schema.ts`).

### Strategi Cache Redis (`src/lib/domain/ai-radar.ts`)

| Key Redis | TTL | Isi & Kegunaan |
| :--- | :---: | :--- |
| `wali-epi:ai:radar:v1` | `600 s` (10 mnt) | Snapshot lengkap hasil sweep kota (tanpa PII) |
| `wali-epi:ai:radar:lock` | `60 s` | *Single-flight lock* agar tidak terjadi komputasi ganda / *cache stampede* |
| `wali-epi:ai:radar:debounce` | `60 s` | Penahan pemicu sweep ulang ketika banyak laporan masuk berurutan |

### Aturan Query Ringan PostgreSQL

- Hanya memakai agregasi `COUNT(*) ... GROUP BY` berbatas waktu (`>= now() - interval '90 days'`).
- Tidak melakukan `JOIN` teks bebas berat atau `decryptPii` pada saat sweep.
- Setiap sweep menjalankan pembersihan ringan: hapus `ai_alerts` dengan `created_at < now() - interval '90 days'`.

---

## 5. Integrasi Notifikasi In-App & WhatsApp Otomatis

Menggunakan jalur resmi yang sudah ada (`insertNotifications`, `enqueueWaSafe`, `wa-templates.ts`) sehingga **100% patuh terhadap Matriks Role & Hak Akses** (`notif_<mod>:view` & `wa_<mod>:view`):

| Kategori Alert AI | Ambang Kirim Otomatis | Role Sasaran (jika aktif di Matriks) | Deduplikasi |
| :--- | :--- | :--- | :---: |
| `KLB_ANOMALY` | `HIGH` / `CRITICAL` | Dinkes + Puskesmas wilayah | 1× / 24 jam |
| `CLUSTER_MULTI` (DBD/Lepto/PAGHBTB) | `HIGH` / `CRITICAL` | Dinkes + Puskesmas wilayah | 1× / 24 jam |
| `CLUSTER_MULTI` (GHPR ≤500m) | `HIGH` / `CRITICAL` | Dinkes + Puskesmas wilayah + **DKPPP** | 1× / 24 jam |
| `STOCK_CRITICAL` | DoS `≤ 7 hari` | Dinkes + faskes kritis terkait | 1× / 24 jam |
| `LOGISTICS_LOW` (Abate/Insektisida/Fogger) | DoS `≤ 14 hari` | Dinkes + Puskesmas terkait | 1× / 48 jam |
| `FOGGING_REBOUND` | `HIGH` | Dinkes + Puskesmas wilayah | 1× / 48 jam |
| `VAR_DROPOUT` | Risiko tinggi (`H7/H21/H28`) | Puskesmas wilayah *(pasien tetap via klik manual)* | 1× / 24 jam |
| `CROSS_BORDER_SURGE` | `≥ 3 kasus / 14 hari` | Dinkes + **Dinkes Linsek** | 1× / 24 jam |
| `MULTI_HAZARD` | ABJ `<95%` + DBD↑ + Lepto | Dinkes + Puskesmas wilayah + **Dinkes Linsek** | 1× / 48 jam |
| `SLA_RISK` | Prediksi telat | Puskesmas terkait (Dinkes bila kritis) | 1× / 24 jam |
| `INPUT_DATA_ERROR` | In-App real-time (`CRITICAL_ERROR`/`WARNING`); WA hanya rekap bila **`≥ 3` laporan salah input belum diperbaiki `> 24 jam`** | Faskes penginput + antrean `/radar-ai` *(rekap Dinkes bila berulang)* | 1× / 24 jam *(anti-spam)* |
| `SILENT_FACILITY` & `DATA_QUALITY` | `MEDIUM` / `HIGH` | Dinkes (In-App utama; WA hanya bila `HIGH`) | 1× / 72 jam |
| `SECURITY_ANOMALY` | `HIGH` / `CRITICAL` | **Khusus Super Admin (`ADMIN`)** *(In-App + WA bila `CRITICAL`)* | 1× / 24 jam |

Event kind baru di `src/lib/domain/wa-templates.ts`: `AI_EWS_ALERT` (dengan sapaan dan judul otomatis menyesuaikan role penerima, **tanpa PII pasien**).

---

## 5B. Webhook 2-Arah & Outbound Integrasi (Ringan & Aman)

Memastikan seluruh ekosistem webhook — **inbound WhatsApp (OpenWA)** maupun **outbound integrasi eksternal** — berfungsi penuh tanpa menambah kontainer baru atau membebani RAM VPS.

### A. Webhook Inbound WhatsApp 2-Arah (`/api/webhooks/openwa` + `src/lib/domain/wa-reply-handler.ts`)
- Memanfaatkan jalur OpenWA existing (`session.status`, `message.ack`, `message.failed`, `message.received`) beserta verifikasi secret, idempotensi, dan logging `wa_webhook_events` yang sudah berjalan.
- **Perintah Interaktif Eksplisit** — hanya diproses dari nomor HP akun user aktif & disetujui (`APPROVED`), dengan **RBAC & tenant isolation penuh** dan aturan anti-false-positive (pesan obrolan biasa tidak pernah memicu balasan):
  - `RADAR` / `RINGKASAN` → membalas ringkasan eksekutif NLG lokal sesuai role/wilayah petugas (`< 10 ms` dari Redis snapshot, 0 PII).
  - `TANYA <pertanyaan>` → memanggil `local-qa.ts` (*Tanya Data VEKTORIS*) dan membalas jawaban terverifikasi via WA (mencakup status laporan salah input, stok logistik vektor Abate/insektisida, sarang jentik dominan, serta proyeksi tren — tetap 0 PII dan patuh RBAC; `SECURITY_ANOMALY` hanya tampil untuk Super Admin).
  - `AKSI` / `PRIORITAS` → membalas **Top 5 Prioritas Aksi Cerdas Hari Ini** khusus role/wilayah petugas (termasuk antrean koreksi kesalahan input faskes & `SECURITY_ANOMALY` khusus Super Admin).
  - `ACK <kode_alert>` / `SELESAI <kode_alert>` (atau *quoted reply* langsung ke pesan `AI_EWS_ALERT`) → otomatis memperbarui status `ai_alerts` menjadi `ACKNOWLEDGED` / `RESOLVED` dan mencatat audit log.
- **Kompatibilitas Anti-Ban (`src/lib/openwa-webhook.ts`)**:
  - Hanya `AI_EWS_ALERT` berlevel **`CRITICAL`** yang dimasukkan ke jalur `URGENT_ALERT_EVENTS` (bypass *quiet hours*).
  - Level `HIGH` / `MEDIUM` tetap patuh pada *quiet hours* (21.00–06.00 WIB), batas harian, dan `autoSuppress` anti-ban.
  - Sinkronisasi status pengiriman (`message.ack` → `DELIVERED`/`READ`, `message.failed` → `FAILED`) tetap berlaku untuk seluruh pesan `AI_EWS_ALERT`.

### B. Webhook Outbound Alert AI (Push Real-Time ke Sistem Pemda / Command Center / Bot)
- Konfigurasi di **`/pengaturan`** (bagian **Webhook AI & Integrasi**): simpan maks **5 endpoint aktif** (tabel ringan `ai_webhook_endpoints` atau entri `system_settings` terenkripsi) dengan kolom:
  - `name`, `url` (`https://` wajib di produksi), `secretEncrypted` (AES-256-GCM via `encryptSettingValue`),
  - `events[]` (filter kategori alert), `minSeverity` (`MEDIUM | HIGH | CRITICAL`), `isActive`,
  - `consecutiveFailures`, `pausedUntil`, `lastDeliveryAt`, `lastStatusCode`, plus tombol **Uji Webhook (Test Ping)** & log 20 pengiriman terakhir.
- **Keamanan & Privasi**:
  - Perlindungan SSRF penuh menggunakan **`safeFetch`** (`src/lib/security-server.ts`).
  - Header tanda tangan standar anti-replay:
    - `X-Vektoris-Signature: sha256=<HMAC-SHA256(timestamp + "." + rawBody, secret)>`
    - `X-Vektoris-Event: ai_alert.created` (atau `ai_alert.test`)
    - `X-Vektoris-Delivery-Id: <uuid>`
    - `X-Vektoris-Timestamp: <unix_ms>`
  - **Payload 100% Zero PII**: hanya memuat `alertKey`, `category`, `program`, `severity`, `kelurahan`, `kecamatan`, `riskScore`, `factors`, `summary`, `createdAt`, dan tautan internal `/radar-ai`.
- **Sangat Ringan & Anti-Macet**:
  - Dikirim asinkron melalui **antrean BullMQ `notification`** yang sudah ada (0 kontainer baru, 0 blokir request web).
  - Timeout ketat **`5 detik`**, retry eksponensial maks **`3×`**, dan **circuit breaker otomatis** (*auto-pause* bila gagal `5×` berturut-turut sehingga endpoint yang mati tidak membebani worker).

### C. Monitoring Kesehatan Webhook OpenWA di `/radar-ai`
- Memanfaatkan `waSessionState` dan `waWebhookEvents` yang sudah ada di `src/lib/openwa-webhook.ts` untuk menampilkan indikator kesehatan webhook:
  - Peringatan bila sesi OpenWA berstatus `disconnected` / `qr` / `logged_out`.
  - Peringatan bila tidak ada event `message.ack` selama `> 24 jam` padahal ada pengiriman WA aktif (tanda URL webhook OpenWA putus atau secret tidak cocok).

---

## 6. Keamanan, Privasi (UU PDP) & Tenant Isolation

- **Tenant Isolation Fail-Closed**: `getAiRadarSnapshotForActor(actor)` memfilter ketat snapshot sebelum dikirim ke client:
  - `DINKES` / `SUPER_ADMIN` / `DINKES_LINSEK`: seluruh kelurahan & faskes kota.
  - `DKPPP`: fokus temuan `GHPR` (klaster ≤500m, observasi HPR, risiko putus VAR).
  - `PUSKESMAS` / `RUMAH_SAKIT`: hanya kelurahan/faskes miliknya (`actor.institutionId` wajib ada; bila kosong, mengembalikan array kosong).
- **Zero PII in AI Layer**: snapshot Redis, `ai_alerts`, NLG Briefing, dan **Tanya Data VEKTORIS** tidak menyimpan nama, NIK, atau nomor HP pasien.
- **Privasi Dekode NIK & Audit Kesalahan Input**: dekode struktur NIK 16 digit dijalankan 100% sementara di memori browser atau request triage (tidak pernah disimpan); kolom `factors_json` pada `INPUT_DATA_ERROR` hanya berisi kode aturan, nama field, dan saran koreksi generik (**0 PII**). Antrean perbaikan terisolasi ketat per `actor.institutionId`, sedangkan alasan override *Soft-Block* dicatat di `audit_logs` tanpa menyalin plaintext NIK.
- **Akses Khusus Keamanan**: alert `SECURITY_ANOMALY` (*Security Behavior Guard*) hanya dapat dibaca oleh role `SUPER_ADMIN` (`ADMIN`).
- **CSP Ketat (`src/proxy.ts`)**: hanya menambahkan `'wasm-unsafe-eval'` pada `script-src`, `worker-src 'self' blob:`, dan `connect-src 'self' blob:` (tidak membuka domain internet mana pun; Web Speech API tidak memerlukan pelonggaran `connect-src`).

---

## 7. Roadmap Implementasi Bertahap (Checklist Eksekusi)

### Fase 1 — Mesin Pure TS (`src/lib/ai/`)
- [ ] `[NEW]` `src/lib/ai/types.ts` — tipe & kontrak terstandar seluruh snapshot AI, *Input Error Guard*, *Endemic Channel*, dan *Auto-Routing*
- [ ] `[NEW]` `src/lib/ai/ears-klb.ts` — CDC EARS C1/C2/C3, Z-Score, Skor Risiko 0–100 + *explainable factors*
- [ ] `[NEW]` `src/lib/ai/trend-forecast.ts` — *Endemic Channel* (P50/P75/P90) 3 tahun & proyeksi tren *Double Exponential Smoothing* (Holt) 2–4 minggu
- [ ] `[NEW]` `src/lib/ai/spatial-cluster.ts` — grid-bucketed Haversine 4 modul + Ray Casting Point-in-Polygon + deteksi *Swapped Lat/Lng*/lupa minus/*Null Island* + Reverse Point-in-Polygon
- [ ] `[NEW]` `src/lib/ai/stock-forecast.ts` — EMA 30h Days-of-Supply VAR/SAR/SABU, kadaluarsa ≤30h, realokasi surplus→kritis
- [ ] `[NEW]` `src/lib/ai/vector-logistics-forecast.ts` — Days-of-Supply Abate/insektisida/fogger (`assets` + `fogging_cycles`) & proyeksi anggaran fogging 2 siklus
- [ ] `[NEW]` `src/lib/ai/triage-anomaly.ts` — duplikat fuzzy Jaro-Winkler lintas faskes + aturan klinis 4 modul + **Skor *Clinical Warning Signs*** (DSS/Weil's/PAGHBTB berat)
- [ ] `[NEW]` `src/lib/ai/input-error-guard.ts` — *isomorphic Pure TS* penjaga kesalahan input (dekode NIK 0 PII, placeholder, kronologi 4 modul+PE+Fogging, salah satuan & 1-klik perbaikan, kontradiksi terapi/ABJ/PE/Stok, batas RT/RW)
- [ ] `[NEW]` `src/lib/ai/auto-routing.ts` — rekomendasi 1-klik Puskesmas/Kelurahan (Reverse Point-in-Polygon + fuzzy alamat + historis `entity_history`)
- [ ] `[NEW]` `src/lib/ai/extra-detectors.ts` — Silent Area, SLA Predictor, Multi-Hazard, Fogging Rebound, VAR Drop-Out, Lonjakan Perbatasan, Intelijen Sarang Jentik ABJ, Kualitas ABJ/GPS, Audit Pasca-Input `INPUT_DATA_ERROR` (Skor Kualitas Faskes), dan *Security Behavior Guard* (`SECURITY_ANOMALY`)
- [ ] `[NEW]` `src/lib/ai/nlg-summary.ts` — NLG Bahasa Indonesia resmi Dinkes (0 PII, mencakup tren, logistik vektor & antrean koreksi input)
- [ ] `[NEW]` `src/lib/ai/local-qa.ts` — Intent & Entity Parser "Tanya Data VEKTORIS" (termasuk intent kesalahan input, logistik vektor, sarang jentik & proyeksi tren)
- [ ] `[NEW]` `src/lib/ai/priority-actions.ts` — Top 5 Prioritas Aksi Cerdas per Role (termasuk `SECURITY_ANOMALY` khusus Super Admin)
- [ ] `[NEW]` `src/lib/ai/pe-decision-assistant.ts` — asisten keputusan PE/Fogging & draf teks `conclusion`/`recommendation` baku Kemenkes RI (100% browser)

### Fase 2 — Database, Redis Snapshot, Worker & Webhook 2-Arah
- [ ] `[MODIFY]` `src/db/schema.ts` + `[NEW]` `drizzle/00XX_ai_alerts.sql` (tabel `ai_alerts` dengan `entity_type`, `entity_id`, indeks `ai_alerts_entity_status_idx` + `ai_webhook_endpoints`; konsolidasi tanpa memakai `data_quality_alerts`)
- [ ] `[NEW]` `src/lib/domain/ai-radar.ts` — query agregasi ringan, Redis cache, single-flight lock, tenant filter, & helper **auto-resolve** alert `INPUT_DATA_ERROR` pasca-edit laporan
- [ ] `[MODIFY]` `src/lib/queue/connection.ts`, `src/lib/queue/index.ts`, `src/worker/index.ts` — job `ai-radar-sweep` tiap 15 menit (termasuk WA rekap `INPUT_DATA_ERROR` ≥ 3 belum diperbaiki > 24 jam, `LOGISTICS_LOW`, `SECURITY_ANOMALY`) + dispatch webhook outbound di antrean `notification` + auto-purge > 90 hari
- [ ] `[MODIFY]` `src/lib/domain/wa-templates.ts` — event kind `AI_EWS_ALERT`
- [ ] `[MODIFY]` `src/lib/openwa-webhook.ts` — aturan anti-ban `AI_EWS_ALERT` (`CRITICAL` only bypass *quiet hours*) + helper kesehatan webhook
- [ ] `[MODIFY]` `src/lib/domain/wa-reply-handler.ts` & `src/app/api/webhooks/openwa/route.ts` — handler perintah interaktif `RADAR`, `TANYA <pertanyaan>`, `AKSI`, `ACK`, `SELESAI` (+ *quoted reply* `AI_EWS_ALERT`) dengan RBAC & tenant isolation
- [ ] `[NEW]` `src/lib/domain/ai-webhook.ts` — outbound signed webhook (HMAC-SHA256, `safeFetch` SSRF guard, timeout 5 dtk, retry 3×, circuit breaker 5× gagal, test ping, log 20 pengiriman terakhir)
- [ ] `[MODIFY]` `src/app/(dashboard)/pengaturan/` — panel **Webhook AI & Integrasi** (maks 5 endpoint + tombol Uji Webhook)

### Fase 3 — UI Radar AI & Kartu Dasbor
- [ ] `[MODIFY]` `src/lib/nav.ts` & `src/lib/nav-icons.ts` — menu **Radar AI & EWS** (`/radar-ai`) di bawah `Dasbor`
- [ ] `[NEW]` `src/app/(dashboard)/radar-ai/page.tsx` & `radar-ai-workspace.tsx` — Ringkasan NLG, Top 5 Aksi Role, Tanya Data Lokal, **Kurva *Endemic Channel* & Proyeksi 2–4 Minggu**, Peta Skor Risiko 0–100, **Tab Kesalahan Input & Koreksi (Skor Kualitas Input Faskes + tombol *"Buka & Perbaiki"*)**, **Kartu Intelijen Sarang Jentik & Logistik Vektor**, **Panel `SECURITY_ANOMALY` (khusus Super Admin)**, **tombol 1-klik Disposisi/Re-assign dari `auto-routing.ts`**, dan tombol Acknowledge/Resolve
- [ ] `[NEW]` `src/app/api/ai/ask/route.ts` — endpoint Tanya Data lokal `< 10 ms`
- [ ] `[MODIFY]` `src/app/(dashboard)/dasbor/page.tsx` & `dasbor-workspace.tsx` — kartu ringkas Radar AI (baca Redis snapshot)

### Fase 4 — Smart Triage Real-Time, Penjaga Kesalahan Input & Asisten PE (4 Modul)
- [ ] `[NEW]` `src/app/api/ai/triage/route.ts` — validasi fuzzy duplikat, *Clinical Warning Signs*, GPS/Reverse-Polygon, RT/RW vs `rtCountsByRw`, hierarki `wilayah_master`, dan saran *Auto-Routing* (`< 30 ms`)
- [ ] `[NEW]` `src/components/ai/smart-triage-banner.tsx` — banner peringatan non-blocking + badge *Clinical Warning Signs* + saran *Auto-Routing* di form input & detail kasus DBD, GHPR, PAGHBTB, Leptospirosis
- [ ] `[NEW]` `src/components/ai/input-error-banner.tsx` — banner kesalahan input real-time dengan tombol **"Perbaiki Otomatis (1-Klik)"** dan modal konfirmasi ***Soft-Block* + alasan override** (`audit_logs`) untuk `CRITICAL_ERROR`
- [ ] `[NEW]` `src/components/ai/pe-decision-panel.tsx` — panel asisten keputusan PE/Fogging & tombol sisip draf `conclusion`/`recommendation` baku Kemenkes RI di formulir PE

### Fase 5 — OCR Lab/KDRS, Dikte Suara & Identifikasi Hewan Berbisa (100% Client-Side)
- [ ] `[MODIFY]` `src/proxy.ts` & `src/lib/__tests__/proxy-csp.test.ts` — CSP WASM lokal (`connect-src 'self' blob:`)
- [ ] `[MODIFY]` `package.json` + `[NEW]` `public/ai/tessdata/` (`ind` & `eng` lokal ~4–6 MB)
- [ ] `[NEW]` `src/lib/ai/lab-ocr-parser.ts` & `src/components/ai/lab-ocr-scanner.tsx` — terintegrasi gerbang validasi **`input-error-guard.ts`** sebelum *"Terapkan ke Formulir"*
- [ ] `[NEW]` `src/lib/ai/venomous-classifier.ts` & `src/components/ai/venomous-identifier.tsx`
- [ ] `[NEW]` `src/components/ai/voice-dictation-button.tsx` — dikte suara Web Speech API (`id-ID`) dengan *feature detection* otomatis untuk catatan PE, kronologi GHPR/PAGHBTB, & *Tanya Data VEKTORIS*

### Fase 6 — Pengujian, Benchmark & Verifikasi Akhir
- [ ] Seluruh unit test & benchmark memori/latensi lulus (bagian 8 di bawah)

---

## 8. Rencana Verifikasi & Benchmark Beban Server

### Pengujian Otomatis (Vitest)
- `src/lib/__tests__/ai-ears-klb.test.ts`: baseline normal vs lonjakan EARS C1/C2/C3, pembobotan Skor Risiko 0–100.
- `src/lib/__tests__/ai-spatial-and-triage.test.ts`: klaster 4 modul, Point-in-Polygon GPS, duplikat fuzzy (verifikasi **0 kebocoran PII lintas faskes**), anomali klinis 4 modul.
- `src/lib/__tests__/ai-input-error-guard.test.ts`: uji dekode NIK (gender, tanggal lahir, placeholder, non-`3274xx`), salah satuan trombosit & hematokrit + perbaikan 1-klik, kronologi terbalik 4 modul + PE + Fogging, *Swapped Lat/Lng* + lupa minus + *Reverse Point-in-Polygon*, RT/RW vs `rtCountsByRw`, kontradiksi PE/ABJ/Terapi/Stok, *Soft-Block* override ke `audit_logs`, auto-resolve pasca-edit, dan **verifikasi 0 kebocoran PII** di `factors_json`/alert.
- `src/lib/__tests__/ai-forecast-and-routing.test.ts`: uji *Endemic Channel* P50/P75/P90 & proyeksi Holt 2–4 minggu, prediksi logistik Abate/insektisida & anggaran fogging 2 siklus, *Auto-Routing* wilayah, *Clinical Warning Signs*, *Container Breeding Intelligence*, *PE Decision Assistant*, dan *Security Behavior Guard* (RBAC khusus Super Admin).
- `src/lib/__tests__/ai-stock-and-extra.test.ts`: prediksi DoS & realokasi stok, Silent Area, SLA Predictor, Multi-Hazard, Fogging Rebound, VAR Drop-Out, Lonjakan Perbatasan, Kualitas ABJ/GPS.
- `src/lib/__tests__/ai-nlg-and-qa.test.ts`: NLG 0 PII, akurasi intent parser Bahasa Indonesia *"Tanya Data VEKTORIS"* (termasuk intent salah input, logistik vektor, sarang jentik & proyeksi tren), dan prioritas aksi per role.
- `src/lib/__tests__/ai-webhook.test.ts`: verifikasi tanda tangan HMAC-SHA256 + timestamp anti-replay, SSRF guard (`safeFetch`), payload Zero PII, circuit breaker auto-pause setelah 5× gagal, dan filter `minSeverity`/`events`.
- `src/lib/__tests__/openwa-webhook.test.ts`: perluasan uji parsing perintah WA 2-arah (`RADAR`, `TANYA`, `AKSI`, `ACK`, `SELESAI` + *quoted reply* `AI_EWS_ALERT`), anti-false-positive pesan biasa, aturan anti-ban `CRITICAL` vs `HIGH`/`MEDIUM`, dan tenant isolation balasan WA.
- `src/lib/__tests__/ai-client-parsers.test.ts`: ekstraksi OCR teks lab Indonesia (NIK, Trombosit, Hematokrit, NS1, RDT Lepto) + gerbang validasi `input-error-guard.ts` & klasifier hewan berbisa PAGHBTB.
- `src/lib/__tests__/proxy-csp.test.ts`: pastikan WASM lokal berjalan tanpa membuka `connect-src` ke internet luar.
- Perintah wajib: `npm run lint && npx tsc --noEmit && npm run test`.

### Benchmark Beban Server & Audit Manual
1. **Uji Durasi & Memori Worker**: `ai-radar-sweep` wajib selesai **`< 120 ms`** dengan kenaikan RSS **`< 15 MB`**.
2. **Audit Docker**: jalankan `docker stats --no-stream` setelah rebuild `app` & `worker` — pastikan RAM tetap aman di bawah batas `512m` (`app`) dan `384m` (`worker`).
3. **Audit Bundle, Gerbang OCR, Suara & Jaringan Browser**:
   - Pastikan `tesseract.js` **tidak** muncul di chunk awal halaman `/dasbor` maupun form input sebelum tombol Scan diklik.
   - Cek tab **Network** saat Scan OCR & Identifikasi PAGHBTB — **0 request** ke domain eksternal.
   - Uji gerbang validasi pasca-OCR (mis. nilai trombosit terbaca `85` atau hematokrit `4.2` langsung disorot sebelum diterapkan).
   - Uji tombol Dikte Suara (`id-ID`) pada browser pendukung dan pastikan otomatis tersembunyi rapi pada browser yang tidak mendukung Web Speech API.
4. **Audit Input Error Guard, Auto-Resolve & Asisten PE**:
   - Uji tombol **"Perbaiki Otomatis (1-Klik)"** (trombosit `85 → 85.000`, `lat/lng` tertukar), mekanisme ***Soft-Block* + alasan override** tercatat di `audit_logs`, serta **auto-resolve** alert `INPUT_DATA_ERROR` di `/radar-ai` setelah laporan diperbaiki.
   - Uji panel **Asisten Keputusan PE** menyarankan Fogging vs PSN sesuai nilai ABJ/HI/CI/kasus demam lain dan menyisipkan draf kesimpulan/rekomendasi ke formulir PE.
5. **Audit Tenant Isolation, Keamanan, WA & Webhook**:
   - Login sebagai `Super Admin`, `Dinkes Linsek`, `DKPPP`, `Puskesmas`, dan `RS` → verifikasi `/radar-ai`, Tanya Data, Antrean Kesalahan Input, dan Prioritas Aksi hanya menampilkan data sesuai kewenangan; pastikan **`SECURITY_ANOMALY` hanya terlihat oleh Super Admin** & `ai_alerts` terkirim sesuai Matriks Role & Hak Akses (termasuk WA rekap `INPUT_DATA_ERROR` hanya saat `≥ 3` laporan belum diperbaiki `> 24 jam`).
   - Uji **Webhook Outbound** (tombol *Uji Webhook* di `/pengaturan` → cek header `X-Vektoris-Signature` valid & payload Zero PII, serta pastikan kegagalan berulang memicu *auto-pause* circuit breaker).
   - Uji **Webhook Inbound WA** (`POST /api/webhooks/openwa` bertanda tangan secret) dengan perintah `RADAR`, `TANYA`, `AKSI`, `ACK`, `SELESAI`, dan pastikan pesan obrolan biasa tidak dibalas.
