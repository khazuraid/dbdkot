import React from 'react';
import {
    Document,
    Image,
    Page,
    StyleSheet,
    Text,
    View,
} from '@react-pdf/renderer';
import type { GhprReportDetail } from '../domain/ghpr';
import {
    GHPR_DOSE_DAY_DISPLAY,
    GHPR_DOSE_STATUS_LABEL,
    GHPR_OBSERVATION_LABEL,
    GHPR_PATIENT_OUTCOME_LABEL,
    GHPR_VAR_REGIMEN_LABEL,
} from '../domain/ghpr-labels';
import { toDateIsoJakarta } from '../domain/form-contracts';

const styles = StyleSheet.create({
    page: {
        paddingTop: 22,
        paddingBottom: 24,
        paddingHorizontal: 26,
        fontSize: 8.5,
        fontFamily: 'Helvetica',
        color: '#111827',
        lineHeight: 1.3,
    },
    outerBox: {
        borderWidth: 1,
        borderColor: '#111827',
    },
    headerRow: {
        flexDirection: 'row',
        borderBottomWidth: 1,
        borderBottomColor: '#111827',
    },
    headerLeft: {
        width: '58%',
        borderRightWidth: 1,
        borderRightColor: '#111827',
    },
    kopBlock: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 8,
        paddingVertical: 6,
        borderBottomWidth: 1.5,
        borderBottomColor: '#111827',
    },
    kopLogo: {
        width: 34,
        height: 34,
        objectFit: 'contain',
        marginRight: 6,
    },
    kopText: {
        flex: 1,
        alignItems: 'center',
    },
    kopInst1: {
        fontSize: 7.5,
        fontWeight: 'bold',
        textTransform: 'uppercase',
    },
    kopInst2: {
        fontSize: 9,
        fontWeight: 'bold',
        textTransform: 'uppercase',
    },
    kopSub: {
        fontSize: 6.5,
        color: '#374151',
        marginTop: 1,
        textAlign: 'center',
    },
    formTitleBox: {
        paddingVertical: 6,
        paddingHorizontal: 8,
        alignItems: 'center',
        justifyContent: 'center',
    },
    formTitleText: {
        fontSize: 9.5,
        fontWeight: 'bold',
        textAlign: 'center',
        textTransform: 'uppercase',
    },
    headerRight: {
        width: '42%',
        padding: 6,
        justifyContent: 'space-between',
    },
    labelFieldRow: {
        flexDirection: 'row',
        marginBottom: 2.5,
    },
    labelKey: {
        width: 68,
        fontSize: 8,
    },
    labelColon: {
        width: 8,
        fontSize: 8,
    },
    labelVal: {
        flex: 1,
        fontSize: 8,
        fontWeight: 'bold',
    },
    labelCaption: {
        textAlign: 'center',
        fontSize: 7.5,
        marginTop: 2,
    },
    tableRow: {
        flexDirection: 'row',
        borderBottomWidth: 0.75,
        borderBottomColor: '#111827',
        minHeight: 17,
    },
    lastRow: {
        flexDirection: 'row',
        minHeight: 54,
    },
    colLeft: {
        width: '34%',
        borderRightWidth: 0.75,
        borderRightColor: '#111827',
        paddingHorizontal: 5,
        paddingVertical: 3,
        justifyContent: 'flex-start',
    },
    colRight: {
        width: '66%',
        paddingHorizontal: 6,
        paddingVertical: 3,
        justifyContent: 'flex-start',
    },
    bold: { fontWeight: 'bold' },
    selectedOpt: {
        fontWeight: 'bold',
        textDecoration: 'underline',
    },
    muted: { color: '#4b5563' },
    footerNote: {
        marginTop: 4,
        fontSize: 7,
        color: '#4b5563',
        flexDirection: 'row',
        justifyContent: 'space-between',
    },
    // Page 2 styles
    p2Heading: {
        fontSize: 10.5,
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
        paddingVertical: 3,
        marginBottom: 4,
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
    signGrid: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        marginTop: 22,
    },
    signBox: {
        width: '44%',
        alignItems: 'center',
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
            {selected ? `[✓] ${children}` : `${children}`}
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
        detail.patientAddress,
        detail.kelurahan ? `Kel. ${detail.kelurahan}` : null,
        detail.kecamatan ? `Kec. ${detail.kecamatan}` : null,
        detail.kota,
    ]
        .filter(Boolean)
        .join(', ');

    const intervalLt3 = detail.previousExposureInterval === 'LESS_THAN_3M';
    const intervalGt3 =
        detail.previousExposureInterval === 'BETWEEN_3M_12M' ||
        detail.previousExposureInterval === 'MORE_THAN_12M';

    return (
        <Document
            title={`Form GHPR ${detail.reportNumber}`}
            author="VEKTORIS (WALI-EPI)"
        >
            {/* HALAMAN 1: 100% PERSIS TATA LETAK & 19 BARIS FOTO FORMULIR */}
            <Page size="A4" style={styles.page}>
                <View style={styles.outerBox}>
                    {/* Header 2 Kolom */}
                    <View style={styles.headerRow}>
                        <View style={styles.headerLeft}>
                            <View style={styles.kopBlock}>
                                {canShowLogo && (
                                    /* eslint-disable-next-line jsx-a11y/alt-text */
                                    <Image src={logoSrc} style={styles.kopLogo} />
                                )}
                                <View style={styles.kopText}>
                                    <Text style={styles.kopInst1}>
                                        {portalInstitutionName}
                                    </Text>
                                    <Text style={styles.kopInst2}>
                                        {detail.institutionName ??
                                            detail.sourceFacilityName ??
                                            'FASILITAS KESEHATAN'}
                                    </Text>
                                    {detail.institutionAddress && (
                                        <Text style={styles.kopSub}>
                                            {detail.institutionAddress}
                                        </Text>
                                    )}
                                </View>
                            </View>
                            <View style={styles.formTitleBox}>
                                <Text style={styles.formTitleText}>
                                    FORM PELAPORAN KASUS GIGITAN{'\n'}HEWAN PENULAR RABIES (GHPR)
                                </Text>
                            </View>
                        </View>

                        <View style={styles.headerRight}>
                            <View>
                                <View style={styles.labelFieldRow}>
                                    <Text style={styles.labelKey}>Nomor RM</Text>
                                    <Text style={styles.labelColon}>:</Text>
                                    <Text style={styles.labelVal}>
                                        {detail.medicalRecordNumber || '................................'}
                                    </Text>
                                </View>
                                <View style={styles.labelFieldRow}>
                                    <Text style={styles.labelKey}>Nama</Text>
                                    <Text style={styles.labelColon}>:</Text>
                                    <Text style={styles.labelVal}>
                                        {detail.patientName}
                                    </Text>
                                </View>
                                <View style={styles.labelFieldRow}>
                                    <Text style={styles.labelKey}>Tanggal Lahir</Text>
                                    <Text style={styles.labelColon}>:</Text>
                                    <Text style={styles.labelVal}>{birthStr}</Text>
                                </View>
                                <View style={styles.labelFieldRow}>
                                    <Text style={styles.labelKey}>Jenis Kelamin</Text>
                                    <Text style={styles.labelColon}>:</Text>
                                    <Text style={styles.labelVal}>
                                        <Opt selected={detail.patientGender === 'L'}>L</Opt>
                                        {' / '}
                                        <Opt selected={detail.patientGender === 'P'}>P</Opt>
                                    </Text>
                                </View>
                            </View>
                            <Text style={styles.labelCaption}>(Label Pasien)</Text>
                        </View>
                    </View>

                    {/* 1. Nama Pasien */}
                    <View style={styles.tableRow}>
                        <View style={styles.colLeft}>
                            <Text>Nama Pasien</Text>
                        </View>
                        <View style={styles.colRight}>
                            <Text style={styles.bold}>{detail.patientName}</Text>
                        </View>
                    </View>

                    {/* 2. NIK */}
                    <View style={styles.tableRow}>
                        <View style={styles.colLeft}>
                            <Text>NIK</Text>
                        </View>
                        <View style={styles.colRight}>
                            <Text>{detail.patientNik ?? '—'}</Text>
                        </View>
                    </View>

                    {/* 3. TTL */}
                    <View style={styles.tableRow}>
                        <View style={styles.colLeft}>
                            <Text>TTL</Text>
                        </View>
                        <View style={styles.colRight}>
                            <Text>
                                {detail.patientBirthPlace
                                    ? `${detail.patientBirthPlace}, `
                                    : ''}
                                {birthStr} ({detail.patientAge} th)
                            </Text>
                        </View>
                    </View>

                    {/* 4. No Handphone (minimal 2 nomor) */}
                    <View style={styles.tableRow}>
                        <View style={styles.colLeft}>
                            <Text>No Handphone (minimal 2 nomor)</Text>
                        </View>
                        <View style={styles.colRight}>
                            <Text>
                                1) {detail.phonePrimary || '—'}   2){' '}
                                {detail.phoneSecondary || '—'}
                            </Text>
                        </View>
                    </View>

                    {/* 5. Tanggal dan jam kejadian */}
                    <View style={styles.tableRow}>
                        <View style={styles.colLeft}>
                            <Text>Tanggal dan jam kejadian</Text>
                        </View>
                        <View style={styles.colRight}>
                            <Text>{fmtDateTime(detail.incidentAt)}</Text>
                        </View>
                    </View>

                    {/* 6. Alamat Domisili */}
                    <View style={styles.tableRow}>
                        <View style={styles.colLeft}>
                            <Text>Alamat Domisili</Text>
                        </View>
                        <View style={styles.colRight}>
                            <Text>{fullAddress}</Text>
                        </View>
                    </View>

                    {/* 7. Alamat Kejadian */}
                    <View style={styles.tableRow}>
                        <View style={styles.colLeft}>
                            <Text>Alamat Kejadian</Text>
                        </View>
                        <View style={styles.colRight}>
                            <Text>
                                {detail.incidentSameAsDomicile
                                    ? 'Sama dengan Alamat Domisili'
                                    : (detail.incidentAddress ?? '—')}
                            </Text>
                        </View>
                    </View>

                    {/* 8. Kronologi */}
                    <View style={styles.tableRow}>
                        <View style={styles.colLeft}>
                            <Text>Kronologi</Text>
                        </View>
                        <View style={styles.colRight}>
                            <Text>{detail.chronology || '—'}</Text>
                        </View>
                    </View>

                    {/* 9. Ada Provokasi? */}
                    <View style={styles.tableRow}>
                        <View style={styles.colLeft}>
                            <Text>Ada Provokasi?</Text>
                        </View>
                        <View style={styles.colRight}>
                            <Text>
                                <Opt selected={!detail.hasProvocation}>Tidak</Opt>
                                {' / '}
                                <Opt selected={detail.hasProvocation}>Ya</Opt>
                            </Text>
                        </View>
                    </View>

                    {/* 10. Jenis Hewan */}
                    <View style={styles.tableRow}>
                        <View style={styles.colLeft}>
                            <Text>Jenis Hewan</Text>
                        </View>
                        <View style={styles.colRight}>
                            <Text>
                                <Opt selected={detail.animalType === 'ANJING'}>Anjing</Opt>
                                {' / '}
                                <Opt selected={detail.animalType === 'KUCING'}>Kucing</Opt>
                                {' / '}
                                <Opt selected={detail.animalType === 'MONYET'}>Monyet</Opt>
                                {' / '}
                                <Opt selected={detail.animalType === 'KELELAWAR'}>Kelelawar</Opt>
                                {' / '}
                                <Opt selected={detail.animalType === 'MUSANG'}>Musang</Opt>
                                {' / '}
                                <Opt selected={detail.animalType === 'RUBAH'}>Rubah</Opt>
                                {detail.animalType === 'LAINNYA'
                                    ? ` / [✓] ${detail.animalTypeOther || 'Lainnya'}`
                                    : ''}
                            </Text>
                        </View>
                    </View>

                    {/* 11. Status Hewan */}
                    <View style={styles.tableRow}>
                        <View style={styles.colLeft}>
                            <Text>Status Hewan</Text>
                        </View>
                        <View style={styles.colRight}>
                            <Text>
                                <Opt selected={detail.animalOwnership === 'PELIHARAAN'}>
                                    Peliharaan
                                </Opt>
                                {' / '}
                                <Opt selected={detail.animalOwnership === 'LIAR'}>Liar</Opt>
                            </Text>
                        </View>
                    </View>

                    {/* 12. Kategori Pajanan */}
                    <View style={styles.tableRow}>
                        <View style={styles.colLeft}>
                            <Text style={styles.bold}>Kategori Pajanan</Text>
                        </View>
                        <View style={styles.colRight}>
                            <Text>
                                <Opt selected={detail.exposureCategory === 'KATEGORI_1'}>
                                    Kategori 1
                                </Opt>
                                {' / '}
                                <Opt selected={detail.exposureCategory === 'KATEGORI_2'}>
                                    Kategori 2
                                </Opt>
                                {' / '}
                                <Opt
                                    selected={
                                        detail.exposureCategory === 'KATEGORI_3' &&
                                        !detail.isHighRiskWound
                                    }
                                >
                                    Kategori 3 Tidak Risiko Tinggi
                                </Opt>
                                {' / '}
                                <Opt
                                    selected={
                                        detail.exposureCategory === 'KATEGORI_3' &&
                                        detail.isHighRiskWound
                                    }
                                >
                                    Kategori 3 Risiko Tinggi
                                </Opt>
                            </Text>
                        </View>
                    </View>

                    {/* 13. Area tubuh (spesifik) */}
                    <View style={styles.tableRow}>
                        <View style={styles.colLeft}>
                            <Text>Area tubuh (spesifik)</Text>
                        </View>
                        <View style={styles.colRight}>
                            <Text>{detail.woundAreaSpecific || '—'}</Text>
                        </View>
                    </View>

                    {/* 14. Status Imunisasi HPR */}
                    <View style={styles.tableRow}>
                        <View style={styles.colLeft}>
                            <Text>Status Imunisasi HPR</Text>
                        </View>
                        <View style={styles.colRight}>
                            <Text>
                                Vaksin anti rabies teratur setahun terakhir:{' '}
                                <Opt selected={detail.animalVaccinatedLastYear === 'YA'}>
                                    Ya
                                </Opt>
                                {' / '}
                                <Opt selected={detail.animalVaccinatedLastYear === 'TIDAK'}>
                                    Tidak
                                </Opt>
                            </Text>
                        </View>
                    </View>

                    {/* 15. Pertimbangan Penundaan VAR */}
                    <View style={styles.tableRow}>
                        <View style={styles.colLeft}>
                            <Text>Pertimbangan Penundaan VAR</Text>
                            <Text style={styles.bold}>(Memenuhi semua syarat)</Text>
                        </View>
                        <View style={styles.colRight}>
                            <Text>
                                {detail.deferralAnimalHealthyOwned ? '[✓]' : '[ ]'} 1. HPR tampak sehat dan berpemilik.
                            </Text>
                            <Text>
                                {detail.deferralObservable14d ? '[✓]' : '[ ]'} 2. HPR dapat diobservasi selama 14 hari oleh otoritas kesehatan hewan (Dinas peternakan).
                            </Text>
                        </View>
                    </View>

                    {/* 16. Status imunisasi VAR Pasien */}
                    <View style={styles.tableRow}>
                        <View style={styles.colLeft}>
                            <Text>Status imunisasi VAR Pasien</Text>
                        </View>
                        <View style={styles.colRight}>
                            <Text>
                                Pre-Exposure Prophylaxis (PrEP):{' '}
                                <Opt selected={detail.prepStatus === 'BELUM_PERNAH'}>
                                    Belum pernah
                                </Opt>
                                {' / '}
                                <Opt selected={detail.prepStatus === 'PERNAH'}>
                                    pernah
                                </Opt>
                            </Text>
                            <Text>
                                Post-Exposure Prophylaxis (PEP):{' '}
                                <Opt selected={detail.pepStatus === 'BELUM_PERNAH'}>
                                    Belum pernah
                                </Opt>
                                {' / '}
                                <Opt selected={detail.pepStatus === 'PERNAH_LENGKAP'}>
                                    Pernah (Lengkap)
                                </Opt>
                                {' / '}
                                <Opt selected={detail.pepStatus === 'PERNAH_2_DOSIS'}>
                                    2 dosis
                                </Opt>
                            </Text>
                            <Text>
                                Apabila pernah mendapatkan PrEP/PEP, kurun waktu penggigitan dahulu:{' '}
                                <Opt selected={intervalLt3}>&lt;3 bulan</Opt>
                                {' / '}
                                <Opt selected={intervalGt3}>&gt;3 bulan</Opt>
                            </Text>
                        </View>
                    </View>

                    {/* 17. Cuci Luka */}
                    <View style={styles.tableRow}>
                        <View style={styles.colLeft}>
                            <Text>Cuci Luka</Text>
                        </View>
                        <View style={styles.colRight}>
                            <Text>
                                <Opt selected={detail.woundWashTiming === 'LE_12H'}>
                                    ≤12 jam
                                </Opt>
                                {' / '}
                                <Opt selected={detail.woundWashTiming === 'GT_12H'}>
                                    &gt;12 jam sejak kejadian
                                </Opt>
                                {detail.woundWashTiming === 'NOT_WASHED'
                                    ? ' / [✓] Belum dicuci'
                                    : ''}
                            </Text>
                        </View>
                    </View>

                    {/* 18. Pemberian VAR */}
                    <View style={styles.tableRow}>
                        <View style={styles.colLeft}>
                            <Text>Pemberian VAR</Text>
                        </View>
                        <View style={styles.colRight}>
                            <Text>
                                <Opt selected={detail.varGiven}>Ya</Opt>
                                {' / '}
                                <Opt selected={!detail.varGiven}>Tidak</Opt>
                            </Text>
                            <Text>
                                <Opt selected={detail.varGiven && detail.varActionType !== 'BOOSTER'}>
                                    VAR
                                </Opt>
                                {' / '}
                                <Opt selected={detail.varGiven && detail.varActionType === 'BOOSTER'}>
                                    BOOSTER
                                </Opt>
                            </Text>
                            <Text>
                                Bila YA, Pemberian VAR Hari ke-{' '}
                                {detail.varGiven ? String(detail.varInitialDay ?? 0) : '....'}
                            </Text>
                        </View>
                    </View>

                    {/* 19. Jadwal pemberian VAR */}
                    <View style={styles.lastRow}>
                        <View style={styles.colLeft}>
                            <Text>Jadwal pemberian VAR:</Text>
                            <Text style={styles.bold}>
                                (Dosis lanjutan dilakukan di Rabies Center setempat domisili)
                            </Text>
                        </View>
                        <View style={styles.colRight}>
                            {detail.doses.map((dose) => {
                                const dateText = dose.administeredAt
                                    ? `${fmtDate(dose.administeredAt)} (Selesai)`
                                    : dose.status === 'SCHEDULED' && dose.scheduledDate
                                      ? `${fmtDate(dose.scheduledDate)} (Terjadwal)`
                                      : dose.status === 'STOPPED_HEALTHY_HPR'
                                        ? 'Dihentikan (HPR Sehat 14H)'
                                        : '—';
                                return (
                                    <Text key={dose.id}>
                                        {GHPR_DOSE_DAY_DISPLAY[dose.dayLabel]}: {dateText}
                                    </Text>
                                );
                            })}
                        </View>
                    </View>
                </View>

                <View style={styles.footerNote}>
                    <Text>No. Laporan: {detail.reportNumber}</Text>
                    <Text>
                        Puskesmas Domisili: {detail.assignedPuskesmasName ?? '—'}
                        {detail.rabiesCenterName
                            ? ` · Rabies Center: ${detail.rabiesCenterName}`
                            : ''}
                    </Text>
                </View>
            </Page>

            {/* HALAMAN 2: LAMPIRAN TINDAK LANJUT KEMENKES RI */}
            <Page size="A4" style={styles.page}>
                <Text style={styles.p2Heading}>
                    LAMPIRAN TINDAK LANJUT &amp; SURVEILANS RABIES (KEMENKES RI) — {detail.reportNumber}
                </Text>

                <View style={styles.p2Section}>
                    <Text style={styles.p2SectionTitle}>
                        A. PEMBERIAN SERUM ANTI RABIES (SAR) &amp; REGIMEN VAR
                    </Text>
                    <Text>
                        Regimen VAR: {GHPR_VAR_REGIMEN_LABEL[detail.varRegimen]} (Rute:{' '}
                        {detail.varRoute ?? '—'})
                    </Text>
                    <Text>
                        Pemberian SAR: {detail.sarGiven ? 'YA (Diberikan)' : 'TIDAK'}
                        {detail.sarGiven
                            ? ` · Jenis: ${detail.sarType ?? '—'} · Dosis: ${detail.sarDose ?? '—'} · Skin Test: ${detail.sarSkinTestResult ?? '—'}`
                            : ''}
                    </Text>
                    <Text>
                        Cuci Luka Sabun 15 Menit: {detail.woundWashWithSoap15m ? 'Ya' : 'Tidak'} ·
                        Antiseptik: {detail.woundAntisepticGiven ? 'Ya' : 'Tidak'}
                    </Text>
                </View>

                <View style={styles.p2Section}>
                    <Text style={styles.p2SectionTitle}>
                        B. LOG REALISASI DOSIS VAR LINTAS FASKES
                    </Text>
                    <View style={styles.doseTableHeader}>
                        <Text style={{ width: '16%', padding: 4 }}>Hari</Text>
                        <Text style={{ width: '16%', padding: 4 }}>Tgl Jadwal</Text>
                        <Text style={{ width: '16%', padding: 4 }}>Tgl Suntik</Text>
                        <Text style={{ width: '24%', padding: 4 }}>Faskes / Petugas</Text>
                        <Text style={{ width: '14%', padding: 4 }}>Merek/Batch</Text>
                        <Text style={{ width: '14%', padding: 4 }}>Status</Text>
                    </View>
                    {detail.doses.map((d) => (
                        <View key={d.id} style={styles.doseTableRow}>
                            <Text style={{ width: '16%', padding: 4 }}>
                                {GHPR_DOSE_DAY_DISPLAY[d.dayLabel]} ({d.doseCount}×)
                            </Text>
                            <Text style={{ width: '16%', padding: 4 }}>
                                {fmtDate(d.scheduledDate)}
                            </Text>
                            <Text style={{ width: '16%', padding: 4 }}>
                                {fmtDate(d.administeredAt)}
                            </Text>
                            <Text style={{ width: '24%', padding: 4 }}>
                                {d.administeredFacilityName ?? '—'} /{' '}
                                {d.administeredByName ?? '—'}
                            </Text>
                            <Text style={{ width: '14%', padding: 4 }}>
                                {[d.vaccineBrand, d.batchNumber]
                                    .filter(Boolean)
                                    .join(' / ') || '—'}
                            </Text>
                            <Text style={{ width: '14%', padding: 4 }}>
                                {GHPR_DOSE_STATUS_LABEL[d.status]}
                            </Text>
                        </View>
                    ))}
                </View>

                <View style={styles.p2Section}>
                    <Text style={styles.p2SectionTitle}>
                        C. OBSERVASI HPR 14 HARI (DINAS PETERNAKAN) &amp; STATUS AKHIR PASIEN
                    </Text>
                    <Text>
                        Target Akhir Observasi H-14: {fmtDate(detail.observationTargetEndDate)}
                    </Text>
                    <Text>
                        Hasil Observasi HPR: {GHPR_OBSERVATION_LABEL[detail.observationResult]}
                    </Text>
                    <Text>
                        Petugas Dinas Peternakan / Puskeswan:{' '}
                        {detail.disnakOfficerName || '—'}
                    </Text>
                    <Text>
                        Uji Lab Spesimen Otak HPR:{' '}
                        {detail.labSpecimenTested
                            ? `Diperiksa (Hasil: ${detail.labSpecimenResult ?? 'PENDING'})`
                            : 'Tidak Diperiksa'}
                    </Text>
                    <Text>
                        Status Akhir Pasien:{' '}
                        {GHPR_PATIENT_OUTCOME_LABEL[detail.patientOutcome]}
                    </Text>
                    {detail.observationNotes && (
                        <Text>Catatan Observasi: {detail.observationNotes}</Text>
                    )}
                    {detail.outcomeNotes && (
                        <Text>Catatan Klinis Akhir: {detail.outcomeNotes}</Text>
                    )}
                </View>

                <View style={styles.signGrid}>
                    <View style={styles.signBox}>
                        <Text>Petugas Pelapor ({detail.sourceFacilityName ?? 'RS'})</Text>
                        <Text style={{ marginTop: 38 }}>
                            (............................................)
                        </Text>
                    </View>
                    <View style={styles.signBox}>
                        <Text>
                            Petugas Surveilans / Rabies Center (
                            {detail.assignedPuskesmasName ?? 'Puskesmas'})
                        </Text>
                        <Text style={{ marginTop: 38 }}>
                            (............................................)
                        </Text>
                    </View>
                </View>
            </Page>
        </Document>
    );
}
