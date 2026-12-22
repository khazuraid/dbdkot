import { Document, Page, StyleSheet, Text, View } from '@react-pdf/renderer';
import {
    CONTAINER_TYPE_LABEL,
    type ContainerTypeKey,
} from '@/lib/abj-calculator';
import type { AbjAnalyticsData, AbjSurveyDetail } from '@/lib/domain/abj';
import {
    ABJ_BUILDING_TYPE_LABEL,
    ABJ_CATEGORY_LABEL,
    ABJ_INPUT_MODE_LABEL,
    ABJ_STATUS_LABEL,
    ABJ_ZONE_LABEL,
    formatAbjLocationDetail,
} from '@/lib/domain/abj-labels';
import { toWibParts } from '@/lib/domain/report-period';

const styles = StyleSheet.create({
    page: {
        paddingTop: 28,
        paddingBottom: 34,
        paddingHorizontal: 32,
        fontSize: 9,
        fontFamily: 'Helvetica',
        color: '#111827',
        lineHeight: 1.35,
    },
    kopWrapper: {
        borderBottomWidth: 2,
        borderBottomColor: '#111827',
        paddingBottom: 6,
        marginBottom: 2,
        alignItems: 'center',
    },
    kopThinLine: {
        borderBottomWidth: 0.75,
        borderBottomColor: '#111827',
        marginBottom: 10,
    },
    kopTitle: {
        fontSize: 12,
        fontWeight: 'bold',
        textTransform: 'uppercase',
    },
    kopSub: {
        fontSize: 8.5,
        color: '#374151',
        marginTop: 2,
    },
    docTitleWrap: {
        textAlign: 'center',
        marginBottom: 10,
    },
    docTitle: {
        fontSize: 11,
        fontWeight: 'bold',
        textTransform: 'uppercase',
    },
    docSubtitle: {
        fontSize: 8.5,
        color: '#4b5563',
        marginTop: 2,
    },
    kpiRow: {
        flexDirection: 'row',
        gap: 8,
        marginBottom: 10,
    },
    kpiBox: {
        flex: 1,
        borderWidth: 1,
        borderColor: '#d1d5db',
        borderRadius: 4,
        padding: 7,
        backgroundColor: '#f9fafb',
    },
    kpiLabel: {
        fontSize: 7.5,
        color: '#4b5563',
        textTransform: 'uppercase',
    },
    kpiValue: {
        fontSize: 13,
        fontWeight: 'bold',
        marginTop: 2,
        color: '#0f766e',
    },
    kpiHint: {
        fontSize: 7.5,
        color: '#6b7280',
        marginTop: 2,
    },
    sectionTitle: {
        fontSize: 9.5,
        fontWeight: 'bold',
        marginTop: 8,
        marginBottom: 4,
        textTransform: 'uppercase',
        color: '#0f766e',
    },
    table: {
        borderWidth: 0.75,
        borderColor: '#cbd5e1',
    },
    trHeader: {
        flexDirection: 'row',
        backgroundColor: '#0f766e',
        color: '#ffffff',
        fontWeight: 'bold',
        fontSize: 8,
    },
    tr: {
        flexDirection: 'row',
        borderTopWidth: 0.5,
        borderTopColor: '#e2e8f0',
        fontSize: 8,
    },
    trStripe: {
        backgroundColor: '#f8fafc',
    },
    cell: {
        paddingVertical: 4,
        paddingHorizontal: 4,
    },
    cellRight: {
        paddingVertical: 4,
        paddingHorizontal: 4,
        textAlign: 'right',
    },
    metaGrid: {
        marginBottom: 8,
    },
    metaRow: {
        flexDirection: 'row',
        marginBottom: 2,
    },
    metaLabel: {
        width: 150,
        color: '#4b5563',
    },
    metaColon: {
        width: 10,
    },
    metaValue: {
        flex: 1,
        fontWeight: 'bold',
    },
    signRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        marginTop: 22,
    },
    signBox: {
        width: '40%',
        alignItems: 'center',
    },
    signSpace: {
        height: 44,
    },
    footer: {
        position: 'absolute',
        bottom: 14,
        left: 32,
        right: 32,
        flexDirection: 'row',
        justifyContent: 'space-between',
        fontSize: 7.5,
        color: '#6b7280',
        borderTopWidth: 0.5,
        borderTopColor: '#e5e7eb',
        paddingTop: 4,
    },
});

export function AbjRekapPdfDocument({
    analytics,
    institutionName,
    portalTitle,
}: {
    analytics: AbjAnalyticsData;
    institutionName: string;
    portalTitle: string;
}) {
    const s = analytics.summary;
    const printedAt = toWibParts(new Date()).isoDate;

    return (
        <Document>
            <Page size="A4" orientation="landscape" style={styles.page}>
                <View style={styles.kopWrapper}>
                    <Text style={styles.kopTitle}>{institutionName}</Text>
                    <Text style={styles.kopSub}>
                        {portalTitle} — Sistem Informasi Surveilans Vektor &amp;
                        Angka Bebas Jentik (SILANTOR)
                    </Text>
                </View>
                <View style={styles.kopThinLine} />

                <View style={styles.docTitleWrap}>
                    <Text style={styles.docTitle}>
                        LAPORAN REKAPITULASI ANGKA BEBAS JENTIK (ABJ) &amp;
                        INDEKS ENTOMOLOGI
                    </Text>
                    <Text style={styles.docSubtitle}>
                        Periode: {analytics.periodLabel} · Target Baku Mutu
                        Kemenkes RI: ABJ ≥ 95%
                    </Text>
                </View>

                <View style={styles.kpiRow}>
                    <View style={styles.kpiBox}>
                        <Text style={styles.kpiLabel}>ABJ Agregat Wilayah</Text>
                        <Text style={styles.kpiValue}>
                            {s.abj !== null ? `${s.abj.toFixed(2)}%` : '—'}
                        </Text>
                        <Text style={styles.kpiHint}>
                            {ABJ_ZONE_LABEL[s.zone]}
                        </Text>
                    </View>
                    <View style={styles.kpiBox}>
                        <Text style={styles.kpiLabel}>
                            House / Container / Breteau Index
                        </Text>
                        <Text style={styles.kpiValue}>
                            {s.hi !== null ? `${s.hi.toFixed(1)}%` : '—'} /{' '}
                            {s.ci !== null ? `${s.ci.toFixed(1)}%` : '—'} /{' '}
                            {s.bi !== null ? `${s.bi.toFixed(1)}%` : '—'}
                        </Text>
                        <Text style={styles.kpiHint}>
                            HI · CI · BI terhitung terboboti
                        </Text>
                    </View>
                    <View style={styles.kpiBox}>
                        <Text style={styles.kpiLabel}>Cakupan Pemeriksaan</Text>
                        <Text style={styles.kpiValue}>
                            {s.housesInspected.toLocaleString('id-ID')} rumah
                        </Text>
                        <Text style={styles.kpiHint}>
                            {s.housesFree.toLocaleString('id-ID')} bebas ·{' '}
                            {s.housesPositive.toLocaleString('id-ID')} positif
                        </Text>
                    </View>
                    <View style={styles.kpiBox}>
                        <Text style={styles.kpiLabel}>
                            Kepatuhan Lapor Kelurahan
                        </Text>
                        <Text style={styles.kpiValue}>
                            {s.kelurahanReported} / {s.kelurahanTotal} (
                            {s.compliancePercent}
                            %)
                        </Text>
                        <Text style={styles.kpiHint}>
                            {s.kelurahanMeetingTarget} kelurahan capai ≥ 95%
                        </Text>
                    </View>
                </View>

                <Text style={styles.sectionTitle}>
                    Rekapitulasi Indeks Entomologi per Kelurahan
                </Text>
                <View style={styles.table}>
                    <View style={styles.trHeader}>
                        <Text style={[styles.cell, { width: '4%' }]}>No</Text>
                        <Text style={[styles.cell, { width: '16%' }]}>
                            Kelurahan
                        </Text>
                        <Text style={[styles.cell, { width: '13%' }]}>
                            Kecamatan
                        </Text>
                        <Text style={[styles.cell, { width: '17%' }]}>
                            Puskesmas
                        </Text>
                        <Text style={[styles.cellRight, { width: '7%' }]}>
                            Survei
                        </Text>
                        <Text style={[styles.cellRight, { width: '8%' }]}>
                            Diperiksa
                        </Text>
                        <Text style={[styles.cellRight, { width: '7%' }]}>
                            Positif
                        </Text>
                        <Text style={[styles.cellRight, { width: '7%' }]}>
                            ABJ %
                        </Text>
                        <Text style={[styles.cellRight, { width: '5%' }]}>
                            HI %
                        </Text>
                        <Text style={[styles.cellRight, { width: '5%' }]}>
                            CI %
                        </Text>
                        <Text style={[styles.cellRight, { width: '5%' }]}>
                            BI %
                        </Text>
                        <Text style={[styles.cell, { width: '6%' }]}>Zona</Text>
                    </View>
                    {analytics.kelurahanRanking.map((row, idx) => (
                        <View
                            key={`${row.kelurahanName}-${idx}`}
                            style={[
                                styles.tr,
                                idx % 2 === 1 ? styles.trStripe : {},
                            ]}
                            wrap={false}
                        >
                            <Text style={[styles.cell, { width: '4%' }]}>
                                {idx + 1}
                            </Text>
                            <Text style={[styles.cell, { width: '16%' }]}>
                                {row.kelurahanName}
                            </Text>
                            <Text style={[styles.cell, { width: '13%' }]}>
                                {row.kecamatan}
                            </Text>
                            <Text style={[styles.cell, { width: '17%' }]}>
                                {row.puskesmasName ?? '—'}
                            </Text>
                            <Text style={[styles.cellRight, { width: '7%' }]}>
                                {row.surveyCount}
                            </Text>
                            <Text style={[styles.cellRight, { width: '8%' }]}>
                                {row.housesInspected}
                            </Text>
                            <Text style={[styles.cellRight, { width: '7%' }]}>
                                {row.housesPositive}
                            </Text>
                            <Text style={[styles.cellRight, { width: '7%' }]}>
                                {row.abj.toFixed(1)}%
                            </Text>
                            <Text style={[styles.cellRight, { width: '5%' }]}>
                                {row.hi.toFixed(1)}
                            </Text>
                            <Text style={[styles.cellRight, { width: '5%' }]}>
                                {row.ci.toFixed(1)}
                            </Text>
                            <Text style={[styles.cellRight, { width: '5%' }]}>
                                {row.bi.toFixed(1)}
                            </Text>
                            <Text style={[styles.cell, { width: '6%' }]}>
                                {row.zone}
                            </Text>
                        </View>
                    ))}
                    {analytics.kelurahanRanking.length === 0 ? (
                        <View style={styles.tr}>
                            <Text style={[styles.cell, { width: '100%' }]}>
                                Belum ada data survei ABJ pada periode ini.
                            </Text>
                        </View>
                    ) : null}
                </View>

                <View style={styles.signRow} wrap={false}>
                    <View style={styles.signBox}>
                        <Text>Mengetahui,</Text>
                        <Text>Kepala Bidang P2P / Surveilans</Text>
                        <View style={styles.signSpace} />
                        <Text>______________________________</Text>
                    </View>
                    <View style={styles.signBox}>
                        <Text>Dicetak tanggal {printedAt}</Text>
                        <Text>Petugas Arbovirosis</Text>
                        <View style={styles.signSpace} />
                        <Text>______________________________</Text>
                    </View>
                </View>

                <View style={styles.footer} fixed>
                    <Text>
                        {portalTitle} · Rekap ABJ SILANTOR (
                        {analytics.periodShortLabel})
                    </Text>
                    <Text
                        render={({ pageNumber, totalPages }) =>
                            `Halaman ${pageNumber} dari ${totalPages}`
                        }
                    />
                </View>
            </Page>
        </Document>
    );
}

export function AbjSurveyDetailPdfDocument({
    survey,
    institutionName,
    portalTitle,
}: {
    survey: AbjSurveyDetail;
    institutionName: string;
    portalTitle: string;
}) {
    const surveyDateStr = toWibParts(survey.surveyDate).isoDate;
    const breakdownEntries = Object.entries(
        survey.containerBreakdown ?? {},
    ).filter(([, val]) => val && (val.inspected > 0 || val.positive > 0));

    return (
        <Document>
            <Page size="A4" orientation="portrait" style={styles.page}>
                <View style={styles.kopWrapper}>
                    <Text style={styles.kopTitle}>{institutionName}</Text>
                    <Text style={styles.kopSub}>
                        {survey.institutionName} · {portalTitle}
                    </Text>
                </View>
                <View style={styles.kopThinLine} />

                <View style={styles.docTitleWrap}>
                    <Text style={styles.docTitle}>
                        LEMBAR HASIL PEMERIKSAAN JENTIK BERKALA (ABJ / SILANTOR)
                    </Text>
                    <Text style={styles.docSubtitle}>
                        Nomor Survei: {survey.surveyNumber} · Status:{' '}
                        {ABJ_STATUS_LABEL[survey.status]}
                    </Text>
                </View>

                <View style={styles.metaGrid}>
                    <View style={styles.metaRow}>
                        <Text style={styles.metaLabel}>
                            Wilayah &amp; Lokasi
                        </Text>
                        <Text style={styles.metaColon}>:</Text>
                        <Text style={styles.metaValue}>
                            Kel. {survey.kelurahanName}, Kec. {survey.kecamatan}{' '}
                            · {formatAbjLocationDetail(survey)}
                        </Text>
                    </View>
                    <View style={styles.metaRow}>
                        <Text style={styles.metaLabel}>
                            Tanggal Pelaksanaan
                        </Text>
                        <Text style={styles.metaColon}>:</Text>
                        <Text style={styles.metaValue}>{surveyDateStr}</Text>
                    </View>
                    <View style={styles.metaRow}>
                        <Text style={styles.metaLabel}>
                            Kategori &amp; Mode
                        </Text>
                        <Text style={styles.metaColon}>:</Text>
                        <Text style={styles.metaValue}>
                            {ABJ_CATEGORY_LABEL[survey.category]} ·{' '}
                            {ABJ_INPUT_MODE_LABEL[survey.inputMode]}
                        </Text>
                    </View>
                    <View style={styles.metaRow}>
                        <Text style={styles.metaLabel}>
                            Petugas / Koordinator
                        </Text>
                        <Text style={styles.metaColon}>:</Text>
                        <Text style={styles.metaValue}>
                            {survey.officerName}
                            {survey.jumantikCount > 0
                                ? ` (${survey.jumantikCount} kader jumantik)`
                                : ''}
                        </Text>
                    </View>
                    <View style={styles.metaRow}>
                        <Text style={styles.metaLabel}>
                            Intervensi Lapangan
                        </Text>
                        <Text style={styles.metaColon}>:</Text>
                        <Text style={styles.metaValue}>
                            PSN 3M+: {survey.psnDone ? 'Dilaksanakan' : 'Tidak'}{' '}
                            · Larvasidasi/Abate:{' '}
                            {survey.abateDistributed
                                ? `Ya (${survey.abateGram} gr)`
                                : 'Tidak'}
                        </Text>
                    </View>
                </View>

                <View style={styles.kpiRow}>
                    <View style={styles.kpiBox}>
                        <Text style={styles.kpiLabel}>ABJ</Text>
                        <Text style={styles.kpiValue}>
                            {survey.abj.toFixed(2)}%
                        </Text>
                        <Text style={styles.kpiHint}>
                            {ABJ_ZONE_LABEL[survey.abjZone]}
                        </Text>
                    </View>
                    <View style={styles.kpiBox}>
                        <Text style={styles.kpiLabel}>House Index (HI)</Text>
                        <Text style={styles.kpiValue}>
                            {survey.houseIndex.toFixed(2)}%
                        </Text>
                        <Text style={styles.kpiHint}>
                            {survey.housesPositive}/{survey.housesInspected}{' '}
                            rumah positif
                        </Text>
                    </View>
                    <View style={styles.kpiBox}>
                        <Text style={styles.kpiLabel}>
                            Container Index (CI)
                        </Text>
                        <Text style={styles.kpiValue}>
                            {survey.containerIndex.toFixed(2)}%
                        </Text>
                        <Text style={styles.kpiHint}>
                            {survey.containersPositive}/
                            {survey.containersInspected} kontainer
                        </Text>
                    </View>
                    <View style={styles.kpiBox}>
                        <Text style={styles.kpiLabel}>Breteau Index (BI)</Text>
                        <Text style={styles.kpiValue}>
                            {survey.breteauIndex.toFixed(2)}%
                        </Text>
                        <Text style={styles.kpiHint}>
                            Wadah positif / 100 rumah
                        </Text>
                    </View>
                </View>

                {breakdownEntries.length > 0 ? (
                    <>
                        <Text style={styles.sectionTitle}>
                            Rincian Jenis Tempat Penampungan Air (TPA)
                        </Text>
                        <View style={styles.table}>
                            <View style={styles.trHeader}>
                                <Text style={[styles.cell, { width: '55%' }]}>
                                    Jenis TPA / Kontainer
                                </Text>
                                <Text
                                    style={[styles.cellRight, { width: '15%' }]}
                                >
                                    Diperiksa
                                </Text>
                                <Text
                                    style={[styles.cellRight, { width: '15%' }]}
                                >
                                    Positif
                                </Text>
                                <Text
                                    style={[styles.cellRight, { width: '15%' }]}
                                >
                                    Rate %
                                </Text>
                            </View>
                            {breakdownEntries.map(([key, val], idx) => {
                                const rate =
                                    val && val.inspected > 0
                                        ? (
                                              (val.positive / val.inspected) *
                                              100
                                          ).toFixed(1)
                                        : '0.0';
                                return (
                                    <View
                                        key={key}
                                        style={[
                                            styles.tr,
                                            idx % 2 === 1
                                                ? styles.trStripe
                                                : {},
                                        ]}
                                    >
                                        <Text
                                            style={[
                                                styles.cell,
                                                { width: '55%' },
                                            ]}
                                        >
                                            {CONTAINER_TYPE_LABEL[
                                                key as ContainerTypeKey
                                            ] ?? key}
                                        </Text>
                                        <Text
                                            style={[
                                                styles.cellRight,
                                                { width: '15%' },
                                            ]}
                                        >
                                            {val?.inspected ?? 0}
                                        </Text>
                                        <Text
                                            style={[
                                                styles.cellRight,
                                                { width: '15%' },
                                            ]}
                                        >
                                            {val?.positive ?? 0}
                                        </Text>
                                        <Text
                                            style={[
                                                styles.cellRight,
                                                { width: '15%' },
                                            ]}
                                        >
                                            {rate}%
                                        </Text>
                                    </View>
                                );
                            })}
                        </View>
                    </>
                ) : null}

                {survey.premises.length > 0 ? (
                    <>
                        <Text style={styles.sectionTitle}>
                            Lampiran Pemeriksaan Per Rumah / Bangunan (
                            {survey.premises.length} lokasi)
                        </Text>
                        <View style={styles.table}>
                            <View style={styles.trHeader}>
                                <Text style={[styles.cell, { width: '6%' }]}>
                                    No
                                </Text>
                                <Text style={[styles.cell, { width: '28%' }]}>
                                    Nama KK / Bangunan
                                </Text>
                                <Text style={[styles.cell, { width: '18%' }]}>
                                    Jenis
                                </Text>
                                <Text
                                    style={[styles.cellRight, { width: '16%' }]}
                                >
                                    Dalam (+/Tot)
                                </Text>
                                <Text
                                    style={[styles.cellRight, { width: '16%' }]}
                                >
                                    Luar (+/Tot)
                                </Text>
                                <Text style={[styles.cell, { width: '16%' }]}>
                                    Hasil
                                </Text>
                            </View>
                            {survey.premises.map((p, idx) => (
                                <View
                                    key={p.id}
                                    style={[
                                        styles.tr,
                                        idx % 2 === 1 ? styles.trStripe : {},
                                    ]}
                                    wrap={false}
                                >
                                    <Text
                                        style={[styles.cell, { width: '6%' }]}
                                    >
                                        {p.sequenceNumber}
                                    </Text>
                                    <Text
                                        style={[styles.cell, { width: '28%' }]}
                                    >
                                        {p.ownerOrPlaceName}
                                    </Text>
                                    <Text
                                        style={[styles.cell, { width: '18%' }]}
                                    >
                                        {
                                            ABJ_BUILDING_TYPE_LABEL[
                                                p.buildingType
                                            ]
                                        }
                                    </Text>
                                    <Text
                                        style={[
                                            styles.cellRight,
                                            { width: '16%' },
                                        ]}
                                    >
                                        {p.insideContainersPositive}/
                                        {p.insideContainersInspected}
                                    </Text>
                                    <Text
                                        style={[
                                            styles.cellRight,
                                            { width: '16%' },
                                        ]}
                                    >
                                        {p.outsideContainersPositive}/
                                        {p.outsideContainersInspected}
                                    </Text>
                                    <Text
                                        style={[styles.cell, { width: '16%' }]}
                                    >
                                        {p.isPositive
                                            ? 'Positif (+)'
                                            : 'Bebas (-)'}
                                    </Text>
                                </View>
                            ))}
                        </View>
                    </>
                ) : null}

                {survey.notes ? (
                    <View style={{ marginTop: 8 }}>
                        <Text style={styles.sectionTitle}>
                            Catatan Lapangan
                        </Text>
                        <Text>{survey.notes}</Text>
                    </View>
                ) : null}

                <View style={styles.signRow} wrap={false}>
                    <View style={styles.signBox}>
                        <Text>Petugas Surveilans / Jumantik,</Text>
                        <View style={styles.signSpace} />
                        <Text style={{ fontWeight: 'bold' }}>
                            {survey.officerName}
                        </Text>
                    </View>
                    <View style={styles.signBox}>
                        <Text>Verifikator Dinas Kesehatan,</Text>
                        <View style={styles.signSpace} />
                        <Text style={{ fontWeight: 'bold' }}>
                            {survey.verifiedByName ?? '______________________'}
                        </Text>
                    </View>
                </View>

                <View style={styles.footer} fixed>
                    <Text>
                        {portalTitle} · {survey.surveyNumber}
                    </Text>
                    <Text
                        render={({ pageNumber, totalPages }) =>
                            `Halaman ${pageNumber} dari ${totalPages}`
                        }
                    />
                </View>
            </Page>
        </Document>
    );
}
