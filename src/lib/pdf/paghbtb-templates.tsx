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
import { sanitizePdfText } from './pdf-text';

const t = sanitizePdfText;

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
        paddingTop: 20,
        paddingBottom: 22,
        paddingHorizontal: 24,
        fontSize: 8.5,
        fontFamily: 'Helvetica',
        color: '#111827',
        lineHeight: 1.3,
    },
    kop: {
        flexDirection: 'row',
        alignItems: 'center',
        borderBottomWidth: 1.5,
        borderBottomColor: '#111827',
        paddingBottom: 8,
        marginBottom: 8,
    },
    logo: {
        width: 36,
        height: 36,
        objectFit: 'contain',
        marginRight: 10,
        flexShrink: 0,
    },
    kopText: {
        flex: 1,
        minWidth: 0,
    },
    kopGov: {
        fontSize: 9,
        fontWeight: 'bold',
        textTransform: 'uppercase',
    },
    kopTitle: {
        fontSize: 10.5,
        fontWeight: 'bold',
        marginTop: 2,
    },
    kopSub: {
        fontSize: 7.5,
        color: '#4B5563',
        marginTop: 1,
    },
    metaLine: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        marginBottom: 8,
        fontSize: 8,
        color: '#374151',
    },
    tableBlock: {
        width: '100%',
    },
    clinicalBlock: {
        width: '100%',
        marginTop: 8,
    },
    rowFirst: {
        flexDirection: 'row',
        borderTopWidth: 1,
        borderLeftWidth: 1,
        borderRightWidth: 1,
        borderBottomWidth: 0.75,
        borderColor: '#111827',
        minHeight: 17,
    },
    row: {
        flexDirection: 'row',
        borderLeftWidth: 1,
        borderRightWidth: 1,
        borderBottomWidth: 0.75,
        borderColor: '#111827',
        minHeight: 17,
    },
    rowLast: {
        flexDirection: 'row',
        borderLeftWidth: 1,
        borderRightWidth: 1,
        borderBottomWidth: 1,
        borderColor: '#111827',
        minHeight: 17,
    },
    cellLabel: {
        width: '36%',
        flexShrink: 0,
        paddingVertical: 3,
        paddingHorizontal: 6,
        borderRightWidth: 0.75,
        borderRightColor: '#111827',
        backgroundColor: '#F9FAFB',
        fontWeight: 'bold',
    },
    cellValue: {
        flex: 1,
        minWidth: 0,
        paddingVertical: 3,
        paddingHorizontal: 6,
    },
    sectionHeader: {
        backgroundColor: '#E5E7EB',
        borderTopWidth: 1,
        borderLeftWidth: 1,
        borderRightWidth: 1,
        borderBottomWidth: 0.75,
        borderColor: '#111827',
        paddingVertical: 4,
        paddingHorizontal: 6,
        fontWeight: 'bold',
        fontSize: 8.5,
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
        marginTop: 18,
    },
    signBox: {
        width: '45%',
        alignItems: 'center',
        justifyContent: 'space-between',
        minHeight: 82,
        fontSize: 8.5,
    },
    signHeader: {
        alignItems: 'center',
    },
    signTextCenter: {
        textAlign: 'center',
    },
    footer: {
        marginTop: 10,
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
    PAGHBTB_BODY_AREA_TAGS.map((tItem) => [tItem.key, t(tItem.label)]),
);
const SYMPTOM_LABEL_MAP = new Map<string, string>(
    PAGHBTB_SYMPTOM_TAGS.map((tItem) => [tItem.key, t(tItem.label)]),
);
const FIRST_AID_LABEL_MAP = new Map<string, string>(
    PAGHBTB_FIRST_AID_TAGS.map((tItem) => [tItem.key, t(tItem.label)]),
);

function mapTags(tags: string[], map: Map<string, string>): string {
    if (!tags || tags.length === 0) return '-';
    return tags.map((k) => map.get(k) ?? t(k)).join(', ');
}

export function PaghbtbFormPdfDocument({ data }: { data: PaghbtbPdfData }) {
    const ttlParts = [
        data.patientBirthPlace ? t(data.patientBirthPlace) : null,
        data.patientBirthDate ? formatDateId(data.patientBirthDate) : null,
    ].filter(Boolean);
    const ttlText = `${ttlParts.length > 0 ? ttlParts.join(', ') : '-'} (${data.patientAge} th · ${data.patientGender === 'L' ? 'Laki-laki' : 'Perempuan'})`;

    const phones = [t(data.phonePrimary), t(data.phoneSecondary)]
        .filter(Boolean)
        .join(' / ');

    const domicileParts = [
        t(data.patientAddress),
        data.rt || data.rw
            ? `RT ${t(data.rt) || '-'}/RW ${t(data.rw) || '-'}`
            : null,
        data.kelurahan ? `Kel. ${t(data.kelurahan)}` : null,
        data.kecamatan ? `Kec. ${t(data.kecamatan)}` : null,
        t(data.kota),
    ].filter(Boolean);

    const incidentLoc = data.incidentSameAsDomicile
        ? `Sama dengan alamat domisili (${[data.kelurahan ? `Kel. ${t(data.kelurahan)}` : null, data.kecamatan ? `Kec. ${t(data.kecamatan)}` : null].filter(Boolean).join(', ') || '-'})`
        : [
              t(data.incidentAddress),
              data.incidentKelurahan
                  ? `Kel. ${t(data.incidentKelurahan)}`
                  : null,
              data.incidentKecamatan
                  ? `Kec. ${t(data.incidentKecamatan)}`
                  : null,
              t(data.incidentKota),
          ]
              .filter(Boolean)
              .join(', ') || '-';

    const agentLabel = `${t(PAGHBTB_AGENT_CATEGORY_LABEL[data.agentCategory])} — ${t(getPaghbtbAgentLabel(data.agentType))}${data.agentDetail ? ` (${t(data.agentDetail)})` : ''}`;
    const mechanismLabel = t(PAGHBTB_MECHANISM_LABEL[data.exposureMechanism]);

    const bodyText = [
        mapTags(data.affectedBodyAreas, BODY_AREA_LABEL_MAP),
        data.affectedBodyDetail
            ? `Detail: ${t(data.affectedBodyDetail)}`
            : null,
    ]
        .filter((s) => s && s !== '-')
        .join(' — ');

    const initialTx = [
        data.firstAidTags.length > 0
            ? `Tindakan: ${mapTags(data.firstAidTags, FIRST_AID_LABEL_MAP)}`
            : null,
        t(data.igdInitialTreatment),
    ]
        .filter(Boolean)
        .join('\n');

    const antivenomStatus = data.antivenomGiven
        ? `YA — ${data.antivenomType ? t(PAGHBTB_ANTIVENOM_LABEL[data.antivenomType]) : 'SABU Polivalen'}${(data.antivenomTotalVials ?? data.antivenomVialCount) ? ` (Total ${data.antivenomTotalVials ?? data.antivenomVialCount} vial)` : ''}`
        : 'TIDAK DIBERIKAN';

    const sabuDetailParts = data.antivenomGiven
        ? [
              data.antivenomVialCount
                  ? `Dosis Awal: ${data.antivenomVialCount} vial`
                  : null,
              data.antivenomRoute ? `Rute: ${t(data.antivenomRoute)}` : null,
              data.antivenomAdministeredAt
                  ? `Waktu: ${formatDateId(data.antivenomAdministeredAt, true)}`
                  : null,
              data.antivenomBrand ? `Merek: ${t(data.antivenomBrand)}` : null,
              data.antivenomBatch
                  ? `No. Batch: ${t(data.antivenomBatch)}`
                  : null,
              data.antivenomRepeatGiven ? 'Mendapat Dosis Ulang: Ya' : null,
              data.antivenomAdverseReaction
                  ? `Reaksi Alergi/KIPI: Ya (${t(data.antivenomAdverseNotes) || '-'})`
                  : 'Reaksi Alergi/KIPI: Tidak ada',
          ].filter(Boolean)
        : ['Tidak diberikan Anti Venom / SABU pada kasus ini.'];

    const rows: Array<{
        label: string;
        sub?: string;
        value: string;
    }> = [
        { label: 'Nama Pasien', value: t(data.patientName) || '-' },
        { label: 'NIK', value: t(data.patientNik) || '-' },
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
            value: `${mechanismLabel}${data.chronology ? ` — ${t(data.chronology)}` : ''}`,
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
            value: t(PAGHBTB_CARE_PLAN_LABEL[data.carePlan]),
        },
        {
            label: 'Tatalaksana Lanjutan sesuai DPJP',
            value:
                [
                    data.dpjpName ? `DPJP: ${t(data.dpjpName)}` : null,
                    t(data.dpjpFollowUpTreatment),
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
            value: `${t(PAGHBTB_ENVENOMATION_LABEL[data.envenomationGrade])}${data.symptomTags.length > 0 ? `\nGejala: ${mapTags(data.symptomTags, SYMPTOM_LABEL_MAP)}` : ''}`,
        },
        {
            label: 'Rincian Pemberian Anti Venom (SABU)',
            value: sabuDetailParts.join(' · '),
        },
        {
            label: 'Kondisi Akhir / Outcome Pasien',
            value: `${t(PAGHBTB_OUTCOME_LABEL[data.patientOutcome])}${data.dischargeDate ? ` (Tgl Keluar/Pulang: ${formatDateId(data.dischargeDate)})` : ''}${data.outcomeNotes ? `\nCatatan: ${t(data.outcomeNotes)}` : ''}`,
        },
    ];

    return (
        <Document title={`Formulir PAGHBTB - ${t(data.reportNumber)}`}>
            <Page size="A4" style={styles.page}>
                <View style={styles.kop} wrap={false}>
                    {data.logoSrc ? (
                        // eslint-disable-next-line jsx-a11y/alt-text
                        <Image src={data.logoSrc} style={styles.logo} />
                    ) : null}
                    <View style={styles.kopText}>
                        <Text style={styles.kopGov}>
                            {t(
                                data.dinasHeaderName ||
                                    'DINAS KESEHATAN — SURVEILANS ZOONOSIS',
                            )}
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

                <View style={styles.metaLine} wrap={false}>
                    <View style={{ width: '54%', paddingRight: 8 }}>
                        <Text>
                            No. Register: {t(data.reportNumber)}
                            {data.medicalRecordNumber
                                ? `  |  No. RM: ${t(data.medicalRecordNumber)}`
                                : ''}
                        </Text>
                    </View>
                    <View style={{ width: '46%' }}>
                        <Text style={{ textAlign: 'right' }}>
                            Faskes Pelapor: {t(data.sourceFacilityName) || '-'}
                        </Text>
                    </View>
                </View>

                <View style={styles.tableBlock}>
                    {rows.map((row, idx) => (
                        <View
                            key={idx}
                            style={
                                idx === 0
                                    ? styles.rowFirst
                                    : idx === rows.length - 1
                                      ? styles.rowLast
                                      : styles.row
                            }
                            wrap={false}
                        >
                            <View style={styles.cellLabel}>
                                <Text>{row.label}</Text>
                                {row.sub ? (
                                    <Text style={styles.subText}>
                                        {row.sub}
                                    </Text>
                                ) : null}
                            </View>
                            <View style={styles.cellValue}>
                                <Text>{row.value}</Text>
                            </View>
                        </View>
                    ))}
                </View>

                <View style={styles.clinicalBlock}>
                    <View
                        style={styles.sectionHeader}
                        minPresenceAhead={70}
                        wrap={false}
                    >
                        <Text>
                            LAMPIRAN KLINIS, RINCIAN SABU &amp; OUTCOME (STANDAR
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
                        <View style={styles.signHeader}>
                            <Text style={styles.signTextCenter}>
                                Petugas Zoonosis Puskesmas Wilayah,
                            </Text>
                            <Text
                                style={[styles.subText, styles.signTextCenter]}
                            >
                                {t(data.assignedPuskesmasName) ||
                                    'Puskesmas Domisili'}
                            </Text>
                        </View>
                        <Text style={styles.signTextCenter}>
                            ( .................................... )
                        </Text>
                    </View>
                    <View style={styles.signBox}>
                        <View style={styles.signHeader}>
                            <Text style={styles.signTextCenter}>
                                Petugas Pelapor / DPJP Faskes,
                            </Text>
                            <Text
                                style={[styles.subText, styles.signTextCenter]}
                            >
                                {t(data.sourceFacilityName) ||
                                    'Fasilitas Kesehatan'}
                            </Text>
                        </View>
                        <Text style={styles.signTextCenter}>
                            ( .................................... )
                        </Text>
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
