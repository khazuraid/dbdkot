import {
    Document,
    Image,
    Page,
    StyleSheet,
    Text,
    View,
} from '@react-pdf/renderer';
import type React from 'react';
import { toDateIsoJakarta } from '../domain/form-contracts';
import type { GhprReportDetail } from '../domain/ghpr';
import {
    GHPR_DOSE_DAY_DISPLAY,
    GHPR_DOSE_STATUS_LABEL,
    GHPR_OBSERVATION_LABEL,
    GHPR_PATIENT_OUTCOME_LABEL,
    GHPR_VAR_REGIMEN_LABEL,
} from '../domain/ghpr-labels';
import { sanitizePdfText } from './pdf-text';

const t = sanitizePdfText;

const styles = StyleSheet.create({
    page: {
        paddingTop: 18,
        paddingBottom: 20,
        paddingHorizontal: 22,
        fontSize: 8,
        fontFamily: 'Helvetica',
        color: '#111827',
        lineHeight: 1.28,
    },
    tableBlock: {
        width: '100%',
    },
    headerRow: {
        flexDirection: 'row',
        borderTopWidth: 1,
        borderLeftWidth: 1,
        borderRightWidth: 1,
        borderBottomWidth: 1,
        borderColor: '#111827',
    },
    headerLeft: {
        width: '58%',
        flexShrink: 0,
        borderRightWidth: 1,
        borderRightColor: '#111827',
    },
    kopBlock: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 8,
        paddingVertical: 5,
        borderBottomWidth: 1.5,
        borderBottomColor: '#111827',
    },
    kopLogo: {
        width: 32,
        height: 32,
        objectFit: 'contain',
        marginRight: 6,
        flexShrink: 0,
    },
    kopText: {
        flex: 1,
        minWidth: 0,
        alignItems: 'center',
    },
    kopInst1: {
        fontSize: 7.5,
        fontWeight: 'bold',
        textTransform: 'uppercase',
        textAlign: 'center',
    },
    kopInst2: {
        fontSize: 8.5,
        fontWeight: 'bold',
        textTransform: 'uppercase',
        textAlign: 'center',
    },
    kopSub: {
        fontSize: 6.5,
        color: '#374151',
        marginTop: 1,
        textAlign: 'center',
    },
    formTitleBox: {
        paddingVertical: 5,
        paddingHorizontal: 8,
        alignItems: 'center',
        justifyContent: 'center',
    },
    formTitleText: {
        fontSize: 9,
        fontWeight: 'bold',
        textAlign: 'center',
        textTransform: 'uppercase',
    },
    headerRight: {
        width: '42%',
        flexShrink: 0,
        padding: 6,
        justifyContent: 'space-between',
    },
    labelFieldRow: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        marginBottom: 2.5,
    },
    labelKey: {
        width: 62,
        flexShrink: 0,
        fontSize: 7.5,
    },
    labelColon: {
        width: 6,
        flexShrink: 0,
        fontSize: 7.5,
    },
    labelVal: {
        flex: 1,
        minWidth: 0,
        fontSize: 7.5,
        fontWeight: 'bold',
    },
    labelCaption: {
        textAlign: 'center',
        fontSize: 7,
        marginTop: 2,
    },
    tableRow: {
        flexDirection: 'row',
        borderLeftWidth: 1,
        borderRightWidth: 1,
        borderBottomWidth: 0.75,
        borderColor: '#111827',
        minHeight: 15,
    },
    lastRow: {
        flexDirection: 'row',
        borderLeftWidth: 1,
        borderRightWidth: 1,
        borderBottomWidth: 1,
        borderColor: '#111827',
        minHeight: 46,
    },
    colLeft: {
        width: '34%',
        flexShrink: 0,
        borderRightWidth: 0.75,
        borderRightColor: '#111827',
        paddingHorizontal: 5,
        paddingVertical: 2.5,
        justifyContent: 'flex-start',
    },
    colRight: {
        flex: 1,
        minWidth: 0,
        paddingHorizontal: 6,
        paddingVertical: 2.5,
        justifyContent: 'flex-start',
    },
    lineStack: {
        marginBottom: 1.5,
    },
    bold: { fontWeight: 'bold' },
    selectedOpt: {
        fontWeight: 'bold',
        textDecoration: 'underline',
    },
    muted: { color: '#4b5563' },
    footerNote: {
        marginTop: 6,
        fontSize: 7,
        color: '#4b5563',
        flexDirection: 'row',
        alignItems: 'flex-start',
    },
    // Page 2 styles
    p2Heading: {
        fontSize: 10,
        fontWeight: 'bold',
        textTransform: 'uppercase',
        marginBottom: 6,
        borderBottomWidth: 1.5,
        borderBottomColor: '#111827',
        paddingBottom: 4,
    },
    p2Section: {
        marginTop: 8,
        marginBottom: 6,
    },
    p2SectionTitle: {
        fontSize: 8.5,
        fontWeight: 'bold',
        backgroundColor: '#f3f4f6',
        borderWidth: 0.75,
        borderColor: '#111827',
        paddingHorizontal: 6,
        paddingVertical: 3.5,
        marginBottom: 4,
    },
    p2KvRowFirst: {
        flexDirection: 'row',
        borderTopWidth: 0.75,
        borderLeftWidth: 0.75,
        borderRightWidth: 0.75,
        borderBottomWidth: 0.75,
        borderColor: '#111827',
    },
    p2KvRow: {
        flexDirection: 'row',
        borderLeftWidth: 0.75,
        borderRightWidth: 0.75,
        borderBottomWidth: 0.75,
        borderColor: '#111827',
    },
    p2KvLabel: {
        width: '34%',
        flexShrink: 0,
        borderRightWidth: 0.75,
        borderRightColor: '#111827',
        backgroundColor: '#f9fafb',
        paddingHorizontal: 6,
        paddingVertical: 3,
        fontWeight: 'bold',
        fontSize: 8,
    },
    p2KvVal: {
        flex: 1,
        minWidth: 0,
        paddingHorizontal: 6,
        paddingVertical: 3,
        fontSize: 8,
    },
    doseTableHeader: {
        flexDirection: 'row',
        backgroundColor: '#e5e7eb',
        borderWidth: 0.75,
        borderColor: '#111827',
        fontWeight: 'bold',
        fontSize: 7.5,
    },
    doseTableRow: {
        flexDirection: 'row',
        borderLeftWidth: 0.75,
        borderRightWidth: 0.75,
        borderBottomWidth: 0.75,
        borderColor: '#111827',
        fontSize: 7.5,
    },
    doseCell: {
        minWidth: 0,
        paddingHorizontal: 4,
        paddingVertical: 3.5,
        borderRightWidth: 0.75,
        borderRightColor: '#111827',
        justifyContent: 'flex-start',
    },
    doseCellLast: {
        minWidth: 0,
        paddingHorizontal: 4,
        paddingVertical: 3.5,
        justifyContent: 'flex-start',
    },
    signGrid: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        marginTop: 24,
    },
    signBox: {
        width: '45%',
        alignItems: 'center',
        justifyContent: 'space-between',
        minHeight: 80,
    },
    signTitle: {
        textAlign: 'center',
        fontSize: 8,
    },
    signLine: {
        textAlign: 'center',
        fontSize: 8,
    },
});

function Opt({
    selected,
    children,
}: {
    selected: boolean;
    children: React.ReactNode;
}) {
    return (
        <Text style={selected ? styles.selectedOpt : styles.muted}>
            {selected ? '[X] ' : ''}
            {children}
        </Text>
    );
}

function fmtDate(d: Date | string | null | undefined): string {
    if (!d) return '—';
    const dt = d instanceof Date ? d : new Date(d);
    if (Number.isNaN(dt.getTime())) return '—';
    return toDateIsoJakarta(dt);
}

function fmtDateTime(d: Date | string | null | undefined): string {
    if (!d) return '—';
    const dt = d instanceof Date ? d : new Date(d);
    if (Number.isNaN(dt.getTime())) return '—';
    return `${dt.toLocaleString('id-ID', {
        timeZone: 'Asia/Jakarta',
        dateStyle: 'medium',
        timeStyle: 'short',
    })} WIB`;
}

export function GhprFormPdfDocument({
    detail,
    portalInstitutionName,
    logoSrc,
}: {
    detail: GhprReportDetail;
    portalInstitutionName: string;
    logoSrc?: string | null;
}) {
    const canShowLogo =
        typeof logoSrc === 'string' && logoSrc.startsWith('data:image/');

    const birthStr = fmtDate(detail.patientBirthDate);
    const fullAddress = [
        t(detail.patientAddress),
        detail.kelurahan ? `Kel. ${t(detail.kelurahan)}` : null,
        detail.kecamatan ? `Kec. ${t(detail.kecamatan)}` : null,
        t(detail.kota),
    ]
        .filter(Boolean)
        .join(', ');

    const intervalLt3 = detail.previousExposureInterval === 'LESS_THAN_3M';
    const intervalGt3 =
        detail.previousExposureInterval === 'BETWEEN_3M_12M' ||
        detail.previousExposureInterval === 'MORE_THAN_12M';

    return (
        <Document
            title={`Form GHPR ${t(detail.reportNumber)}`}
            author="VEKTORIS (WALI-EPI)"
        >
            {/* HALAMAN 1: 19 BARIS FORMULIR RESMI KEMENKES RI */}
            <Page size="A4" style={styles.page}>
                <View style={styles.tableBlock}>
                    {/* Header 2 Kolom */}
                    <View style={styles.headerRow} wrap={false}>
                        <View style={styles.headerLeft}>
                            <View style={styles.kopBlock}>
                                {canShowLogo && (
                                    /* eslint-disable-next-line jsx-a11y/alt-text */
                                    <Image
                                        src={logoSrc}
                                        style={styles.kopLogo}
                                    />
                                )}
                                <View style={styles.kopText}>
                                    <Text style={styles.kopInst1}>
                                        {t(portalInstitutionName)}
                                    </Text>
                                    <Text style={styles.kopInst2}>
                                        {t(
                                            detail.institutionName ??
                                                detail.sourceFacilityName ??
                                                'FASILITAS KESEHATAN',
                                        )}
                                    </Text>
                                    {detail.institutionAddress && (
                                        <Text style={styles.kopSub}>
                                            {t(detail.institutionAddress)}
                                        </Text>
                                    )}
                                </View>
                            </View>
                            <View style={styles.formTitleBox}>
                                <Text style={styles.formTitleText}>
                                    FORM PELAPORAN KASUS GIGITAN{'\n'}HEWAN
                                    PENULAR RABIES (GHPR)
                                </Text>
                            </View>
                        </View>

                        <View style={styles.headerRight}>
                            <View>
                                <View style={styles.labelFieldRow}>
                                    <Text style={styles.labelKey}>
                                        Nomor RM
                                    </Text>
                                    <Text style={styles.labelColon}>:</Text>
                                    <Text style={styles.labelVal}>
                                        {t(detail.medicalRecordNumber) ||
                                            '................'}
                                    </Text>
                                </View>
                                <View style={styles.labelFieldRow}>
                                    <Text style={styles.labelKey}>Nama</Text>
                                    <Text style={styles.labelColon}>:</Text>
                                    <Text style={styles.labelVal}>
                                        {t(detail.patientName)}
                                    </Text>
                                </View>
                                <View style={styles.labelFieldRow}>
                                    <Text style={styles.labelKey}>
                                        Tanggal Lahir
                                    </Text>
                                    <Text style={styles.labelColon}>:</Text>
                                    <Text style={styles.labelVal}>
                                        {birthStr}
                                    </Text>
                                </View>
                                <View style={styles.labelFieldRow}>
                                    <Text style={styles.labelKey}>
                                        Jenis Kelamin
                                    </Text>
                                    <Text style={styles.labelColon}>:</Text>
                                    <Text style={styles.labelVal}>
                                        <Opt
                                            selected={
                                                detail.patientGender === 'L'
                                            }
                                        >
                                            L
                                        </Opt>
                                        {' / '}
                                        <Opt
                                            selected={
                                                detail.patientGender === 'P'
                                            }
                                        >
                                            P
                                        </Opt>
                                    </Text>
                                </View>
                            </View>
                            <Text style={styles.labelCaption}>
                                (Label Pasien)
                            </Text>
                        </View>
                    </View>

                    {/* 1. Nama Pasien */}
                    <View style={styles.tableRow} wrap={false}>
                        <View style={styles.colLeft}>
                            <Text>Nama Pasien</Text>
                        </View>
                        <View style={styles.colRight}>
                            <Text style={styles.bold}>
                                {t(detail.patientName)}
                            </Text>
                        </View>
                    </View>

                    {/* 2. NIK */}
                    <View style={styles.tableRow} wrap={false}>
                        <View style={styles.colLeft}>
                            <Text>NIK</Text>
                        </View>
                        <View style={styles.colRight}>
                            <Text>{t(detail.patientNik) || '—'}</Text>
                        </View>
                    </View>

                    {/* 3. TTL */}
                    <View style={styles.tableRow} wrap={false}>
                        <View style={styles.colLeft}>
                            <Text>TTL</Text>
                        </View>
                        <View style={styles.colRight}>
                            <Text>
                                {detail.patientBirthPlace
                                    ? `${t(detail.patientBirthPlace)}, `
                                    : ''}
                                {birthStr} ({detail.patientAge} th)
                            </Text>
                        </View>
                    </View>

                    {/* 4. No Handphone (minimal 2 nomor) */}
                    <View style={styles.tableRow} wrap={false}>
                        <View style={styles.colLeft}>
                            <Text>No Handphone (minimal 2 nomor)</Text>
                        </View>
                        <View style={styles.colRight}>
                            <Text>
                                1) {t(detail.phonePrimary) || '—'} 2){' '}
                                {t(detail.phoneSecondary) || '—'}
                            </Text>
                        </View>
                    </View>

                    {/* 5. Tanggal dan jam kejadian */}
                    <View style={styles.tableRow} wrap={false}>
                        <View style={styles.colLeft}>
                            <Text>Tanggal dan jam kejadian</Text>
                        </View>
                        <View style={styles.colRight}>
                            <Text>{fmtDateTime(detail.incidentAt)}</Text>
                        </View>
                    </View>

                    {/* 6. Alamat Domisili */}
                    <View style={styles.tableRow} wrap={false}>
                        <View style={styles.colLeft}>
                            <Text>Alamat Domisili</Text>
                        </View>
                        <View style={styles.colRight}>
                            <Text>{fullAddress || '—'}</Text>
                        </View>
                    </View>

                    {/* 7. Alamat Kejadian */}
                    <View style={styles.tableRow} wrap={false}>
                        <View style={styles.colLeft}>
                            <Text>Alamat Kejadian</Text>
                        </View>
                        <View style={styles.colRight}>
                            <Text>
                                {detail.incidentSameAsDomicile
                                    ? 'Sama dengan Alamat Domisili'
                                    : t(detail.incidentAddress) || '—'}
                            </Text>
                        </View>
                    </View>

                    {/* 8. Kronologi */}
                    <View style={styles.tableRow} wrap={false}>
                        <View style={styles.colLeft}>
                            <Text>Kronologi</Text>
                        </View>
                        <View style={styles.colRight}>
                            <Text>{t(detail.chronology) || '—'}</Text>
                        </View>
                    </View>

                    {/* 9. Ada Provokasi? */}
                    <View style={styles.tableRow} wrap={false}>
                        <View style={styles.colLeft}>
                            <Text>Ada Provokasi?</Text>
                        </View>
                        <View style={styles.colRight}>
                            <Text>
                                <Opt selected={!detail.hasProvocation}>
                                    Tidak
                                </Opt>
                                {' / '}
                                <Opt selected={detail.hasProvocation}>Ya</Opt>
                            </Text>
                        </View>
                    </View>

                    {/* 10. Jenis Hewan */}
                    <View style={styles.tableRow} wrap={false}>
                        <View style={styles.colLeft}>
                            <Text>Jenis Hewan</Text>
                        </View>
                        <View style={styles.colRight}>
                            <Text>
                                <Opt selected={detail.animalType === 'ANJING'}>
                                    Anjing
                                </Opt>
                                {' / '}
                                <Opt selected={detail.animalType === 'KUCING'}>
                                    Kucing
                                </Opt>
                                {' / '}
                                <Opt selected={detail.animalType === 'MONYET'}>
                                    Monyet
                                </Opt>
                                {' / '}
                                <Opt
                                    selected={detail.animalType === 'KELELAWAR'}
                                >
                                    Kelelawar
                                </Opt>
                                {' / '}
                                <Opt selected={detail.animalType === 'MUSANG'}>
                                    Musang
                                </Opt>
                                {' / '}
                                <Opt selected={detail.animalType === 'RUBAH'}>
                                    Rubah
                                </Opt>
                                {detail.animalType === 'LAINNYA'
                                    ? ` / [X] ${t(detail.animalTypeOther) || 'Lainnya'}`
                                    : ''}
                            </Text>
                        </View>
                    </View>

                    {/* 11. Status Hewan */}
                    <View style={styles.tableRow} wrap={false}>
                        <View style={styles.colLeft}>
                            <Text>Status Hewan</Text>
                        </View>
                        <View style={styles.colRight}>
                            <Text>
                                <Opt
                                    selected={
                                        detail.animalOwnership === 'PELIHARAAN'
                                    }
                                >
                                    Peliharaan
                                </Opt>
                                {' / '}
                                <Opt
                                    selected={detail.animalOwnership === 'LIAR'}
                                >
                                    Liar
                                </Opt>
                            </Text>
                        </View>
                    </View>

                    {/* 12. Kategori Pajanan */}
                    <View style={styles.tableRow} wrap={false}>
                        <View style={styles.colLeft}>
                            <Text style={styles.bold}>Kategori Pajanan</Text>
                        </View>
                        <View style={styles.colRight}>
                            <Text>
                                <Opt
                                    selected={
                                        detail.exposureCategory === 'KATEGORI_1'
                                    }
                                >
                                    Kategori 1
                                </Opt>
                                {' / '}
                                <Opt
                                    selected={
                                        detail.exposureCategory === 'KATEGORI_2'
                                    }
                                >
                                    Kategori 2
                                </Opt>
                                {' / '}
                                <Opt
                                    selected={
                                        detail.exposureCategory ===
                                            'KATEGORI_3' &&
                                        !detail.isHighRiskWound
                                    }
                                >
                                    Kategori 3 Tidak Risiko Tinggi
                                </Opt>
                                {' / '}
                                <Opt
                                    selected={
                                        detail.exposureCategory ===
                                            'KATEGORI_3' &&
                                        detail.isHighRiskWound
                                    }
                                >
                                    Kategori 3 Risiko Tinggi
                                </Opt>
                            </Text>
                        </View>
                    </View>

                    {/* 13. Area tubuh (spesifik) */}
                    <View style={styles.tableRow} wrap={false}>
                        <View style={styles.colLeft}>
                            <Text>Area tubuh (spesifik)</Text>
                        </View>
                        <View style={styles.colRight}>
                            <Text>{t(detail.woundAreaSpecific) || '—'}</Text>
                        </View>
                    </View>

                    {/* 14. Status Imunisasi HPR */}
                    <View style={styles.tableRow} wrap={false}>
                        <View style={styles.colLeft}>
                            <Text>Status Imunisasi HPR</Text>
                        </View>
                        <View style={styles.colRight}>
                            <Text>
                                Vaksin anti rabies teratur setahun terakhir:{' '}
                                <Opt
                                    selected={
                                        detail.animalVaccinatedLastYear === 'YA'
                                    }
                                >
                                    Ya
                                </Opt>
                                {' / '}
                                <Opt
                                    selected={
                                        detail.animalVaccinatedLastYear ===
                                        'TIDAK'
                                    }
                                >
                                    Tidak
                                </Opt>
                            </Text>
                        </View>
                    </View>

                    {/* 15. Pertimbangan Penundaan VAR */}
                    <View style={styles.tableRow} wrap={false}>
                        <View style={styles.colLeft}>
                            <Text>Pertimbangan Penundaan VAR</Text>
                            <Text style={styles.bold}>
                                (Memenuhi semua syarat)
                            </Text>
                        </View>
                        <View style={styles.colRight}>
                            <Text style={styles.lineStack}>
                                {detail.deferralAnimalHealthyOwned
                                    ? '[X]'
                                    : '[ ]'}{' '}
                                1. HPR tampak sehat dan berpemilik.
                            </Text>
                            <Text>
                                {detail.deferralObservable14d ? '[X]' : '[ ]'}{' '}
                                2. HPR dapat diobservasi selama 14 hari oleh
                                otoritas kesehatan hewan (Dinas peternakan).
                            </Text>
                        </View>
                    </View>

                    {/* 16. Status imunisasi VAR Pasien */}
                    <View style={styles.tableRow} wrap={false}>
                        <View style={styles.colLeft}>
                            <Text>Status imunisasi VAR Pasien</Text>
                        </View>
                        <View style={styles.colRight}>
                            <Text style={styles.lineStack}>
                                Pre-Exposure Prophylaxis (PrEP):{' '}
                                <Opt
                                    selected={
                                        detail.prepStatus === 'BELUM_PERNAH'
                                    }
                                >
                                    Belum pernah
                                </Opt>
                                {' / '}
                                <Opt selected={detail.prepStatus === 'PERNAH'}>
                                    pernah
                                </Opt>
                            </Text>
                            <Text style={styles.lineStack}>
                                Post-Exposure Prophylaxis (PEP):{' '}
                                <Opt
                                    selected={
                                        detail.pepStatus === 'BELUM_PERNAH'
                                    }
                                >
                                    Belum pernah
                                </Opt>
                                {' / '}
                                <Opt
                                    selected={
                                        detail.pepStatus === 'PERNAH_LENGKAP'
                                    }
                                >
                                    Pernah (Lengkap)
                                </Opt>
                                {' / '}
                                <Opt
                                    selected={
                                        detail.pepStatus === 'PERNAH_2_DOSIS'
                                    }
                                >
                                    2 dosis
                                </Opt>
                            </Text>
                            <Text>
                                Apabila pernah mendapatkan PrEP/PEP, kurun waktu
                                penggigitan dahulu:{' '}
                                <Opt selected={intervalLt3}>&lt; 3 bulan</Opt>
                                {' / '}
                                <Opt selected={intervalGt3}>&gt; 3 bulan</Opt>
                            </Text>
                        </View>
                    </View>

                    {/* 17. Cuci Luka */}
                    <View style={styles.tableRow} wrap={false}>
                        <View style={styles.colLeft}>
                            <Text>Cuci Luka</Text>
                        </View>
                        <View style={styles.colRight}>
                            <Text>
                                <Opt
                                    selected={
                                        detail.woundWashTiming === 'LE_12H'
                                    }
                                >
                                    &lt;= 12 jam
                                </Opt>
                                {' / '}
                                <Opt
                                    selected={
                                        detail.woundWashTiming === 'GT_12H'
                                    }
                                >
                                    &gt; 12 jam sejak kejadian
                                </Opt>
                                {detail.woundWashTiming === 'NOT_WASHED'
                                    ? ' / [X] Belum dicuci'
                                    : ''}
                            </Text>
                        </View>
                    </View>

                    {/* 18. Pemberian VAR */}
                    <View style={styles.tableRow} wrap={false}>
                        <View style={styles.colLeft}>
                            <Text>Pemberian VAR</Text>
                        </View>
                        <View style={styles.colRight}>
                            <Text style={styles.lineStack}>
                                <Opt selected={detail.varGiven}>Ya</Opt>
                                {' / '}
                                <Opt selected={!detail.varGiven}>Tidak</Opt>
                            </Text>
                            <Text style={styles.lineStack}>
                                <Opt
                                    selected={
                                        detail.varGiven &&
                                        detail.varActionType !== 'BOOSTER'
                                    }
                                >
                                    VAR
                                </Opt>
                                {' / '}
                                <Opt
                                    selected={
                                        detail.varGiven &&
                                        detail.varActionType === 'BOOSTER'
                                    }
                                >
                                    BOOSTER
                                </Opt>
                            </Text>
                            <Text>
                                Bila YA, Pemberian VAR Hari ke-{' '}
                                {detail.varGiven
                                    ? String(detail.varInitialDay ?? 0)
                                    : '....'}
                            </Text>
                        </View>
                    </View>

                    {/* 19. Jadwal pemberian VAR */}
                    <View style={styles.lastRow} wrap={false}>
                        <View style={styles.colLeft}>
                            <Text style={styles.lineStack}>
                                Jadwal pemberian VAR:
                            </Text>
                            <Text style={styles.bold}>
                                (Dosis lanjutan dilakukan di Rabies Center
                                setempat domisili)
                            </Text>
                        </View>
                        <View style={styles.colRight}>
                            {detail.doses.map((dose, idx) => {
                                const dateText = dose.administeredAt
                                    ? `${fmtDate(dose.administeredAt)} (Selesai)`
                                    : dose.status === 'SCHEDULED' &&
                                        dose.scheduledDate
                                      ? `${fmtDate(dose.scheduledDate)} (Terjadwal)`
                                      : dose.status === 'STOPPED_HEALTHY_HPR'
                                        ? 'Dihentikan (HPR Sehat 14H)'
                                        : '—';
                                return (
                                    <Text
                                        key={dose.id}
                                        style={
                                            idx < detail.doses.length - 1
                                                ? styles.lineStack
                                                : undefined
                                        }
                                    >
                                        {t(
                                            GHPR_DOSE_DAY_DISPLAY[
                                                dose.dayLabel
                                            ],
                                        )}
                                        : {dateText}
                                    </Text>
                                );
                            })}
                        </View>
                    </View>
                </View>

                <View style={styles.footerNote} wrap={false}>
                    <View style={{ width: '36%', paddingRight: 8 }}>
                        <Text>No. Laporan: {t(detail.reportNumber)}</Text>
                    </View>
                    <View style={{ width: '64%' }}>
                        <Text style={{ textAlign: 'right' }}>
                            Puskesmas Domisili:{' '}
                            {t(detail.assignedPuskesmasName) || '—'}
                            {detail.rabiesCenterName
                                ? ` · Rabies Center: ${t(detail.rabiesCenterName)}`
                                : ''}
                        </Text>
                    </View>
                </View>
            </Page>

            {/* HALAMAN 2: LAMPIRAN TINDAK LANJUT KEMENKES RI */}
            <Page size="A4" style={styles.page}>
                <Text style={styles.p2Heading}>
                    LAMPIRAN TINDAK LANJUT &amp; SURVEILANS RABIES (KEMENKES RI)
                    — {t(detail.reportNumber)}
                </Text>

                <View style={styles.p2Section}>
                    <Text style={styles.p2SectionTitle} minPresenceAhead={50}>
                        A. PEMBERIAN SERUM ANTI RABIES (SAR) &amp; REGIMEN VAR
                    </Text>
                    <View style={styles.p2KvRowFirst} wrap={false}>
                        <View style={styles.p2KvLabel}>
                            <Text>Regimen &amp; Rute VAR</Text>
                        </View>
                        <View style={styles.p2KvVal}>
                            <Text>
                                {t(GHPR_VAR_REGIMEN_LABEL[detail.varRegimen])}{' '}
                                (Rute: {t(detail.varRoute) || '—'})
                            </Text>
                        </View>
                    </View>
                    <View style={styles.p2KvRow} wrap={false}>
                        <View style={styles.p2KvLabel}>
                            <Text>Pemberian SAR</Text>
                        </View>
                        <View style={styles.p2KvVal}>
                            <Text>
                                {detail.sarGiven ? 'YA (Diberikan)' : 'TIDAK'}
                                {detail.sarGiven
                                    ? ` · Jenis: ${t(detail.sarType) || '—'} · Dosis: ${t(detail.sarDose) || '—'} · Skin Test: ${t(detail.sarSkinTestResult) || '—'}`
                                    : ''}
                            </Text>
                        </View>
                    </View>
                    <View style={styles.p2KvRow} wrap={false}>
                        <View style={styles.p2KvLabel}>
                            <Text>Tatalaksana Luka</Text>
                        </View>
                        <View style={styles.p2KvVal}>
                            <Text>
                                Cuci Luka Sabun 15 Menit:{' '}
                                {detail.woundWashWithSoap15m ? 'Ya' : 'Tidak'} ·
                                Antiseptik:{' '}
                                {detail.woundAntisepticGiven ? 'Ya' : 'Tidak'}
                            </Text>
                        </View>
                    </View>
                </View>

                <View style={styles.p2Section}>
                    <Text style={styles.p2SectionTitle} minPresenceAhead={60}>
                        B. LOG REALISASI DOSIS VAR LINTAS FASKES
                    </Text>
                    <View style={styles.doseTableHeader} wrap={false}>
                        <View style={[styles.doseCell, { width: '15%' }]}>
                            <Text>Hari</Text>
                        </View>
                        <View style={[styles.doseCell, { width: '13%' }]}>
                            <Text>Tgl Jadwal</Text>
                        </View>
                        <View style={[styles.doseCell, { width: '13%' }]}>
                            <Text>Tgl Suntik</Text>
                        </View>
                        <View style={[styles.doseCell, { width: '27%' }]}>
                            <Text>Faskes / Petugas</Text>
                        </View>
                        <View style={[styles.doseCell, { width: '16%' }]}>
                            <Text>Merek / Batch</Text>
                        </View>
                        <View style={[styles.doseCellLast, { width: '16%' }]}>
                            <Text>Status</Text>
                        </View>
                    </View>
                    {detail.doses.map((d) => (
                        <View
                            key={d.id}
                            style={styles.doseTableRow}
                            wrap={false}
                        >
                            <View style={[styles.doseCell, { width: '15%' }]}>
                                <Text>
                                    {t(GHPR_DOSE_DAY_DISPLAY[d.dayLabel])} (
                                    {d.doseCount}x)
                                </Text>
                            </View>
                            <View style={[styles.doseCell, { width: '13%' }]}>
                                <Text>{fmtDate(d.scheduledDate)}</Text>
                            </View>
                            <View style={[styles.doseCell, { width: '13%' }]}>
                                <Text>{fmtDate(d.administeredAt)}</Text>
                            </View>
                            <View style={[styles.doseCell, { width: '27%' }]}>
                                <Text>
                                    {t(d.administeredFacilityName) || '—'} /{' '}
                                    {t(d.administeredByName) || '—'}
                                </Text>
                            </View>
                            <View style={[styles.doseCell, { width: '16%' }]}>
                                <Text>
                                    {[t(d.vaccineBrand), t(d.batchNumber)]
                                        .filter(Boolean)
                                        .join(' / ') || '—'}
                                </Text>
                            </View>
                            <View
                                style={[styles.doseCellLast, { width: '16%' }]}
                            >
                                <Text>
                                    {t(GHPR_DOSE_STATUS_LABEL[d.status])}
                                </Text>
                            </View>
                        </View>
                    ))}
                </View>

                <View style={styles.p2Section}>
                    <Text style={styles.p2SectionTitle} minPresenceAhead={70}>
                        C. OBSERVASI HPR 14 HARI (DINAS PETERNAKAN) &amp; STATUS
                        AKHIR PASIEN
                    </Text>
                    <View style={styles.p2KvRowFirst} wrap={false}>
                        <View style={styles.p2KvLabel}>
                            <Text>Target Akhir Observasi H-14</Text>
                        </View>
                        <View style={styles.p2KvVal}>
                            <Text>
                                {fmtDate(detail.observationTargetEndDate)}
                            </Text>
                        </View>
                    </View>
                    <View style={styles.p2KvRow} wrap={false}>
                        <View style={styles.p2KvLabel}>
                            <Text>Hasil Observasi HPR</Text>
                        </View>
                        <View style={styles.p2KvVal}>
                            <Text>
                                {t(
                                    GHPR_OBSERVATION_LABEL[
                                        detail.observationResult
                                    ],
                                )}
                            </Text>
                        </View>
                    </View>
                    <View style={styles.p2KvRow} wrap={false}>
                        <View style={styles.p2KvLabel}>
                            <Text>Petugas Disnak / Puskeswan</Text>
                        </View>
                        <View style={styles.p2KvVal}>
                            <Text>{t(detail.disnakOfficerName) || '—'}</Text>
                        </View>
                    </View>
                    <View style={styles.p2KvRow} wrap={false}>
                        <View style={styles.p2KvLabel}>
                            <Text>Uji Lab Spesimen Otak HPR</Text>
                        </View>
                        <View style={styles.p2KvVal}>
                            <Text>
                                {detail.labSpecimenTested
                                    ? `Diperiksa (Hasil: ${t(detail.labSpecimenResult) || 'PENDING'})`
                                    : 'Tidak Diperiksa'}
                            </Text>
                        </View>
                    </View>
                    <View style={styles.p2KvRow} wrap={false}>
                        <View style={styles.p2KvLabel}>
                            <Text>Status Akhir Pasien</Text>
                        </View>
                        <View style={styles.p2KvVal}>
                            <Text>
                                {t(
                                    GHPR_PATIENT_OUTCOME_LABEL[
                                        detail.patientOutcome
                                    ],
                                )}
                            </Text>
                        </View>
                    </View>
                    {detail.observationNotes && (
                        <View style={styles.p2KvRow} wrap={false}>
                            <View style={styles.p2KvLabel}>
                                <Text>Catatan Observasi</Text>
                            </View>
                            <View style={styles.p2KvVal}>
                                <Text>{t(detail.observationNotes)}</Text>
                            </View>
                        </View>
                    )}
                    {detail.outcomeNotes && (
                        <View style={styles.p2KvRow} wrap={false}>
                            <View style={styles.p2KvLabel}>
                                <Text>Catatan Klinis Akhir</Text>
                            </View>
                            <View style={styles.p2KvVal}>
                                <Text>{t(detail.outcomeNotes)}</Text>
                            </View>
                        </View>
                    )}
                </View>

                <View style={styles.signGrid} wrap={false}>
                    <View style={styles.signBox}>
                        <Text style={styles.signTitle}>
                            Petugas Pelapor (
                            {t(detail.sourceFacilityName) || 'RS'})
                        </Text>
                        <Text style={styles.signLine}>
                            ( .................................... )
                        </Text>
                    </View>
                    <View style={styles.signBox}>
                        <Text style={styles.signTitle}>
                            Petugas Zoonosis (
                            {t(detail.assignedPuskesmasName) || 'Puskesmas'})
                        </Text>
                        <Text style={styles.signLine}>
                            ( .................................... )
                        </Text>
                    </View>
                </View>
            </Page>
        </Document>
    );
}
