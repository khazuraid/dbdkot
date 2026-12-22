import {
    Document,
    Image,
    Page,
    StyleSheet,
    Text,
    View,
} from '@react-pdf/renderer';
import {
    LEPTO_CASE_CLASS_LABEL,
    LEPTO_DRAIN_LABEL,
    LEPTO_HYGIENE_LABEL,
    LEPTO_OCCUPATION_LABEL,
    LEPTO_OUTCOME_LABEL,
    LEPTO_RAW_FOOD_STORAGE_LABEL,
    LEPTO_READY_FOOD_STORAGE_LABEL,
    LEPTO_SPECIMEN_LABEL,
    LEPTO_SYMPTOM_KEY_LABEL,
    LEPTO_WOUND_CARE_LABEL,
    type LeptoSpecimenType,
} from '../domain/lepto-labels';
import { sanitizePdfText } from './pdf-text';

const t = sanitizePdfText;

function formatDateId(v?: Date | string | null): string {
    if (!v) return '-';
    const date = v instanceof Date ? v : new Date(v);
    if (Number.isNaN(date.getTime())) return '-';
    return new Intl.DateTimeFormat('id-ID', {
        timeZone: 'Asia/Jakarta',
        day: '2-digit',
        month: 'long',
        year: 'numeric',
    }).format(date);
}

function yaNo(v?: string | null): string {
    if (v === 'YA') return 'Ya';
    if (v === 'TIDAK') return 'Tidak';
    return '-';
}

/**
 * Portal branding shown in the letterhead. Kept optional so a document can
 * still be rendered without a database-backed branding lookup.
 */
export type LeptoPdfKop = {
    portalInstitutionName?: string | null;
    logoSrc?: string | null;
};

export type LeptoSuratPdfData = LeptoPdfKop & {
    reportNumber: string;
    patientName: string;
    patientAge: number;
    patientAgeMonths: number | null;
    patientGender: 'L' | 'P';
    parentOrKKName: string | null;
    patientAddress: string;
    kelurahan: string | null;
    kecamatan: string | null;
    kota: string | null;
    provinsi: string | null;
    onsetDate: Date | string;
    admissionDate: Date | string | null;
    wardName: string | null;
    symFever: boolean;
    symMyalgia: boolean;
    symMalaise: boolean;
    symConjunctivalSuffusion: boolean;
    symCalfPain: boolean;
    symJaundice: boolean;
    outcome: string;
    outcomeDate: Date | string | null;
    caseClass: string;
    /** Data kop & penandatangan (defaults Puskesmas). */
    unitPelayananName: string;
    unitPelayananCode: string | null;
    kabKotaName: string;
    provinsiName: string;
    dinasTarget: string;
    kepalaName: string | null;
    kepalaNip: string | null;
    kepalaTitle: string;
    printedAt?: Date | string;
};

export type LeptoPePdfData = LeptoPdfKop & {
    reportNumber: string;
    patientName: string;
    patientAge: number;
    patientGender: 'L' | 'P';
    patientAddress: string;
    kelurahan: string | null;
    kecamatan: string | null;
    kota: string | null;
    onsetDate: Date | string;
    pe: {
        peDate: Date | string;
        investigationDate: Date | string | null;
        investigatorName: string | null;
        officerName: string;
        officerNip: string | null;
        repName: string | null;
        repOfficeJabatan: string | null;
        repKabKota: string | null;
        repProvinsi: string | null;
        noEpid: string | null;
        peKelurahan: string | null;
        peKecamatan: string | null;
        peKabKota: string | null;
        peProvinsi: string | null;
        symptomValues: Array<{ key: string; label: string; value?: string }>;
        diseaseTimeline: string | null;
        peOutcome: string | null;
        peOutcomeDate: Date | string | null;
        peMedicationDate: Date | string | null;
        treatedAt: Array<{
            name?: string;
            address?: string;
            admissionDate?: string;
        }>;
        neighborsSimilarIllness: string | null;
        neighborsIllnessWhen: string | null;
        floodTwoWeeks: string | null;
        floodDurationText: string | null;
        drainCondition: string | null;
        ratsAtHome: string | null;
        livestockAtHome: string | null;
        visitedForestField: string | null;
        floodContactCommute: string | null;
        ratsAtWork: string | null;
        animalsAtWork: string | null;
        actCleanDrainApd: string | null;
        actIrrigationApd: string | null;
        actFloodContactApd: string | null;
        actWashRiver: string | null;
        actBatheRiver: string | null;
        actMineFishRiver: string | null;
        contactRatApd: string | null;
        contactLivestockApd: string | null;
        hygieneWashFrequency: string | null;
        hygieneSoapDisinfectant: string | null;
        hasSkinWound: string | null;
        woundCare: string | null;
        rawFoodStock: string | null;
        rawFoodStorage: string | null;
        readyFoodStorage: string | null;
        ratControlDone: string | null;
        ratControlAction: string | null;
        similarCases: Array<{
            nameKK?: string;
            ageL?: number;
            ageP?: number;
            occupation?: string;
            address?: string;
            specimenDate?: string;
            note?: string;
        }>;
        specimens: Array<{
            type?: LeptoSpecimenType;
            number?: string;
            collectLab?: string;
            collectDate?: string;
            testLab?: string;
            testDate?: string;
            result?: string;
        }>;
        contactOfficers: Array<{
            name?: string;
            position?: string;
            phone?: string;
        }>;
        investigationTeam: Array<{
            name?: string;
            office?: string;
            phone?: string;
        }>;
        klbPopulationAtRisk: number | null;
        klbRodentContacts: number | null;
        klbFloodMonitored: number | null;
        klbFloodFever: number | null;
        klbFloodBloodRoutine: number | null;
        klbFloodLeukocytosis: number | null;
        klbFloodSerumTaken: number | null;
        klbFloodRdtPositive: number | null;
        klbFloodRdtNegative: number | null;
        conclusion: string | null;
        recommendation: string | null;
    };
    unitPelayananName: string;
    kabKotaName: string;
    printedAt?: Date | string;
};

const styles = StyleSheet.create({
    page: {
        paddingTop: 20,
        paddingBottom: 24,
        paddingHorizontal: 26,
        fontSize: 8.5,
        fontFamily: 'Helvetica',
        color: '#111827',
        lineHeight: 1.35,
    },
    title: {
        textAlign: 'center',
        fontSize: 12,
        fontWeight: 'bold',
        marginBottom: 2,
    },
    titleSub: {
        textAlign: 'center',
        fontSize: 11,
        fontWeight: 'bold',
        marginBottom: 10,
    },
    lampiranTag: {
        fontSize: 9,
        fontWeight: 'bold',
        marginBottom: 6,
    },
    kopBlock: {
        flexDirection: 'row',
        alignItems: 'center',
        borderBottomWidth: 1,
        borderBottomColor: '#111827',
        paddingBottom: 5,
        marginBottom: 8,
    },
    kopLogo: {
        width: 30,
        height: 30,
        objectFit: 'contain',
        marginRight: 8,
    },
    kopText: {
        flex: 1,
        minWidth: 0,
    },
    kopInst1: {
        fontSize: 8,
        fontWeight: 'bold',
        textTransform: 'uppercase',
    },
    kopInst2: {
        fontSize: 9.5,
        fontWeight: 'bold',
        textTransform: 'uppercase',
    },
    sectionHeader: {
        backgroundColor: '#E5E7EB',
        borderTopWidth: 1,
        borderLeftWidth: 1,
        borderRightWidth: 1,
        borderBottomWidth: 0.75,
        borderColor: '#111827',
        paddingVertical: 3.5,
        paddingHorizontal: 6,
        fontWeight: 'bold',
        fontSize: 8.5,
    },
    row: {
        flexDirection: 'row',
        borderLeftWidth: 1,
        borderRightWidth: 1,
        borderBottomWidth: 0.75,
        borderColor: '#111827',
        minHeight: 15,
    },
    rowLast: {
        flexDirection: 'row',
        borderLeftWidth: 1,
        borderRightWidth: 1,
        borderBottomWidth: 1,
        borderColor: '#111827',
        minHeight: 15,
    },
    cellLabel: {
        width: '38%',
        flexShrink: 0,
        paddingVertical: 2.5,
        paddingHorizontal: 6,
        borderRightWidth: 0.75,
        borderRightColor: '#111827',
        backgroundColor: '#F9FAFB',
        fontWeight: 'bold',
    },
    cellValue: {
        flex: 1,
        minWidth: 0,
        paddingVertical: 2.5,
        paddingHorizontal: 6,
    },
    tableHeader: {
        flexDirection: 'row',
        backgroundColor: '#F3F4F6',
        borderTopWidth: 1,
        borderLeftWidth: 1,
        borderRightWidth: 1,
        borderColor: '#111827',
        fontWeight: 'bold',
        fontSize: 8,
    },
    th: {
        paddingVertical: 3,
        paddingHorizontal: 4,
        borderRightWidth: 0.75,
        borderRightColor: '#111827',
    },
    td: {
        paddingVertical: 2.5,
        paddingHorizontal: 4,
        borderRightWidth: 0.75,
        borderRightColor: '#111827',
    },
    bodyRow: {
        flexDirection: 'row',
        borderLeftWidth: 1,
        borderRightWidth: 1,
        borderBottomWidth: 0.75,
        borderColor: '#111827',
    },
    signatureBlock: {
        marginTop: 18,
        flexDirection: 'row',
        justifyContent: 'flex-end',
    },
    signatureCol: {
        width: 220,
        alignItems: 'center',
    },
    footer: {
        position: 'absolute',
        bottom: 16,
        left: 26,
        right: 26,
        flexDirection: 'row',
        justifyContent: 'space-between',
        fontSize: 7,
        color: '#6B7280',
    },
    note: {
        fontSize: 7.5,
        color: '#4B5563',
        marginTop: 6,
    },
});

function FieldRows({
    rows,
    last = true,
}: {
    rows: Array<{ label: string; value: string }>;
    last?: boolean;
}) {
    return (
        <View>
            {rows.map((r, i) => (
                <View
                    key={r.label}
                    style={
                        last && i === rows.length - 1
                            ? styles.rowLast
                            : styles.row
                    }
                >
                    <Text style={styles.cellLabel}>{t(r.label)}</Text>
                    <Text style={styles.cellValue}>{t(r.value || '-')}</Text>
                </View>
            ))}
        </View>
    );
}

function LeptoKop({
    portalInstitutionName,
    logoSrc,
    facilityName,
}: {
    portalInstitutionName?: string | null;
    logoSrc?: string | null;
    facilityName?: string | null;
}) {
    const canShowLogo =
        typeof logoSrc === 'string' && logoSrc.startsWith('data:image/');
    const portalName = portalInstitutionName?.trim();
    const facility = facilityName?.trim();
    if (!canShowLogo && !portalName && !facility) return null;

    return (
        <View style={styles.kopBlock} wrap={false}>
            {canShowLogo && (
                /* eslint-disable-next-line jsx-a11y/alt-text */
                <Image src={logoSrc} style={styles.kopLogo} />
            )}
            <View style={styles.kopText}>
                {portalName && (
                    <Text style={styles.kopInst1}>{t(portalName)}</Text>
                )}
                {facility && <Text style={styles.kopInst2}>{t(facility)}</Text>}
            </View>
        </View>
    );
}

function SectionHeader({ text }: { text: string }) {
    return <Text style={styles.sectionHeader}>{t(text)}</Text>;
}

/** Surat Notifikasi Tersangka Kasus Leptospirosis — Lampiran 7 (≤24 jam). */
export function LeptoSuratNotifikasiDocument({
    data,
}: {
    data: LeptoSuratPdfData;
}) {
    const gejalaRows: Array<{ label: string; value: string }> = [
        {
            label: 'Demam',
            value: data.symFever ? 'Ya' : 'Tidak',
        },
        {
            label: 'Nyeri Otot (Myalgia)',
            value: data.symMyalgia ? 'Ya' : 'Tidak',
        },
        {
            label: 'Malaise',
            value: data.symMalaise ? 'Ya' : 'Tidak',
        },
        {
            label: 'Conjunctivitis (Suffusion)',
            value: data.symConjunctivalSuffusion ? 'Ya' : 'Tidak',
        },
        {
            label: 'Nyeri Betis',
            value: data.symCalfPain ? 'Ya' : 'Tidak',
        },
        {
            label: 'Ikterik',
            value: data.symJaundice ? 'Ya' : 'Tidak',
        },
    ];

    return (
        <Document
            title={`Surat Notifikasi Leptospirosis - ${t(data.reportNumber)}`}
        >
            <Page size="A4" style={styles.page}>
                <LeptoKop
                    portalInstitutionName={data.portalInstitutionName}
                    logoSrc={data.logoSrc}
                    facilityName={data.unitPelayananName}
                />
                <Text style={styles.lampiranTag}>Lampiran 7</Text>
                <Text style={styles.note}>
                    (dikirimkan dalam 24 jam pertama setelah penegakan diagnosis
                    tersangka kasus Leptospirosis)
                </Text>

                <View style={{ marginTop: 12 }}>
                    <FieldRows
                        last={false}
                        rows={[
                            {
                                label: '1. Unit Pelayanan',
                                value: `${data.unitPelayananName}${data.unitPelayananCode ? `   Kode: ${data.unitPelayananCode}` : ''}`,
                            },
                            {
                                label: '2. Kab/Kota',
                                value: `${data.kabKotaName}    Provinsi: ${data.provinsiName}`,
                            },
                        ]}
                    />
                    <View style={styles.rowLast}>
                        <Text style={styles.cellLabel}>Kepada Yth.</Text>
                        <Text style={styles.cellValue}>
                            {`${t(data.dinasTarget || 'Kepala Dinas Kesehatan Kab/Kota / Prov / Posko KLB')}\nDi Tempat`}
                        </Text>
                    </View>
                    <View style={{ paddingVertical: 6 }}>
                        <Text>
                            Bersama ini kami beritahukan adanya tersangka kasus
                            Leptospirosis:
                        </Text>
                    </View>
                    <FieldRows
                        last={false}
                        rows={[
                            { label: '3. Nama', value: data.patientName },
                            {
                                label: 'Umur',
                                value: `${data.patientAge} tahun${data.patientAgeMonths ? ` ${data.patientAgeMonths} bulan` : ''}    Jenis Kelamin: ${data.patientGender === 'L' ? 'Laki-laki' : 'Perempuan'}`,
                            },
                            {
                                label: 'Nama Orang Tua/KK',
                                value: data.parentOrKKName ?? '-',
                            },
                            {
                                label: 'Alamat',
                                value: data.patientAddress,
                            },
                            {
                                label: 'Desa/Kelurahan',
                                value: `${data.kelurahan ?? '-'}    Kecamatan: ${data.kecamatan ?? '-'}`,
                            },
                            {
                                label: 'Kabupaten/Kota',
                                value: `${data.kota ?? '-'}    Provinsi: ${data.provinsi ?? '-'}`,
                            },
                            {
                                label: 'Mula Sakit',
                                value: formatDateId(data.onsetDate),
                            },
                            {
                                label: '4. Tgl Mulai Dirawat',
                                value: `${data.admissionDate ? formatDateId(data.admissionDate) : '-'}    Ruang: ${data.wardName ?? '-'}`,
                            },
                        ]}
                    />
                    <View style={[styles.row, { borderBottomWidth: 0 }]}>
                        <Text style={styles.cellLabel}>6. Gejala</Text>
                        <Text style={styles.cellValue}>
                            {gejalaRows
                                .map((g) => `${g.label}: ${g.value}`)
                                .join('   ·   ')}
                        </Text>
                    </View>
                    <View style={styles.rowLast}>
                        <Text style={styles.cellLabel}>
                            Keadaan penderita saat ini
                        </Text>
                        <Text style={styles.cellValue}>
                            {`${t(LEPTO_OUTCOME_LABEL[data.outcome as keyof typeof LEPTO_OUTCOME_LABEL] ?? data.outcome)}${data.outcomeDate ? `, tgl ${formatDateId(data.outcomeDate)}` : ''}`}
                        </Text>
                    </View>
                    <View style={styles.rowLast}>
                        <Text style={styles.cellLabel}>
                            Diagnosis Leptospirosis
                        </Text>
                        <Text style={styles.cellValue}>
                            {`Ya (√) — ${t(
                                LEPTO_CASE_CLASS_LABEL[
                                    data.caseClass as keyof typeof LEPTO_CASE_CLASS_LABEL
                                ] ?? data.caseClass,
                            )}`}
                        </Text>
                    </View>
                </View>

                <View style={styles.signatureBlock}>
                    <View style={styles.signatureCol}>
                        <Text>{`Tgl, ${formatDateId(data.printedAt ?? new Date())}`}</Text>
                        <Text style={{ marginTop: 2 }}>Kepala</Text>
                        <Text
                            style={{
                                marginTop: 34,
                                fontWeight: 'bold',
                                textDecoration: 'underline',
                            }}
                        >
                            {t(
                                data.kepalaName ??
                                    '..............................',
                            )}
                        </Text>
                        <Text style={{ fontSize: 8 }}>
                            {data.kepalaNip
                                ? `NIP. ${data.kepalaNip}`
                                : 'NIP. ..........................'}
                        </Text>
                    </View>
                </View>

                <View style={{ marginTop: 14 }}>
                    <Text style={{ fontWeight: 'bold' }}>Tembusan :</Text>
                    <Text>
                        Kepala Puskesmas {'..............................'}
                    </Text>
                    <Text style={styles.note}>
                        *) coret yang tidak perlu **) bubuhkan tanda (√)
                    </Text>
                </View>

                <View style={styles.footer}>
                    <Text>
                        VEKTORIS — Surveilans Leptospirosis ({data.reportNumber}
                        )
                    </Text>
                    <Text>Lampiran 7</Text>
                </View>
            </Page>
        </Document>
    );
}

/**
 * PE Leptospirosis (bagian I–VI). Combines the Kemenkes "PE di fasyankes" fields
 * with the KLB investigation block; it is not a verbatim copy of a single
 * numbered lampiran, so the document does not claim one.
 */
export function LeptoPeDocument({ data }: { data: LeptoPePdfData }) {
    const pe = data.pe;
    const symValue = (key: string): string => {
        const found = pe.symptomValues.find((s) => s.key === key);
        return found?.value?.trim() || '-';
    };
    const symYesNo = (key: string): string => {
        const found = pe.symptomValues.find((s) => s.key === key);
        if (!found) return '-';
        return found.value === 'YA'
            ? 'Ya'
            : found.value === 'TIDAK'
              ? 'Tidak'
              : found.value || '-';
    };

    return (
        <Document title={`PE Leptospirosis - ${t(data.reportNumber)}`}>
            <Page size="A4" style={styles.page}>
                <LeptoKop
                    portalInstitutionName={data.portalInstitutionName}
                    logoSrc={data.logoSrc}
                    facilityName={data.unitPelayananName}
                />
                <Text style={styles.lampiranTag}>
                    FORM PENYELIDIKAN EPIDEMIOLOGI
                </Text>
                <Text style={styles.title}>Penyelidikan Epidemiologi</Text>
                <Text style={styles.titleSub}>
                    Kejadian Luar Biasa Leptospirosis
                </Text>

                {/* I. Identitas Pelapor */}
                <SectionHeader text="I. Identitas Pelapor" />
                <FieldRows
                    last={false}
                    rows={[
                        { label: '1. Nama', value: pe.investigatorName ?? '' },
                        {
                            label: '2. Nama Kantor & Jabatan',
                            value: `${pe.repOfficeJabatan ?? data.unitPelayananName}`,
                        },
                        {
                            label: '3. Kabupaten/Kota',
                            value: pe.repKabKota ?? data.kabKotaName,
                        },
                        {
                            label: '4. Provinsi',
                            value: pe.repProvinsi ?? '',
                        },
                        {
                            label: '5. Tanggal Laporan',
                            value: formatDateId(pe.peDate),
                        },
                    ]}
                />

                {/* II. Identitas Penderita */}
                <SectionHeader text="II. Identitas Penderita" />
                <FieldRows
                    last={false}
                    rows={[
                        { label: 'No. Epid', value: pe.noEpid ?? '' },
                        {
                            label: 'Nama',
                            value: `${data.patientName}    Nama Orang Tua/KK: ${pe.repName ?? '-'}`,
                        },
                        {
                            label: 'Jenis Kelamin',
                            value:
                                data.patientGender === 'L'
                                    ? 'Laki-laki'
                                    : 'Perempuan',
                        },
                        {
                            label: 'Umur',
                            value: `${data.patientAge} th`,
                        },
                        {
                            label: 'Alamat Tempat Tinggal',
                            value: `${data.patientAddress}, Kel. ${data.kelurahan ?? '-'}, Kec. ${data.kecamatan ?? '-'}, ${data.kota ?? '-'}`,
                        },
                    ]}
                />

                {/* III. Riwayat Sakit */}
                <SectionHeader text="III. Riwayat Sakit" />
                <FieldRows
                    last={false}
                    rows={[
                        {
                            label: '1. Tanggal mulai sakit (demam)',
                            value: formatDateId(data.onsetDate),
                        },
                        {
                            label: '2. Gejala & Tanda Sakit',
                            value: LEPTO_SYMPTOM_ORDER_KEYS.map(
                                (k) =>
                                    `${LEPTO_SYMPTOM_KEY_LABEL[k]}: ${symYesNo(k)}`,
                            ).join('  ·  '),
                        },
                        {
                            label: '3. Hasil Pemeriksaan Penunjang',
                            value: LEPTO_LAB_KEYS.map(
                                (k) =>
                                    `${LEPTO_SYMPTOM_KEY_LABEL[k]}: ${symValue(k)}`,
                            ).join('  ·  '),
                        },
                        {
                            label: 'Perjalanan Penyakit',
                            value: pe.diseaseTimeline ?? '',
                        },
                        {
                            label: 'Keadaan penderita saat ini',
                            value: pe.peOutcome
                                ? `${LEPTO_OUTCOME_LABEL[pe.peOutcome as keyof typeof LEPTO_OUTCOME_LABEL] ?? pe.peOutcome}${pe.peOutcomeDate ? `, tgl ${formatDateId(pe.peOutcomeDate)}` : ''}`
                                : '-',
                        },
                        {
                            label: 'Klinik/RS yang merawat',
                            value:
                                pe.treatedAt
                                    .map(
                                        (h) =>
                                            `${h.name ?? '-'}${h.address ? ` (${h.address})` : ''}`,
                                    )
                                    .join('; ') || '-',
                        },
                    ]}
                />

                {/* IV. Kondisi Lingkungan Rumah */}
                <SectionHeader text="IV. Kondisi Lingkungan Rumah" />
                <FieldRows
                    last={false}
                    rows={[
                        {
                            label: '1. Ada yang sakit serupa di sekitar',
                            value: `${yaNo(pe.neighborsSimilarIllness)}${pe.neighborsIllnessWhen ? `, kapan: ${pe.neighborsIllnessWhen}` : ''}`,
                        },
                        {
                            label: '2. Banjir/genangan 2 minggu sebelum sakit',
                            value: `${yaNo(pe.floodTwoWeeks)}${pe.floodTwoWeeks === 'YA' && pe.floodDurationText ? `, lama: ${pe.floodDurationText}` : ''}`,
                        },
                        {
                            label: '3. Kondisi parit/selokan/kolam',
                            value: pe.drainCondition
                                ? (LEPTO_DRAIN_LABEL[
                                      pe.drainCondition as keyof typeof LEPTO_DRAIN_LABEL
                                  ] ?? pe.drainCondition)
                                : '-',
                        },
                        {
                            label: '4. Sering melihat tikus / tandanya',
                            value: yaNo(pe.ratsAtHome),
                        },
                        {
                            label: '5. Binatang peliharaan/ternak',
                            value: yaNo(pe.livestockAtHome),
                        },
                    ]}
                />

                {/* V. Riwayat Kontak Faktor Risiko */}
                <SectionHeader text="V. Riwayat Kontak Faktor Risiko" />
                <FieldRows
                    last={false}
                    rows={[
                        {
                            label: '1. Berkunjung ke hutan/sawah/kebun (2 minggu)',
                            value: yaNo(pe.visitedForestField),
                        },
                        {
                            label: '2. Kontak genangan air/banjir menuju kerja/sekolah',
                            value: yaNo(pe.floodContactCommute),
                        },
                        {
                            label: '3. Tikus di tempat kerja/sekolah',
                            value: yaNo(pe.ratsAtWork),
                        },
                        {
                            label: '4. Hewan yang ditemui',
                            value: pe.animalsAtWork ?? '-',
                        },
                    ]}
                />

                {/* VI. Kebiasaan Responden */}
                <SectionHeader text="VI. Kebiasaan Responden" />
                <FieldRows
                    last={false}
                    rows={[
                        {
                            label: 'A. Membersihkan got/selokan + APD',
                            value: yaNo(pe.actCleanDrainApd),
                        },
                        {
                            label: 'A. Saluran irigasi sawah + APD',
                            value: yaNo(pe.actIrrigationApd),
                        },
                        {
                            label: 'A. Kontak genangan/banjir + APD',
                            value: yaNo(pe.actFloodContactApd),
                        },
                        {
                            label: 'A. Mencuci pakaian/alat makan di sungai',
                            value: yaNo(pe.actWashRiver),
                        },
                        {
                            label: 'A. Mandi/berenang di sungai',
                            value: yaNo(pe.actBatheRiver),
                        },
                        {
                            label: 'A. Mencari pasir/katak/ikan di sungai',
                            value: yaNo(pe.actMineFishRiver),
                        },
                        {
                            label: 'B. Kontak tikus (mati/hidup/kotoran) + APD',
                            value: yaNo(pe.contactRatApd),
                        },
                        {
                            label: 'B. Pekerjaan sawah/kebun + kontak hewan + APD',
                            value: yaNo(pe.contactLivestockApd),
                        },
                        {
                            label: 'C. Mencuci anggota badan setelah bekerja',
                            value: pe.hygieneWashFrequency
                                ? (LEPTO_HYGIENE_LABEL[
                                      pe.hygieneWashFrequency as keyof typeof LEPTO_HYGIENE_LABEL
                                  ] ?? pe.hygieneWashFrequency)
                                : '-',
                        },
                        {
                            label: 'C. Mencuci dengan sabun/desinfektan',
                            value: yaNo(pe.hygieneSoapDisinfectant),
                        },
                        {
                            label: 'C. Ada goresan/lecet di kulit',
                            value: yaNo(pe.hasSkinWound),
                        },
                        {
                            label: 'C. Perawatan luka',
                            value: pe.woundCare
                                ? (LEPTO_WOUND_CARE_LABEL[
                                      pe.woundCare as keyof typeof LEPTO_WOUND_CARE_LABEL
                                  ] ?? pe.woundCare)
                                : '-',
                        },
                        {
                            label: 'D. Simpanan bahan makanan mentah',
                            value: yaNo(pe.rawFoodStock),
                        },
                        {
                            label: 'D. Cara menyimpan bahan makanan mentah',
                            value: pe.rawFoodStorage
                                ? (LEPTO_RAW_FOOD_STORAGE_LABEL[
                                      pe.rawFoodStorage as keyof typeof LEPTO_RAW_FOOD_STORAGE_LABEL
                                  ] ?? pe.rawFoodStorage)
                                : '-',
                        },
                        {
                            label: 'D. Penyimpanan makanan siap saji',
                            value: pe.readyFoodStorage
                                ? (LEPTO_READY_FOOD_STORAGE_LABEL[
                                      pe.readyFoodStorage as keyof typeof LEPTO_READY_FOOD_STORAGE_LABEL
                                  ] ?? pe.readyFoodStorage)
                                : '-',
                        },
                        {
                            label: 'D. Tindakan pengendalian tikus',
                            value: `${yaNo(pe.ratControlDone)}${pe.ratControlAction ? ` — ${pe.ratControlAction}` : ''}`,
                        },
                    ]}
                />

                {/* E. Kontak kasus serupa */}
                <SectionHeader text="E. Penderita dengan Gejala yang Sama" />
                {pe.similarCases.length === 0 ? (
                    <FieldRows
                        rows={[{ label: 'Keterangan', value: 'Tidak ada' }]}
                    />
                ) : (
                    <View style={{ marginBottom: 4 }}>
                        <View style={styles.tableHeader}>
                            <Text style={[styles.th, { width: '26%' }]}>
                                Nama & KK
                            </Text>
                            <Text style={[styles.th, { width: '8%' }]}>L</Text>
                            <Text style={[styles.th, { width: '8%' }]}>P</Text>
                            <Text style={[styles.th, { width: '16%' }]}>
                                Pekerjaan
                            </Text>
                            <Text style={[styles.th, { width: '20%' }]}>
                                Alamat
                            </Text>
                            <Text style={[styles.th, { width: '12%' }]}>
                                Tgl Spesimen
                            </Text>
                            <Text style={[styles.th, { width: '10%' }]}>
                                Ket
                            </Text>
                        </View>
                        {pe.similarCases.map((c, i) => (
                            <View
                                key={i}
                                style={
                                    i === pe.similarCases.length - 1
                                        ? styles.rowLast
                                        : styles.bodyRow
                                }
                            >
                                <Text style={[styles.td, { width: '26%' }]}>
                                    {t(c.nameKK ?? '-')}
                                </Text>
                                <Text style={[styles.td, { width: '8%' }]}>
                                    {c.ageL ?? ''}
                                </Text>
                                <Text style={[styles.td, { width: '8%' }]}>
                                    {c.ageP ?? ''}
                                </Text>
                                <Text style={[styles.td, { width: '16%' }]}>
                                    {t(
                                        c.occupation
                                            ? (LEPTO_OCCUPATION_LABEL[
                                                  c.occupation as keyof typeof LEPTO_OCCUPATION_LABEL
                                              ] ?? c.occupation)
                                            : '-',
                                    )}
                                </Text>
                                <Text style={[styles.td, { width: '20%' }]}>
                                    {t(c.address ?? '-')}
                                </Text>
                                <Text style={[styles.td, { width: '12%' }]}>
                                    {t(c.specimenDate ?? '-')}
                                </Text>
                                <Text style={[styles.td, { width: '10%' }]}>
                                    {t(c.note ?? '-')}
                                </Text>
                            </View>
                        ))}
                    </View>
                )}

                {/* F. Pengambilan spesimen */}
                <SectionHeader text="F. Pengambilan Spesimen Manusia Leptospirosis" />
                {pe.specimens.length === 0 ? (
                    <FieldRows
                        rows={[{ label: 'Keterangan', value: 'Tidak ada' }]}
                    />
                ) : (
                    <View style={{ marginBottom: 4 }}>
                        <View style={styles.tableHeader}>
                            <Text style={[styles.th, { width: '16%' }]}>
                                Jenis
                            </Text>
                            <Text style={[styles.th, { width: '12%' }]}>
                                Nomor
                            </Text>
                            <Text style={[styles.th, { width: '18%' }]}>
                                Lab Ambil
                            </Text>
                            <Text style={[styles.th, { width: '10%' }]}>
                                Tgl Ambil
                            </Text>
                            <Text style={[styles.th, { width: '18%' }]}>
                                Lab Periksa
                            </Text>
                            <Text style={[styles.th, { width: '10%' }]}>
                                Tgl Periksa
                            </Text>
                            <Text style={[styles.th, { width: '16%' }]}>
                                Hasil
                            </Text>
                        </View>
                        {pe.specimens.map((s, i) => (
                            <View
                                key={i}
                                style={
                                    i === pe.specimens.length - 1
                                        ? styles.rowLast
                                        : styles.bodyRow
                                }
                            >
                                <Text style={[styles.td, { width: '16%' }]}>
                                    {s.type
                                        ? LEPTO_SPECIMEN_LABEL[s.type]
                                        : '-'}
                                </Text>
                                <Text style={[styles.td, { width: '12%' }]}>
                                    {t(s.number ?? '-')}
                                </Text>
                                <Text style={[styles.td, { width: '18%' }]}>
                                    {t(s.collectLab ?? '-')}
                                </Text>
                                <Text style={[styles.td, { width: '10%' }]}>
                                    {t(s.collectDate ?? '-')}
                                </Text>
                                <Text style={[styles.td, { width: '18%' }]}>
                                    {t(s.testLab ?? '-')}
                                </Text>
                                <Text style={[styles.td, { width: '10%' }]}>
                                    {t(s.testDate ?? '-')}
                                </Text>
                                <Text style={[styles.td, { width: '16%' }]}>
                                    {t(s.result ?? '-')}
                                </Text>
                            </View>
                        ))}
                    </View>
                )}

                {/* G. Kontak penyelidikan */}
                <SectionHeader text="G. Kontak Penyelidikan (Sumber Informasi)" />
                {pe.contactOfficers.length === 0 ? (
                    <FieldRows
                        rows={[{ label: 'Keterangan', value: 'Tidak ada' }]}
                    />
                ) : (
                    <View style={{ marginBottom: 4 }}>
                        <View style={styles.tableHeader}>
                            <Text style={[styles.th, { width: '30%' }]}>
                                Nama
                            </Text>
                            <Text style={[styles.th, { width: '46%' }]}>
                                Jabatan / Kantor / Alamat
                            </Text>
                            <Text style={[styles.th, { width: '24%' }]}>
                                Telp
                            </Text>
                        </View>
                        {pe.contactOfficers.map((c, i) => (
                            <View
                                key={i}
                                style={
                                    i === pe.contactOfficers.length - 1
                                        ? styles.rowLast
                                        : styles.bodyRow
                                }
                            >
                                <Text style={[styles.td, { width: '30%' }]}>
                                    {t(c.name ?? '-')}
                                </Text>
                                <Text style={[styles.td, { width: '46%' }]}>
                                    {t(c.position ?? '-')}
                                </Text>
                                <Text style={[styles.td, { width: '24%' }]}>
                                    {t(c.phone ?? '-')}
                                </Text>
                            </View>
                        ))}
                    </View>
                )}

                {/* H. Pemantauan KLB */}
                <SectionHeader text="H. Pemantauan Leptospirosis di Daerah KLB / Bencana" />
                <FieldRows
                    last={false}
                    rows={[
                        {
                            label: 'Populasi/orang berisiko',
                            value: String(pe.klbPopulationAtRisk ?? '-'),
                        },
                        {
                            label: 'Kontak erat rodent/hewan penular',
                            value: String(pe.klbRodentContacts ?? '-'),
                        },
                        {
                            label: 'Kontak erat banjir dipantau',
                            value: String(pe.klbFloodMonitored ?? '-'),
                        },
                        {
                            label: 'Kontak erat banjir sakit demam',
                            value: String(pe.klbFloodFever ?? '-'),
                        },
                        {
                            label: 'Kontak banjir diperiksa darah rutin',
                            value: String(pe.klbFloodBloodRoutine ?? '-'),
                        },
                        {
                            label: 'Kontak banjir dengan leukositosis',
                            value: String(pe.klbFloodLeukocytosis ?? '-'),
                        },
                        {
                            label: 'Kontak banjir diambil darah/serum',
                            value: String(pe.klbFloodSerumTaken ?? '-'),
                        },
                        {
                            label: 'Kontak banjir RDT (+)',
                            value: String(pe.klbFloodRdtPositive ?? '-'),
                        },
                        {
                            label: 'Kontak banjir RDT (−)',
                            value: String(pe.klbFloodRdtNegative ?? '-'),
                        },
                    ]}
                />

                {/* VII. Tim Penyelidikan */}
                <SectionHeader text="VII. Tim Penyelidikan Epidemiologi" />
                {pe.investigationTeam.length === 0 ? (
                    <FieldRows
                        rows={[{ label: 'Tim', value: 'Tidak dicatat' }]}
                    />
                ) : (
                    <FieldRows
                        rows={pe.investigationTeam.map((m, i) => ({
                            label: String(i + 1),
                            value: `${m.name ?? '-'} · Kantor: ${m.office ?? '-'} · Tel: ${m.phone ?? '-'}`,
                        }))}
                    />
                )}

                {pe.conclusion || pe.recommendation ? (
                    <View style={{ marginTop: 6 }}>
                        <FieldRows
                            rows={[
                                {
                                    label: 'Kesimpulan',
                                    value: pe.conclusion ?? '-',
                                },
                                {
                                    label: 'Rekomendasi',
                                    value: pe.recommendation ?? '-',
                                },
                            ]}
                        />
                    </View>
                ) : null}

                <View style={styles.signatureBlock}>
                    <View style={styles.signatureCol}>
                        <Text>{`Tgl, ${formatDateId(pe.peDate)}`}</Text>
                        <Text style={{ marginTop: 2 }}>Petugas Penyelidik</Text>
                        <Text
                            style={{
                                marginTop: 34,
                                fontWeight: 'bold',
                                textDecoration: 'underline',
                            }}
                        >
                            {t(pe.officerName)}
                        </Text>
                        <Text style={{ fontSize: 8 }}>
                            {pe.officerNip ? `NIP. ${pe.officerNip}` : ''}
                        </Text>
                    </View>
                </View>

                <View style={styles.footer}>
                    <Text>
                        VEKTORIS — PE Leptospirosis ({data.reportNumber})
                    </Text>
                    <Text>PE Leptospirosis — PE di Fasyankes</Text>
                </View>
            </Page>
        </Document>
    );
}

const LEPTO_SYMPTOM_ORDER_KEYS = [
    'fever',
    'headache',
    'myalgia',
    'malaise',
    'conjunctivalSuffusion',
    'calfPain',
    'jaundice',
    'coughBlood',
    'hemorrhage',
    'anuriaAlogoria',
    'arrhythmia',
    'renalFailure',
];

const LEPTO_LAB_KEYS = [
    'leukocyte',
    'plateletMin',
    'bilirubin',
    'sgotSgptMax',
    'chestXray',
    'creatinine',
];

export type LeptoWeeklyPdfData = LeptoPdfKop & {
    institutionName: string;
    kota: string | null;
    year: number;
    weekNumber: number;
    reportDate: Date | string | null;
    entries: Array<{
        no?: number;
        name?: string;
        ageL?: number;
        ageP?: number;
        jumlah?: number;
        riskCondition?: string;
        note?: string;
    }>;
    isNil: boolean;
    riskNote: string | null;
    status: string;
    officerName: string | null;
    printedAt?: Date | string;
};

/** Laporan Mingguan Leptospirosis — Lampiran 6. */
export function LeptoWeeklyDocument({ data }: { data: LeptoWeeklyPdfData }) {
    return (
        <Document title="Laporan Mingguan Leptospirosis - Lampiran 6">
            <Page size="A4" style={styles.page}>
                <LeptoKop
                    portalInstitutionName={data.portalInstitutionName}
                    logoSrc={data.logoSrc}
                    facilityName={data.institutionName}
                />
                <Text style={styles.lampiranTag}>Lampiran 6</Text>
                <FieldRows
                    last={false}
                    rows={[
                        {
                            label: 'Puskesmas/Pustu',
                            value: data.institutionName,
                        },
                        { label: 'Kabupaten/Kota', value: data.kota ?? '' },
                        {
                            label: 'Laporan Minggu ke-',
                            value: `${data.weekNumber} / Tahun ${data.year}`,
                        },
                        {
                            label: 'Tanggal Kirim Laporan',
                            value: formatDateId(data.reportDate),
                        },
                    ]}
                />
                <View style={{ marginTop: 8 }}>
                    <View style={styles.tableHeader}>
                        <Text style={[styles.th, { width: '6%' }]}>NO</Text>
                        <Text style={[styles.th, { width: '22%' }]}>NAMA</Text>
                        <Text style={[styles.th, { width: '7%' }]}>L</Text>
                        <Text style={[styles.th, { width: '7%' }]}>P</Text>
                        <Text style={[styles.th, { width: '10%' }]}>
                            JUMLAH
                        </Text>
                        <Text style={[styles.th, { width: '36%' }]}>
                            KONDISI RENTAN / FAKTOR RISIKO
                        </Text>
                        <Text style={[styles.th, { width: '12%' }]}>KET</Text>
                    </View>
                    {data.entries.length === 0 ? (
                        <View style={styles.rowLast}>
                            <Text style={[styles.td, { width: '100%' }]}>
                                {data.isNil
                                    ? 'NIHIL — tidak ada kasus pada minggu berjalan'
                                    : 'Tidak ada baris'}
                            </Text>
                        </View>
                    ) : (
                        data.entries.map((e, i) => (
                            <View
                                key={i}
                                style={
                                    i === data.entries.length - 1
                                        ? styles.rowLast
                                        : styles.bodyRow
                                }
                            >
                                <Text style={[styles.td, { width: '6%' }]}>
                                    {e.no ?? i + 1}
                                </Text>
                                <Text style={[styles.td, { width: '22%' }]}>
                                    {t(e.name ?? '-')}
                                </Text>
                                <Text style={[styles.td, { width: '7%' }]}>
                                    {e.ageL ?? ''}
                                </Text>
                                <Text style={[styles.td, { width: '7%' }]}>
                                    {e.ageP ?? ''}
                                </Text>
                                <Text style={[styles.td, { width: '10%' }]}>
                                    {e.jumlah ?? ''}
                                </Text>
                                <Text style={[styles.td, { width: '36%' }]}>
                                    {t(e.riskCondition ?? '-')}
                                </Text>
                                <Text style={[styles.td, { width: '12%' }]}>
                                    {t(e.note ?? '-')}
                                </Text>
                            </View>
                        ))
                    )}
                </View>
                <Text style={styles.note}>
                    *) Bila pada minggu berjalan tidak ada kasus, tulis
                    &quot;NIHIL&quot;. **) Kolom kondisi rentan/faktor risiko
                    harus ditulis, misalnya peningkatan populasi vektor
                    (sebutkan tempat dan waktunya) walaupun tidak ada kasus
                    Leptospirosis pada manusia pada minggu tersebut.
                </Text>
                {data.riskNote ? (
                    <Text style={styles.note}>Catatan: {t(data.riskNote)}</Text>
                ) : null}
                <View style={styles.signatureBlock}>
                    <View style={styles.signatureCol}>
                        <Text>{`Tgl, ${formatDateId(data.printedAt ?? new Date())}`}</Text>
                        <Text style={{ marginTop: 2 }}>Petugas</Text>
                        <Text
                            style={{
                                marginTop: 34,
                                fontWeight: 'bold',
                                textDecoration: 'underline',
                            }}
                        >
                            {t(
                                data.officerName ??
                                    '..........................',
                            )}
                        </Text>
                    </View>
                </View>
                <View style={styles.footer}>
                    <Text>VEKTORIS — Laporan Mingguan Leptospirosis</Text>
                    <Text>Lampiran 6</Text>
                </View>
            </Page>
        </Document>
    );
}
