export type GuideRoleFilter = 'ALL' | 'RUMAH_SAKIT' | 'PUSKESMAS' | 'DINKES';

export type GuideImage = {
    src: string;
    width: number;
    height: number;
    caption: string;
    markers?: Array<{
        num: string;
        title: string;
        desc: string;
    }>;
};

export type GuideStep = {
    title: string;
    desc: string;
};

export type GuideFieldRow = {
    field: string;
    required: boolean;
    hint: string;
    example?: string;
};

export type GuideCallout = {
    kind: 'tip' | 'warn' | 'danger';
    title: string;
    points: string[];
};

export type GuideChapter = {
    id: string;
    number: string;
    title: string;
    subtitle: string;
    roles: Array<'RUMAH_SAKIT' | 'PUSKESMAS' | 'DINKES'>;
    siapa: string;
    kapan: string;
    lokasiMenu: string;
    intro: string;
    steps?: GuideStep[];
    images?: GuideImage[];
    fields?: GuideFieldRow[];
    callouts?: GuideCallout[];
    checklist?: string[];
    cta?: {
        label: string;
        href: string;
    };
};

export type GuideQuickStart = {
    role: Exclude<GuideRoleFilter, 'ALL'>;
    label: string;
    badge: string;
    summary: string;
    firstThreeSteps: Array<{
        step: string;
        title: string;
        detail: string;
        href: string;
        cta: string;
    }>;
};

export type GuideGlossaryItem = {
    term: string;
    fullName: string;
    meaning: string;
};

export type GuideFaqItem = {
    id: string;
    question: string;
    cause: string;
    solution: string;
    roles: Array<'RUMAH_SAKIT' | 'PUSKESMAS' | 'DINKES'>;
};

export const PDF_PANDUAN_URL =
    '/panduan/Panduan_Resmi_Pengisian_VEKTORIS_DBD_Pemula.pdf';

export const ROLE_QUICK_START: GuideQuickStart[] = [
    {
        role: 'RUMAH_SAKIT',
        label: 'Petugas Rumah Sakit',
        badge: 'Pelapor Kasus (KDRS)',
        summary:
            'Tugas utama Anda mencatat pasien suspek/konfirmasi DBD yang dirawat dan melengkapi laporan jika dikembalikan Puskesmas.',
        firstThreeSteps: [
            {
                step: '1',
                title: 'Login ke Ruang Kerja',
                detail: 'Masuk memakai email dinas atau username instansi RS Anda.',
                href: '/masuk',
                cta: 'Halaman Masuk',
            },
            {
                step: '2',
                title: 'Isi Form Kasus Baru (KDRS)',
                detail: 'Buka menu Kiri → Lapor Kasus Baru, lengkapi data pasien & kelurahan domisili.',
                href: '/laporan/baru',
                cta: 'Buka Form KDRS',
            },
            {
                step: '3',
                title: 'Pantau Perlu Kelengkapan',
                detail: 'Cek tab Perlu Tindakan di Daftar Kasus bila ada laporan yang dikembalikan Puskesmas dan perbarui data kepulangan pasien.',
                href: '/laporan?stage=action',
                cta: 'Cek Antrean Revisi',
            },
        ],
    },
    {
        role: 'PUSKESMAS',
        label: 'Petugas Puskesmas',
        badge: 'Respon <24j & PE <72j',
        summary:
            'Tugas utama Anda menerima tugas kasus dari RS, turun PE lapangan, mencatat fogging 2 siklus, serta rutin melapor survei ABJ.',
        firstThreeSteps: [
            {
                step: '1',
                title: 'Atur Jumlah RW & RT (1× Saja)',
                detail: 'Buka Pengaturan → tab Wilayah RT/RW agar seluruh baris RW/RT muncul rapi di rekap.',
                href: '/pengaturan',
                cta: 'Buka Pengaturan',
            },
            {
                step: '2',
                title: 'Terima Tugas Sebelum 24 Jam',
                detail: 'Buka tab Perlu Tindakan di Daftar Kasus (atau balas WhatsApp bot resmi) dan klik Terima Tugas.',
                href: '/laporan?stage=action',
                cta: 'Buka Perlu Tindakan',
            },
            {
                step: '3',
                title: 'Isi Formulir PE Sebelum 72 Jam',
                detail: 'Buka Penyelidikan Epidemiologi → tab Tugas PE Aktif → Isi Form PE, catat jentik 40+ rumah & cetak surat SRIKANDI TTE.',
                href: '/pe?tab=tugas',
                cta: 'Buka Tugas PE',
            },
        ],
    },
    {
        role: 'DINKES',
        label: 'Dinas Kesehatan',
        badge: 'Verifikasi & Rekap Kota',
        summary:
            'Tugas utama Anda memverifikasi hasil PE & survei ABJ, menangani kasus lintas wilayah, serta mengunduh laporan Format Dinas per kelurahan.',
        firstThreeSteps: [
            {
                step: '1',
                title: 'Verifikasi Laporan PE & ABJ',
                detail: 'Tinjau hasil PE Puskesmas di tab Verifikasi PE dan survei jentik di tab Verifikasi ABJ.',
                href: '/pe?tab=verifikasi',
                cta: 'Buka Verifikasi PE',
            },
            {
                step: '2',
                title: 'Cek Kasus Lintas Wilayah',
                detail: 'Tangani pasien yang alamat domisilinya berada di luar wilayah kota setempat.',
                href: '/admin/koreksi-wilayah',
                cta: 'Koreksi Wilayah',
            },
            {
                step: '3',
                title: 'Unduh Rekap Format Dinas',
                detail: 'Buka Rekap Laporan → pilih mode Format Dinas (langsung tampil per kelurahan) & Kepatuhan PE.',
                href: '/laporan/rekap',
                cta: 'Buka Rekap Laporan',
            },
        ],
    },
];

export const GUIDE_CHAPTERS: GuideChapter[] = [
    {
        id: 'bab-1',
        number: 'BAB 1',
        title: 'Mengenal VEKTORIS & Alur Kerja Singkat',
        subtitle:
            'Memahami bagaimana laporan pasien DBD mengalir dari Rumah Sakit ke Puskesmas hingga Dinas Kesehatan.',
        roles: ['RUMAH_SAKIT', 'PUSKESMAS', 'DINKES'],
        siapa: 'Semua Petugas (RS, Puskesmas, Dinas Kesehatan)',
        kapan: 'Dibaca sebelum mulai memakai sistem',
        lokasiMenu: 'Gambaran Umum Alur Sistem',
        intro: 'Dulu pencatatan kasus DBD sering dilakukan berulang di kertas, Excel, dan chat WhatsApp terpisah. Di VEKTORIS, cukup satu kali input oleh Rumah Sakit, data langsung dikirim otomatis ke Puskesmas sesuai kelurahan domisili pasien hingga menjadi rekap resmi Dinas Kesehatan.',
        images: [
            {
                src: '/panduan/img/alur-vektoris.webp',
                width: 1280,
                height: 475,
                caption:
                    'Gambar 1.1 — Alur 5 tahap VEKTORIS dari pelaporan Rumah Sakit sampai Rekap Dinas Kesehatan.',
            },
        ],
        steps: [
            {
                title: 'Rumah Sakit menginput kasus baru (KDRS)',
                desc: 'Petugas RS mencatat pasien suspek atau konfirmasi DBD beserta kelurahan domisilinya.',
            },
            {
                title: 'Sistem mengirim tugas otomatis ke Puskesmas',
                desc: 'Berdasarkan kelurahan yang dipilih, VEKTORIS meneruskan tugas ke Puskesmas wilayah + mengirim notifikasi & WhatsApp.',
            },
            {
                title: 'Puskesmas menerima (< 24 jam) & menjalankan PE (< 72 jam)',
                desc: 'Petugas Puskesmas menekan Terima Tugas, memeriksa jentik 40+ rumah di sekitar rumah penderita, lalu mengisi Form PE.',
            },
            {
                title: 'Fogging 2 Siklus & Survei ABJ Rutin',
                desc: 'Jika memenuhi indikasi fogging, catat Siklus 1 (H0) & Siklus 2 (H+7); stok Abate/Insektisida otomatis terpotong.',
            },
            {
                title: 'Dinas Kesehatan verifikasi & unduh Rekap Format Dinas',
                desc: 'Dinkes memverifikasi PE/ABJ dan langsung melihat tabel Rekap per Kelurahan, Penemuan RS/PKM, serta Kepatuhan PE.',
            },
        ],
    },
    {
        id: 'bab-2',
        number: 'BAB 2',
        title: 'Cara Masuk, Daftar Akun & Pengaturan Awal RW/RT',
        subtitle:
            'Langkah pertama membuka VEKTORIS sampai menyiapkan daftar RW & RT wilayah kerja Puskesmas.',
        roles: ['RUMAH_SAKIT', 'PUSKESMAS', 'DINKES'],
        siapa: 'Semua Pengguna Baru (khususnya Puskesmas pada bagian 2.3)',
        kapan: 'Hari pertama sebelum menginput laporan',
        lokasiMenu: 'Halaman Masuk, Ajukan Akun, & Menu Kiri → Pengaturan',
        intro: 'Pastikan Anda sudah memiliki akun instansi yang disetujui Dinas Kesehatan. Jika Anda petugas Puskesmas baru, jangan lupa mengisi jumlah RW & RT satu kali saja di menu Pengaturan agar seluruh kelurahan tampil rapi di laporan.',
        images: [
            {
                src: '/panduan/img/login.webp',
                width: 1280,
                height: 801,
                caption: 'Gambar 2.1 — Halaman Masuk VEKTORIS menggunakan Email atau Username.',
            },
            {
                src: '/panduan/img/daftar.webp',
                width: 1280,
                height: 1120,
                caption: 'Gambar 2.2 — Formulir pengajuan akun instansi baru (RS, Puskesmas, atau Dinkes).',
            },
            {
                src: '/panduan/img/pengaturan-rtrw.webp',
                width: 1280,
                height: 792,
                caption: 'Gambar 2.3 — Pengaturan wajib Puskesmas: mengisi jumlah RW dan RT per kelurahan.',
            },
        ],
        steps: [
            {
                title: 'Masuk (Login) dengan Email atau Username',
                desc: 'Ketik email dinas atau username instansi Anda beserta kata sandi, lalu klik Masuk ke Ruang Kerja. Bila lupa, klik Lupa sandi? untuk reset lewat email.',
            },
            {
                title: 'Belum punya akun? Klik Ajukan Akun',
                desc: 'Pilih peran fasilitas (Puskesmas / Rumah Sakit / Dinkes), pilih nama instansi, buat sandi minimal 8 karakter + 1 simbol (@, #, $, !, %, &), lalu verifikasi OTP email. Tunggu persetujuan Admin/Dinkes.',
            },
            {
                title: 'Wajib untuk Puskesmas: Atur Master Wilayah RW/RT',
                desc: 'Buka Menu Kiri → Pengaturan → tab Wilayah RT/RW. Masukkan jumlah RW tiap kelurahan, lalu isi jumlah RT masing-masing RW (bisa pakai tombol Samakan ke Semua RW) dan klik Simpan.',
            },
        ],
        callouts: [
            {
                kind: 'warn',
                title: 'Mengapa Pengaturan RW/RT Penting bagi Puskesmas?',
                points: [
                    'Jika Master RW/RT sudah diisi, tabel Rekap Laporan otomatis menampilkan seluruh baris RW dan RT termasuk yang 0 kasus.',
                    'Jika lupa diisi, hanya RW/RT yang sudah punya kasus saja yang muncul di tabel.',
                ],
            },
        ],
        cta: {
            label: 'Buka Pengaturan Wilayah RW/RT',
            href: '/pengaturan',
        },
    },
    {
        id: 'bab-3',
        number: 'BAB 3',
        title: 'Cara Mengisi Laporan Kasus Baru / KDRS',
        subtitle:
            'Panduan kolom demi kolom melaporkan pasien DBD baru beserta cara memperbaiki laporan yang dikembalikan.',
        roles: ['RUMAH_SAKIT', 'PUSKESMAS'],
        siapa: 'Petugas Rumah Sakit (utama) & Puskesmas (bila temuan Poli)',
        kapan: 'Segera setelah pasien terdiagnosa suspek/konfirmasi DBD (< 24 jam)',
        lokasiMenu: 'Menu Kiri → Lapor Kasus Baru',
        intro: 'Formulir KDRS dibagi menjadi 4 bagian berurutan dengan checklist otomatis di panel kanan. Anda tidak perlu khawatir salah kirim karena tombol Kirim Laporan memandu kelengkapan data wajib secara langsung.',
        images: [
            {
                src: '/panduan/img/dasbor-rs.webp',
                width: 1280,
                height: 792,
                caption: 'Gambar 3.1 — Dasbor RS dengan ringkasan SLA dan tombol + Input KDRS di kanan atas.',
            },
            {
                src: '/panduan/img/form-kdrs.webp',
                width: 1280,
                height: 792,
                caption: 'Gambar 3.2 — Halaman Lapor Kasus Baru (KDRS) dengan penanda bagian 1 sampai 4.',
                markers: [
                    {
                        num: '1',
                        title: 'Stepper 4 Tahap',
                        desc: 'Penunjuk tahap pengisian: Identitas → Domisili & Peta → Klinis & Lab → Lampiran.',
                    },
                    {
                        num: '2',
                        title: 'Sumber Pelaporan Kasus',
                        desc: 'Terisi otomatis sesuai akun RS Anda (Puskesmas dapat memilih sumber Poli/RS).',
                    },
                    {
                        num: '3',
                        title: 'Kartu Identitas & Form Utama',
                        desc: 'Tempat mengetik NIK (opsional), nama lengkap, jenis kelamin, tgl lahir, & kontak.',
                    },
                    {
                        num: '4',
                        title: 'Panel Kelengkapan Data Wajib',
                        desc: 'Pantau persentase kelengkapan; semua lingkaran wajib harus hijau sebelum dikirim.',
                    },
                ],
            },
            {
                src: '/panduan/img/perlu-kelengkapan-rs.webp',
                width: 1280,
                height: 792,
                caption: 'Gambar 3.3 — Menu Perlu Kelengkapan untuk memperbaiki laporan yang dikembalikan Puskesmas.',
            },
        ],
        fields: [
            {
                field: 'NIK Pasien',
                required: false,
                hint: '16 digit angka tanpa spasi. Boleh dikosongkan jika pasien belum membawa KTP/KK.',
                example: '3274012345670001',
            },
            {
                field: 'Nama Lengkap Pasien',
                required: true,
                hint: 'Minimal 3 huruf sesuai KTP, KK, atau Rekam Medis.',
                example: 'Nabila Putri',
            },
            {
                field: 'Jenis Kelamin & Tanggal Lahir',
                required: true,
                hint: 'Pilih L/P dan tanggal lahir (tidak boleh melebihi tanggal masuk RS). Umur dihitung otomatis.',
                example: 'Perempuan · 14 Mei 2016',
            },
            {
                field: 'Nomor Telepon / WA',
                required: false,
                hint: 'Sangat disarankan diisi agar tim Puskesmas mudah menghubungi keluarga pasien saat turun PE.',
                example: '081234567890',
            },
            {
                field: 'Alamat Domisili Lengkap',
                required: true,
                hint: 'Tulis alamat tinggal nyata saat ini (minimal 5 karakter), bukan sekadar alamat KTP lama jika sudah pindah.',
                example: 'Jl. Melati No. 12, Blok B',
            },
            {
                field: 'Kelurahan & Kecamatan',
                required: true,
                hint: 'Sangat krusial! Kelurahan menentukan Puskesmas mana yang menerima tugas PE.',
                example: 'Kel. Kesenden, Kec. Kejaksan',
            },
            {
                field: 'RW & RT',
                required: false,
                hint: 'Ketik angkanya saja (misal 3 atau 03); sistem otomatis merapikan menjadi 003.',
                example: '003 / 002',
            },
            {
                field: 'Tanggal Masuk RS',
                required: true,
                hint: 'Tanggal pasien mulai dirawat/UGD (tidak boleh tanggal di masa depan).',
                example: '09 Des 2026',
            },
            {
                field: 'Klasifikasi Kasus',
                required: true,
                hint: 'Pilih diagnosa utama: Suspek DBD (DD), DBD (Dengue), DHF, atau DSS.',
                example: 'DBD (Dengue)',
            },
            {
                field: 'Trombosit, Hematokrit, NS1/IgM/IgG',
                required: false,
                hint: 'Isi angka laboratorium terbaru serta status kepulangan jika pasien sudah pulang.',
                example: '85.000 · Ht 42% · NS1 Positif',
            },
        ],
        callouts: [
            {
                kind: 'tip',
                title: 'Bedanya Simpan Draft vs Kirim Laporan',
                points: [
                    'Simpan Draft hanya menyimpan sementara di akun Anda — BELUM masuk ke Puskesmas.',
                    'Kirim Laporan langsung menugaskan Puskesmas wilayah sesuai kelurahan pasien.',
                    'Jika Puskesmas mengembalikan laporan karena salah alamat/kelurahan, buka Menu Kiri → Perlu Kelengkapan, klik Detail → Edit, lalu kirim ulang.',
                ],
            },
        ],
        checklist: [
            'Nama lengkap minimal 3 huruf & tanggal lahir tidak lebih baru dari tanggal masuk RS.',
            'Kelurahan domisili tempat tinggal pasien saat ini sudah dipilih dengan tepat.',
            'Nomor HP keluarga dicantumkan (jika ada) untuk memudahkan koordinasi PE.',
            'Klasifikasi kasus (DD / DBD / DSS) dan Tanggal Masuk RS sudah sesuai rekam medis.',
        ],
        cta: {
            label: 'Buka Form Lapor Kasus Baru',
            href: '/laporan/baru',
        },
    },
    {
        id: 'bab-4',
        number: 'BAB 4',
        title: 'Respon Penugasan Cepat (<24 Jam) & WhatsApp',
        subtitle:
            'Cara Puskesmas menerima tugas baru dari Rumah Sakit atau mengembalikannya jika bukan warga wilayah kerja.',
        roles: ['PUSKESMAS'],
        siapa: 'Petugas Surveilans Puskesmas',
        kapan: 'Maksimal 24 jam sejak laporan masuk',
        lokasiMenu: 'Menu Kiri → Perlu Tindakan (atau balas WhatsApp bot)',
        intro: 'Setiap kasus baru yang berdomisili di kelurahan wilayah kerja Puskesmas Anda akan masuk ke antrean Perlu Tindakan lengkap dengan penghitung waktu SLA 24 jam dan 72 jam.',
        images: [
            {
                src: '/panduan/img/perlu-tindakan-pkm.webp',
                width: 1280,
                height: 792,
                caption: 'Gambar 4.1 — Daftar Perlu Tindakan Puskesmas dengan badge batas waktu 24 jam dan 72 jam.',
            },
            {
                src: '/panduan/img/pesan.webp',
                width: 1280,
                height: 792,
                caption: 'Gambar 4.2 — Fitur Pesan Real-Time untuk chat langsung antara Puskesmas, RS, & Dinkes.',
            },
        ],
        steps: [
            {
                title: 'Buka Perlu Tindakan & klik Detail',
                desc: 'Periksa alamat dan kelurahan pasien pada kasus yang berstatus Menunggu Respon (24j).',
            },
            {
                title: 'Klik Terima Tugas PE (SLA 72j) bila alamat benar',
                desc: 'Jika pasien memang tinggal di wilayah kerja Anda, klik Terima Tugas. Hitung mundur 72 jam untuk PE dimulai.',
            },
            {
                title: 'Atau klik Tolak / Kembalikan bila salah wilayah',
                desc: 'Jika alamat masuk kelurahan Puskesmas lain, klik Tolak / Kembalikan dan tulis catatan yang jelas (misal: "Masuk wilayah Kel. Sunyaragi") agar RS atau Dinkes memperbaiki.',
            },
            {
                title: 'Konfirmasi Cepat lewat WhatsApp atau Chat',
                desc: 'Anda juga bisa langsung membalas pesan WhatsApp notifikasi dari VEKTORIS (contoh: TERIMA <Nomor_Laporan>) atau memakai menu Pesan untuk tanya langsung ke petugas RS.',
            },
        ],
        cta: {
            label: 'Buka Antrean Perlu Tindakan',
            href: '/laporan?stage=action',
        },
    },
    {
        id: 'bab-5',
        number: 'BAB 5',
        title: 'Cara Mengisi Formulir PE & Cetak Surat SRIKANDI TTE',
        subtitle:
            'Panduan 4 tahap pengisian Penyelidikan Epidemiologi lapangan, jentik 40+ rumah, hingga unduh surat resmi + Lampiran 1.',
        roles: ['PUSKESMAS', 'DINKES'],
        siapa: 'Petugas Surveilans / Tim PE Puskesmas (Dinkes untuk verifikasi)',
        kapan: 'Maksimal 72 jam sejak tugas diterima',
        lokasiMenu: 'Menu Kiri → Tugas PE Aktif → klik Isi Form PE',
        intro: 'Membuka formulir dari Tugas PE Aktif akan otomatis mengisi nama, NIK, umur, dan alamat penderita sehingga Anda cukup melengkapi wawancara responden, hasil lab, serta pemeriksaan jentik 40+ rumah di sekitar rumah pasien.',
        images: [
            {
                src: '/panduan/img/form-pe.webp',
                width: 1280,
                height: 792,
                caption: 'Gambar 5.1 — Formulir PE 4 tahap lengkap dengan kalkulator ABJ, HI, CI, dan BI otomatis.',
                markers: [
                    {
                        num: '1',
                        title: 'Kalkulator Entomologi Otomatis',
                        desc: 'Menghitung ABJ, HI, CI, BI otomatis dan langsung menentukan status Wajib Fogging Fokus atau PSN 3M Plus.',
                    },
                    {
                        num: '2',
                        title: 'Navigasi 4 Tahap Formulir',
                        desc: 'Berpindah cepat antara 1. Kasus & Responden, 2. Penyakit & Lab, 3. Jentik (40+ Rumah), dan 4. Kondisi & Pengesahan.',
                    },
                    {
                        num: '3',
                        title: 'Identitas Penderita Otomatis',
                        desc: 'Ditarik langsung dari laporan KDRS RS sehingga tidak perlu mengetik ulang.',
                    },
                    {
                        num: '4',
                        title: 'Identitas Kepala Keluarga (Responden)',
                        desc: 'Isi nama KK yang diwawancarai; klik Samakan alamat penderita bila alamatnya sama.',
                    },
                ],
            },
        ],
        fields: [
            {
                field: 'Tahap 1 — Tanggal Penyelidikan (Tgl PE) & Petugas',
                required: true,
                hint: 'Isi sesuai hari Anda benar-benar turun PE ke lapangan. Lengkapi Nama & NIP Petugas serta Kepala Keluarga.',
                example: '10 Des 2026 · Budi Santoso, SKM',
            },
            {
                field: 'Tahap 2 — Penyakit, Perjalanan 14 Hari & Lab',
                required: false,
                hint: 'Centang gejala yang dialami pasien, catat riwayat bepergian 14 hari terakhir, & hasil RDT NS1/IgM/IgG.',
                example: 'Demam 4 hari · Tidak bepergian · NS1 Positif',
            },
            {
                field: 'Tahap 3 — Lampiran 1 Pemeriksaan Jentik (40+ Rumah)',
                required: true,
                hint: 'Catat rumah dalam radius 100 meter (min. 20, anjuran 40+ rumah): Nama KK, Penghuni, Suspek demam/NS1+ (bisa >1 orang/rumah), TPA diperiksa, TPA positif Dalam/Luar, & Abate.',
                example: '40 rumah · 2 TPA positif · Abate: Ya',
            },
            {
                field: 'Tahap 4 — Kondisi Lingkungan, Kesimpulan & Pengesahan',
                required: true,
                hint: 'Pilih kondisi sanitasi lingkungan, kesimpulan & rekomendasi tindak lanjut, lalu klik Simpan & Kirim PE.',
                example: 'PSN 3M Plus / Wajib Fogging Fokus',
            },
        ],
        steps: [
            {
                title: 'Buka Tugas PE Aktif dan klik Isi Form PE',
                desc: 'Data kasus terpilih otomatis terisi di kartu Identitas Penderita.',
            },
            {
                title: 'Isi Tahap 1 hingga Tahap 4 secara berurutan',
                desc: 'Pastikan pada Tahap 3 angka TPA positif tidak pernah lebih besar daripada jumlah TPA yang diperiksa.',
            },
            {
                title: 'Klik Simpan & Kirim PE',
                desc: 'Laporan PE langsung masuk ke antrean Verifikasi Dinkes dan indikator ABJ dihitung otomatis.',
            },
            {
                title: 'Cetak & Custom Surat Resmi + Lampiran 1 Jentik',
                desc: 'Pada halaman Detail PE, klik Cetak / Custom Surat (atau buka Menu Kiri → Custom Surat & Kop). Pilih format Formulir PE, Kadinkes, Camat/Lurah, atau SRIKANDI (halaman 1 surat resmi + otomatis halaman 2+ Lampiran 1 Pemeriksaan Jentik) lalu unduh Word (.docx) atau PDF.',
            },
        ],
        callouts: [
            {
                kind: 'danger',
                title: 'Aturan Kepatuhan Waktu PE (≤ 72 Jam)',
                points: [
                    'Kepatuhan PE dihitung sejak Puskesmas mengonfirmasi / menerima penugasan sampai Tanggal Penyelidikan (Tgl PE) dan input PE.',
                    'Pastikan Tanggal Penyelidikan diisi tepat sesuai tanggal lapangan (tidak salah ketik tanggal lama) dan disubmit ≤ 72 jam.',
                ],
            },
        ],
        checklist: [
            'Tanggal Penyelidikan (Tgl PE) sesuai tanggal turun lapangan yang sebenarnya.',
            'Minimal 20 rumah (dianjurkan 40 rumah) di sekitar rumah pasien sudah diperiksa dan dicatat di Tahap 3.',
            'Angka TPA positif selalu ≤ angka TPA diperiksa, dan status Dalam/Luar rumah sudah ditandai.',
            'Bila mencetak format SRIKANDI TTE, pastikan nama & NIP Kepala Puskesmas + Petugas sudah benar.',
        ],
        cta: {
            label: 'Buka Tugas PE Aktif',
            href: '/pe?tab=tugas',
        },
    },
    {
        id: 'bab-6',
        number: 'BAB 6',
        title: 'Tindak Lanjut Fogging 2 Siklus & Stok Logistik',
        subtitle:
            'Mencatat penyemprotan Siklus 1 (H0) hingga Siklus 2 otomatis (H+7) sambil memantau stok Abate & Insektisida.',
        roles: ['PUSKESMAS', 'DINKES'],
        siapa: 'Petugas Puskesmas & Pengelola Logistik / Dinkes',
        kapan: 'Saat hasil PE menyatakan Wajib Fogging Fokus',
        lokasiMenu: 'Menu Kiri → Tindak Lanjut & Fogging dan Logistik Vektor',
        intro: 'Kasus dengan indikasi fogging fokus otomatis muncul di halaman Tindak Lanjut & Fogging. Setiap kali Siklus 1 diselesaikan, VEKTORIS menjadwalkan Siklus 2 pada H+7 secara otomatis dan memotong stok gudang di Logistik Vektor.',
        images: [
            {
                src: '/panduan/img/fogging.webp',
                width: 1280,
                height: 792,
                caption: 'Gambar 6.1 — Kartu Tindak Lanjut Fogging Fokus 2 Siklus (Siklus 1 H0 & Jadwal H+7).',
            },
            {
                src: '/panduan/img/logistik.webp',
                width: 1280,
                height: 792,
                caption: 'Gambar 6.2 — Pemantauan stok Abate & Insektisida dengan peringatan stok menipis.',
            },
        ],
        steps: [
            {
                title: 'Buka kartu kasus berstatus Wajib Fogging Fokus',
                desc: 'Masuk ke Menu Kiri → Tindak Lanjut & Fogging.',
            },
            {
                title: 'Isi bahan & anggaran Siklus 1 lalu klik Selesaikan Siklus 1',
                desc: 'Masukkan Abate (kg), Insektisida (Liter), jumlah mesin fogger, biaya bahan, honor, & pemeliharaan. Jadwal Siklus 2 otomatis dibuat untuk 7 hari kemudian (H+7).',
            },
            {
                title: 'Catat Siklus 2 pada H+7 & pantau Logistik',
                desc: 'Setelah penyemprotan kedua selesai, isi Siklus 2 pada kartu yang sama. Periksa badge Stok Menipis secara berkala di menu Logistik Vektor.',
            },
        ],
        cta: {
            label: 'Buka Tindak Lanjut & Fogging',
            href: '/tindak-lanjut',
        },
    },
    {
        id: 'bab-7',
        number: 'BAB 7',
        title: 'Cara Mengisi Survei ABJ Rutin / SILANTOR',
        subtitle:
            'Mencatat Pemeriksaan Jentik Berkala (PJB), G1R1J, dan TTU untuk memantau zona kerawanan kelurahan.',
        roles: ['PUSKESMAS', 'DINKES'],
        siapa: 'Petugas Puskesmas / Kader Jumantik (Dinkes untuk verifikasi)',
        kapan: 'Rutin mingguan atau bulanan',
        lokasiMenu: 'Menu Kiri → Input Survei ABJ dan Monitoring & Peta ABJ',
        intro: 'Untuk kegiatan pemantauan jentik berkala di luar kasus PE, gunakan modul SILANTOR ABJ. Anda dapat memilih input ringkas satu angka total (Mode Rekap Wilayah) maupun rincian per bangunan dan jenis wadah air (Mode Rinci).',
        images: [
            {
                src: '/panduan/img/abj.webp',
                width: 1280,
                height: 792,
                caption: 'Gambar 7.1 — Halaman Monitoring Survei ABJ & Zona Kerawanan Kelurahan.',
            },
        ],
        steps: [
            {
                title: 'Pilih Kelurahan, RW, RT, & Tanggal Survei',
                desc: 'Buka Menu Kiri → Input Survei ABJ lalu tentukan wilayah pengamatan.',
            },
            {
                title: 'Pilih Kategori & Mode Input',
                desc: 'Pilih PJB Rutin, G1R1J, TTU/TFU (Sekolah, Pasar, Tempat Ibadah), atau Survei Khusus. Pilih Mode Rekap Wilayah untuk entri cepat, atau Mode Rinci Per Bangunan untuk detail per rumah/TPA.',
            },
            {
                title: 'Cek warna zona ABJ lalu Kirim Survei',
                desc: 'Hijau Aman jika ABJ ≥ 95%, Kuning Waspada (85–94,9%), dan Merah Bahaya (< 85%). Klik Kirim Survei untuk verifikasi Dinkes.',
            },
        ],
        cta: {
            label: 'Buka Input Survei ABJ',
            href: '/abj/baru',
        },
    },
    {
        id: 'bab-8',
        number: 'BAB 8',
        title: 'Membaca & Mengekspor Laporan Rekap + Format Dinas',
        subtitle:
            'Panduan memakai tab Golongan Umur, mode Format Dinas langsung per Kelurahan, Penemuan RS & PKM, SKDR, serta Kepatuhan PE.',
        roles: ['RUMAH_SAKIT', 'PUSKESMAS', 'DINKES'],
        siapa: 'Rumah Sakit, Puskesmas, & Dinas Kesehatan',
        kapan: 'Evaluasi mingguan, bulanan, triwulan, semester, atau tahunan',
        lokasiMenu: 'Menu Kiri → Rekap Laporan (RS: Rekap Laporan RS)',
        intro: 'Semua data yang masuk dari KDRS, Form PE, Fogging, dan ABJ otomatis dirangkum di halaman Rekap Laporan tanpa perlu menghitung manual di Excel.',
        images: [
            {
                src: '/panduan/img/rekap-rs.webp',
                width: 1280,
                height: 792,
                caption: 'Gambar 8.1 — Tampilan Rekapitulasi Kasus Harian pada akun Rumah Sakit.',
            },
            {
                src: '/panduan/img/format-dinas.webp',
                width: 1280,
                height: 494,
                caption: 'Gambar 8.2 — Mode Format Dinas langsung per Kelurahan (tabel saja) beserta arti warna kolomnya.',
            },
        ],
        fields: [
            {
                field: 'Tab Golongan Umur (Format Dinas)',
                required: false,
                hint: 'Pilih tombol Format Dinas di kanan atas tabel untuk langsung melihat tabel bersih per Kelurahan (seluruh kelurahan) lengkap dengan warna standar Dinas Kesehatan.',
                example: 'Format Dinas · Per Kelurahan',
            },
            {
                field: 'Tab Penemuan RS & PKM',
                required: false,
                hint: 'Menampilkan total penemuan kasus masing-masing Rumah Sakit vs Puskesmas beserta persentase kontribusi dan status PE.',
                example: 'RS vs Puskesmas',
            },
            {
                field: 'Tab Mingguan SKDR & Harian (6 Tabel)',
                required: false,
                hint: 'Matriks W1–W52/53 serta 6 tabel harian (diagnosa, kepulangan, faskes penemu, interval sakit-diagnosa/PE, dan tindak lanjut).',
                example: 'SKDR W1–W52',
            },
            {
                field: 'Tab Endemisitas 3-Th & Kepatuhan PE',
                required: false,
                hint: 'Khusus Dinkes: stratifikasi Endemis/Sporadis/Potensial/Bebas serta Kepatuhan PE (≤24j, 24–72j, >72j) dihitung sejak konfirmasi/penugasan Puskesmas.',
                example: 'Kepatuhan SLA ≤ 72 Jam',
            },
        ],
        steps: [
            {
                title: 'Pilih Periode & Filter (Bila Perlu)',
                desc: 'Klik Harian, Mingguan, Bulanan, Triwulan, Semester, atau Tahunan pada bar filter atas, lalu pilih filter diagnosa (DD/DBD/DSS) atau wilayah bila diperlukan.',
            },
            {
                title: 'Pilih Tab & Mode Tampilan',
                desc: 'Pada tab Golongan Umur, klik Format Dinas bila ingin tampilan tabel resmi langsung per kelurahan tanpa kartu ringkasan tambahan.',
            },
            {
                title: 'Klik Export Excel untuk mengunduh laporan',
                desc: 'Tombol hijau Export Excel otomatis mengunduh file .xlsx persis mengikuti tab dan mode (termasuk Format Dinas) yang sedang Anda buka.',
            },
        ],
        cta: {
            label: 'Buka Rekap Laporan',
            href: '/laporan/rekap',
        },
    },
    {
        id: 'bab-9',
        number: 'BAB 9',
        title: 'Bantuan Cepat (FAQ Pemula) & Checklist Harian',
        subtitle:
            'Jawaban atas kendala yang paling sering dialami pengguna baru serta daftar tugas harian tiap peran.',
        roles: ['RUMAH_SAKIT', 'PUSKESMAS', 'DINKES'],
        siapa: 'Semua Petugas (RS, Puskesmas, Dinas Kesehatan)',
        kapan: 'Saat menemui kendala atau sebelum mengakhiri jam kerja',
        lokasiMenu: 'Bagian FAQ & Checklist di halaman ini',
        intro: 'Menemui tombol tidak bisa diklik, kelurahan tidak muncul, atau bingung memilih format surat? Cek daftar tanya-jawab di bawah ini sebelum menghubungi tim teknis.',
        checklist: [
            'RS: Periksa menu Perlu Kelengkapan, input seluruh pasien DBD baru, dan perbarui status kepulangan pasien.',
            'Puskesmas: Terima tugas di Perlu Tindakan (< 24j), kirim Form PE (< 72j), catat Fogging H0/H+7, & laporkan Survei ABJ.',
            'Dinkes: Verifikasi PE & ABJ masuk, selesaikan antrean Koreksi & Lintas Wilayah, & cek Rekap Format Dinas serta Kepatuhan PE.',
        ],
    },
];

export const GUIDE_GLOSSARY: GuideGlossaryItem[] = [
    {
        term: 'KDRS',
        fullName: 'Kewaspadaan Dini Rumah Sakit',
        meaning: 'Laporan awal pasien suspek/konfirmasi DBD yang diinput Rumah Sakit agar segera ditindaklanjuti Puskesmas.',
    },
    {
        term: 'PE',
        fullName: 'Penyelidikan Epidemiologi',
        meaning: 'Pemeriksaan jentik nyamuk dan pencarian kasus demam tambahan pada minimal 20–40 rumah dalam radius 100 meter.',
    },
    {
        term: 'SLA 24j & 72j',
        fullName: 'Service Level Agreement (Batas Waktu Respon)',
        meaning: 'Puskesmas wajib menerima tugas maks. 24 jam sejak laporan masuk, dan menyelesaikan Form PE maks. 72 jam sejak konfirmasi.',
    },
    {
        term: 'ABJ',
        fullName: 'Angka Bebas Jentik (%)',
        meaning: 'Persentase rumah tanpa jentik. Target baku mutu nasional Kemenkes adalah minimal 95% (Zona Hijau).',
    },
    {
        term: 'HI / CI / BI',
        fullName: 'House / Container / Breteau Index',
        meaning: 'Indikator kepadatan jentik (persentase rumah positif, wadah air positif, dan jumlah wadah positif per 100 rumah).',
    },
    {
        term: 'DD / DBD / DSS',
        fullName: 'Klasifikasi Klinis Kasus Dengue',
        meaning: 'DD (Demam Dengue), DBD/DHF (Demam Berdarah Dengue), dan DSS (Dengue Shock Syndrome).',
    },
    {
        term: 'SILANTOR',
        fullName: 'Sistem Surveilans Vektor & ABJ Rutin',
        meaning: 'Modul pencatatan Pemeriksaan Jentik Berkala (PJB), G1R1J, dan TTU/TFU di luar kasus KDRS.',
    },
    {
        term: 'SRIKANDI TTE',
        fullName: 'Naskah Dinas Elektronik + Lampiran 1 Jentik',
        meaning: 'Format surat tugas/laporan PE siap tanda tangan elektronik yang otomatis menyertakan halaman 2 Lampiran 1 pemeriksaan jentik.',
    },
];

export const GUIDE_FAQS: GuideFaqItem[] = [
    {
        id: 'faq-1',
        question: 'Saya sudah mendaftar akun baru, kenapa belum bisa masuk (login)?',
        cause: 'Akun instansi baru berstatus Menunggu Persetujuan (Pending) setelah verifikasi OTP.',
        solution: 'Hubungi Admin atau Dinas Kesehatan agar mengaktifkan akun Anda di menu Pengguna & Hak Akses.',
        roles: ['RUMAH_SAKIT', 'PUSKESMAS', 'DINKES'],
    },
    {
        id: 'faq-2',
        question: 'Saya lupa kata sandi, bagaimana cara masuk kembali?',
        cause: 'Kata sandi lupa atau beberapa kali salah ketik.',
        solution: 'Klik tautan Lupa sandi? pada halaman Masuk, cek kotak masuk email Anda, lalu buat kata sandi baru (min. 8 karakter + 1 simbol).',
        roles: ['RUMAH_SAKIT', 'PUSKESMAS', 'DINKES'],
    },
    {
        id: 'faq-3',
        question: 'Kenapa tombol Kirim Laporan pada Form KDRS tidak bisa diklik?',
        cause: 'Masih ada kolom wajib yang kosong atau belum sesuai aturan (misal tanggal lahir lebih baru dari tgl masuk RS).',
        solution: 'Periksa kotak Ringkasan & Kelengkapan di sisi kanan layar. Lengkapi seluruh item yang belum bertanda centang hijau.',
        roles: ['RUMAH_SAKIT', 'PUSKESMAS'],
    },
    {
        id: 'faq-4',
        question: 'Kelurahan pasien tidak ada di daftar kota, harus pilih apa?',
        cause: 'Pasien berdomisili di luar wilayah kota/kabupaten.',
        solution: 'Pilih provinsi dan kota/kabupaten sesuai tempat tinggal pasien; kasus otomatis masuk antrean Lintas Wilayah untuk Dinkes.',
        roles: ['RUMAH_SAKIT', 'PUSKESMAS', 'DINKES'],
    },
    {
        id: 'faq-5',
        question: 'Kenapa baris RW atau RT yang 0 kasus tidak muncul di Laporan Rekap?',
        cause: 'Puskesmas belum mengisi Master jumlah RW dan RT per kelurahan.',
        solution: 'Buka Menu Kiri → Pengaturan → tab Wilayah RT/RW, masukkan jumlah RW & RT tiap kelurahan wilayah kerja, lalu klik Simpan.',
        roles: ['PUSKESMAS', 'DINKES'],
    },
    {
        id: 'faq-6',
        question: 'Saya sudah konfirmasi & PE di bawah 2 hari, kenapa dulu sempat masuk > 72 jam?',
        cause: 'Perhitungan lama mengukur dari tanggal masuk RS, bukan tanggal konfirmasi Puskesmas.',
        solution: 'Perhitungan Kepatuhan PE sekarang sudah diperbarui agar dihitung sejak Puskesmas menerima/ditugaskan. Pastikan juga Tanggal Penyelidikan diisi sesuai hari lapangan.',
        roles: ['PUSKESMAS', 'DINKES'],
    },
    {
        id: 'faq-7',
        question: 'Saat simpan Form PE atau ABJ muncul peringatan jumlah positif melebihi jumlah diperiksa.',
        cause: 'Angka jentik/TPA/rumah positif lebih besar daripada total rumah/TPA yang diperiksa.',
        solution: 'Periksa kembali kolom TPA diperiksa dan TPA positif; pastikan jumlah positif selalu ≤ jumlah yang diperiksa.',
        roles: ['PUSKESMAS'],
    },
    {
        id: 'faq-8',
        question: 'Bagaimana cara mencetak surat PE yang langsung ada Lampiran 1 formulir jentiknya untuk SRIKANDI?',
        cause: 'Format surat standar belum dipilih pada editor surat.',
        solution: 'Buka Detail PE → Cetak / Custom Surat → pilih tab SRIKANDI, lalu klik Download Word (.docx) atau Download PDF.',
        roles: ['PUSKESMAS', 'DINKES'],
    },
];
