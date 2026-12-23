import { CASE_TYPE_LABEL, type ManualNotifyContext } from './report-labels';

export type ManualWaTargetKind =
    | 'ROLE_MATRIX'
    | 'PUSKESMAS'
    | 'RABIES_CENTER'
    | 'DINKES'
    | 'DINKES_LINSEK'
    | 'DKPPP'
    | 'PUSKESMAS_AND_DINKES'
    | 'FASKES'
    | 'PATIENT'
    | 'CUSTOM_PHONE';

export function formatPuskesmasDisplayName(name?: string | null): string {
    const cleaned = name?.trim();
    if (!cleaned) return 'Puskesmas Wilayah';
    if (/^(?:uptd\s+)?puskesmas\b/i.test(cleaned)) {
        return cleaned;
    }
    return `Puskesmas ${cleaned}`;
}

export function resolveManualWaCopy(params: {
    target?: ManualWaTargetKind | null;
    programLabel: string;
    puskesmasName?: string | null;
    rabiesCenterName?: string | null;
    sourceFacilityName?: string | null;
    patientName?: string | null;
}): {
    title: string;
    salutation: string;
    intro: string;
    defaultStatus: string;
} {
    const pkmDisplay = formatPuskesmasDisplayName(params.puskesmasName);
    const rcDisplay = params.rabiesCenterName?.trim() || 'Rujukan';
    const srcDisplay = params.sourceFacilityName?.trim() || 'Faskes Pelapor';
    const patientDisplay = params.patientName?.trim() || 'Pasien / Keluarga';
    const program = params.programLabel;

    switch (params.target) {
        case 'PUSKESMAS':
            return {
                title: `[VEKTORIS · ${program}] Penugasan & Tindak Lanjut Kasus (${pkmDisplay})`,
                salutation: `Yth. Petugas Surveilans ${pkmDisplay},`,
                intro: `Dengan hormat, kami sampaikan informasi dan tindak lanjut kasus ${program} untuk wilayah kerja ${pkmDisplay}:`,
                defaultStatus: `Mohon segera diverifikasi & ditindaklanjuti oleh ${pkmDisplay}`,
            };
        case 'RABIES_CENTER':
            return {
                title: `[VEKTORIS · ${program}] Koordinasi Rujukan Rabies Center`,
                salutation: `Yth. Petugas Rabies Center (${rcDisplay}),`,
                intro: `Dengan hormat, kami sampaikan koordinasi rujukan kasus ${program} untuk ${params.rabiesCenterName?.trim() || 'Rabies Center'}:`,
                defaultStatus: `Koordinasi rujukan VAR/tatalaksana di ${params.rabiesCenterName?.trim() || 'Rabies Center'}`,
            };
        case 'DINKES_LINSEK':
            return {
                title: `[VEKTORIS · ${program}] Koordinasi Lintas Sektor (Dinkes Linsek)`,
                salutation: 'Yth. Tim Dinkes Linsek (Lintas Sektor),',
                intro: `Dengan hormat, sebagai bahan koordinasi lintas sektor, berikut ringkasan kasus ${program} yang tercatat:`,
                defaultStatus: 'Pemberitahuan & koordinasi lintas sektor',
            };
        case 'DKPPP':
            return {
                title: `[VEKTORIS · ${program}] Koordinasi Pemantauan Hewan (DKPPP)`,
                salutation: 'Yth. Tim DKPPP (Kesehatan Hewan),',
                intro: `Dengan hormat, sebagai bahan koordinasi kesehatan hewan & observasi HPR 14 hari, berikut ringkasan kasus ${program} yang tercatat:`,
                defaultStatus:
                    'Koordinasi pemantauan & observasi HPR 14 hari oleh DKPPP',
            };
        case 'DINKES':
            return {
                title: `[VEKTORIS · ${program}] Laporan & Koordinasi Dinkes`,
                salutation: 'Yth. Tim Surveilans Dinas Kesehatan Kota,',
                intro: `Dengan hormat, kami sampaikan laporan dan koordinasi tindak lanjut kasus ${program} berikut:`,
                defaultStatus:
                    'Koordinasi pemantauan & verifikasi Dinas Kesehatan',
            };
        case 'PUSKESMAS_AND_DINKES':
            return {
                title: `[VEKTORIS · ${program}] Koordinasi Dinkes & ${pkmDisplay}`,
                salutation: `Yth. Tim Dinas Kesehatan & ${pkmDisplay},`,
                intro: `Dengan hormat, kami sampaikan koordinasi tindak lanjut kasus ${program} untuk Dinas Kesehatan dan ${pkmDisplay}:`,
                defaultStatus: `Koordinasi tindak lanjut Dinas Kesehatan & ${pkmDisplay}`,
            };
        case 'FASKES':
            return {
                title: `[VEKTORIS · ${program}] Tindak Lanjut Laporan Faskes`,
                salutation: `Yth. Petugas ${srcDisplay},`,
                intro: `Dengan hormat, kami sampaikan tindak lanjut atas laporan kasus ${program} dari ${params.sourceFacilityName?.trim() || 'faskes pelapor'}:`,
                defaultStatus: `Informasi tindak lanjut untuk ${srcDisplay}`,
            };
        case 'PATIENT':
            return {
                title: `[VEKTORIS · ${program}] Informasi Pemantauan Pasien`,
                salutation: `Yth. Bapak/Ibu ${patientDisplay},`,
                intro: `Dengan hormat, berikut informasi pemantauan dan tindak lanjut kasus ${program} untuk pasien terkait:`,
                defaultStatus:
                    'Informasi pemantauan & jadwal tindak lanjut pasien',
            };
        case 'CUSTOM_PHONE':
            return {
                title: `[VEKTORIS · ${program}] Informasi Kasus ${program}`,
                salutation: 'Yth. Bapak/Ibu Penerima,',
                intro: `Dengan hormat, berikut informasi dan koordinasi kasus ${program}:`,
                defaultStatus: 'Mohon perhatian dan koordinasi tindak lanjut',
            };
        case 'ROLE_MATRIX':
        default:
            return {
                title: `[VEKTORIS · ${program}] Pemberitahuan Kasus ${program}`,
                salutation: `Yth. Tim Surveilans & Sasaran Modul ${program},`,
                intro: `Dengan hormat, berikut pemberitahuan kasus ${program} kepada seluruh sasaran modul aktif sesuai Matriks Role & Hak Akses:`,
                defaultStatus:
                    'Mohon segera ditindaklanjuti sesuai peran masing-masing',
            };
    }
}

export type WaTemplateEventKind =
    | 'ASSIGNMENT'
    | 'NEW_REPORT'
    | 'REPORT_REJECTED'
    | 'CLUSTER_ALERT'
    | 'SLA_WARNING_6H'
    | 'SLA_ESCALATION_24H'
    | 'PE_SLA_WARNING'
    | 'PE_SLA_WARNING_12H'
    | 'PE_STARTED'
    | 'PE_COMPLETED'
    | 'PE_VERIFIED'
    | 'PE_REJECTED'
    | 'FOGGING_REQUIRED'
    | 'FOGGING_SCHEDULED'
    | 'FOGGING_H_MINUS_1'
    | 'FOGGING_DAY_0'
    | 'FOGGING_COMPLETED'
    | 'CROSS_BORDER'
    | 'CROSS_BORDER_REFERRAL'
    | 'MANUAL_ALERT'
    | 'TEST';

export type WaGhprEventKind =
    | 'GHPR_ASSIGNMENT'
    | 'GHPR_CROSS_BORDER'
    | 'GHPR_REJECTED'
    | 'GHPR_SLA_BREACH'
    | 'GHPR_RC_REFERRAL'
    | 'GHPR_UNMAPPED'
    | 'GHPR_VERIFIED'
    | 'GHPR_VAR_REMINDER_H1'
    | 'GHPR_VAR_DAY0'
    | 'GHPR_OBS_14D_REMINDER'
    | 'GHPR_LYSSA_KLB_ALERT';

export type WaPaghbtbEventKind =
    | 'PAGHBTB_ASSIGNED'
    | 'PAGHBTB_ACCEPTED'
    | 'PAGHBTB_REJECTED'
    | 'PAGHBTB_REASSIGNED'
    | 'PAGHBTB_CROSS_BORDER'
    | 'PAGHBTB_VERIFIED'
    | 'PAGHBTB_CLOSED'
    | 'PAGHBTB_SEVERE_ALERT';

export type WaLeptoEventKind =
    | 'LEPTO_NEW_REPORT'
    | 'LEPTO_ASSIGNMENT'
    | 'LEPTO_CROSS_BORDER'
    | 'LEPTO_REJECTED'
    | 'LEPTO_PE_COMPLETED'
    | 'LEPTO_PE_VERIFIED'
    | 'LEPTO_PE_REJECTED'
    | 'LEPTO_KLB_ALERT'
    | 'LEPTO_WEEKLY_REMINDER';

export const WA_EVENT_LABELS: Record<string, string> = {
    ASSIGNMENT: 'Penugasan Puskesmas',
    NEW_REPORT: 'Laporan Kasus Baru',
    CROSS_BORDER: 'Kasus Lintas Wilayah',
    CROSS_BORDER_REFERRAL: 'Rujukan Lintas Wilayah (Dinkes Luar)',
    REPORT_REJECTED: 'Laporan Ditolak Puskesmas',
    CLUSTER_ALERT: 'Peringatan Klaster <=100m',
    PE_COMPLETED: 'Hasil PE Selesai',
    PE_VERIFIED: 'PE Terverifikasi Dinkes',
    PE_REJECTED: 'Hasil PE Ditolak Dinkes',
    FOGGING_REQUIRED: 'Wajib Fogging Fokus',
    FOGGING_SCHEDULED: 'Jadwal Fogging Siklus 2',
    FOGGING_H_MINUS_1: 'Pengingat H-1 Fogging',
    FOGGING_DAY_0: 'Jadwal Fogging Hari Ini',
    FOGGING_COMPLETED: 'Fogging Selesai',
    SLA_WARNING_6H: 'Peringatan SLA (Sisa 6 Jam)',
    SLA_ESCALATION_24H: 'Eskalasi SLA 24 Jam',
    PE_SLA_WARNING: 'Eskalasi SLA PE 72 Jam',
    PE_SLA_WARNING_12H: 'Peringatan SLA PE (Sisa 12 Jam)',
    PE_STARTED: 'Investigasi PE Dimulai',
    MANUAL_ALERT: 'Pesan Manual Petugas',
    TEST: 'Uji Koneksi Gateway',
    GHPR_ASSIGNMENT: 'Penugasan Kasus GHPR (Rabies)',
    GHPR_CROSS_BORDER: 'GHPR Lintas Wilayah',
    GHPR_REJECTED: 'GHPR Ditolak Puskesmas',
    GHPR_SLA_BREACH: 'GHPR Melewati SLA 24 Jam',
    GHPR_RC_REFERRAL: 'Rujukan VAR Lanjutan GHPR',
    GHPR_UNMAPPED: 'GHPR Belum Terpetakan',
    GHPR_VERIFIED: 'GHPR Terverifikasi Dinkes',
    GHPR_VAR_REMINDER_H1: 'Pengingat H-1 Jadwal VAR',
    GHPR_VAR_DAY0: 'Jadwal VAR Hari Ini',
    GHPR_OBS_14D_REMINDER: 'Evaluasi Observasi HPR H-14',
    GHPR_LYSSA_KLB_ALERT: 'ALERT KLB Suspek Lyssa/Rabies',
    PAGHBTB_ASSIGNED: 'Penugasan Kasus PAGHBTB',
    PAGHBTB_ACCEPTED: 'PAGHBTB Diterima Puskesmas',
    PAGHBTB_REJECTED: 'PAGHBTB Ditolak Puskesmas',
    PAGHBTB_REASSIGNED: 'Disposisi Ulang PAGHBTB',
    PAGHBTB_CROSS_BORDER: 'PAGHBTB Lintas Wilayah',
    PAGHBTB_VERIFIED: 'PAGHBTB Terverifikasi Dinkes',
    PAGHBTB_CLOSED: 'Kasus PAGHBTB Tuntas',
    PAGHBTB_SEVERE_ALERT: 'ALERT Envenomasi Berat / Kematian PAGHBTB',
    LEPTO_NEW_REPORT: 'Kasus Leptospirosis Baru',
    LEPTO_ASSIGNMENT: 'Penugasan Kasus Leptospirosis',
    LEPTO_CROSS_BORDER: 'Leptospirosis Lintas Wilayah',
    LEPTO_REJECTED: 'Leptospirosis Ditolak Puskesmas',
    LEPTO_PE_COMPLETED: 'PE Leptospirosis Selesai',
    LEPTO_PE_VERIFIED: 'PE Leptospirosis Terverifikasi Dinkes',
    LEPTO_PE_REJECTED: 'PE Leptospirosis Dikembalikan Dinkes',
    LEPTO_KLB_ALERT: 'ALERT KLB Leptospirosis',
    LEPTO_WEEKLY_REMINDER: 'Pengingat Laporan Mingguan Leptospirosis',
    AI_EWS_ALERT: 'Peringatan Dini VEKTORIS Radar AI',
};

export function getWaEventLabel(eventKind: string): string {
    return WA_EVENT_LABELS[eventKind] ?? eventKind;
}

export function resolveAppOrigin(env?: {
    NEXT_PUBLIC_APP_URL?: string;
    BETTER_AUTH_URL?: string;
}): string {
    const source =
        env ?? (typeof process !== 'undefined' ? process.env : undefined) ?? {};
    const candidates = [source.NEXT_PUBLIC_APP_URL, source.BETTER_AUTH_URL];
    for (const raw of candidates) {
        const trimmed = raw?.trim();
        if (!trimmed) continue;
        if (/^https?:\/\/[^/\s]+/i.test(trimmed)) {
            return trimmed.replace(/\/+$/, '');
        }
    }
    return '';
}

export function buildAppUrl(path: string, origin?: string): string {
    const normalizedPath = path.startsWith('/') ? path : `/${path}`;
    const resolvedOrigin =
        origin !== undefined
            ? origin.trim().replace(/\/+$/, '')
            : resolveAppOrigin();
    if (!resolvedOrigin) return normalizedPath;
    return `${resolvedOrigin}${normalizedPath}`;
}

export function formatWaWilayah(params: {
    kelurahan?: string | null;
    kecamatan?: string | null;
    rt?: string | null;
    rw?: string | null;
    kota?: string | null;
}): string {
    const parts: string[] = [];
    const kel = params.kelurahan?.trim();
    const kec = params.kecamatan?.trim();
    const rt = params.rt?.trim();
    const rw = params.rw?.trim();
    const kota = params.kota?.trim();

    if (kel) parts.push(`Kel. ${kel}`);
    if (kec) parts.push(`Kec. ${kec}`);

    let location = parts.join(', ');
    if (rt || rw) {
        const rtRw = `RT ${rt || '-'}/RW ${rw || '-'}`;
        location = location ? `${location} (${rtRw})` : rtRw;
    }

    if (kota) {
        if (!location) {
            location = kota;
        } else if (!location.toLowerCase().includes(kota.toLowerCase())) {
            location = `${location}, ${kota}`;
        }
    }

    return location || '-';
}

function sanitizePiiField(value?: string | null): string | null {
    const trimmed = value?.trim();
    if (
        !trimmed ||
        trimmed === '-' ||
        trimmed === '—' ||
        trimmed === '[TIDAK DAPAT DIDEKRIPSI]'
    ) {
        return null;
    }
    return trimmed;
}

function parseWaDateValue(value?: Date | string | null): Date | null {
    if (!value) return null;
    if (value instanceof Date) {
        return Number.isNaN(value.getTime()) ? null : value;
    }
    const trimmed = value.trim();
    if (!trimmed) return null;
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
        const d = new Date(`${trimmed}T12:00:00+07:00`);
        return Number.isNaN(d.getTime()) ? null : d;
    }
    const d = new Date(trimmed);
    return Number.isNaN(d.getTime()) ? null : d;
}

export function formatWaDate(value?: Date | string | null): string | null {
    const d = parseWaDateValue(value);
    if (!d) return null;
    return new Intl.DateTimeFormat('id-ID', {
        timeZone: 'Asia/Jakarta',
        day: '2-digit',
        month: 'short',
        year: 'numeric',
    }).format(d);
}

export function formatWaDateKey(value?: Date | string | null): string | null {
    const d = parseWaDateValue(value);
    if (!d) return null;
    return new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Jakarta',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).format(d);
}

/**
 * Formats a complete Indonesian residential address for official surveillance
 * notifications: street address + RT/RW + Kel. + Kec. + Kota, avoiding duplicate
 * RT/RW or Kota tokens if already typed inside the street address.
 */
export function formatWaFullAddress(params: {
    patientAddress?: string | null;
    rt?: string | null;
    rw?: string | null;
    kelurahan?: string | null;
    kecamatan?: string | null;
    kota?: string | null;
}): string {
    const street = sanitizePiiField(params.patientAddress);
    const rt = params.rt?.trim();
    const rw = params.rw?.trim();
    const kel = params.kelurahan?.trim();
    const kec = params.kecamatan?.trim();
    const kota = params.kota?.trim();

    const segments: string[] = [];
    if (street) {
        segments.push(street);
    }

    if (rt || rw) {
        const rtRw = `RT ${rt || '-'}/RW ${rw || '-'}`;
        const streetHasRtRw =
            street !== null &&
            /\brt\.?\s*\d+/i.test(street) &&
            /\brw\.?\s*\d+/i.test(street);
        if (!streetHasRtRw) {
            segments.push(rtRw);
        }
    }

    const joinedSoFar = () => segments.join(', ').toLowerCase();

    if (kel && !joinedSoFar().includes(`kel. ${kel.toLowerCase()}`)) {
        segments.push(`Kel. ${kel}`);
    }
    if (kec && !joinedSoFar().includes(`kec. ${kec.toLowerCase()}`)) {
        segments.push(`Kec. ${kec}`);
    }
    if (kota && !joinedSoFar().includes(kota.toLowerCase())) {
        segments.push(kota);
    }

    return segments.join(', ') || '-';
}

export type WaReportTemplateInput = {
    eventKind: WaTemplateEventKind;
    reportId: string;
    reportNumber: string;
    patientNik?: string | null;
    patientName?: string | null;
    patientAddress?: string | null;
    patientPhone?: string | null;
    caseType?: string | null;
    admissionDate?: Date | string | null;
    kelurahan?: string | null;
    kecamatan?: string | null;
    rt?: string | null;
    rw?: string | null;
    kota?: string | null;
    sourceFacilityName?: string | null;
    statusOrSla?: string | null;
    note?: string | null;
    clusterId?: string | null;
    clusterNeighborCount?: number | null;
    puskesmasName?: string | null;
    titleOverride?: string;
    salutationOverride?: string;
    introOverride?: string;
    includeReplyInstructions?: boolean;
    pathOverride?: string;
    origin?: string;
};

type EventHeaderMeta = {
    title: string;
    salutation: string;
    intro: string;
    defaultStatus: string;
    defaultReplyInstructions?: boolean;
};

const EVENT_HEADERS: Record<WaTemplateEventKind, EventHeaderMeta> = {
    ASSIGNMENT: {
        title: '[VEKTORIS] Penugasan Kasus DBD Baru',
        salutation: 'Yth. Petugas Arbovirosis Puskesmas,',
        intro: 'Dengan hormat, kami sampaikan penugasan kasus DBD berikut untuk segera diverifikasi dan ditindaklanjuti:',
        defaultStatus: 'Menunggu penerimaan Puskesmas (SLA 24 jam)',
        defaultReplyInstructions: true,
    },
    NEW_REPORT: {
        title: '[VEKTORIS] Laporan Kasus DBD Baru',
        salutation: 'Yth. Tim Surveilans Dinas Kesehatan,',
        intro: 'Dengan hormat, berikut kami sampaikan informasi laporan kasus DBD baru yang telah tercatat di sistem:',
        defaultStatus: 'Laporan masuk dan tercatat di sistem surveilans',
    },
    CROSS_BORDER: {
        title: '[VEKTORIS] Kasus Lintas Wilayah Domisili',
        salutation: 'Yth. Tim Surveilans Dinas Kesehatan,',
        intro: 'Dengan hormat, terdeteksi laporan kasus DBD dengan domisili luar wilayah yang memerlukan disposisi:',
        defaultStatus: 'Menunggu disposisi Dinas Kesehatan',
    },
    CROSS_BORDER_REFERRAL: {
        title: '[VEKTORIS] Rujukan Surveilans Lintas Wilayah',
        salutation: 'Yth. Tim Surveilans Dinas Kesehatan Daerah Tujuan,',
        intro: 'Dengan hormat, berikut kami teruskan rujukan kasus lintas wilayah yang telah diverifikasi oleh Dinas Kesehatan:',
        defaultStatus: 'Terverifikasi Dinas Kesehatan — diteruskan ke daerah tujuan',
    },
    REPORT_REJECTED: {
        title: '[VEKTORIS] Laporan Dikembalikan Puskesmas',
        salutation: 'Yth. Bapak/Ibu Petugas Surveilans,',
        intro: 'Dengan hormat, kami informasikan bahwa laporan kasus DBD berikut dikembalikan oleh Puskesmas:',
        defaultStatus: 'Perlu pemeriksaan / disposisi ulang',
    },
    CLUSTER_ALERT: {
        title: '[VEKTORIS] Peringatan Klaster Spasial <=100m',
        salutation: 'Yth. Bapak/Ibu Petugas Surveilans,',
        intro: 'Dengan hormat, sistem mendeteksi potensi klaster kasus DBD berdekatan (radius <=100m dalam 14 hari):',
        defaultStatus: 'Terdeteksi klaster kasus berdekatan dalam 14 hari',
    },
    PE_COMPLETED: {
        title: '[VEKTORIS] Hasil PE Selesai Dilaporkan',
        salutation: 'Yth. Tim Surveilans Dinas Kesehatan,',
        intro: 'Dengan hormat, laporan hasil Penyelidikan Epidemiologi (PE) kasus DBD berikut telah disubmit:',
        defaultStatus: 'Menunggu verifikasi Dinas Kesehatan',
    },
    PE_VERIFIED: {
        title: '[VEKTORIS] Hasil PE Terverifikasi Dinkes',
        salutation: 'Yth. Petugas Arbovirosis Puskesmas,',
        intro: 'Dengan hormat, kami informasikan hasil verifikasi Penyelidikan Epidemiologi (PE) dari Dinas Kesehatan:',
        defaultStatus: 'Terverifikasi Dinkes (tanpa fogging fokus)',
    },
    PE_REJECTED: {
        title: '[VEKTORIS] Hasil PE Dikembalikan Dinkes',
        salutation: 'Yth. Petugas Arbovirosis Puskesmas,',
        intro: 'Dengan hormat, laporan hasil Penyelidikan Epidemiologi (PE) berikut dikembalikan untuk dilengkapi:',
        defaultStatus: 'Perlu revisi / PE ulang oleh Puskesmas',
    },
    FOGGING_REQUIRED: {
        title: '[VEKTORIS] Wajib Fogging Fokus — Siklus 1',
        salutation: 'Yth. Petugas Arbovirosis Puskesmas,',
        intro: 'Dengan hormat, berdasarkan hasil verifikasi PE positif penularan, dimohon segera melaksanakan Fogging Fokus:',
        defaultStatus:
            'PE positif penularan, segera laksanakan Fogging Siklus 1',
    },
    FOGGING_SCHEDULED: {
        title: '[VEKTORIS] Jadwal Fogging Siklus 2 (H+7)',
        salutation: 'Yth. Bapak/Ibu Petugas Surveilans,',
        intro: 'Dengan hormat, kami informasikan pembaruan jadwal pelaksanaan Fogging Fokus Siklus 2:',
        defaultStatus: 'Siklus 1 selesai, Siklus 2 terjadwal H+7',
    },
    FOGGING_H_MINUS_1: {
        title: '[VEKTORIS] Pengingat H-1 Fogging Siklus 2',
        salutation: 'Yth. Petugas Arbovirosis Puskesmas,',
        intro: 'Dengan hormat, sebagai pengingat bahwa besok merupakan jadwal pelaksanaan Fogging Fokus Siklus 2:',
        defaultStatus: 'Besok jadwal pelaksanaan Fogging Siklus 2',
    },
    FOGGING_DAY_0: {
        title: '[VEKTORIS] Jatuh Tempo Fogging Siklus 2 (Hari Ini)',
        salutation: 'Yth. Petugas Arbovirosis Puskesmas,',
        intro: 'Dengan hormat, hari ini merupakan jadwal pelaksanaan Fogging Fokus Siklus 2 untuk kasus berikut:',
        defaultStatus: 'Hari ini jadwal pelaksanaan Fogging Siklus 2',
    },
    FOGGING_COMPLETED: {
        title: '[VEKTORIS] Fogging Fokus Selesai',
        salutation: 'Yth. Bapak/Ibu Petugas Surveilans,',
        intro: 'Dengan hormat, kami informasikan bahwa pelaksanaan Fogging Fokus untuk kasus berikut telah selesai:',
        defaultStatus: 'Pelaksanaan fogging telah tercatat selesai',
    },
    SLA_WARNING_6H: {
        title: '[VEKTORIS] Peringatan SLA Verifikasi (Sisa 6 Jam)',
        salutation: 'Yth. Petugas Arbovirosis Puskesmas,',
        intro: 'Dengan hormat, kami mengingatkan bahwa batas waktu penerimaan kasus DBD berikut tersisa 6 jam:',
        defaultStatus: 'Tersisa 6 jam sebelum batas penerimaan 24 jam',
        defaultReplyInstructions: true,
    },
    SLA_ESCALATION_24H: {
        title: '[VEKTORIS] Eskalasi SLA 24 Jam Terlampaui',
        salutation: 'Yth. Bapak/Ibu Petugas Surveilans,',
        intro: 'Dengan hormat, kasus DBD berikut telah melewati batas waktu verifikasi 24 jam dan dieskalasikan:',
        defaultStatus:
            'Belum diterima Puskesmas dalam 24 jam (dieskalasi ke Dinkes)',
    },
    PE_SLA_WARNING: {
        title: '[VEKTORIS] Eskalasi SLA Investigasi PE 72 Jam',
        salutation: 'Yth. Bapak/Ibu Petugas Surveilans,',
        intro: 'Dengan hormat, laporan Penyelidikan Epidemiologi (PE) kasus berikut telah melewati batas SLA 72 jam:',
        defaultStatus: 'Laporan PE belum disubmit dalam 72 jam sejak diterima',
    },
    PE_SLA_WARNING_12H: {
        title: '[VEKTORIS] Peringatan SLA Investigasi PE (Sisa 12 Jam)',
        salutation: 'Yth. Petugas Arbovirosis Puskesmas,',
        intro: 'Dengan hormat, kami mengingatkan bahwa batas waktu penyelesaian Penyelidikan Epidemiologi (PE) kasus DBD berikut tersisa 12 jam:',
        defaultStatus: 'Tersisa 12 jam sebelum batas SLA PE 72 jam',
        defaultReplyInstructions: true,
    },
    PE_STARTED: {
        title: '[VEKTORIS] Investigasi PE Dimulai',
        salutation: 'Yth. Tim Surveilans Dinas Kesehatan,',
        intro: 'Dengan hormat, kami informasikan bahwa Puskesmas telah memulai investigasi Penyelidikan Epidemiologi (PE) untuk kasus berikut:',
        defaultStatus:
            'Investigasi PE sedang berlangsung (SLA 72 jam berjalan)',
    },
    MANUAL_ALERT: {
        title: '[VEKTORIS] Pemberitahuan Kasus DBD',
        salutation: 'Yth. Bapak/Ibu Petugas Surveilans,',
        intro: 'Dengan hormat, mohon perhatian dan tindak lanjut atas laporan kasus DBD berikut:',
        defaultStatus: 'Mohon segera ditindaklanjuti di aplikasi',
    },
    TEST: {
        title: '[VEKTORIS] Uji Koneksi Gateway WhatsApp',
        salutation: 'Yth. Administrator Sistem,',
        intro: 'Dengan hormat, berikut merupakan pesan pengujian koneksi gateway WhatsApp VEKTORIS:',
        defaultStatus: 'Pengujian pengiriman pesan aktif',
    },
};

/**
 * Formats formal official Dinas Kesehatan WhatsApp surveillance notifications.
 * Includes No. Laporan, NIK, Nama Pasien, Klasifikasi, Alamat Lengkap (with RT/RW,
 * Kel/Kec/Kota), optional No. HP (only when provided), Sumber Faskes, Status/SLA,
 * clickable detail URL, and 2-way WhatsApp confirmation instructions when applicable.
 */
export function buildWaReportMessage(input: WaReportTemplateInput): string {
    const meta = EVENT_HEADERS[input.eventKind] ?? EVENT_HEADERS.MANUAL_ALERT;
    const patientNik = sanitizePiiField(input.patientNik);
    const patientName = sanitizePiiField(input.patientName);
    const patientPhone = sanitizePiiField(input.patientPhone);
    const caseLabel = input.caseType
        ? (CASE_TYPE_LABEL[input.caseType] ?? input.caseType)
        : null;
    const admissionLabel = formatWaDate(input.admissionDate);
    const fullAddress = formatWaFullAddress({
        patientAddress: input.patientAddress,
        rt: input.rt,
        rw: input.rw,
        kelurahan: input.kelurahan,
        kecamatan: input.kecamatan,
        kota: input.kota,
    });
    const statusText = input.statusOrSla?.trim() || meta.defaultStatus;
    const targetPath =
        input.pathOverride ??
        (input.eventKind === 'CROSS_BORDER'
            ? '/admin/koreksi-wilayah?tab=cross_border'
            : input.eventKind === 'FOGGING_H_MINUS_1' ||
                input.eventKind === 'FOGGING_DAY_0'
              ? '/tindak-lanjut'
              : `/laporan/${input.reportId}`);
    const url = buildAppUrl(targetPath, input.origin);
    const showReplyInstructions =
        input.includeReplyInstructions ??
        Boolean(meta.defaultReplyInstructions);

    const lines: string[] = [
        `*${input.titleOverride?.trim() || meta.title}*`,
        '',
        input.salutationOverride?.trim() || meta.salutation,
        input.introOverride?.trim() || meta.intro,
        '',
        '*Data Kasus & Identitas Pasien*',
        `• No. Laporan: ${input.reportNumber}`,
        `• NIK: ${patientNik ?? '-'}`,
    ];

    if (patientName) {
        lines.push(`• Nama Pasien: ${patientName}`);
    }
    if (caseLabel) {
        lines.push(`• Klasifikasi: ${caseLabel}`);
    }
    if (admissionLabel) {
        lines.push(`• Tanggal Dirawat: ${admissionLabel}`);
    }
    lines.push(`• Alamat Lengkap: ${fullAddress}`);
    if (patientPhone) {
        lines.push(`• No. HP: ${patientPhone}`);
    }
    if (input.sourceFacilityName?.trim()) {
        lines.push(`• Sumber Faskes: ${input.sourceFacilityName.trim()}`);
    }
    if (input.puskesmasName?.trim()) {
        lines.push(`• Puskesmas Wilayah: ${input.puskesmasName.trim()}`);
    }
    if (input.clusterId?.trim()) {
        const countInfo =
            typeof input.clusterNeighborCount === 'number' &&
            input.clusterNeighborCount > 0
                ? ` (${input.clusterNeighborCount} kasus lain radius <=100m)`
                : '';
        lines.push(`• Klaster: ${input.clusterId.trim()}${countInfo}`);
    }
    lines.push(`• Status/SLA: ${statusText}`);
    if (input.note?.trim()) {
        lines.push(`• Catatan: ${input.note.trim()}`);
    }

    lines.push('');
    lines.push(`Tautan: ${url}`);

    if (showReplyInstructions) {
        lines.push('');
        lines.push('*Konfirmasi Balasan via WhatsApp:*');
        lines.push(
            `• Balas *TERIMA ${input.reportNumber}* (atau cukup balas *TERIMA*) untuk menerima tugas & memulai PE.`,
        );
        lines.push(
            `• Balas *TOLAK ${input.reportNumber} <alasan>* apabila bukan wilayah kerja Puskesmas Anda.`,
        );
    }

    lines.push('');
    lines.push('Atas perhatian dan kerja samanya, kami ucapkan terima kasih.');
    lines.push('_Tim Surveilans Arbovirosis — Dinas Kesehatan (VEKTORIS)_');

    return lines.join('\n');
}

export function buildManualWaTemplate(params: {
    context: ManualNotifyContext;
    target?: ManualWaTargetKind | null;
    puskesmasName?: string | null;
    reportId: string;
    reportNumber: string;
    patientNik?: string | null;
    patientName?: string | null;
    patientAddress?: string | null;
    patientPhone?: string | null;
    caseType?: string | null;
    admissionDate?: Date | string | null;
    kelurahan?: string | null;
    kecamatan?: string | null;
    rt?: string | null;
    rw?: string | null;
    kota?: string | null;
    sourceFacilityName?: string | null;
    locationUnconfirmed?: boolean;
    includeReplyInstructions?: boolean;
    pathOverride?: string | null;
    origin?: string;
}): string {
    const copy = params.target
        ? resolveManualWaCopy({
              target: params.target,
              programLabel: 'DBD',
              puskesmasName: params.puskesmasName,
              sourceFacilityName: params.sourceFacilityName,
              patientName: params.patientName,
          })
        : null;
    const allowReply =
        params.target !== undefined && params.target !== null
            ? (params.target === 'PUSKESMAS' ||
                  params.target === 'PUSKESMAS_AND_DINKES') &&
              Boolean(params.includeReplyInstructions)
            : params.includeReplyInstructions;

    if (params.context === 'PE') {
        return buildWaReportMessage({
            eventKind: 'MANUAL_ALERT',
            reportId: params.reportId,
            reportNumber: params.reportNumber,
            patientNik: params.patientNik,
            patientName: params.patientName,
            patientAddress: params.patientAddress,
            patientPhone: params.patientPhone,
            caseType: params.caseType,
            admissionDate: params.admissionDate,
            kelurahan: params.kelurahan,
            kecamatan: params.kecamatan,
            rt: params.rt,
            rw: params.rw,
            kota: params.kota,
            sourceFacilityName: params.sourceFacilityName,
            puskesmasName: params.puskesmasName,
            salutationOverride: copy?.salutation,
            statusOrSla:
                'Pengingat Penyelidikan Epidemiologi (PE) — mohon cek dan lengkapi hasil PE',
            includeReplyInstructions: false,
            pathOverride: params.pathOverride ?? undefined,
            origin: params.origin,
        });
    }
    if (params.context === 'FOGGING') {
        return buildWaReportMessage({
            eventKind: 'MANUAL_ALERT',
            reportId: params.reportId,
            reportNumber: params.reportNumber,
            patientNik: params.patientNik,
            patientName: params.patientName,
            patientAddress: params.patientAddress,
            patientPhone: params.patientPhone,
            caseType: params.caseType,
            admissionDate: params.admissionDate,
            kelurahan: params.kelurahan,
            kecamatan: params.kecamatan,
            rt: params.rt,
            rw: params.rw,
            kota: params.kota,
            sourceFacilityName: params.sourceFacilityName,
            puskesmasName: params.puskesmasName,
            salutationOverride: copy?.salutation,
            statusOrSla:
                'Pengingat pelaksanaan Fogging Fokus — mohon cek jadwal di menu Tindak Lanjut',
            includeReplyInstructions: false,
            pathOverride: params.pathOverride ?? '/tindak-lanjut',
            origin: params.origin,
        });
    }
    return buildWaReportMessage({
        eventKind: 'MANUAL_ALERT',
        reportId: params.reportId,
        reportNumber: params.reportNumber,
        patientNik: params.patientNik,
        patientName: params.patientName,
        patientAddress: params.patientAddress,
        patientPhone: params.patientPhone,
        caseType: params.caseType,
        admissionDate: params.admissionDate,
        kelurahan: params.kelurahan,
        kecamatan: params.kecamatan,
        rt: params.rt,
        rw: params.rw,
        kota: params.kota,
        sourceFacilityName: params.sourceFacilityName,
        puskesmasName: params.puskesmasName,
        titleOverride: copy?.title,
        salutationOverride: copy?.salutation,
        introOverride: copy?.intro,
        statusOrSla: params.locationUnconfirmed
            ? 'Mohon konfirmasi lokasi/koordinat pasien dan tindak lanjut laporan'
            : (copy?.defaultStatus ??
              'Mohon segera ditindaklanjuti di aplikasi VEKTORIS'),
        includeReplyInstructions: allowReply,
        pathOverride: params.pathOverride ?? undefined,
        origin: params.origin,
    });
}

export type WaGhprTemplateInput = {
    eventKind: WaGhprEventKind;
    ghprReportId: string;
    reportNumber: string;
    patientNik?: string | null;
    patientName?: string | null;
    patientAddress?: string | null;
    patientPhonePrimary?: string | null;
    patientPhoneSecondary?: string | null;
    kelurahan?: string | null;
    kecamatan?: string | null;
    rt?: string | null;
    rw?: string | null;
    kota?: string | null;
    animalInfo?: string | null;
    exposureCategoryLabel?: string | null;
    varSummary?: string | null;
    treatmentDate?: Date | string | null;
    incidentAt?: Date | string | null;
    sourceFacilityName?: string | null;
    puskesmasName?: string | null;
    titleOverride?: string;
    salutationOverride?: string;
    introOverride?: string;
    statusOrSla?: string | null;
    note?: string | null;
    includeReplyInstructions?: boolean;
    pathOverride?: string | null;
    origin?: string;
};

const GHPR_EVENT_HEADERS: Record<
    WaGhprTemplateInput['eventKind'],
    { title: string; salutation: string; intro: string; defaultStatus: string }
> = {
    GHPR_ASSIGNMENT: {
        title: '[VEKTORIS · GHPR] Penugasan Kasus Gigitan Rabies Baru',
        salutation: 'Yth. Petugas Zoonosis Puskesmas,',
        intro: 'Dengan hormat, kami sampaikan laporan kasus Gigitan Hewan Penular Rabies (GHPR) baru untuk segera diverifikasi dan ditindaklanjuti:',
        defaultStatus: 'Menunggu penerimaan Puskesmas (SLA 24 jam)',
    },
    GHPR_CROSS_BORDER: {
        title: '[VEKTORIS · GHPR] Kasus GHPR Lintas Wilayah Domisili',
        salutation: 'Yth. Tim Surveilans Dinas Kesehatan,',
        intro: 'Dengan hormat, terdeteksi laporan kasus GHPR dengan domisili luar wilayah kota yang memerlukan disposisi:',
        defaultStatus: 'Menunggu disposisi Dinas Kesehatan',
    },
    GHPR_REJECTED: {
        title: '[VEKTORIS · GHPR] Laporan GHPR Dikembalikan Puskesmas',
        salutation: 'Yth. Tim Surveilans Dinas Kesehatan & RS Pelapor,',
        intro: 'Dengan hormat, laporan kasus GHPR berikut dikembalikan oleh Puskesmas:',
        defaultStatus: 'Perlu pemeriksaan / disposisi ulang',
    },
    GHPR_SLA_BREACH: {
        title: '[VEKTORIS · GHPR] Peringatan SLA 24 Jam Belum Ditanggapi',
        salutation: 'Yth. Petugas Zoonosis Puskesmas,',
        intro: 'Dengan hormat, laporan kasus GHPR berikut telah melewati batas 24 jam tanpa tanggapan Puskesmas dan perlu segera ditindaklanjuti:',
        defaultStatus:
            'Melewati SLA 24 jam — segera terima atau kembalikan dengan catatan',
    },
    GHPR_RC_REFERRAL: {
        title: '[VEKTORIS · GHPR] Rujukan Jadwal VAR Lanjutan',
        salutation: 'Yth. Petugas Faskes Rujukan / Rabies Center,',
        intro: 'Dengan hormat, pasien GHPR berikut dirujuk kepada faskes Anda untuk kelanjutan jadwal Vaksin Anti Rabies (VAR):',
        defaultStatus: 'Rujukan jadwal VAR lanjutan di faskes Anda',
    },
    GHPR_UNMAPPED: {
        title: '[VEKTORIS · GHPR] Kasus Belum Terpetakan ke Puskesmas',
        salutation: 'Yth. Tim Surveilans Dinas Kesehatan,',
        intro: 'Dengan hormat, laporan kasus GHPR berikut belum memiliki Puskesmas pembina sehingga memerlukan penetapan wilayah:',
        defaultStatus: 'Menunggu pemetaan Puskesmas wilayah oleh Dinkes',
    },
    GHPR_VERIFIED: {
        title: '[VEKTORIS · GHPR] Kasus GHPR Terverifikasi Dinkes',
        salutation: 'Yth. Petugas Zoonosis Puskesmas & Faskes Pelapor,',
        intro: 'Dengan hormat, kasus GHPR berikut telah diverifikasi oleh Dinas Kesehatan:',
        defaultStatus: 'Terverifikasi Dinkes',
    },
    GHPR_VAR_REMINDER_H1: {
        title: '[VEKTORIS · GHPR] Pengingat H-1 Dosis VAR Lanjutan',
        salutation: 'Yth. Petugas Zoonosis Puskesmas,',
        intro: 'Dengan hormat, sebagai pengingat bahwa besok merupakan jadwal pemberian Vaksin Anti Rabies (VAR) lanjutan untuk pasien berikut:',
        defaultStatus:
            'Jadwal dosis VAR besok — mohon koordinasi kedatangan pasien',
    },
    GHPR_VAR_DAY0: {
        title: '[VEKTORIS · GHPR] Jadwal Dosis VAR Hari Ini',
        salutation: 'Yth. Petugas Zoonosis Puskesmas,',
        intro: 'Dengan hormat, hari ini merupakan jadwal pemberian Vaksin Anti Rabies (VAR) lanjutan untuk pasien berikut:',
        defaultStatus:
            'Jatuh tempo dosis VAR hari ini — catat realisasi di aplikasi',
    },
    GHPR_OBS_14D_REMINDER: {
        title: '[VEKTORIS · GHPR] Evaluasi Akhir Observasi HPR Hari ke-14',
        salutation: 'Yth. Petugas Zoonosis Puskesmas,',
        intro: 'Dengan hormat, masa observasi Hewan Penular Rabies (HPR) selama 14 hari telah tercapai. Mohon koordinasi dengan Dinas Peternakan/Puskeswan untuk memperbarui hasil observasi:',
        defaultStatus: 'Evaluasi H-14 observasi HPR (sehat/bergejala/mati)',
    },
    GHPR_LYSSA_KLB_ALERT: {
        title: '[VEKTORIS · DARURAT 24 JAM] Alert Suspek Lyssa / Kematian Rabies',
        salutation: 'Yth. Tim Surveilans Dinas Kesehatan,',
        intro: 'SEGERA TINDAKLANJUTI (Alert W1/SKDR 24 Jam): Tercatat perkembangan gejala klinis suspek Lyssa / kematian terkait rabies pada kasus berikut:',
        defaultStatus: 'ALERT KLB 24 JAM — Suspek Lyssa / Kematian Rabies',
    },
};

export function buildWaGhprMessage(input: WaGhprTemplateInput): string {
    const meta = GHPR_EVENT_HEADERS[input.eventKind];
    const patientNik = sanitizePiiField(input.patientNik);
    const patientName = sanitizePiiField(input.patientName);
    const phone1 = sanitizePiiField(input.patientPhonePrimary);
    const phone2 = sanitizePiiField(input.patientPhoneSecondary);
    const phones = [phone1, phone2].filter(Boolean).join(' / ');
    const fullAddress = formatWaFullAddress({
        patientAddress: input.patientAddress,
        rt: input.rt,
        rw: input.rw,
        kelurahan: input.kelurahan,
        kecamatan: input.kecamatan,
        kota: input.kota,
    });
    const treatmentLabel = formatWaDate(
        input.treatmentDate ?? input.incidentAt,
    );
    const incidentLabel = formatWaDate(input.incidentAt);
    const txKey = formatWaDateKey(input.treatmentDate);
    const incKey = formatWaDateKey(input.incidentAt);
    const targetPath =
        input.pathOverride?.trim() || `/ghpr/${input.ghprReportId}`;
    const url = buildAppUrl(targetPath, input.origin);

    const lines: string[] = [
        `*${input.titleOverride?.trim() || meta.title}*`,
        '',
        input.salutationOverride?.trim() || meta.salutation,
        input.introOverride?.trim() || meta.intro,
        '',
        '*Ringkasan Kasus GHPR*',
        `• No. Laporan: ${input.reportNumber}`,
        `• NIK: ${patientNik ?? '-'}`,
    ];

    if (patientName) lines.push(`• Nama Pasien: ${patientName}`);
    if (phones) lines.push(`• No. HP Kontak: ${phones}`);
    if (treatmentLabel) {
        lines.push(`• Tanggal Berobat: ${treatmentLabel}`);
    }
    if (txKey && incKey && txKey !== incKey && incidentLabel) {
        lines.push(`• Tanggal Kejadian: ${incidentLabel}`);
    }
    lines.push(`• Alamat Domisili: ${fullAddress}`);
    if (input.animalInfo?.trim()) {
        lines.push(`• Hewan Penggigit: ${input.animalInfo.trim()}`);
    }
    if (input.exposureCategoryLabel?.trim()) {
        lines.push(`• Kategori Pajanan: ${input.exposureCategoryLabel.trim()}`);
    }
    if (input.varSummary?.trim()) {
        lines.push(`• Tatalaksana VAR/SAR: ${input.varSummary.trim()}`);
    }
    if (input.sourceFacilityName?.trim()) {
        lines.push(`• Faskes Pelapor: ${input.sourceFacilityName.trim()}`);
    }
    if (input.puskesmasName?.trim()) {
        lines.push(`• Puskesmas Wilayah: ${input.puskesmasName.trim()}`);
    }
    lines.push(
        `• Status/SLA: ${input.statusOrSla?.trim() || meta.defaultStatus}`,
    );
    if (input.note?.trim()) {
        lines.push(`• Catatan: ${input.note.trim()}`);
    }

    lines.push('');
    lines.push(`Tautan Detail & Tindak Lanjut: ${url}`);

    const showReplyInstructions =
        input.includeReplyInstructions ?? input.eventKind === 'GHPR_ASSIGNMENT';
    if (showReplyInstructions) {
        lines.push('');
        lines.push('*Konfirmasi Balasan via WhatsApp:*');
        lines.push(
            `• Balas *TERIMA ${input.reportNumber}* (atau cukup balas *TERIMA*) untuk menerima penugasan kasus GHPR.`,
        );
        lines.push(
            `• Balas *TOLAK ${input.reportNumber} <alasan>* apabila bukan wilayah kerja Puskesmas Anda.`,
        );
    }

    lines.push('');
    lines.push('Atas perhatian dan kerja samanya, kami ucapkan terima kasih.');
    lines.push('_Tim Surveilans Zoonosis — Dinas Kesehatan (VEKTORIS)_');

    return lines.join('\n');
}

export type WaPaghbtbTemplateInput = {
    eventKind: WaPaghbtbEventKind;
    paghbtbReportId: string;
    reportNumber: string;
    patientNik?: string | null;
    patientName?: string | null;
    patientAddress?: string | null;
    patientPhonePrimary?: string | null;
    patientPhoneSecondary?: string | null;
    kelurahan?: string | null;
    kecamatan?: string | null;
    kota?: string | null;
    agentInfo?: string | null;
    envenomationLabel?: string | null;
    antivenomSummary?: string | null;
    treatmentDate?: Date | string | null;
    incidentAt?: Date | string | null;
    sourceFacilityName?: string | null;
    puskesmasName?: string | null;
    titleOverride?: string;
    salutationOverride?: string;
    introOverride?: string;
    statusOrSla?: string | null;
    note?: string | null;
    includeReplyInstructions?: boolean;
    pathOverride?: string | null;
    origin?: string;
};

const PAGHBTB_EVENT_HEADERS: Record<
    WaPaghbtbEventKind,
    { title: string; salutation: string; intro: string; defaultStatus: string }
> = {
    PAGHBTB_ASSIGNED: {
        title: 'PENUGASAN SURVEILANS PAGHBTB',
        salutation: 'Yth. Petugas Zoonosis Puskesmas,',
        intro: 'Terdapat laporan baru Penyakit Akibat Gigitan Hewan Berbisa & Tumbuhan/Jamur Beracun (PAGHBTB) pada wilayah kerja Anda:',
        defaultStatus: 'Menunggu penerimaan & pemantauan Puskesmas',
    },
    PAGHBTB_ACCEPTED: {
        title: 'KASUS PAGHBTB DITERIMA PUSKESMAS',
        salutation: 'Yth. Tim Surveilans Dinas Kesehatan & Faskes Pelapor,',
        intro: 'Penugasan kasus PAGHBTB telah diterima oleh Puskesmas wilayah domisili:',
        defaultStatus: 'Diterima Puskesmas — Dalam Pemantauan',
    },
    PAGHBTB_REJECTED: {
        title: 'PENOLAKAN WILAYAH KASUS PAGHBTB',
        salutation: 'Yth. Tim Surveilans Dinas Kesehatan & Faskes Pelapor,',
        intro: 'Puskesmas menolak penugasan kasus PAGHBTB berikut untuk peninjauan ulang wilayah / alamat domisili:',
        defaultStatus: 'Ditolak Puskesmas — Perlu Disposisi Ulang Dinkes',
    },
    PAGHBTB_REASSIGNED: {
        title: 'DISPOSISI ULANG KASUS PAGHBTB',
        salutation: 'Yth. Petugas Zoonosis Puskesmas,',
        intro: 'Dinas Kesehatan telah menetapkan ulang wilayah kerja untuk kasus PAGHBTB berikut:',
        defaultStatus: 'Penugasan ulang Puskesmas oleh Dinkes',
    },
    PAGHBTB_CROSS_BORDER: {
        title: 'KASUS PAGHBTB LINTAS WILAYAH',
        salutation: 'Yth. Tim Surveilans Dinas Kesehatan,',
        intro: 'Laporan PAGHBTB berikut berdomisili di luar wilayah kota dan menunggu disposisi lintas daerah:',
        defaultStatus: 'Luar wilayah — Menunggu Disposisi Dinkes',
    },
    PAGHBTB_VERIFIED: {
        title: 'VERIFIKASI KASUS PAGHBTB',
        salutation: 'Yth. Faskes Pelapor & Puskesmas Terkait,',
        intro: 'Laporan kasus PAGHBTB berikut telah diverifikasi oleh Dinas Kesehatan:',
        defaultStatus: 'Terverifikasi Dinas Kesehatan',
    },
    PAGHBTB_CLOSED: {
        title: 'PENUTUPAN KASUS PAGHBTB',
        salutation: 'Yth. Faskes Pelapor & Puskesmas Terkait,',
        intro: 'Pemantauan dan pencatatan kasus PAGHBTB berikut telah dinyatakan tuntas dan diarsipkan:',
        defaultStatus: 'Tuntas & Arsip',
    },
    PAGHBTB_SEVERE_ALERT: {
        title: 'ALERT KASUS PAGHBTB BERAT / FATAL',
        salutation: 'Yth. Tim Surveilans Dinas Kesehatan,',
        intro: 'PERHATIAN SEGERA: Tercatat kasus envenomasi/keracunan berat atau kematian (PAGHBTB) yang membutuhkan pemantauan klinis & ketersediaan SABU:',
        defaultStatus: 'ALERT Kasus Berat / Meninggal Dunia',
    },
};

export function buildWaPaghbtbMessage(input: WaPaghbtbTemplateInput): string {
    const meta = PAGHBTB_EVENT_HEADERS[input.eventKind];
    const patientNik = sanitizePiiField(input.patientNik);
    const patientName = sanitizePiiField(input.patientName);
    const phone1 = sanitizePiiField(input.patientPhonePrimary);
    const phone2 = sanitizePiiField(input.patientPhoneSecondary);
    const phones = [phone1, phone2].filter(Boolean).join(' / ');
    const fullAddress = formatWaFullAddress({
        patientAddress: input.patientAddress,
        kelurahan: input.kelurahan,
        kecamatan: input.kecamatan,
        kota: input.kota,
    });
    const treatmentLabel = formatWaDate(
        input.treatmentDate ?? input.incidentAt,
    );
    const incidentLabel = formatWaDate(input.incidentAt);
    const txKey = formatWaDateKey(input.treatmentDate);
    const incKey = formatWaDateKey(input.incidentAt);
    const targetPath =
        input.pathOverride?.trim() || `/paghbtb/${input.paghbtbReportId}`;
    const url = buildAppUrl(targetPath, input.origin);

    const lines: string[] = [
        `*${input.titleOverride?.trim() || meta.title}*`,
        '',
        input.salutationOverride?.trim() || meta.salutation,
        input.introOverride?.trim() || meta.intro,
        '',
        '*Ringkasan Kasus PAGHBTB*',
        `• No. Laporan: ${input.reportNumber}`,
        `• NIK: ${patientNik ?? '-'}`,
    ];

    if (patientName) lines.push(`• Nama Pasien: ${patientName}`);
    if (phones) lines.push(`• No. HP Kontak: ${phones}`);
    if (treatmentLabel) {
        lines.push(`• Tanggal Berobat: ${treatmentLabel}`);
    }
    if (txKey && incKey && txKey !== incKey && incidentLabel) {
        lines.push(`• Tanggal Kejadian: ${incidentLabel}`);
    }
    lines.push(`• Alamat Domisili: ${fullAddress}`);
    if (input.agentInfo?.trim()) {
        lines.push(`• Penyebab / Agen: ${input.agentInfo.trim()}`);
    }
    if (input.envenomationLabel?.trim()) {
        lines.push(`• Derajat Klinis: ${input.envenomationLabel.trim()}`);
    }
    if (input.antivenomSummary?.trim()) {
        lines.push(`• Anti Venom (SABU): ${input.antivenomSummary.trim()}`);
    }
    if (input.sourceFacilityName?.trim()) {
        lines.push(`• Faskes Pelapor: ${input.sourceFacilityName.trim()}`);
    }
    if (input.puskesmasName?.trim()) {
        lines.push(`• Puskesmas Wilayah: ${input.puskesmasName.trim()}`);
    }
    lines.push(
        `• Status/SLA: ${input.statusOrSla?.trim() || meta.defaultStatus}`,
    );
    if (input.note?.trim()) {
        lines.push(`• Catatan: ${input.note.trim()}`);
    }

    lines.push('');
    lines.push(`Tautan Detail & Tindak Lanjut: ${url}`);

    if (input.includeReplyInstructions) {
        lines.push('');
        lines.push(
            'Silakan buka tautan di atas untuk menerima atau meninjau domisili kasus.',
        );
    }

    lines.push('');
    lines.push('Atas perhatian dan kerja samanya, kami ucapkan terima kasih.');
    lines.push('_Tim Surveilans Zoonosis — Dinas Kesehatan (VEKTORIS)_');

    return lines.join('\n');
}

export type WaLeptoTemplateInput = {
    eventKind: WaLeptoEventKind;
    leptoReportId: string;
    reportNumber: string;
    patientNik?: string | null;
    patientName?: string | null;
    patientAddress?: string | null;
    patientPhone?: string | null;
    kelurahan?: string | null;
    kecamatan?: string | null;
    kota?: string | null;
    rt?: string | null;
    rw?: string | null;
    onsetDate?: Date | string | null;
    caseClassLabel?: string | null;
    outcomeLabel?: string | null;
    isKlbAlert?: boolean;
    sourceFacilityName?: string | null;
    puskesmasName?: string | null;
    titleOverride?: string;
    salutationOverride?: string;
    introOverride?: string;
    statusOrSla?: string | null;
    note?: string | null;
    includeReplyInstructions?: boolean;
    pathOverride?: string | null;
    origin?: string;
};

const LEPTO_EVENT_HEADERS: Record<
    WaLeptoTemplateInput['eventKind'],
    { title: string; salutation: string; intro: string; defaultStatus: string }
> = {
    LEPTO_NEW_REPORT: {
        title: '[VEKTORIS · LEPTO] Laporan Kasus Leptospirosis Baru',
        salutation: 'Yth. Tim Surveilans Zoonosis Dinas Kesehatan,',
        intro: 'Dengan hormat, kami sampaikan laporan kasus tersangka Leptospirosis baru untuk dipantau dan ditindaklanjuti:',
        defaultStatus: 'Menunggu penugasan Puskesmas wilayah',
    },
    LEPTO_ASSIGNMENT: {
        title: '[VEKTORIS · LEPTO] Penugasan Kasus Leptospirosis',
        salutation: 'Yth. Petugas Zoonosis Puskesmas,',
        intro: 'Dengan hormat, terdapat kasus tersangka Leptospirosis yang ditugaskan ke Puskesmas Anda (PE + Surat Notifikasi ≤24 jam sejak diagnosis):',
        defaultStatus: 'Menunggu penerimaan Puskesmas (SLA 24 jam)',
    },
    LEPTO_CROSS_BORDER: {
        title: '[VEKTORIS · LEPTO] Kasus Leptospirosis Lintas Wilayah',
        salutation: 'Yth. Tim Surveilans Dinas Kesehatan,',
        intro: 'Dengan hormat, terdeteksi laporan kasus Leptospirosis berdomisili luar wilayah kota yang memerlukan disposisi:',
        defaultStatus: 'Menunggu disposisi Dinas Kesehatan',
    },
    LEPTO_REJECTED: {
        title: '[VEKTORIS · LEPTO] Laporan Leptospirosis Dikembalikan Puskesmas',
        salutation: 'Yth. Tim Surveilans Dinas Kesehatan & Faskes Pelapor,',
        intro: 'Dengan hormat, laporan kasus Leptospirosis berikut dikembalikan oleh Puskesmas:',
        defaultStatus: 'Perlu pemeriksaan / disposisi ulang',
    },
    LEPTO_PE_COMPLETED: {
        title: '[VEKTORIS · LEPTO] Hasil PE Leptospirosis Selesai',
        salutation: 'Yth. Tim Surveilans Zoonosis Dinas Kesehatan,',
        intro: 'Dengan hormat, hasil Penyelidikan Epidemiologi (PE) Leptospirosis berikut telah disubmit Puskesmas:',
        defaultStatus: 'Menunggu verifikasi Dinas Kesehatan',
    },
    LEPTO_PE_VERIFIED: {
        title: '[VEKTORIS · LEPTO] PE Leptospirosis Terverifikasi Dinkes',
        salutation: 'Yth. Petugas Zoonosis Puskesmas,',
        intro: 'Dengan hormat, hasil PE kasus Leptospirosis berikut telah diverifikasi Dinas Kesehatan:',
        defaultStatus: 'Terverifikasi Dinkes — lanjut laporan mingguan',
    },
    LEPTO_PE_REJECTED: {
        title: '[VEKTORIS · LEPTO] Hasil PE Dikembalikan Dinkes',
        salutation: 'Yth. Petugas Zoonosis Puskesmas,',
        intro: 'Dengan hormat, hasil PE kasus Leptospirosis berikut dikembalikan untuk dilengkapi:',
        defaultStatus: 'Perlu revisi / pelengkapan PE oleh Puskesmas',
    },
    LEPTO_KLB_ALERT: {
        title: '[VEKTORIS · DARURAT 24 JAM] ALERT KLB Leptospirosis',
        salutation: 'Yth. Tim Surveilans Dinas Kesehatan,',
        intro: 'SEGERA TINDAKLANJUTI (Alert 24 Jam): tercatat kasus Leptospirosis pada area KLB/bencana berikut:',
        defaultStatus: 'ALERT KLB 24 JAM — Leptospirosis',
    },
    LEPTO_WEEKLY_REMINDER: {
        title: '[VEKTORIS · LEPTO] Pengingat Laporan Mingguan Leptospirosis',
        salutation: 'Yth. Petugas Zoonosis Puskesmas,',
        intro: 'Dengan hormat, mohon kirimkan Laporan Mingguan Leptospirosis (Lampiran 6) Puskesmas Anda. Bila tidak ada kasus, cukup tandai NIHIL:',
        defaultStatus: 'Laporan mingguan menunggu diisi',
    },
};

export function buildWaLeptoMessage(input: WaLeptoTemplateInput): string {
    const meta = LEPTO_EVENT_HEADERS[input.eventKind];
    const patientNik = sanitizePiiField(input.patientNik);
    const patientName = sanitizePiiField(input.patientName);
    const phone = sanitizePiiField(input.patientPhone);
    const fullAddress = formatWaFullAddress({
        patientAddress: input.patientAddress,
        rt: input.rt,
        rw: input.rw,
        kelurahan: input.kelurahan,
        kecamatan: input.kecamatan,
        kota: input.kota,
    });
    const onsetLabel = formatWaDate(input.onsetDate);
    const targetPath =
        input.pathOverride?.trim() || `/lepto/${input.leptoReportId}`;
    const url = buildAppUrl(targetPath, input.origin);

    const lines: string[] = [
        `*${input.titleOverride?.trim() || meta.title}*`,
        '',
        input.salutationOverride?.trim() || meta.salutation,
        input.introOverride?.trim() || meta.intro,
        '',
        '*Ringkasan Kasus Leptospirosis*',
        `• No. Laporan: ${input.reportNumber}`,
        `• NIK: ${patientNik ?? '-'}`,
    ];

    if (patientName) lines.push(`• Nama Pasien: ${patientName}`);
    if (phone) lines.push(`• No. HP Kontak: ${phone}`);
    if (onsetLabel) lines.push(`• Mulai Sakit (Demam): ${onsetLabel}`);
    if (input.caseClassLabel?.trim()) {
        lines.push(`• Klasifikasi: ${input.caseClassLabel.trim()}`);
    }
    if (input.outcomeLabel?.trim()) {
        lines.push(`• Keadaan Penderita: ${input.outcomeLabel.trim()}`);
    }
    if (input.isKlbAlert) {
        lines.push('• Flag KLB/Bencana: YA — perhatian khusus');
    }
    lines.push(`• Alamat Domisili: ${fullAddress}`);
    if (input.sourceFacilityName?.trim()) {
        lines.push(`• Faskes Pelapor: ${input.sourceFacilityName.trim()}`);
    }
    if (input.puskesmasName?.trim()) {
        lines.push(`• Puskesmas Wilayah: ${input.puskesmasName.trim()}`);
    }
    lines.push(
        `• Status/SLA: ${input.statusOrSla?.trim() || meta.defaultStatus}`,
    );
    if (input.note?.trim()) {
        lines.push(`• Catatan: ${input.note.trim()}`);
    }

    lines.push('');
    lines.push(`Tautan Detail & Tindak Lanjut: ${url}`);

    const showReplyInstructions =
        input.includeReplyInstructions ??
        input.eventKind === 'LEPTO_ASSIGNMENT';
    if (showReplyInstructions) {
        lines.push('');
        lines.push('*Konfirmasi Balasan via WhatsApp:*');
        lines.push(
            `• Balas *TERIMA ${input.reportNumber}* (atau cukup balas *TERIMA*) untuk menerima penugasan kasus Leptospirosis.`,
        );
        lines.push(
            `• Balas *TOLAK ${input.reportNumber} <alasan>* apabila bukan wilayah kerja Puskesmas Anda.`,
        );
    }

    lines.push('');
    lines.push('Atas perhatian dan kerja samanya, kami ucapkan terima kasih.');
    lines.push('_Tim Surveilans Zoonosis — Dinas Kesehatan (VEKTORIS)_');

    return lines.join('\n');
}

/**
 * Zero-PII WhatsApp template for VEKTORIS Radar AI alerts.
 * Includes shortCode so officers can reply `ACK <kode>` or `SELESAI <kode>`.
 */
export function buildWaAiAlertMessage(params: {
    shortCode: string;
    category: string;
    program: string;
    severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
    title: string;
    summary: string;
    kelurahan?: string | null;
    origin?: string;
}): string {
    const url = buildAppUrl('/radar-ai', params.origin);
    const lines = [
        `*[VEKTORIS RADAR AI · ${params.severity}]*`,
        `Kode Alert: *${params.shortCode}*`,
        `Modul: ${params.program} · Kategori: ${params.category}`,
        '',
        `*${params.title}*`,
        params.summary,
    ];
    if (params.kelurahan?.trim()) {
        lines.push(`Wilayah: Kel. ${params.kelurahan.trim()}`);
    }
    lines.push('');
    lines.push(`Detail & Dashboard: ${url}`);
    lines.push('');
    lines.push('*Balasan Cepat Petugas:*');
    lines.push(`• Balas *ACK ${params.shortCode}* untuk konfirmasi diterima.`);
    lines.push(`• Balas *SELESAI ${params.shortCode}* jika sudah ditindaklanjuti.`);
    lines.push('• Balas *RADAR* atau *AKSI* untuk ringkasan terbaru.');
    lines.push('');
    lines.push('_Peringatan otomatis lokal (0 PII pasien) — VEKTORIS Radar AI_');
    return lines.join('\n');
}
