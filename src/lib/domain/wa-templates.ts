import { CASE_TYPE_LABEL, type ManualNotifyContext } from './report-labels';

export type WaTemplateEventKind =
    | 'ASSIGNMENT'
    | 'NEW_REPORT'
    | 'REPORT_REJECTED'
    | 'CLUSTER_ALERT'
    | 'SLA_WARNING_6H'
    | 'SLA_ESCALATION_24H'
    | 'PE_SLA_WARNING'
    | 'PE_COMPLETED'
    | 'PE_VERIFIED'
    | 'PE_REJECTED'
    | 'FOGGING_REQUIRED'
    | 'FOGGING_SCHEDULED'
    | 'FOGGING_H_MINUS_1'
    | 'FOGGING_DAY_0'
    | 'FOGGING_COMPLETED'
    | 'CROSS_BORDER'
    | 'MANUAL_ALERT'
    | 'TEST';

export const WA_EVENT_LABELS: Record<string, string> = {
    ASSIGNMENT: 'Penugasan Puskesmas',
    NEW_REPORT: 'Laporan Kasus Baru',
    CROSS_BORDER: 'Kasus Lintas Wilayah',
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
    MANUAL_ALERT: 'Pesan Manual Petugas',
    TEST: 'Uji Koneksi Gateway',
};

export function getWaEventLabel(eventKind: string): string {
    return WA_EVENT_LABELS[eventKind] ?? eventKind;
}

export function resolveAppOrigin(env?: {
    NEXT_PUBLIC_APP_URL?: string;
    BETTER_AUTH_URL?: string;
}): string {
    const source =
        env ??
        (typeof process !== 'undefined' ? process.env : undefined) ??
        {};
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
        origin !== undefined ? origin.trim().replace(/\/+$/, '') : resolveAppOrigin();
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

function sanitizePatientName(name?: string | null): string | null {
    const trimmed = name?.trim();
    if (!trimmed || trimmed === '—' || trimmed === '[TIDAK DAPAT DIDEKRIPSI]') {
        return null;
    }
    return trimmed;
}

export type WaReportTemplateInput = {
    eventKind: WaTemplateEventKind;
    reportId: string;
    reportNumber: string;
    patientName?: string | null;
    caseType?: string | null;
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
    pathOverride?: string;
    origin?: string;
};

const EVENT_HEADERS: Record<WaTemplateEventKind, { title: string; defaultStatus: string }> = {
    ASSIGNMENT: {
        title: '[WALI-EPI] Penugasan Kasus DBD Baru',
        defaultStatus: 'Menunggu penerimaan Puskesmas (SLA 24 jam)',
    },
    NEW_REPORT: {
        title: '[WALI-EPI] Laporan Kasus DBD Baru',
        defaultStatus: 'Laporan masuk dan tercatat di sistem surveilans',
    },
    CROSS_BORDER: {
        title: '[WALI-EPI] Kasus Lintas Wilayah Domisili',
        defaultStatus: 'Menunggu disposisi Dinas Kesehatan',
    },
    REPORT_REJECTED: {
        title: '[WALI-EPI] Laporan Ditolak Puskesmas',
        defaultStatus: 'Perlu pemeriksaan / disposisi ulang',
    },
    CLUSTER_ALERT: {
        title: '[WALI-EPI] Peringatan Klaster Spasial <=100m',
        defaultStatus: 'Terdeteksi klaster kasus berdekatan dalam 14 hari',
    },
    PE_COMPLETED: {
        title: '[WALI-EPI] Hasil PE Selesai Dilaporkan',
        defaultStatus: 'Menunggu verifikasi Dinas Kesehatan',
    },
    PE_VERIFIED: {
        title: '[WALI-EPI] Hasil PE Terverifikasi Dinkes',
        defaultStatus: 'Terverifikasi Dinkes (tanpa fogging fokus)',
    },
    PE_REJECTED: {
        title: '[WALI-EPI] Hasil PE Dikembalikan Dinkes',
        defaultStatus: 'Perlu revisi / PE ulang oleh Puskesmas',
    },
    FOGGING_REQUIRED: {
        title: '[WALI-EPI] Wajib Fogging Fokus — Siklus 1',
        defaultStatus: 'PE positif penularan, segera laksanakan Fogging Siklus 1',
    },
    FOGGING_SCHEDULED: {
        title: '[WALI-EPI] Jadwal Fogging Siklus 2 (H+7)',
        defaultStatus: 'Siklus 1 selesai, Siklus 2 terjadwal H+7',
    },
    FOGGING_H_MINUS_1: {
        title: '[WALI-EPI] Pengingat H-1 Fogging Siklus 2',
        defaultStatus: 'Besok jadwal pelaksanaan Fogging Siklus 2',
    },
    FOGGING_DAY_0: {
        title: '[WALI-EPI] Jatuh Tempo Fogging Siklus 2 (Hari Ini)',
        defaultStatus: 'Hari ini jadwal pelaksanaan Fogging Siklus 2',
    },
    FOGGING_COMPLETED: {
        title: '[WALI-EPI] Fogging Fokus Selesai',
        defaultStatus: 'Pelaksanaan fogging telah tercatat selesai',
    },
    SLA_WARNING_6H: {
        title: '[WALI-EPI] Peringatan SLA Verifikasi (Sisa 6 Jam)',
        defaultStatus: 'Tersisa 6 jam sebelum batas penerimaan 24 jam',
    },
    SLA_ESCALATION_24H: {
        title: '[WALI-EPI] Eskalasi SLA 24 Jam Terlampaui',
        defaultStatus: 'Belum diterima Puskesmas dalam 24 jam (dieskalasi ke Dinkes)',
    },
    PE_SLA_WARNING: {
        title: '[WALI-EPI] Eskalasi SLA Investigasi PE 72 Jam',
        defaultStatus: 'Laporan PE belum disubmit dalam 72 jam sejak diterima',
    },
    MANUAL_ALERT: {
        title: '[WALI-EPI] Pengingat Laporan Kasus DBD',
        defaultStatus: 'Mohon segera ditindaklanjuti di aplikasi',
    },
    TEST: {
        title: '[WALI-EPI] Uji Koneksi Gateway WhatsApp',
        defaultStatus: 'Pengujian pengiriman pesan aktif',
    },
};

/**
 * Formats structured WhatsApp surveillance notifications.
 * Privacy rule: includes Patient Name, Report Number, Classification, Wilayah
 * (Kel/Kec/RT/RW), Source Facility, Status/SLA, and direct clickable URL.
 * Never includes NIK, street address, or patient phone number.
 */
export function buildWaReportMessage(input: WaReportTemplateInput): string {
    const meta = EVENT_HEADERS[input.eventKind] ?? EVENT_HEADERS.MANUAL_ALERT;
    const patientName = sanitizePatientName(input.patientName);
    const caseLabel = input.caseType
        ? (CASE_TYPE_LABEL[input.caseType] ?? input.caseType)
        : null;
    const wilayah = formatWaWilayah({
        kelurahan: input.kelurahan,
        kecamatan: input.kecamatan,
        rt: input.rt,
        rw: input.rw,
        kota: input.kota,
    });
    const statusText = input.statusOrSla?.trim() || meta.defaultStatus;
    const targetPath =
        input.pathOverride ??
        (input.eventKind === 'CROSS_BORDER'
            ? '/laporan/lintas-wilayah'
            : input.eventKind === 'FOGGING_H_MINUS_1' ||
                input.eventKind === 'FOGGING_DAY_0'
              ? '/tindak-lanjut'
              : `/laporan/${input.reportId}`);
    const url = buildAppUrl(targetPath, input.origin);

    const lines: string[] = [`*${meta.title}*`];
    lines.push(`• No. Laporan: ${input.reportNumber}`);
    if (patientName) {
        lines.push(`• Nama Pasien: ${patientName}`);
    }
    if (caseLabel) {
        lines.push(`• Klasifikasi: ${caseLabel}`);
    }
    lines.push(`• Wilayah: ${wilayah}`);
    if (input.sourceFacilityName?.trim()) {
        lines.push(`• Sumber Faskes: ${input.sourceFacilityName.trim()}`);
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
    lines.push(`Tautan: ${url}`);

    return lines.join('\n');
}

export function buildManualWaTemplate(params: {
    context: ManualNotifyContext;
    reportId: string;
    reportNumber: string;
    patientName?: string | null;
    caseType?: string | null;
    kelurahan?: string | null;
    kecamatan?: string | null;
    rt?: string | null;
    rw?: string | null;
    sourceFacilityName?: string | null;
    locationUnconfirmed?: boolean;
    origin?: string;
}): string {
    if (params.context === 'PE') {
        return buildWaReportMessage({
            eventKind: 'MANUAL_ALERT',
            reportId: params.reportId,
            reportNumber: params.reportNumber,
            patientName: params.patientName,
            caseType: params.caseType,
            kelurahan: params.kelurahan,
            kecamatan: params.kecamatan,
            rt: params.rt,
            rw: params.rw,
            sourceFacilityName: params.sourceFacilityName,
            statusOrSla:
                'Pengingat Penyelidikan Epidemiologi (PE) — mohon cek dan lengkapi hasil PE',
            origin: params.origin,
        });
    }
    if (params.context === 'FOGGING') {
        return buildWaReportMessage({
            eventKind: 'MANUAL_ALERT',
            reportId: params.reportId,
            reportNumber: params.reportNumber,
            patientName: params.patientName,
            caseType: params.caseType,
            kelurahan: params.kelurahan,
            kecamatan: params.kecamatan,
            rt: params.rt,
            rw: params.rw,
            sourceFacilityName: params.sourceFacilityName,
            statusOrSla:
                'Pengingat pelaksanaan Fogging Fokus — mohon cek jadwal di menu Tindak Lanjut',
            pathOverride: '/tindak-lanjut',
            origin: params.origin,
        });
    }
    return buildWaReportMessage({
        eventKind: 'MANUAL_ALERT',
        reportId: params.reportId,
        reportNumber: params.reportNumber,
        patientName: params.patientName,
        caseType: params.caseType,
        kelurahan: params.kelurahan,
        kecamatan: params.kecamatan,
        rt: params.rt,
        rw: params.rw,
        sourceFacilityName: params.sourceFacilityName,
        statusOrSla: params.locationUnconfirmed
            ? 'Mohon konfirmasi lokasi/koordinat pasien dan tindak lanjut laporan'
            : 'Mohon segera ditindaklanjuti di aplikasi WALI-EPI',
        origin: params.origin,
    });
}
