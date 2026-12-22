import type { PublicGhprSummary } from '@/lib/domain/ghpr';
import type { PublicLeptoSummary } from '@/lib/domain/lepto';
import type { PublicPaghbtbSummary } from '@/lib/domain/paghbtb';

export type PublicSurveillanceSummary = {
    totalThisMonth: number;
    peCompleted: number;
    foggingActive: number;
    closedCases: number;
    topKecamatan: { kecamatan: string; count: number }[];
    abjSummary?: {
        abjPercent: number | null;
        zone: 'AMAN' | 'WASPADA' | 'RAWAN' | 'NO_DATA';
        kelurahanReported: number;
        kelurahanTotal: number;
        housesInspected: number;
        periodLabel: string;
    };
    ghprSummary?: PublicGhprSummary;
    paghbtbSummary?: PublicPaghbtbSummary;
    leptoSummary?: PublicLeptoSummary;
};

export type PublicPortalBranding = {
    title: string;
    tagline: string;
    logoUrl: string | null;
    institutionName: string;
    emergencyHotline: string;
    supportEmail: string;
};

export type ProgramTab = 'DBD' | 'GHPR' | 'PAGHBTB' | 'LEPTO';
export type MetricKey = 'total' | 'pe' | 'fogging' | 'closed';

export type PillarStep = {
    num: string;
    role: string;
    title: string;
    sla: string;
    desc: string;
    deliverables: readonly string[];
    handoff: string;
};

export type PreventionStep = {
    id: string;
    num: string;
    title: string;
    cadence: string;
    focusArea: string;
    points: readonly string[];
};

export const NAV_LINKS = [
    { href: '#peta', label: 'Peta' },
    { href: '#program', label: 'Program' },
    { href: '#panduan-alur', label: 'Alur & Edukasi' },
    { href: '#darurat', label: 'Darurat' },
] as const;

export const PILLARS_BY_PROGRAM: Record<ProgramTab, readonly PillarStep[]> = {
    DBD: [
        {
            num: '01',
            role: 'Rumah Sakit & Klinik',
            title: 'Deteksi dini & laporan KDRS',
            sla: 'SLA ≤ 24 jam',
            desc: 'Mencatat diagnosis klinis lab (trombosit & hematokrit) dengan validasi alamat domisili otomatis tanpa penundaan rekap manual.',
            deliverables: [
                'Entri formulir KDRS lengkap beserta tanggal onset demam',
                'Validasi kelurahan domisili & koordinat GPS untuk disposisi wilayah',
                'Enkripsi AES-256 untuk seluruh identitas pribadi pasien (PII)',
            ],
            handoff: 'Disposisi otomatis ke Puskesmas wilayah domisili',
        },
        {
            num: '02',
            role: 'Puskesmas Wilayah',
            title: 'Penyelidikan epidemiologi',
            sla: 'SLA ≤ 72 jam · 100 rumah',
            desc: 'Menerima disposisi kasus, memeriksa jentik pada radius 100 meter sekitar rumah pasien, dan menghitung indeks vektor lapangan.',
            deliverables: [
                'Pemeriksaan jentik terhadap 100 rumah di sekitar titik kasus',
                'Kalkulasi otomatis ABJ, House Index, Container Index & Breteau Index',
                'Pencatatan penderita demam tambahan & unggah berkas PE terverifikasi',
            ],
            handoff: 'Pengiriman berkas PE ke Dinas Kesehatan untuk verifikasi',
        },
        {
            num: '03',
            role: 'Dinas Kesehatan Kota',
            title: 'Verifikasi & kendali wabah',
            sla: 'Klaster 100 m · 2 siklus',
            desc: 'Memvalidasi temuan PE, memetakan klaster spasial lintas kelurahan, dan menggerakkan fogging fokus 2 siklus terukur.',
            deliverables: [
                'Verifikasi epidemiologi & disposisi kasus domisili lintas wilayah',
                'Deteksi klaster spasial 100 m untuk penentuan prioritas intervensi',
                'Penjadwalan fogging Siklus 1 (H0), Siklus 2 (H+7) & evaluasi logistik',
            ],
            handoff: 'Kasus ditutup dengan rekam jejak teraudit lintas faskes',
        },
    ],
    GHPR: [
        {
            num: '01',
            role: 'Rumah Sakit & Puskesmas',
            title: 'Cuci luka, klasifikasi & VAR H0',
            sla: 'Cuci luka ≤ 12 jam',
            desc: 'Tatalaksana awal gigitan Hewan Penular Rabies (HPR) sesuai standar Kemenkes, klasifikasi pajanan Kategori I–III, dan pemberian vaksin anti rabies.',
            deliverables: [
                'Cuci luka dengan sabun dan air mengalir selama 15 menit + antiseptik',
                'Penilaian risiko luka (kepala/leher/jari) serta kategori pajanan',
                'Pemberian VAR H0 dan pertimbangan SAR bila tergolong pajanan risiko tinggi',
            ],
            handoff: 'Disposisi kasus ke Puskesmas domisili & Rabies Center rujukan',
        },
        {
            num: '02',
            role: 'Puskesmas & Rabies Center',
            title: 'Jadwal VAR lanjutan & observasi HPR',
            sla: 'Observasi 14 hari',
            desc: 'Memantau kepatuhan dosis VAR lanjutan pasien (H3, H7, H14/H21) sambil berkoordinasi memantau kondisi hewan penular selama 14 hari.',
            deliverables: [
                'Pencatatan jadwal & status dosis VAR lengkap hingga selesai regimen',
                'Pemantauan HPR 14 hari (bila tampak sehat & dapat diobservasi)',
                'Penghentian aman regimen bila HPR dinyatakan sehat pasca-14 hari',
            ],
            handoff: 'Laporan pemantauan tuntas diteruskan ke Dinas Kesehatan Kota',
        },
        {
            num: '03',
            role: 'Dinas Kesehatan Kota',
            title: 'Verifikasi, stok VAR/SAR & respons KLB',
            sla: 'Audit & stok real-time',
            desc: 'Memantau ketersediaan serum SAR & vaksin VAR di seluruh faskes rujukan, melakukan verifikasi kasus, serta memicu respons cepat bila muncul indikasi Lyssa.',
            deliverables: [
                'Pengelolaan distribusi stok VAR & SAR untuk Puskesmas dan Rabies Center',
                'Rekapitulasi Kemenkes (usia <15 / ≥15 th, kategori pajanan & jenis HPR)',
                'Verifikasi lintas wilayah & eskalasi cepat bila ditemukan kasus positif/Lyssa',
            ],
            handoff: 'Rekam jejak tatalaksana GHPR teraudit lintas fasilitas kesehatan',
        },
    ],
    PAGHBTB: [
        {
            num: '01',
            role: 'IGD Rumah Sakit & Klinik',
            title: 'Triase gigitan/keracunan & evaluasi antivenom',
            sla: 'Triase IGD segera',
            desc: 'Mencatat jenis agen (hewan berbisa atau tumbuhan/jamur beracun), derajat envenomasi (lokal hingga sistemik), dan tatalaksana awal.',
            deliverables: [
                'Identifikasi agen pajanan, lokasi anatomis gigitan & waktu kejadian',
                'Penilaian derajat envenomasi lokal vs sistemik dan tanda syok/koagulopati',
                'Pemberian serum anti bisa ular / antivenom bila ada indikasi klinis serta pencatatan vial & merek',
            ],
            handoff: 'Disposisi ke Puskesmas domisili & pemantauan DPJP',
        },
        {
            num: '02',
            role: 'DPJP & Puskesmas Wilayah',
            title: 'Pemantauan lanjutan & reaksi obat',
            sla: 'Pantau klinis & rawat',
            desc: 'Memantau stabilitas hemodinamik, efek samping pasca-antivenom, serta tindak lanjut pemulihan luka atau rawat jalan pasca-pulang.',
            deliverables: [
                'Pemantauan dosis antivenom ulangan & pencatatan reaksi simpang (adverse)',
                'Koordinasi kunjungan rumah atau kontrol Puskesmas setelah pasien pulang',
                'Pencatatan luaran klinis akhir pasien secara terstruktur',
            ],
            handoff: 'Pengiriman laporan tindak lanjut ke Dinas Kesehatan Kota',
        },
        {
            num: '03',
            role: 'Dinas Kesehatan Kota',
            title: 'Verifikasi kasus berat & stok antivenom',
            sla: 'Kendali stok antivenom',
            desc: 'Memverifikasi laporan PAGHBTB, memantau kesiapan stok Serum Anti Bisa Ular (antivenom) lintas RS/Puskesmas, dan memetakan area rawan pajanan.',
            deliverables: [
                'Monitoring stok antivenom serta kesiapan rujukan antar-rumah sakit',
                'Agregasi surveilans Kemenkes (hewan berbisa vs tumbuhan/jamur beracun)',
                'Pemetaan lokasi kejadian rawan untuk edukasi kewaspadaan warga',
            ],
            handoff: 'Rekam kasus PAGHBTB tervalidasi dan terarsip aman',
        },
    ],
    LEPTO: [
        {
            num: '01',
            role: 'Rumah Sakit & Puskesmas',
            title: 'Deteksi dini suspek & pemeriksaan RDT',
            sla: 'SLA ≤ 24 jam',
            desc: 'Menjaring pasien demam dengan riwayat kontak banjir, genangan, lumpur, atau tikus serta mencatat hasil pemeriksaan penunjang dan RDT Leptospirosis.',
            deliverables: [
                'Skrining gejala khas (nyeri betis, conjunctival suffusion, ikterus)',
                'Pemeriksaan laboratorium penunjang dan/atau uji cepat RDT/PCR',
                'Notifikasi awal beserta validasi wilayah domisili pasien',
            ],
            handoff: 'Disposisi otomatis ke Puskesmas wilayah domisili',
        },
        {
            num: '02',
            role: 'Puskesmas Wilayah',
            title: 'PE & survei faktor risiko lingkungan',
            sla: 'SLA ≤ 48 jam',
            desc: 'Melaksanakan penyelidikan epidemiologi di rumah dan tempat kerja pasien untuk memetakan keberadaan tikus, genangan air, serta riwayat banjir.',
            deliverables: [
                'Wawancara riwayat paparan lingkungan 2–4 minggu sebelum onset',
                'Identifikasi jejak tikus, sampah terbuka, dan saluran air tergenang',
                'Pemantauan gejala serupa pada kontak erat & pengunggahan berkas PE',
            ],
            handoff: 'Laporan PE diteruskan ke Dinas Kesehatan untuk verifikasi',
        },
        {
            num: '03',
            role: 'Dinas Kesehatan Kota',
            title: 'Verifikasi, kewaspadaan KLB & sanitasi',
            sla: 'Audit & respons KLB',
            desc: 'Memvalidasi klasifikasi kasus (Suspek, Probable, Konfirmasi), memantau sinyal KLB pascabanjir, dan mengoordinasikan pengendalian sanitasi lintas sektor.',
            deliverables: [
                'Verifikasi berkas klinis & epidemiologi lintas fasilitas kesehatan',
                'Deteksi dini peningkatan kasus/kematian sebagai peringatan KLB',
                'Koordinasi penyuluhan APD, pengelolaan sampah & pemberantasan tikus',
            ],
            handoff: 'Kasus terverifikasi dan terpantau hingga luaran klinis akhir',
        },
    ],
};

export const PREVENTION_BY_PROGRAM: Record<
    ProgramTab,
    readonly PreventionStep[]
> = {
    DBD: [
        {
            id: 'menguras',
            num: '01',
            title: 'Menguras',
            cadence: '1× seminggu',
            focusArea: 'Bak mandi, toren, tatakan dispenser & vas bunga',
            points: [
                'Sikat dinding dalam penampungan air untuk melepas telur nyamuk yang menempel.',
                'Kosongkan tatakan pot tanaman, kulkas, dan tempat minum hewan peliharaan.',
            ],
        },
        {
            id: 'menutup',
            num: '02',
            title: 'Menutup',
            cadence: 'Setiap selesai pakai',
            focusArea: 'Toren, gentong, drum air & ember cadangan',
            points: [
                'Pastikan penutup rapat, tidak retak, dan tidak menyisakan celah nyamuk.',
                'Balikkan ember atau wadah luar ruangan saat tidak terisi air.',
            ],
        },
        {
            id: 'mendaur-ulang',
            num: '03',
            title: 'Mendaur Ulang',
            cadence: 'Audit mingguan',
            focusArea: 'Botol bekas, ban luar, kaleng & talang hujan',
            points: [
                'Singkirkan atau daur ulang wadah bekas di halaman dan atap rumah.',
                'Bersihkan talang air dari daun kering agar air hujan tidak menggenang.',
            ],
        },
        {
            id: 'plus',
            num: '04',
            title: 'Plus Proteksi',
            cadence: 'Perlindungan harian',
            focusArea: 'Kamar tidur, ventilasi & penampungan sulit dikuras',
            points: [
                'Taburkan larvasida (abate) sesuai takaran pada penampungan sulit dikuras.',
                'Pasang kasa ventilasi, gunakan kelambu, serta lotion antinyamuk pagi & sore.',
            ],
        },
    ],
    GHPR: [
        {
            id: 'cuci-luka',
            num: '01',
            title: 'Cuci Luka 15 Menit',
            cadence: 'Segera (≤ 12 jam)',
            focusArea: 'Semua luka gigitan, cakaran, atau jilatan di kulit terbuka',
            points: [
                'Cuci luka sesegera mungkin di bawah air mengalir dengan sabun atau detergen selama 15 menit.',
                'Berikan antiseptik (povidon iodin/alkohol 70%) setelah dibilas bersih dan jangan dijahit rapat bila belum dinilai dokter.',
            ],
        },
        {
            id: 'var-sar',
            num: '02',
            title: 'Evaluasi Medis & VAR/SAR',
            cadence: 'Hari ke-0 di faskes',
            focusArea: 'Puskesmas terdekat atau Rabies Center rujukan',
            points: [
                'Bawa korban ke faskes untuk penentuan kategori pajanan (Kategori I, II, atau III) dan risiko tinggi.',
                'Ikuti jadwal dosis Vaksin Anti Rabies (VAR) lanjutan hingga tuntas sesuai regimen.',
            ],
        },
        {
            id: 'observasi-hpr',
            num: '03',
            title: 'Observasi Hewan 14 Hari',
            cadence: 'Hari 1 s.d. 14',
            focusArea: 'Anjing, kucing, kera, atau HPR berpemilik yang menggigit',
            points: [
                'Jangan langsung membunuh hewan berpemilik; laporkan ke dinas terkait agar diobservasi 14 hari.',
                'Jika hewan mati atau kabur sebelum 14 hari, segera laporkan ke petugas kesehatan.',
            ],
        },
        {
            id: 'vaksin-hewan',
            num: '04',
            title: 'Vaksinasi Rutin HPR',
            cadence: '1× setiap tahun',
            focusArea: 'Anjing, kucing & hewan peliharaan rentan rabies',
            points: [
                'Pastikan hewan peliharaan mendapat vaksinasi rabies rutin setiap tahun.',
                'Hindari kontak langsung dengan hewan liar yang tampak agresif, takut cahaya/air, atau mengeluarkan liur berlebih.',
            ],
        },
    ],
    PAGHBTB: [
        {
            id: 'imobilisasi',
            num: '01',
            title: 'Tenangkan & Imobilisasi',
            cadence: 'Menit pertama',
            focusArea: 'Ekstremitas bekas gigitan ular atau sengatan berbisa',
            points: [
                'Bantu korban tetap tenang dan minimalkan gerakan pada bagian tubuh yang tergigit (pasang bidai longgar sejajar jantung).',
                'Lepaskan cincin, jam tangan, atau pakaian ketat sebelum area gigitan membengkak.',
            ],
        },
        {
            id: 'hindari-mitos',
            num: '02',
            title: 'Hindari Toreh & Torniket',
            cadence: 'Selama evakuasi',
            focusArea: 'Keselamatan jaringan luka & aliran darah',
            points: [
                'Jangan menoreh luka, mengisap bisa dengan mulut, menempelkan ramuan, atau mengikat torniket ketat.',
                'Tindakan invasif di luar faskes memperparah nekrosis jaringan dan risiko perdarahan berat.',
            ],
        },
        {
            id: 'keracunan-tumbuhan',
            num: '03',
            title: 'Amankan Sampel & Bilas',
            cadence: 'Sebelum ke IGD',
            focusArea: 'Pajanan tumbuhan, jamur beracun, atau ulat/kalajengking',
            points: [
                'Untuk tertelan tumbuhan/jamur beracun: jangan memaksa muntah bila korban mulai mengantuk atau kejang; bawa sisa sampel atau fotonya ke IGD.',
                'Untuk kontak getah atau sengatan kulit: bilas perlahan dengan air bersih mengalir dan sabun lembut.',
            ],
        },
        {
            id: 'rujuk-antivenom',
            num: '04',
            title: 'Rujuk Cepat & Evaluasi Antivenom',
            cadence: 'Segera di IGD RS',
            focusArea: 'Penilaian envenomasi & ketersediaan antivenom',
            points: [
                'Bawa korban ke IGD Rumah Sakit terdekat untuk observasi klinis minimal 24 jam dan pemeriksaan pembekuan darah.',
                'Pemberian Serum Anti Bisa Ular (antivenom) diputuskan dokter berdasarkan tanda envenomasi sistemik atau progresi lokal berat.',
            ],
        },
    ],
    LEPTO: [
        {
            id: 'apd-proteksi',
            num: '01',
            title: 'Gunakan APD & Tutup Luka',
            cadence: 'Saat kontak banjir/lumpur',
            focusArea: 'Kaki, tangan & luka terbuka saat membersihkan lingkungan',
            points: [
                'Gunakan sepatu bot karet dan sarung tangan kedap air saat melintasi banjir, selokan, sawah, atau membersihkan lumpur.',
                'Tutup luka gores atau lecet di kulit dengan plester kedap air sebelum beraktivitas di area berisiko.',
            ],
        },
        {
            id: 'cuci-pascabanjir',
            num: '02',
            title: 'Cuci Bersih Pascabanjir',
            cadence: 'Segera setelah terpapar',
            focusArea: 'Tangan, kaki & seluruh tubuh pasca-kontak genangan',
            points: [
                'Segera mandi dan cuci tangan serta kaki menggunakan sabun dan air bersih mengalir setelah terpapar air banjir atau lumpur.',
                'Keringkan perlengkapan kerja dan pisahkan pakaian basah kotor dari area tidur serta penyimpanan makanan.',
            ],
        },
        {
            id: 'kendali-tikus',
            num: '03',
            title: 'Kendali Tikus & Sanitasi',
            cadence: 'Harian & mingguan',
            focusArea: 'Dapur, tempat sampah tertutup & saluran air sekitar rumah',
            points: [
                'Simpan makanan dan minuman dalam wadah tertutup rapat agar tidak terkontaminasi urine tikus.',
                'Kelola sampah harian di wadah tertutup, bersihkan got agar tidak menggenang, dan tutup celah masuk tikus.',
            ],
        },
        {
            id: 'periksa-dini',
            num: '04',
            title: 'Periksa Dini Demam Pascabanjir',
            cadence: 'Dalam 2–4 minggu paparan',
            focusArea: 'Puskesmas atau klinik terdekat',
            points: [
                'Segera periksa ke faskes bila mengalami demam mendadak disertai nyeri otot/betis dalam 2–4 minggu setelah kontak banjir atau tikus.',
                'Sampaikan riwayat paparan lingkungan kepada tenaga kesehatan agar evaluasi dan terapi antibiotik dini tidak tertunda.',
            ],
        },
    ],
};

export const WARNING_SIGNS_BY_PROGRAM: Record<
    ProgramTab,
    {
        badge: string;
        title: string;
        lead: string;
        signs: readonly string[];
    }
> = {
    DBD: {
        badge: 'Segera ke IGD',
        title: 'Tanda bahaya klinis DBD',
        lead: 'Demam yang mendadak turun pada hari ke-3 hingga ke-6 bukan berarti sembuh. Segera bawa pasien ke fasilitas gawat darurat bila muncul salah satu tanda berikut:',
        signs: [
            'Nyeri perut hebat atau terasa menetap',
            'Muntah terus-menerus dan tidak dapat minum',
            'Perdarahan gusi, mimisan, atau muntah darah',
            'Lemas luar biasa, gelisah, atau ujung jari terasa dingin',
        ],
    },
    GHPR: {
        badge: 'Segera ke IGD / Rabies Center',
        title: 'Indikasi risiko tinggi & bahaya Rabies',
        lead: 'Setelah mencuci luka 15 menit dengan sabun dan air mengalir, segera rujuk ke Puskesmas atau Rabies Center bila terdapat kondisi berikut:',
        signs: [
            'Luka gigitan di area berisiko tinggi (kepala, wajah, leher, ujung jari tangan/kaki, atau kelamin)',
            'Gigitan hewan liar, menghilang, mati dalam 14 hari, atau positif rabies',
            'Korban mengalami demam, nyeri/kesemutan di bekas luka, gelisah, atau takut air/angin (hidrofobia)',
            'Belum sempat mencuci luka dengan sabun atau belum mendapat evaluasi VAR H0 di faskes',
        ],
    },
    PAGHBTB: {
        badge: 'Segera ke IGD RS',
        title: 'Tanda kegawatan PAGHBTB',
        lead: 'Pada gigitan ular berbisa, sengatan berat, atau keracunan tumbuhan/jamur, keterlambatan penanganan berisiko gagal napas atau syok. Segera menuju IGD bila muncul tanda berikut:',
        signs: [
            'Bengkak menjalar cepat melewati sendi terdekat disertai nyeri hebat atau lepuhan/perdarahan di bekas gigitan',
            'Kelopak mata terkulai (ptosis), sulit menelan, bicara cadel, atau sesak napas',
            'Perdarahan spontan (gusi berdarah, kencing kemerahan) atau tekanan darah turun drastis',
            'Muntah berulang, nyeri perut berat, halusinasi, atau penurunan kesadaran setelah mengonsumsi tumbuhan/jamur',
        ],
    },
    LEPTO: {
        badge: 'Segera ke IGD',
        title: "Tanda bahaya klinis Leptospirosis (Weil's Disease)",
        lead: 'Demam tinggi setelah kontak banjir, lumpur, atau lingkungan tikus dapat berkembang cepat menjadi gagal ginjal atau perdarahan paru. Segera ke IGD bila muncul tanda berikut:',
        signs: [
            'Nyeri tekan betis hebat disertai mata merah tanpa kotoran (conjunctival suffusion)',
            'Mata atau kulit tampak menguning (ikterus) serta urine berwarna gelap seperti teh pekat',
            'Produksi urine menurun drastis atau tidak buang air kecil (oliguria/anuria)',
            'Batuk darah, perdarahan spontan, sesak napas, atau penurunan kesadaran',
        ],
    },
};

export const EMERGENCY_PREP = [
    'Untuk DBD: catat hari mulai demam (fase kritis hari ke-3 hingga ke-6) serta siapkan hasil lab trombosit & hematokrit terakhir.',
    'Untuk gigitan GHPR/Rabies: segera cuci luka dengan sabun & air mengalir 15 menit, lalu catat waktu kejadian serta jenis/status hewan.',
    'Untuk PAGHBTB: imobilisasi area gigitan tanpa torniket/toreh luka, simpan foto/sampel agen atau tumbuhan, lalu segera ke IGD terdekat bersama alamat domisili lengkap.',
    'Untuk Leptospirosis: catat riwayat kontak banjir, genangan, atau lumpur dalam 2–4 minggu terakhir, hari mulai demam, serta keluhan nyeri betis, mata kuning, atau penurunan urine.',
] as const;

export const ABJ_ZONE_META: Record<
    'AMAN' | 'WASPADA' | 'RAWAN' | 'NO_DATA',
    { label: string; badgeCls: string; barCls: string }
> = {
    AMAN: {
        label: 'Zona Aman (≥ 95%)',
        badgeCls:
            'border-[var(--pill-positive-border)] bg-[var(--pill-positive-bg)] text-[var(--pill-positive-ink)]',
        barCls: 'bg-[var(--positive)]',
    },
    WASPADA: {
        label: 'Zona Waspada (90–94,9%)',
        badgeCls:
            'border-[var(--pill-warning-border)] bg-[var(--pill-warning-bg)] text-[var(--pill-warning-ink)]',
        barCls: 'bg-[var(--warning)]',
    },
    RAWAN: {
        label: 'Zona Rawan (< 90%)',
        badgeCls:
            'border-[var(--pill-negative-border)] bg-[var(--pill-negative-bg)] text-[var(--pill-negative-ink)]',
        barCls: 'bg-[var(--negative)]',
    },
    NO_DATA: {
        label: 'Belum ada survei periode ini',
        badgeCls:
            'border-[var(--pill-neutral-border)] bg-[var(--pill-neutral-bg)] text-[var(--pill-neutral-ink)]',
        barCls: 'bg-[var(--control)]',
    },
};

export function sanitizeTelHref(raw: string): string {
    const cleaned = raw.replace(/[^+\d]/g, '');
    return cleaned ? `tel:${cleaned}` : 'tel:119';
}
