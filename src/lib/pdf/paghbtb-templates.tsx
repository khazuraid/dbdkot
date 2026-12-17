import React from 'react';
import {
    Document,
    Image,
    Page,
    StyleSheet,
    Text,
    View,
} from '@react-pdf/renderer';
import {
    getPaghbtbAgentLabel,
    PAGHBTB_AGENT_CATEGORY_LABEL,
    PAGHBTB_ANTIVENOM_LABEL,
    PAGHBTB_BODY_AREA_TAGS,
    PAGHBTB_CARE_PLAN_LABEL,
    PAGHBTB_ENVENOMATION_LABEL,
    PAGHBTB_FIRST_AID_TAGS,
    PAGHBTB_MECHANISM_LABEL,
    PAGHBTB_OUTCOME_LABEL,
    PAGHBTB_SYMPTOM_TAGS,
    type PaghbtbAgentCategory,
    type PaghbtbAntivenomType,
    type PaghbtbCarePlan,
    type PaghbtbEnvenomationGrade,
    type PaghbtbExposureMechanism,
    type PaghbtbOutcome,
} from '../domain/paghbtb-labels';

export type PaghbtbPdfData = {
    reportNumber: string;
    medicalRecordNumber: string | null;
    patientName: string;
    patientNik: string | null;
    patientBirthPlace: string | null;
    patientBirthDate: Date | string | null;
    patientAge: number;
    patientGender: 'L' | 'P';
    phonePrimary: string | null;
    phoneSecondary: string | null;
    patientAddress: string;
    kelurahan: string | null;
    kecamatan: string | null;
    kota: string | null;
    rt: string | null;
    rw: string | null;
    incidentAt: Date | string;
    incidentSameAsDomicile: boolean;
    incidentAddress: string | null;
    incidentKelurahan: string | null;
    incidentKecamatan: string | null;
    incidentKota: string | null;
    agentCategory: PaghbtbAgentCategory;
    agentType: string;
    agentDetail: string | null;
    chronology: string | null;
    exposureMechanism: PaghbtbExposureMechanism;
    biteCount: number;
    affectedBodyAreas: string[];
    affectedBodyDetail: string | null;
    envenomationGrade: PaghbtbEnvenomationGrade;
    symptomTags: string[];
    firstAidTags: string[];
    igdInitialTreatment: string | null;
    carePlan: PaghbtbCarePlan;
    dpjpName: string | null;
    dpjpFollowUpTreatment: string | null;
    antivenomGiven: boolean;
    antivenomType: PaghbtbAntivenomType | null;
    antivenomVialCount: number | null;
    antivenomAdministeredAt: Date | string | null;
    antivenomBrand: string | null;
    antivenomBatch: string | null;
    antivenomRoute: 'IV_DRIP' | 'IV_BOLUS' | 'IM' | null;
    antivenomRepeatGiven: boolean;
    antivenomTotalVials: number | null;
    antivenomAdverseReaction: boolean;
    antivenomAdverseNotes: string | null;
    patientOutcome: PaghbtbOutcome;
    dischargeDate: Date | string | null;
    outcomeNotes: string | null;
    sourceFacilityName: string | null;
    assignedPuskesmasName: string | null;
    printedAt?: Date | string;
    dinasHeaderName?: string;
    logoSrc?: string | null;
};

const styles = StyleSheet.create({
    page: {
        paddingTop: 24,
        paddingBottom: 24,
        paddingHorizontal: 28,
        fontSize: 9,
        fontFamily: 'Helvetica',
        color: '#111827',
        lineHeight: 1.35,
    },
    kop: {
        flexDirection: 'row',
        alignItems: 'center',
        borderBottomWidth: 1.5,
        borderBottomColor: '#111827',
        paddingBottom: 8,
        marginBottom: 10,
        gap: 10,
    },
    logo: {
        width: 36,
        height: 36,
        objectFit: 'contain',
    },
    kopText: {
        flex: 1,
    },
    kopGov: {
        fontSize: 9,
        fontWeight: 'bold',
        textTransform: 'uppercase',
    },
    kopTitle: {
        fontSize: 11,
        fontWeight: 'bold',
        marginTop: 2,
    },
    kopSub: {
        fontSize: 8,
        color: '#4B5563',
        marginTop: 1,
    },
    metaLine: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        marginBottom: 8,
        fontSize: 8,
        color: '#374151',
    },
    table: {
        borderWidth: 1,
        borderColor: '#111827',
    },
    row: {
        flexDirection: 'row',
        borderBottomWidth: 0.75,
        borderBottomColor: '#9CA3AF',
        minHeight: 20,
    },
    rowLast: {
        flexDirection: 'row',
        minHeight: 20,
    },
    cellLabel: {
        width: '38%',
        paddingVertical: 4,
        paddingHorizontal: 6,
        borderRightWidth: 0.75,
        borderRightColor: '#9CA3AF',
        backgroundColor: '#F9FAFB',
        fontWeight: 'bold',
    },
    cellValue: {
        width: '62%',
        paddingVertical: 4,
        paddingHorizontal: 6,
    },
    sectionHeader: {
        backgroundColor: '#E5E7EB',
        borderBottomWidth: 0.75,
        borderBottomColor: '#9CA3AF',
        paddingVertical: 4,
        paddingHorizontal: 6,
        fontWeight: 'bold',
        fontSize: 9,
    },
    subText: {
        fontSize: 7.5,
        fontWeight: 'normal',
        color: '#4B5563',
        marginTop: 1,
    },
    signRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        marginTop: 16,
    },
    signBox: {
        width: '44%',
        fontSize: 8.5,
    },
    signSpace: {
        height: 42,
    },
    footer: {
        marginTop: 12,
        fontSize: 7.5,
        color: '#6B7280',
        textAlign: 'right',
    },
});

function formatDateId(v?: Date | string | null, withTime = false): string {
    if (!v) return '-';
    const d = v instanceof Date ? v : new Date(v);
    if (Number.isNaN(d.getTime())) return '-';
    return new Intl.DateTimeFormat('id-ID', {
        timeZone: 'Asia/Jakarta',
        day: '2-digit',
        month: 'long',
        year: 'numeric',
        ...(withTime
            ? { hour: '2-digit', minute: '2-digit', hour12: false }
            : {}),
    }).format(d);
}

const BODY_AREA_LABEL_MAP = new Map<string, string>(
    PAGHBTB_BODY_AREA_TAGS.map((t) => [t.key, t.label]),
);
const SYMPTOM_LABEL_MAP = new Map<string, string>(
    PAGHBTB_SYMPTOM_TAGS.map((t) => [t.key, t.label]),
);
const FIRST_AID_LABEL_MAP = new Map<string, string>(
    PAGHBTB_FIRST_AID_TAGS.map((t) => [t.key, t.label]),
);

function mapTags(tags: string[], map: Map<string, string>): string {
    if (!tags || tags.length === 0) return '-';
    return tags.map((k) => map.get(k) ?? k).join(', ');
}

export function PaghbtbFormPdfDocument({ data }: { data: PaghbtbPdfData }) {
    const ttlParts = [
        data.patientBirthPlace || null,
        data.patientBirthDate ? formatDateId(data.patientBirthDate) : null,
    ].filter(Boolean);
    const ttlText = `${ttlParts.length > 0 ? ttlParts.join(', ') : '-'} (${data.patientAge} th · ${data.patientGender === 'L' ? 'Laki-laki' : 'Perempuan'})`;

    const phones = [data.phonePrimary, data.phoneSecondary]
        .filter(Boolean)
        .join(' / ');

    const domicileParts = [
        data.patientAddress,
        data.rt || data.rw ? `RT ${data.rt || '-'}/RW ${data.rw || '-'}` : null,
        data.kelurahan ? `Kel. ${data.kelurahan}` : null,
        data.kecamatan ? `Kec. ${data.kecamatan}` : null,
        data.kota,
    ].filter(Boolean);

    const incidentLoc = data.incidentSameAsDomicile
        ? `Sama dengan alamat domisili (${[data.kelurahan ? `Kel. ${data.kelurahan}` : null, data.kecamatan ? `Kec. ${data.kecamatan}` : null].filter(Boolean).join(', ') || '-'})`
        : [
              data.incidentAddress,
              data.incidentKelurahan ? `Kel. ${data.incidentKelurahan}` : null,
              data.incidentKecamatan ? `Kec. ${data.incidentKecamatan}` : null,
              data.incidentKota,
          ]
              .filter(Boolean)
              .join(', ') || '-';

    const agentLabel = `${PAGHBTB_AGENT_CATEGORY_LABEL[data.agentCategory]} — ${getPaghbtbAgentLabel(data.agentType)}${data.agentDetail ? ` (${data.agentDetail})` : ''}`;
    const mechanismLabel = PAGHBTB_MECHANISM_LABEL[data.exposureMechanism];

    const bodyText = [
        mapTags(data.affectedBodyAreas, BODY_AREA_LABEL_MAP),
        data.affectedBodyDetail ? `Detail: ${data.affectedBodyDetail}` : null,
    ]
        .filter((s) => s && s !== '-')
        .join(' — ');

    const initialTx = [
        data.firstAidTags.length > 0
            ? `Tindakan: ${mapTags(data.firstAidTags, FIRST_AID_LABEL_MAP)}`
            : null,
        data.igdInitialTreatment,
    ]
        .filter(Boolean)
        .join('\n');

    const antivenomStatus = data.antivenomGiven
        ? `YA — ${data.antivenomType ? PAGHBTB_ANTIVENOM_LABEL[data.antivenomType] : 'SABU Polivalen'}${data.antivenomTotalVials ?? data.antivenomVialCount ? ` (Total ${data.antivenomTotalVials ?? data.antivenomVialCount} vial)` : ''}`
        : 'TIDAK DIBERIKAN';

    const sabuDetailParts = data.antivenomGiven
        ? [
              data.antivenomVialCount
                  ? `Dosis Awal: ${data.antivenomVialCount} vial`
                  : null,
              data.antivenomRoute ? `Rute: ${data.antivenomRoute}` : null,
              data.antivenomAdministeredAt
                  ? `Waktu: ${formatDateId(data.antivenomAdministeredAt, true)}`
                  : null,
              data.antivenomBrand ? `Merek: ${data.antivenomBrand}` : null,
              data.antivenomBatch ? `No. Batch: ${data.antivenomBatch}` : null,
              data.antivenomRepeatGiven ? 'Mendapat Dosis Ulang: Ya' : null,
              data.antivenomAdverseReaction
                  ? `Reaksi Alergi/KIPI: Ya (${data.antivenomAdverseNotes ?? '-'})`
                  : 'Reaksi Alergi/KIPI: Tidak ada',
          ].filter(Boolean)
        : ['Tidak diberikan Anti Venom / SABU pada kasus ini.'];

    const rows: Array<{
        label: string;
        sub?: string;
        value: string;
    }> = [
        { label: 'Nama Pasien', value: data.patientName || '-' },
        { label: 'NIK', value: data.patientNik || '-' },
        { label: 'TTL / Umur & JK', value: ttlText },
        {
            label: 'No Handphone',
            sub: '(minimal 2 nomor berbeda)',
            value: phones || '-',
        },
        {
            label: 'Alamat Domisili',
            value: domicileParts.join(', ') || '-',
        },
        {
            label: 'Tanggal dan jam kejadian',
            value: formatDateId(data.incidentAt, true),
        },
        { label: 'Alamat Kejadian', value: incidentLoc },
        { label: 'Jenis Hewan / Tumbuhan', value: agentLabel },
        {
            label: 'Kronologi',
            sub: 'Bagaimana pasien tergigit / tersengat / terpapar (Mekanisme kejadian)',
            value: `${mechanismLabel}${data.chronology ? ` — ${data.chronology}` : ''}`,
        },
        {
            label: 'Jumlah gigitan / sengatan',
            value: `${data.biteCount} kali`,
        },
        {
            label: 'Bagian tubuh yang terkena',
            value: bodyText || '-',
        },
        { label: 'Tatalaksana awal IGD', value: initialTx || '-' },
        {
            label: 'Rencana Rawat Jalan / Rawat Inap / APS',
            value: PAGHBTB_CARE_PLAN_LABEL[data.carePlan],
        },
        {
            label: 'Tatalaksana Lanjutan sesuai DPJP',
            value: [
                data.dpjpName ? `DPJP: ${data.dpjpName}` : null,
                data.dpjpFollowUpTreatment,
            ]
                .filter(Boolean)
                .join('\n') || '-',
        },
        {
            label: 'Apakah mendapatkan Anti Venom?',
            value: antivenomStatus,
        },
    ];

    const clinicalRows: Array<{ label: string; value: string }> = [
        {
            label: 'Derajat Klinis & Gejala (Kemenkes RI)',
            value: `${PAGHBTB_ENVENOMATION_LABEL[data.envenomationGrade]}${data.symptomTags.length > 0 ? `\nGejala: ${mapTags(data.symptomTags, SYMPTOM_LABEL_MAP)}` : ''}`,
        },
        {
            label: 'Rincian Pemberian Anti Venom (SABU)',
            value: sabuDetailParts.join(' · '),
        },
        {
            label: 'Kondisi Akhir / Outcome Pasien',
            value: `${PAGHBTB_OUTCOME_LABEL[data.patientOutcome]}${data.dischargeDate ? ` (Tgl Keluar/Pulang: ${formatDateId(data.dischargeDate)})` : ''}${data.outcomeNotes ? `\nCatatan: ${data.outcomeNotes}` : ''}`,
        },
    ];

    return (
        <Document title={`Formulir PAGHBTB - ${data.reportNumber}`}>
            <Page size="A4" style={styles.page}>
                <View style={styles.kop}>
                    {data.logoSrc ? (
                        // eslint-disable-next-line jsx-a11y/alt-text
                        <Image src={data.logoSrc} style={styles.logo} />
                    ) : null}
                    <View style={styles.kopText}>
                        <Text style={styles.kopGov}>
                            {data.dinasHeaderName ||
                                'DINAS KESEHATAN — SURVEILANS ZOONOSIS'}
                        </Text>
                        <Text style={styles.kopTitle}>
                            FORMULIR PENCATATAN PENYAKIT AKIBAT GIGITAN HEWAN
                            BERBISA DAN TUMBUHAN/JAMUR BERACUN (PAGHBTB)
                        </Text>
                        <Text style={styles.kopSub}>
                            Pedoman Surveilans Zoonosis Kemenkes RI
                        </Text>
                    </View>
                </View>

                <View style={styles.metaLine}>
                    <Text>
                        No. Register: {data.reportNumber}
                        {data.medicalRecordNumber
                            ? `  |  No. RM: ${data.medicalRecordNumber}`
                            : ''}
                    </Text>
                    <Text>
                        Faskes Pelapor: {data.sourceFacilityName || '-'}
                    </Text>
                </View>

                <View style={styles.table}>
                    {rows.map((row, idx) => (
                        <View key={idx} style={styles.row} wrap={false}>
                            <View style={styles.cellLabel}>
                                <Text>{row.label}</Text>
                                {row.sub ? (
                                    <Text style={styles.subText}>{row.sub}</Text>
                                ) : null}
                            </View>
                            <View style={styles.cellValue}>
                                <Text>{row.value}</Text>
                            </View>
                        </View>
                    ))}

                    <View style={styles.sectionHeader}>
                        <Text>
                            LAMPIRAN KLINIS, RINCIAN SABU & OUTCOME (STANDAR
                            KEMENKES RI)
                        </Text>
                    </View>

                    {clinicalRows.map((row, idx) => (
                        <View
                            key={row.label}
                            style={
                                idx === clinicalRows.length - 1
                                    ? styles.rowLast
                                    : styles.row
                            }
                            wrap={false}
                        >
                            <View style={styles.cellLabel}>
                                <Text>{row.label}</Text>
                            </View>
                            <View style={styles.cellValue}>
                                <Text>{row.value}</Text>
                            </View>
                        </View>
                    ))}
                </View>

                <View style={styles.signRow} wrap={false}>
                    <View style={styles.signBox}>
                        <Text>Petugas Surveilans Puskesmas Wilayah,</Text>
                        <Text style={styles.subText}>
                            {data.assignedPuskesmasName || 'Puskesmas Domisili'}
                        </Text>
                        <View style={styles.signSpace} />
                        <Text>( ____________________________ )</Text>
                    </View>
                    <View style={styles.signBox}>
                        <Text>
                            Petugas Pelapor / DPJP Faskes,
                        </Text>
                        <Text style={styles.subText}>
                            {data.sourceFacilityName || 'Fasilitas Kesehatan'}
                        </Text>
                        <View style={styles.signSpace} />
                        <Text>( ____________________________ )</Text>
                    </View>
                </View>

                <Text style={styles.footer}>
                    Dicetak melalui VEKTORIS pada{' '}
                    {formatDateId(data.printedAt ?? new Date(), true)}
                </Text>
            </Page>
        </Document>
    );
}
