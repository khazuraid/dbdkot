import {
    Document,
    Image,
    Page,
    StyleSheet,
    Text,
    type TextProps,
    View,
} from '@react-pdf/renderer';
import type React from 'react';
import {
    interpolatePeLetterTemplate,
    isValidPeBannerDataUrl,
    isValidPeImageDataUrl,
    normalizeHouseholdSuspects,
    type PeDocumentDefaults,
    type PeHouseholdSuspect,
    type ResolvedPeDocumentMeta,
    resolvePeDocumentMeta,
} from '../domain/form-contracts';
import type { ReportDetail } from '../domain/report-detail';

const styles = StyleSheet.create({
    page: {
        paddingTop: 32,
        paddingBottom: 40,
        paddingHorizontal: 38,
        fontSize: 9.5,
        fontFamily: 'Helvetica',
        color: '#111827',
        lineHeight: 1.4,
    },
    kopWrapper: {
        borderBottomWidth: 2,
        borderBottomColor: '#111827',
        paddingBottom: 6,
        marginBottom: 3,
        alignItems: 'center',
    },
    kopRow: {
        flexDirection: 'row',
        alignItems: 'center',
        width: '100%',
    },
    kopLogo: {
        width: 42,
        height: 42,
        objectFit: 'contain',
    },
    kopLogoSpacer: {
        width: 42,
    },
    kopTextCol: {
        flex: 1,
        alignItems: 'center',
    },
    kopTextColLeft: {
        flex: 1,
        alignItems: 'flex-start',
        paddingLeft: 8,
    },
    kopThinLine: {
        borderBottomWidth: 0.75,
        borderBottomColor: '#111827',
        marginBottom: 12,
    },
    kopLine1: {
        fontSize: 10.5,
        fontWeight: 'bold',
        letterSpacing: 0.4,
    },
    kopLine2: {
        fontSize: 12,
        fontWeight: 'bold',
        letterSpacing: 0.5,
        marginTop: 1,
    },
    kopLine3: {
        fontSize: 11,
        fontWeight: 'bold',
        marginTop: 1,
    },
    kopSub: {
        fontSize: 8,
        color: '#374151',
        marginTop: 2,
    },
    kopBannerImg: {
        width: '100%',
        maxHeight: 92,
        objectFit: 'contain',
    },
    docHeadingCenter: {
        textAlign: 'center',
        marginBottom: 10,
    },
    docTitle: {
        fontSize: 11.5,
        fontWeight: 'bold',
        textTransform: 'uppercase',
    },
    docSubtitle: {
        fontSize: 9,
        color: '#374151',
        marginTop: 2,
    },
    lampiranTag: {
        fontSize: 8.5,
        fontWeight: 'bold',
        color: '#111827',
        marginBottom: 4,
    },
    metaGrid: {
        marginBottom: 8,
    },
    row: {
        flexDirection: 'row',
        marginBottom: 2.5,
        alignItems: 'flex-start',
    },
    numCol: { width: 16, fontSize: 9.5 },
    label: { width: 165, fontSize: 9.5, color: '#1f2937' },
    colon: { width: 10, fontSize: 9.5 },
    value: { flex: 1, fontSize: 9.5, fontWeight: 'bold' },
    valueRegular: { flex: 1, fontSize: 9.5 },
    section: {
        marginTop: 8,
        marginBottom: 4,
    },
    sectionHeader: {
        fontSize: 9.5,
        fontWeight: 'bold',
        textTransform: 'uppercase',
        backgroundColor: '#f3f4f6',
        borderWidth: 0.75,
        borderColor: '#111827',
        paddingVertical: 3.5,
        paddingHorizontal: 6,
        marginBottom: 5,
    },
    table: {
        borderWidth: 0.75,
        borderColor: '#111827',
        marginTop: 3,
        marginBottom: 4,
    },
    tableRowHeader: {
        flexDirection: 'row',
        backgroundColor: '#e5e7eb',
        borderBottomWidth: 0.75,
        borderBottomColor: '#111827',
        fontWeight: 'bold',
        fontSize: 8.5,
    },
    tableRow: {
        flexDirection: 'row',
        borderBottomWidth: 0.5,
        borderBottomColor: '#6b7280',
        fontSize: 8.5,
    },
    tableRowLast: {
        flexDirection: 'row',
        fontSize: 8.5,
    },
    cell: {
        paddingVertical: 3,
        paddingHorizontal: 4,
        borderRightWidth: 0.5,
        borderRightColor: '#6b7280',
    },
    cellLast: {
        paddingVertical: 3,
        paddingHorizontal: 4,
    },
    noteText: {
        fontSize: 8,
        fontStyle: 'italic',
        color: '#374151',
        marginTop: 2,
    },
    box: {
        borderWidth: 1,
        borderColor: '#111827',
        padding: 8,
        marginTop: 8,
        marginBottom: 6,
    },
    checkRow: {
        flexDirection: 'row',
        alignItems: 'center',
        marginBottom: 3,
    },
    checkBox: {
        width: 11,
        height: 11,
        borderWidth: 0.85,
        borderColor: '#111827',
        alignItems: 'center',
        justifyContent: 'center',
        marginRight: 4,
    },
    checkMark: {
        fontSize: 8,
        fontWeight: 'bold',
        lineHeight: 1,
    },
    sigContainer: {
        marginTop: 18,
        flexDirection: 'row',
        justifyContent: 'space-between',
    },
    sigBox: {
        width: '45%',
        alignItems: 'center',
    },
    sigSpace: {
        height: 44,
        justifyContent: 'center',
        alignItems: 'center',
    },
    sigImage: {
        height: 40,
        maxWidth: 130,
        objectFit: 'contain',
    },
    sigName: {
        fontWeight: 'bold',
        textDecoration: 'underline',
    },
    sigNip: {
        fontSize: 8.5,
        marginTop: 2,
    },
    letterHeaderTable: {
        marginBottom: 10,
    },
    letterBody: {
        fontSize: 9.5,
        lineHeight: 1.5,
        textAlign: 'justify',
        marginBottom: 8,
    },
    pageFooter: {
        position: 'absolute',
        bottom: 16,
        left: 38,
        right: 38,
        flexDirection: 'row',
        justifyContent: 'space-between',
        fontSize: 7.5,
        color: '#6b7280',
        borderTopWidth: 0.5,
        borderTopColor: '#d1d5db',
        paddingTop: 4,
    },
});

export type PeHouseholdPdfRow = {
    address: string;
    houseCount: number;
    population: number;
    larvaCount: number;
    larvaType: string | null;
    abateUsed: boolean;
    containersChecked?: number;
    positiveContainers?: number;
    insidePositive?: boolean;
    outsidePositive?: boolean;
    hasFeverContact?: boolean;
    hasBleedingContact?: boolean;
    tourniquetPositive?: boolean;
    rdtNs1Positive?: boolean;
    suspectName?: string;
    suspectAge?: number;
    suspects?: PeHouseholdSuspect[];
    notes?: string | null;
};

type PeFormData = {
    clinicalSymptoms?: string[];
    labRdtNs1?: string;
    labIgm?: string;
    labIgg?: string;
    labPlatelet?: number | null;
    labHematocrit?: number | null;
    hasOtherDenguePatients?: boolean;
    respondentAge?: number | null;
    respondentAddress?: string | null;
    respondentJob?: string | null;
    patientJob?: string | null;
    mainComplaint?: string | null;
    symptomOnsetDate?: string | null;
    firstActionTaken?: string | null;
    dengueAttackOrder?: string | null;
    comorbidity?: string | null;
    treatmentGiven?: string | null;
    currentPatientCondition?: string | null;
    additionalNotes?: string | null;
    sourceLocation?: string | null;
    [key: string]: unknown;
};

function fmtDate(val: Date | string | null | undefined): string {
    if (!val) return '-';
    const d = val instanceof Date ? val : new Date(val);
    if (Number.isNaN(d.getTime())) return '-';
    return d.toLocaleDateString('id-ID', {
        day: '2-digit',
        month: 'long',
        year: 'numeric',
    });
}

function fmtShortDate(val: Date | string | null | undefined): string {
    if (!val) return '-';
    const d = val instanceof Date ? val : new Date(val);
    if (Number.isNaN(d.getTime())) return '-';
    return d.toLocaleDateString('id-ID', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
    });
}

function fmtLabResult(val: string | null | undefined): string {
    if (!val || val === 'TIDAK_DIPERIKSA') return 'Tidak Diperiksa';
    if (val === 'POSITIF') return 'POSITIF (+)';
    if (val === 'NEGATIF') return 'NEGATIF (-)';
    return val;
}

function getFormData(report: ReportDetail): PeFormData {
    return (report.pe?.formData ?? {}) as PeFormData;
}

function getDocMeta(
    report: ReportDetail,
    documentDefaults?: PeDocumentDefaults | null,
): ResolvedPeDocumentMeta {
    return resolvePeDocumentMeta({
        formData: report.pe?.formData,
        officerName: report.pe?.officerName,
        officerNip: report.pe?.officerNip,
        headOfPuskesmasName: report.pe?.headOfPuskesmasName,
        headOfPuskesmasNip: report.pe?.headOfPuskesmasNip,
        defaults: documentDefaults,
        kota: report.kota,
        puskesmasName: report.assignedPuskesmasName,
    });
}

const KOP_FONT_SIZES = {
    sm: { line1: 9.5, line2: 11, line3: 10, sub: 7.5 },
    md: { line1: 10.5, line2: 12, line3: 11, sub: 8 },
    lg: { line1: 11.5, line2: 13.5, line3: 12, sub: 8.5 },
} as const;

const KOP_LOGO_PX = {
    sm: 36,
    md: 48,
    lg: 62,
} as const;

const BODY_FONT_PX = {
    sm: 8.8,
    md: 9.5,
    lg: 10.5,
} as const;

function pageStyleForMeta(meta: ResolvedPeDocumentMeta) {
    return [
        styles.page,
        {
            fontFamily: meta.docFontFamily ?? 'Helvetica',
            fontSize: BODY_FONT_PX[meta.bodyFontSize ?? 'md'],
        },
    ];
}

function KopSurat({
    meta,
    unitTitle,
}: {
    meta: ResolvedPeDocumentMeta;
    unitTitle?: string;
}) {
    const unit = unitTitle ?? meta.kopLine3;
    const hasLeftLogo = isValidPeImageDataUrl(meta.kopLogoDataUrl);
    const hasRightLogo = isValidPeImageDataUrl(meta.kopLogoRightDataUrl);
    const isLeftAlign = meta.kopAlign === 'left';
    const fontSizes = KOP_FONT_SIZES[meta.kopFontScale ?? 'md'];
    const logoSize = KOP_LOGO_PX[meta.kopLogoSize ?? 'md'];
    const borderStyle = meta.kopBorderStyle ?? 'double';
    const borderBottomWidth =
        borderStyle === 'none'
            ? 0
            : borderStyle === 'thick'
              ? 2.5
              : borderStyle === 'single'
                ? 1
                : 2;
    const isDoubleBorder = borderStyle === 'double';
    const line12Weight = meta.kopLine12Weight === 'normal' ? 'normal' : 'bold';

    if (
        meta.kopMode === 'banner' &&
        isValidPeBannerDataUrl(meta.kopBannerDataUrl)
    ) {
        return (
            <View>
                <View
                    style={[
                        styles.kopWrapper,
                        {
                            borderBottomWidth,
                            marginBottom: isDoubleBorder ? 3 : 12,
                            paddingBottom: borderStyle === 'none' ? 0 : 6,
                        },
                    ]}
                >
                    {/* eslint-disable-next-line jsx-a11y/alt-text */}
                    <Image
                        src={meta.kopBannerDataUrl}
                        style={styles.kopBannerImg}
                    />
                </View>
                {isDoubleBorder ? <View style={styles.kopThinLine} /> : null}
            </View>
        );
    }

    const kopSubLines = meta.kopSub
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean);

    const textBlock = (
        <View
            style={
                isLeftAlign
                    ? hasLeftLogo
                        ? styles.kopTextColLeft
                        : { width: '100%', alignItems: 'flex-start' }
                    : styles.kopTextCol
            }
        >
            <Text
                style={[
                    styles.kopLine1,
                    {
                        fontSize: fontSizes.line1,
                        fontWeight: line12Weight,
                        textAlign: isLeftAlign ? 'left' : 'center',
                    },
                ]}
            >
                {meta.kopLine1}
            </Text>
            <Text
                style={[
                    styles.kopLine2,
                    {
                        fontSize: fontSizes.line2,
                        fontWeight: line12Weight,
                        textAlign: isLeftAlign ? 'left' : 'center',
                    },
                ]}
            >
                {meta.kopLine2}
            </Text>
            <Text
                style={[
                    styles.kopLine3,
                    {
                        fontSize: fontSizes.line3,
                        textAlign: isLeftAlign ? 'left' : 'center',
                    },
                ]}
            >
                {unit}
            </Text>
            {kopSubLines.map((line, idx) => (
                <Text
                    key={`${idx}-${line.slice(0, 16)}`}
                    style={[
                        styles.kopSub,
                        {
                            fontSize: fontSizes.sub,
                            marginTop: idx === 0 ? 2 : 1,
                            textAlign: isLeftAlign ? 'left' : 'center',
                        },
                    ]}
                >
                    {line}
                </Text>
            ))}
        </View>
    );

    return (
        <View>
            <View
                style={[
                    styles.kopWrapper,
                    {
                        borderBottomWidth,
                        marginBottom: isDoubleBorder ? 3 : 12,
                        paddingBottom: borderStyle === 'none' ? 2 : 6,
                        alignItems: isLeftAlign ? 'flex-start' : 'center',
                    },
                ]}
            >
                {hasLeftLogo || hasRightLogo ? (
                    <View style={styles.kopRow}>
                        {hasLeftLogo ? (
                            // eslint-disable-next-line jsx-a11y/alt-text
                            <Image
                                src={meta.kopLogoDataUrl as string}
                                style={[
                                    styles.kopLogo,
                                    { width: logoSize, height: logoSize },
                                ]}
                            />
                        ) : !isLeftAlign ? (
                            <View
                                style={[
                                    styles.kopLogoSpacer,
                                    { width: logoSize },
                                ]}
                            />
                        ) : null}
                        {textBlock}
                        {hasRightLogo ? (
                            // eslint-disable-next-line jsx-a11y/alt-text
                            <Image
                                src={meta.kopLogoRightDataUrl as string}
                                style={[
                                    styles.kopLogo,
                                    { width: logoSize, height: logoSize },
                                ]}
                            />
                        ) : !isLeftAlign && hasLeftLogo ? (
                            <View
                                style={[
                                    styles.kopLogoSpacer,
                                    { width: logoSize },
                                ]}
                            />
                        ) : null}
                    </View>
                ) : (
                    textBlock
                )}
            </View>
            {isDoubleBorder ? <View style={styles.kopThinLine} /> : null}
        </View>
    );
}

function buildPeLetterVars(
    report: ReportDetail,
    peDateStr: string,
    meta: ResolvedPeDocumentMeta,
): Record<string, string | number | null | undefined> {
    const isPositif = report.pe?.transmissionRisk === 'POSITIF_PENULARAN';
    const fd = getFormData(report);
    const fdRt = typeof fd.rt === 'string' ? fd.rt : null;
    const fdRw = typeof fd.rw === 'string' ? fd.rw : null;
    const rtVal = fdRt ?? report.rt;
    const rwVal = fdRw ?? report.rw;
    const rtRw =
        rtVal || rwVal ? `RT ${rtVal ?? '-'} / RW ${rwVal ?? '-'}` : '-';
    const foggingDateDisplay =
        meta.srikandiFoggingDateText.trim() ||
        (report.foggingCycles[0]?.scheduledDate
            ? fmtDate(report.foggingCycles[0].scheduledDate)
            : '........................................');
    return {
        nomor_laporan: report.reportNumber,
        faskes:
            report.sourceFacilityName ??
            report.institutionName ??
            'fasilitas kesehatan',
        nama_pasien: report.patient.name,
        umur: report.patient.age,
        nik: report.patient.nik,
        jenis_kelamin:
            report.patient.gender === 'L' ? 'Laki-laki' : 'Perempuan',
        nama_kk: report.pe?.respondentName || '-',
        alamat: report.patient.address,
        rt: rtVal ?? '-',
        rw: rwVal ?? '-',
        rt_rw: rtRw,
        kelurahan: report.kelurahan ?? '-',
        kecamatan: report.kecamatan ?? '-',
        kota: report.kota ?? 'Kabupaten/Kota',
        puskesmas: report.assignedPuskesmasName ?? 'Puskesmas',
        tanggal_pe: peDateStr,
        tanggal_fogging: foggingDateDisplay,
        abj: report.pe?.abj ?? '-',
        hi: report.pe?.houseIndex ?? '-',
        ci: report.pe?.containerIndex ?? '-',
        bi: report.pe?.breteauIndex ?? '-',
        rumah_diperiksa: report.pe?.housesInspected ?? 0,
        rumah_positif: report.pe?.housesPositive ?? 0,
        status_risiko: isPositif ? 'POSITIF PENULARAN' : 'NEGATIF PENULARAN',
        petugas_pe: meta.officerName,
        kepala_puskesmas: meta.headOfPuskesmasName || '-',
    };
}

function renderMultilineParagraphs(text: string, style?: TextProps['style']) {
    const lines = text
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean);
    return lines.map((line, idx) => (
        <Text key={`${idx}-${line.slice(0, 16)}`} style={style}>
            {line}
        </Text>
    ));
}

function renderRecipientLines(text: string) {
    const lines = text
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean);
    return lines.map((line, idx) => {
        const isDiTempat = /^di\s+tempat$/i.test(line);
        return (
            <Text
                key={`${idx}-${line.slice(0, 16)}`}
                style={isDiTempat ? undefined : { fontWeight: 'bold' }}
            >
                {line}
            </Text>
        );
    });
}

function SignatureBlock({
    topLine1,
    topLine2,
    name,
    nip,
    signatureDataUrl,
}: {
    topLine1?: string;
    topLine2: string;
    name?: string | null;
    nip?: string | null;
    signatureDataUrl?: string | null;
}) {
    const cleanName = name && name !== '—' ? name.trim() : '';
    const cleanNip = nip?.trim() ?? '';
    return (
        <View style={styles.sigBox}>
            {topLine1 ? <Text>{topLine1}</Text> : null}
            <Text style={{ textAlign: 'center' }}>{topLine2}</Text>
            <View style={styles.sigSpace}>
                {isValidPeImageDataUrl(signatureDataUrl) ? (
                    // eslint-disable-next-line jsx-a11y/alt-text
                    <Image src={signatureDataUrl} style={styles.sigImage} />
                ) : null}
            </View>
            <Text style={styles.sigName}>
                {cleanName || '( _________________________ )'}
            </Text>
            <Text style={styles.sigNip}>
                NIP. {cleanNip || '..............................'}
            </Text>
        </View>
    );
}

function CheckBox({ checked }: { checked: boolean }) {
    return (
        <View style={styles.checkBox}>
            <Text style={styles.checkMark}>{checked ? 'V' : ''}</Text>
        </View>
    );
}

function renderPeLampiran1Page(
    report: ReportDetail,
    households: PeHouseholdPdfRow[],
    meta: ResolvedPeDocumentMeta,
    pageKey = 'pe-lampiran-1',
) {
    const abj = report.pe?.abj ?? '-';
    const hi = report.pe?.houseIndex ?? '-';
    const ci = report.pe?.containerIndex ?? '-';
    const bi = report.pe?.breteauIndex ?? '-';
    const isPositif = report.pe?.transmissionRisk === 'POSITIF_PENULARAN';
    const fogging = Boolean(report.pe?.foggingRecommended);
    const totalPositiveHouses =
        report.pe?.housesPositive ??
        households.filter(
            (h) =>
                h.larvaCount > 0 ||
                Boolean(h.insidePositive) ||
                Boolean(h.outsidePositive) ||
                (h.positiveContainers ?? 0) > 0,
        ).length;
    const peDateStr = fmtDate(report.pe?.peDate);
    const vars = buildPeLetterVars(report, peDateStr, meta);
    const t = (tpl: string) => interpolatePeLetterTemplate(tpl, vars);
    const pageStyle = pageStyleForMeta(meta);

    return (
        <Page key={pageKey} size="A4" style={pageStyle}>
            <Text style={styles.lampiranTag}>{t(meta.peLampiranTag)}</Text>
            <View style={styles.docHeadingCenter}>
                <Text style={styles.docTitle}>{t(meta.peLampiranTitle)}</Text>
                <Text style={styles.docSubtitle}>
                    {t(meta.peLampiranSubtitle)}
                </Text>
            </View>

            <View style={styles.metaGrid}>
                <View style={styles.row}>
                    <Text style={styles.label}>Nama Penderita / No. Kasus</Text>
                    <Text style={styles.colon}>:</Text>
                    <Text style={styles.value}>
                        {report.patient.name} ({report.reportNumber})
                    </Text>
                </View>
                <View style={styles.row}>
                    <Text style={styles.label}>Nama KK / Responden</Text>
                    <Text style={styles.colon}>:</Text>
                    <Text style={styles.valueRegular}>
                        {report.pe?.respondentName ?? '-'}
                    </Text>
                </View>
                <View style={styles.row}>
                    <Text style={styles.label}>Alamat</Text>
                    <Text style={styles.colon}>:</Text>
                    <Text style={styles.valueRegular}>
                        {report.patient.address}
                    </Text>
                </View>
                <View style={styles.row}>
                    <Text style={styles.label}>Kelurahan/Desa · Kecamatan</Text>
                    <Text style={styles.colon}>:</Text>
                    <Text style={styles.valueRegular}>
                        Kel. {report.kelurahan ?? '-'} · Kec.{' '}
                        {report.kecamatan ?? '-'}
                    </Text>
                </View>
            </View>

            <View style={styles.table}>
                <View style={styles.tableRowHeader} fixed>
                    <Text
                        style={[
                            styles.cell,
                            { width: 22, textAlign: 'center' },
                        ]}
                    >
                        No
                    </Text>
                    <Text style={[styles.cell, { flex: 1.9 }]}>
                        Nama KK / Alamat Rumah
                    </Text>
                    <Text
                        style={[styles.cell, { width: 28, textAlign: 'right' }]}
                    >
                        Jiwa
                    </Text>
                    <Text style={[styles.cell, { flex: 1.3 }]}>
                        Kontak / Suspek*
                    </Text>
                    <Text
                        style={[
                            styles.cell,
                            { width: 42, textAlign: 'center' },
                        ]}
                    >
                        TPA (P/+)
                    </Text>
                    <Text
                        style={[
                            styles.cell,
                            { width: 44, textAlign: 'center' },
                        ]}
                    >
                        Dlm / Luar
                    </Text>
                    <Text
                        style={[
                            styles.cell,
                            { width: 42, textAlign: 'center' },
                        ]}
                    >
                        Jentik
                    </Text>
                    <Text
                        style={[
                            styles.cell,
                            { width: 34, textAlign: 'center' },
                        ]}
                    >
                        Abate
                    </Text>
                    <Text style={[styles.cellLast, { flex: 1.1 }]}>
                        Ket / TPA
                    </Text>
                </View>

                {households.length === 0 ? (
                    <View style={styles.tableRowLast}>
                        <Text
                            style={[
                                styles.cellLast,
                                { flex: 1, textAlign: 'center', padding: 8 },
                            ]}
                        >
                            Belum ada baris rumah pemeriksaan jentik tercatat.
                        </Text>
                    </View>
                ) : (
                    households.map((h, idx) => {
                        const isLast = idx === households.length - 1;
                        const isPos =
                            h.larvaCount > 0 ||
                            Boolean(h.insidePositive) ||
                            Boolean(h.outsidePositive) ||
                            (h.positiveContainers ?? 0) > 0;
                        const suspects = normalizeHouseholdSuspects(h);
                        const suspectLines = suspects.map((s, sIdx) => {
                            const flags: string[] = [];
                            if (s.hasFever) flags.push('Demam');
                            if (s.hasBleedingOrTourniquet) flags.push('RL+');
                            if (s.rdtNs1Positive) flags.push('DBD+');
                            const who = s.name
                                ? `${s.name}${s.age ? ` (${s.age}th)` : ''}`
                                : `Suspek ${sIdx + 1}`;
                            const prefix =
                                suspects.length > 1 ? `${sIdx + 1}. ` : '';
                            return `${prefix}${who}${flags.length > 0 ? ` [${flags.join(', ')}]` : ''}`;
                        });
                        const tpaLabel = `${h.containersChecked ?? '-'}/${h.positiveContainers ?? h.larvaCount}`;
                        const locParts: string[] = [];
                        if (h.insidePositive) locParts.push('D');
                        if (h.outsidePositive) locParts.push('L');
                        const locLabel =
                            locParts.length > 0
                                ? locParts.join('+')
                                : isPos
                                  ? '+'
                                  : '-';
                        return (
                            <View
                                key={`${h.address}-${idx}`}
                                wrap={false}
                                style={
                                    isLast
                                        ? styles.tableRowLast
                                        : styles.tableRow
                                }
                            >
                                <Text
                                    style={[
                                        styles.cell,
                                        { width: 22, textAlign: 'center' },
                                    ]}
                                >
                                    {idx + 1}
                                </Text>
                                <Text style={[styles.cell, { flex: 1.9 }]}>
                                    {h.address}
                                </Text>
                                <Text
                                    style={[
                                        styles.cell,
                                        { width: 28, textAlign: 'right' },
                                    ]}
                                >
                                    {h.population}
                                </Text>
                                <View style={[styles.cell, { flex: 1.3 }]}>
                                    {suspectLines.length === 0 ? (
                                        <Text>-</Text>
                                    ) : (
                                        suspectLines.map((line, lIdx) => (
                                            <Text key={lIdx}>{line}</Text>
                                        ))
                                    )}
                                </View>
                                <Text
                                    style={[
                                        styles.cell,
                                        { width: 42, textAlign: 'center' },
                                    ]}
                                >
                                    {tpaLabel}
                                </Text>
                                <Text
                                    style={[
                                        styles.cell,
                                        { width: 44, textAlign: 'center' },
                                    ]}
                                >
                                    {locLabel}
                                </Text>
                                <Text
                                    style={[
                                        styles.cell,
                                        {
                                            width: 42,
                                            textAlign: 'center',
                                            fontWeight: isPos
                                                ? 'bold'
                                                : 'normal',
                                        },
                                    ]}
                                >
                                    {isPos ? '+' : '-'}
                                </Text>
                                <Text
                                    style={[
                                        styles.cell,
                                        { width: 34, textAlign: 'center' },
                                    ]}
                                >
                                    {h.abateUsed ? 'Ya' : 'Tdk'}
                                </Text>
                                <Text style={[styles.cellLast, { flex: 1.1 }]}>
                                    {h.notes?.trim() ||
                                        (isPos
                                            ? (h.larvaType ?? 'Aedes')
                                            : '-')}
                                </Text>
                            </View>
                        );
                    })
                )}
            </View>

            <Text style={styles.noteText}>
                *) Termasuk yang menderita panas +/- 1 minggu yang lalu · Total
                diperiksa: {report.pe?.housesInspected ?? households.length}{' '}
                rumah · Positif jentik: {totalPositiveHouses} rumah · ABJ: {abj}
                % · HI: {hi}% · CI: {ci}% · BI: {bi}%
            </Text>

            <View wrap={false}>
                <View style={[styles.row, { marginTop: 8 }]}>
                    <Text style={{ fontWeight: 'bold', fontSize: 10 }}>
                        Hasil PE : {isPositif ? 'POSITIF **' : 'NEGATIF'}
                    </Text>
                </View>

                <View style={styles.box}>
                    <View
                        style={{
                            flexDirection: 'row',
                            borderBottomWidth: 0.5,
                            borderBottomColor: '#d1d5db',
                            paddingBottom: 4,
                            marginBottom: 5,
                        }}
                    >
                        <Text style={{ flex: 2, fontWeight: 'bold' }}>
                            Kesimpulan Tindak Lanjut:
                        </Text>
                        <Text
                            style={{
                                width: 55,
                                textAlign: 'center',
                                fontWeight: 'bold',
                            }}
                        >
                            Ya
                        </Text>
                        <Text
                            style={{
                                width: 55,
                                textAlign: 'center',
                                fontWeight: 'bold',
                            }}
                        >
                            Tidak
                        </Text>
                    </View>

                    {[
                        { label: '- Perlu pengasapan (fogging)', yes: fogging },
                        { label: '- Larvasidasi (abatisasi)', yes: true },
                        { label: '- PSN 3M Plus serentak', yes: true },
                        { label: '- Penyuluhan masyarakat', yes: true },
                    ].map((item) => (
                        <View
                            key={item.label}
                            style={{
                                flexDirection: 'row',
                                alignItems: 'center',
                                marginBottom: 3,
                            }}
                        >
                            <Text style={{ flex: 2 }}>{item.label}</Text>
                            <View style={{ width: 55, alignItems: 'center' }}>
                                <CheckBox checked={item.yes} />
                            </View>
                            <View style={{ width: 55, alignItems: 'center' }}>
                                <CheckBox checked={!item.yes} />
                            </View>
                        </View>
                    ))}
                </View>

                <Text style={styles.noteText}>
                    {t(meta.peLampiranFootnote)}
                </Text>

                <View style={styles.sigContainer}>
                    <View style={styles.sigBox} />
                    <SignatureBlock
                        topLine1={`${meta.signatureCity}, ${meta.letterDateText || fmtDate(report.pe?.peDate)}`}
                        topLine2={meta.lampiranOfficerTitle}
                        name={meta.officerName}
                        nip={meta.officerNip}
                        signatureDataUrl={meta.officerSignatureDataUrl}
                    />
                </View>
            </View>

            {meta.showFooter ? (
                <View style={styles.pageFooter} fixed>
                    <Text>
                        {meta.footerText} · Lampiran 1 ({report.reportNumber})
                    </Text>
                    <Text
                        render={({ pageNumber, totalPages }) =>
                            `Halaman ${pageNumber} dari ${totalPages}`
                        }
                    />
                </View>
            ) : null}
        </Page>
    );
}

function renderBlankLampiranJentikPage(params: {
    meta: ResolvedPeDocumentMeta;
    puskesmasName?: string | null;
    kota?: string | null;
}) {
    const { meta, puskesmasName, kota } = params;
    const pageStyle = pageStyleForMeta(meta);
    const unitLabel = puskesmasName ?? meta.kopLine3;
    const vars: Record<string, string | number | null | undefined> = {
        puskesmas: unitLabel,
        kota: kota ?? meta.signatureCity,
        tanggal_pe: fmtDate(new Date()),
        petugas_pe: meta.officerName,
        kepala_puskesmas: meta.headOfPuskesmasName || '-',
    };
    const t = (tpl: string) => interpolatePeLetterTemplate(tpl, vars);

    return (
        <Page key="srikandi-lampiran-jentik-blank" size="A4" style={pageStyle}>
            <Text style={styles.lampiranTag}>{t(meta.peLampiranTag)}</Text>
            <View style={styles.docHeadingCenter}>
                <Text style={styles.docTitle}>{t(meta.peLampiranTitle)}</Text>
                <Text style={styles.docSubtitle}>
                    {t(meta.peLampiranSubtitle)}
                </Text>
            </View>

            <View style={styles.metaGrid}>
                <View style={styles.row}>
                    <Text style={styles.label}>Nama Penderita</Text>
                    <Text style={styles.colon}>:</Text>
                    <Text style={styles.valueRegular}>
                        .................................................................
                    </Text>
                </View>
                <View style={styles.row}>
                    <Text style={styles.label}>Nama KK / Responden</Text>
                    <Text style={styles.colon}>:</Text>
                    <Text style={styles.valueRegular}>
                        .................................................................
                    </Text>
                </View>
                <View style={styles.row}>
                    <Text style={styles.label}>Alamat</Text>
                    <Text style={styles.colon}>:</Text>
                    <Text style={styles.valueRegular}>
                        .................................................................
                    </Text>
                </View>
                <View style={styles.row}>
                    <Text style={styles.label}>RT / RW · Kel/Desa · Kec.</Text>
                    <Text style={styles.colon}>:</Text>
                    <Text style={styles.valueRegular}>
                        RT ...... / RW ...... · Kel. .................... · Kec.
                        ....................
                    </Text>
                </View>
                <View style={styles.row}>
                    <Text style={styles.label}>Tanggal Penyelidikan (PE)</Text>
                    <Text style={styles.colon}>:</Text>
                    <Text style={styles.valueRegular}>
                        ..... / ..... / 20....
                    </Text>
                </View>
            </View>

            <BlankHouseRows start={1} count={20} />

            <View style={[styles.table, { marginTop: 2 }]}>
                <View style={[styles.tableRowLast, { fontWeight: 'bold' }]}>
                    <Text
                        style={[
                            styles.cell,
                            { width: 22, textAlign: 'center' },
                        ]}
                    >
                        Σ
                    </Text>
                    <Text style={[styles.cell, { flex: 2.1 }]}>
                        TOTAL (20 Rumah)
                    </Text>
                    <Text style={[styles.cell, { width: 28 }]} />
                    <Text style={[styles.cell, { width: 38 }]} />
                    <Text style={[styles.cell, { width: 40 }]} />
                    <Text style={[styles.cell, { width: 36 }]} />
                    <Text style={[styles.cell, { width: 36 }]} />
                    <Text style={[styles.cell, { width: 44 }]} />
                    <Text style={[styles.cell, { width: 34 }]} />
                    <Text style={[styles.cellLast, { flex: 1 }]} />
                </View>
            </View>

            <View wrap={false}>
                <View style={[styles.row, { marginTop: 8 }]}>
                    <Text style={{ fontWeight: 'bold', fontSize: 10 }}>
                        Hasil PE : ...................... (Positif ** / Negatif)
                    </Text>
                </View>

                <View style={styles.box}>
                    <View
                        style={{
                            flexDirection: 'row',
                            borderBottomWidth: 0.5,
                            borderBottomColor: '#d1d5db',
                            paddingBottom: 4,
                            marginBottom: 5,
                        }}
                    >
                        <Text style={{ flex: 2, fontWeight: 'bold' }}>
                            Kesimpulan Tindak Lanjut:
                        </Text>
                        <Text
                            style={{
                                width: 55,
                                textAlign: 'center',
                                fontWeight: 'bold',
                            }}
                        >
                            Ya
                        </Text>
                        <Text
                            style={{
                                width: 55,
                                textAlign: 'center',
                                fontWeight: 'bold',
                            }}
                        >
                            Tidak
                        </Text>
                    </View>

                    {[
                        '- Perlu pengasapan (fogging)',
                        '- Larvasidasi (abatisasi)',
                        '- PSN 3M Plus serentak',
                        '- Penyuluhan masyarakat',
                    ].map((label) => (
                        <View
                            key={label}
                            style={{
                                flexDirection: 'row',
                                alignItems: 'center',
                                marginBottom: 3,
                            }}
                        >
                            <Text style={{ flex: 2 }}>{label}</Text>
                            <View style={{ width: 55, alignItems: 'center' }}>
                                <CheckBox checked={false} />
                            </View>
                            <View style={{ width: 55, alignItems: 'center' }}>
                                <CheckBox checked={false} />
                            </View>
                        </View>
                    ))}
                </View>

                <Text style={styles.noteText}>
                    {t(meta.peLampiranFootnote)}
                </Text>

                <View style={styles.sigContainer}>
                    <View style={styles.sigBox} />
                    <SignatureBlock
                        topLine1={`${meta.signatureCity}, ${meta.letterDateText || '....................... 20....'}`}
                        topLine2={meta.lampiranOfficerTitle}
                        name={meta.officerName}
                        nip={meta.officerNip}
                        signatureDataUrl={meta.officerSignatureDataUrl}
                    />
                </View>
            </View>

            {meta.showFooter ? (
                <View style={styles.pageFooter} fixed>
                    <Text>
                        {meta.footerText} · Lampiran 1 ({unitLabel})
                    </Text>
                    <Text
                        render={({ pageNumber, totalPages }) =>
                            `Halaman ${pageNumber} dari ${totalPages}`
                        }
                    />
                </View>
            ) : null}
        </Page>
    );
}

function renderPeFormulirPages(
    report: ReportDetail,
    households: PeHouseholdPdfRow[],
    documentDefaults?: PeDocumentDefaults | null,
) {
    const meta = getDocMeta(report, documentDefaults);
    const fd = getFormData(report);
    const abj = report.pe?.abj ?? '-';
    const hi = report.pe?.houseIndex ?? '-';
    const ci = report.pe?.containerIndex ?? '-';
    const bi = report.pe?.breteauIndex ?? '-';
    const isPositif = report.pe?.transmissionRisk === 'POSITIF_PENULARAN';
    const symptoms = Array.isArray(fd.clinicalSymptoms)
        ? fd.clinicalSymptoms
        : [];
    const baseSymptoms = [
        'Demam',
        'Mual',
        'Muntah',
        'Sakit kepala',
        'Tidak nafsu makan',
    ];
    const extraSymptoms = symptoms.filter(
        (s) => !baseSymptoms.some((b) => b.toLowerCase() === s.toLowerCase()),
    );
    const allSymptomRows = [...baseSymptoms, ...extraSymptoms];

    const ns1 = fd.labRdtNs1 ?? report.dengueBlot;
    const igm = fd.labIgm ?? report.igm;
    const igg = fd.labIgg ?? report.igg;
    const platelet = fd.labPlatelet ?? report.plateletCount;
    const hematocrit = fd.labHematocrit ?? report.hematocrit;
    const onsetDate = fd.symptomOnsetDate ?? report.symptomOnsetDate;

    const totalAbate = households.filter((h) => h.abateUsed).length;
    const totalPositiveHouses =
        report.pe?.housesPositive ??
        households.filter((h) => h.larvaCount > 0).length;
    const peDateStr = fmtDate(report.pe?.peDate);
    const vars = buildPeLetterVars(report, peDateStr, meta);
    const t = (tpl: string) => interpolatePeLetterTemplate(tpl, vars);
    const pageStyle = pageStyleForMeta(meta);

    const pages: React.ReactNode[] = [];

    // PAGE 1: Formulir Utama (Identitas Responden, Penderita, Penyakit, Lab, Ringkasan Jentik & Pengesahan)
    pages.push(
        <Page key="pe-main-1" size="A4" style={pageStyle}>
            <KopSurat meta={meta} />

            <View style={styles.docHeadingCenter}>
                <Text style={styles.docTitle}>{t(meta.peFormTitle)}</Text>
                <Text style={styles.docSubtitle}>{t(meta.peFormSubtitle)}</Text>
            </View>

            {/* A. IDENTITAS KEPALA KELUARGA (RESPONDEN) */}
            <View style={styles.section}>
                <Text style={styles.sectionHeader}>
                    I. Identitas Kepala Keluarga (Responden)
                </Text>
                <View style={styles.row}>
                    <Text style={styles.numCol}>1.</Text>
                    <Text style={styles.label}>
                        Nama Kepala Keluarga / Responden
                    </Text>
                    <Text style={styles.colon}>:</Text>
                    <Text style={styles.value}>
                        {report.pe?.respondentName ?? '-'}
                    </Text>
                </View>
                <View style={styles.row}>
                    <Text style={styles.numCol}>2.</Text>
                    <Text style={styles.label}>Umur</Text>
                    <Text style={styles.colon}>:</Text>
                    <Text style={styles.valueRegular}>
                        {fd.respondentAge ? `${fd.respondentAge} tahun` : '-'}
                    </Text>
                </View>
                <View style={styles.row}>
                    <Text style={styles.numCol}>3.</Text>
                    <Text style={styles.label}>Alamat Lengkap</Text>
                    <Text style={styles.colon}>:</Text>
                    <Text style={styles.valueRegular}>
                        {fd.respondentAddress ?? report.patient.address}
                    </Text>
                </View>
                <View style={styles.row}>
                    <Text style={styles.numCol}>4.</Text>
                    <Text style={styles.label}>Kelurahan / Kecamatan</Text>
                    <Text style={styles.colon}>:</Text>
                    <Text style={styles.valueRegular}>
                        Kel. {report.kelurahan ?? '-'} / Kec.{' '}
                        {report.kecamatan ?? '-'}
                    </Text>
                </View>
                <View style={styles.row}>
                    <Text style={styles.numCol}>5.</Text>
                    <Text style={styles.label}>Kota / Kabupaten</Text>
                    <Text style={styles.colon}>:</Text>
                    <Text style={styles.valueRegular}>
                        {report.kota ?? '-'}, {report.provinsi ?? '-'}
                    </Text>
                </View>
                <View style={styles.row}>
                    <Text style={styles.numCol}>6.</Text>
                    <Text style={styles.label}>Pekerjaan Responden</Text>
                    <Text style={styles.colon}>:</Text>
                    <Text style={styles.valueRegular}>
                        {fd.respondentJob ?? '-'}
                    </Text>
                </View>
                <View style={styles.row}>
                    <Text style={styles.numCol}>7.</Text>
                    <Text style={styles.label}>Hubungan dengan Penderita</Text>
                    <Text style={styles.colon}>:</Text>
                    <Text style={styles.valueRegular}>
                        {report.pe?.respondentRelation ?? '-'}
                    </Text>
                </View>
            </View>

            {/* B. IDENTITAS PENDERITA */}
            <View style={styles.section}>
                <Text style={styles.sectionHeader}>
                    II. Identitas Penderita (Kasus Indeks)
                </Text>
                <View style={styles.row}>
                    <Text style={styles.numCol}>1.</Text>
                    <Text style={styles.label}>Nama Penderita</Text>
                    <Text style={styles.colon}>:</Text>
                    <Text style={styles.value}>{report.patient.name}</Text>
                </View>
                <View style={styles.row}>
                    <Text style={styles.numCol}>2.</Text>
                    <Text style={styles.label}>NIK</Text>
                    <Text style={styles.colon}>:</Text>
                    <Text style={styles.valueRegular}>
                        {report.patient.nik}
                    </Text>
                </View>
                <View style={styles.row}>
                    <Text style={styles.numCol}>3.</Text>
                    <Text style={styles.label}>Umur / Jenis Kelamin</Text>
                    <Text style={styles.colon}>:</Text>
                    <Text style={styles.valueRegular}>
                        {report.patient.age} tahun /{' '}
                        {report.patient.gender === 'L'
                            ? 'Laki-laki'
                            : 'Perempuan'}
                    </Text>
                </View>
                <View style={styles.row}>
                    <Text style={styles.numCol}>4.</Text>
                    <Text style={styles.label}>Pekerjaan / Sekolah</Text>
                    <Text style={styles.colon}>:</Text>
                    <Text style={styles.valueRegular}>
                        {fd.patientJob ?? '-'}
                    </Text>
                </View>
                <View style={styles.row}>
                    <Text style={styles.numCol}>5.</Text>
                    <Text style={styles.label}>
                        Fasilitas Pelapor & Diagnosis
                    </Text>
                    <Text style={styles.colon}>:</Text>
                    <Text style={styles.valueRegular}>
                        {report.sourceFacilityName ??
                            report.institutionName ??
                            '-'}{' '}
                        ({report.caseType}
                        {report.diagnosis ? ` · ${report.diagnosis}` : ''})
                    </Text>
                </View>
            </View>

            {/* C. IDENTITAS PENYAKIT */}
            <View style={styles.section}>
                <Text style={styles.sectionHeader}>
                    III. Identitas Penyakit & Riwayat Klinis
                </Text>
                <View style={styles.row}>
                    <Text style={styles.numCol}>1.</Text>
                    <Text style={styles.label}>Keluhan / Gejala Utama</Text>
                    <Text style={styles.colon}>:</Text>
                    <Text style={styles.valueRegular}>
                        {fd.mainComplaint ?? '-'}
                    </Text>
                </View>
                <View style={styles.row}>
                    <Text style={styles.numCol}>2.</Text>
                    <Text style={styles.label}>
                        Tanggal Mulai Gejala (Onset)
                    </Text>
                    <Text style={styles.colon}>:</Text>
                    <Text style={styles.valueRegular}>
                        {fmtDate(onsetDate)}
                    </Text>
                </View>
                <View style={styles.row}>
                    <Text style={styles.numCol}>3.</Text>
                    <Text style={styles.label}>
                        Tindakan Pertama Saat Sakit
                    </Text>
                    <Text style={styles.colon}>:</Text>
                    <Text style={styles.valueRegular}>
                        {fd.firstActionTaken ?? '-'}
                    </Text>
                </View>

                <Text
                    style={{
                        fontSize: 9,
                        fontWeight: 'bold',
                        marginTop: 4,
                        marginBottom: 2,
                    }}
                >
                    4. Daftar Gejala Klinis yang Timbul:
                </Text>
                <View style={styles.table}>
                    <View style={styles.tableRowHeader}>
                        <Text
                            style={[
                                styles.cell,
                                { width: 28, textAlign: 'center' },
                            ]}
                        >
                            No.
                        </Text>
                        <Text style={[styles.cell, { flex: 2 }]}>Gejala</Text>
                        <Text
                            style={[
                                styles.cell,
                                { width: 95, textAlign: 'center' },
                            ]}
                        >
                            Status
                        </Text>
                        <Text style={[styles.cellLast, { flex: 1 }]}>
                            Keterangan
                        </Text>
                    </View>
                    {allSymptomRows.map((sym, idx) => {
                        const present = symptoms.some(
                            (s) => s.toLowerCase() === sym.toLowerCase(),
                        );
                        const isLast = idx === allSymptomRows.length - 1;
                        return (
                            <View
                                key={sym}
                                style={
                                    isLast
                                        ? styles.tableRowLast
                                        : styles.tableRow
                                }
                            >
                                <Text
                                    style={[
                                        styles.cell,
                                        { width: 28, textAlign: 'center' },
                                    ]}
                                >
                                    {idx + 1}
                                </Text>
                                <Text style={[styles.cell, { flex: 2 }]}>
                                    {sym}
                                </Text>
                                <Text
                                    style={[
                                        styles.cell,
                                        {
                                            width: 95,
                                            textAlign: 'center',
                                            fontWeight: present
                                                ? 'bold'
                                                : 'normal',
                                        },
                                    ]}
                                >
                                    {present ? 'Ada (Ya)' : 'Tidak'}
                                </Text>
                                <Text style={[styles.cellLast, { flex: 1 }]}>
                                    {present ? fmtShortDate(onsetDate) : '-'}
                                </Text>
                            </View>
                        );
                    })}
                </View>

                <View style={styles.row}>
                    <Text style={styles.numCol}>5.</Text>
                    <Text style={styles.label}>
                        Serangan DBD yang ke berapa
                    </Text>
                    <Text style={styles.colon}>:</Text>
                    <Text style={styles.valueRegular}>
                        {fd.dengueAttackOrder ?? 'Kesatu'}
                    </Text>
                </View>
                <View style={styles.row}>
                    <Text style={styles.numCol}>6.</Text>
                    <Text style={styles.label}>
                        Penyakit Penyerta (Komorbid)
                    </Text>
                    <Text style={styles.colon}>:</Text>
                    <Text style={styles.valueRegular}>
                        {fd.comorbidity
                            ? `Ya (${fd.comorbidity})`
                            : 'Tidak ada'}
                    </Text>
                </View>
                <View style={styles.row}>
                    <Text style={styles.numCol}>7.</Text>
                    <Text style={styles.label}>
                        Penderita DBD/Demam lain di sekitar
                    </Text>
                    <Text style={styles.colon}>:</Text>
                    <Text style={styles.valueRegular}>
                        {fd.hasOtherDenguePatients
                            ? `Ada (${report.pe?.otherFeverCasesCount ?? 0} kasus demam serupa)`
                            : `Tidak (${report.pe?.otherFeverCasesCount ?? 0} kasus demam lain)`}
                    </Text>
                </View>
                <View style={styles.row}>
                    <Text style={styles.numCol}>8.</Text>
                    <Text style={styles.label}>
                        Riwayat Bepergian (7–14 hari terakhir)
                    </Text>
                    <Text style={styles.colon}>:</Text>
                    <Text style={styles.valueRegular}>
                        {report.pe?.travelHistory14d
                            ? `Ya — ${report.pe.travelHistory14d}`
                            : 'Tidak bepergian'}
                    </Text>
                </View>
            </View>

            {meta.showFooter ? (
                <View style={styles.pageFooter} fixed>
                    <Text>
                        {meta.footerText} ({report.reportNumber})
                    </Text>
                    <Text
                        render={({ pageNumber, totalPages }) =>
                            `Halaman ${pageNumber} dari ${totalPages}`
                        }
                    />
                </View>
            ) : null}
        </Page>,
    );

    // PAGE 2: Spesimen Diperiksa, Ringkasan Pemeriksaan Jentik, Pengobatan & Kondisi Terakhir, Pengesahan
    pages.push(
        <Page key="pe-main-2" size="A4" style={pageStyle}>
            <KopSurat meta={meta} />

            {/* D. SPESIMEN DIPERIKSA */}
            <View style={styles.section}>
                <Text style={styles.sectionHeader}>
                    IV. Spesimen Diperiksa & Hasil Laboratorium
                </Text>
                <View style={styles.table}>
                    <View style={styles.tableRowHeader}>
                        <Text
                            style={[
                                styles.cell,
                                { width: 28, textAlign: 'center' },
                            ]}
                        >
                            No.
                        </Text>
                        <Text style={[styles.cell, { flex: 1.5 }]}>
                            Jenis Sampel Diperiksa
                        </Text>
                        <Text style={[styles.cell, { flex: 1.2 }]}>
                            Hasil Laboratorium
                        </Text>
                        <Text style={[styles.cellLast, { flex: 1.3 }]}>
                            Keterangan
                        </Text>
                    </View>
                    <View style={styles.tableRow}>
                        <Text
                            style={[
                                styles.cell,
                                { width: 28, textAlign: 'center' },
                            ]}
                        >
                            1
                        </Text>
                        <Text style={[styles.cell, { flex: 1.5 }]}>
                            Dengue IgG
                        </Text>
                        <Text
                            style={[
                                styles.cell,
                                { flex: 1.2, fontWeight: 'bold' },
                            ]}
                        >
                            {fmtLabResult(igg)}
                        </Text>
                        <Text style={[styles.cellLast, { flex: 1.3 }]}>
                            RDT / Serologi RS/PKM
                        </Text>
                    </View>
                    <View style={styles.tableRow}>
                        <Text
                            style={[
                                styles.cell,
                                { width: 28, textAlign: 'center' },
                            ]}
                        >
                            2
                        </Text>
                        <Text style={[styles.cell, { flex: 1.5 }]}>
                            Dengue IgM
                        </Text>
                        <Text
                            style={[
                                styles.cell,
                                { flex: 1.2, fontWeight: 'bold' },
                            ]}
                        >
                            {fmtLabResult(igm)}
                        </Text>
                        <Text style={[styles.cellLast, { flex: 1.3 }]}>
                            RDT / Serologi RS/PKM
                        </Text>
                    </View>
                    <View style={styles.tableRow}>
                        <Text
                            style={[
                                styles.cell,
                                { width: 28, textAlign: 'center' },
                            ]}
                        >
                            3
                        </Text>
                        <Text style={[styles.cell, { flex: 1.5 }]}>
                            NS1 (Antigen Dengue)
                        </Text>
                        <Text
                            style={[
                                styles.cell,
                                { flex: 1.2, fontWeight: 'bold' },
                            ]}
                        >
                            {fmtLabResult(ns1)}
                        </Text>
                        <Text style={[styles.cellLast, { flex: 1.3 }]}>
                            Pemeriksaan Antigen Awal
                        </Text>
                    </View>
                    <View style={styles.tableRowLast}>
                        <Text
                            style={[
                                styles.cell,
                                { width: 28, textAlign: 'center' },
                            ]}
                        >
                            4
                        </Text>
                        <Text style={[styles.cell, { flex: 1.5 }]}>
                            Trombosit / Hematokrit
                        </Text>
                        <Text
                            style={[
                                styles.cell,
                                { flex: 1.2, fontWeight: 'bold' },
                            ]}
                        >
                            {platelet
                                ? `${platelet.toLocaleString('id-ID')} /uL`
                                : '-'}{' '}
                            | {hematocrit ? `${hematocrit}%` : '-'}
                        </Text>
                        <Text style={[styles.cellLast, { flex: 1.3 }]}>
                            Parameter Hematologi
                        </Text>
                    </View>
                </View>
                <Text style={styles.noteText}>
                    * Ambil darah dari ujung jari teteskan ke &quot;popper
                    disc&quot; hingga penuh apabila dilakukan pemeriksaan RDT
                    ulang di lapangan.
                </Text>
            </View>

            {/* E. RINGKASAN PEMERIKSAAN JENTIK */}
            <View style={styles.section}>
                <Text style={styles.sectionHeader}>
                    V. Rekapitulasi Pemeriksaan Jentik (Radius 100 Meter)
                </Text>
                <View style={styles.table}>
                    <View style={styles.tableRowHeader}>
                        <Text style={[styles.cell, { flex: 1.4 }]}>
                            Parameter Survei
                        </Text>
                        <Text
                            style={[
                                styles.cell,
                                { width: 85, textAlign: 'right' },
                            ]}
                        >
                            Hasil
                        </Text>
                        <Text style={[styles.cellLast, { flex: 1.6 }]}>
                            Standar / Keterangan
                        </Text>
                    </View>
                    <View style={styles.tableRow}>
                        <Text style={[styles.cell, { flex: 1.4 }]}>
                            Jumlah Rumah Diperiksa / Positif Jentik
                        </Text>
                        <Text
                            style={[
                                styles.cell,
                                {
                                    width: 85,
                                    textAlign: 'right',
                                    fontWeight: 'bold',
                                },
                            ]}
                        >
                            {report.pe?.housesInspected ?? households.length} /{' '}
                            {totalPositiveHouses}
                        </Text>
                        <Text style={[styles.cellLast, { flex: 1.6 }]}>
                            Rincian per rumah pada Lampiran 1
                        </Text>
                    </View>
                    <View style={styles.tableRow}>
                        <Text style={[styles.cell, { flex: 1.4 }]}>
                            Kontainer (TPA) Diperiksa / Positif
                        </Text>
                        <Text
                            style={[
                                styles.cell,
                                {
                                    width: 85,
                                    textAlign: 'right',
                                    fontWeight: 'bold',
                                },
                            ]}
                        >
                            {report.pe?.containersInspected ?? '-'} /{' '}
                            {report.pe?.containersPositive ?? '-'}
                        </Text>
                        <Text style={[styles.cellLast, { flex: 1.6 }]}>
                            TPA dalam &amp; luar rumah
                        </Text>
                    </View>
                    <View style={styles.tableRow}>
                        <Text style={[styles.cell, { flex: 1.4 }]}>
                            Angka Bebas Jentik (ABJ)
                        </Text>
                        <Text
                            style={[
                                styles.cell,
                                {
                                    width: 85,
                                    textAlign: 'right',
                                    fontWeight: 'bold',
                                },
                            ]}
                        >
                            {abj}%
                        </Text>
                        <Text style={[styles.cellLast, { flex: 1.6 }]}>
                            Target Nasional Kemenkes &gt;= 95%
                        </Text>
                    </View>
                    <View style={styles.tableRow}>
                        <Text style={[styles.cell, { flex: 1.4 }]}>
                            House Index (HI) / Container Index (CI)
                        </Text>
                        <Text
                            style={[
                                styles.cell,
                                {
                                    width: 85,
                                    textAlign: 'right',
                                    fontWeight: 'bold',
                                },
                            ]}
                        >
                            {hi}% / {ci}%
                        </Text>
                        <Text style={[styles.cellLast, { flex: 1.6 }]}>
                            Ambang batas penularan HI &gt;= 5%
                        </Text>
                    </View>
                    <View style={styles.tableRowLast}>
                        <Text style={[styles.cell, { flex: 1.4 }]}>
                            Breteau Index (BI) / Abatisasi
                        </Text>
                        <Text
                            style={[
                                styles.cell,
                                {
                                    width: 85,
                                    textAlign: 'right',
                                    fontWeight: 'bold',
                                },
                            ]}
                        >
                            {bi}% / {totalAbate} rmn
                        </Text>
                        <Text style={[styles.cellLast, { flex: 1.6 }]}>
                            Sumber jentik:{' '}
                            {(fd.sourceLocation as string | undefined) ?? '-'}
                        </Text>
                    </View>
                </View>
            </View>

            {/* F. PENGOBATAN DAN KONDISI TERAKHIR */}
            <View style={styles.section}>
                <Text style={styles.sectionHeader}>
                    VI. Pengobatan dan Kondisi Terakhir Penderita
                </Text>
                <View style={styles.row}>
                    <Text style={styles.numCol}>1.</Text>
                    <Text style={styles.label}>Perawatan yang diberikan</Text>
                    <Text style={styles.colon}>:</Text>
                    <Text style={styles.valueRegular}>
                        {fd.treatmentGiven ?? '-'}
                    </Text>
                </View>
                <View style={styles.row}>
                    <Text style={styles.numCol}>2.</Text>
                    <Text style={styles.label}>Keadaan penderita saat ini</Text>
                    <Text style={styles.colon}>:</Text>
                    <Text style={styles.value}>
                        {fd.currentPatientCondition ?? 'Dalam perawatan'}
                    </Text>
                </View>
                <View style={styles.row}>
                    <Text style={styles.numCol}>3.</Text>
                    <Text style={styles.label}>
                        Kesimpulan & Rekomendasi PE
                    </Text>
                    <Text style={styles.colon}>:</Text>
                    <Text style={styles.value}>
                        {isPositif ? 'POSITIF PENULARAN' : 'NEGATIF PENULARAN'}{' '}
                        — {report.pe?.recommendation ?? '-'}
                    </Text>
                </View>
            </View>

            {meta.peCustomNotes.trim() ? (
                <View style={styles.box}>
                    <Text style={{ fontWeight: 'bold', marginBottom: 3 }}>
                        Catatan Khusus / Tambahan:
                    </Text>
                    {renderMultilineParagraphs(t(meta.peCustomNotes), {
                        marginBottom: 2,
                    })}
                </View>
            ) : null}

            {/* PENGESAHAN 2 KOLOM */}
            <View style={styles.sigContainer}>
                <SignatureBlock
                    topLine1={meta.headPrefix}
                    topLine2={meta.headTitle}
                    name={meta.headOfPuskesmasName}
                    nip={meta.headOfPuskesmasNip}
                    signatureDataUrl={meta.headSignatureDataUrl}
                />
                <SignatureBlock
                    topLine1={`${meta.signatureCity}, ${meta.letterDateText || fmtDate(report.pe?.peDate)}`}
                    topLine2={meta.officerTitle}
                    name={meta.officerName}
                    nip={meta.officerNip}
                    signatureDataUrl={meta.officerSignatureDataUrl}
                />
            </View>

            {meta.showFooter ? (
                <View style={styles.pageFooter} fixed>
                    <Text>
                        {meta.footerText} ({report.reportNumber})
                    </Text>
                    <Text
                        render={({ pageNumber, totalPages }) =>
                            `Halaman ${pageNumber} dari ${totalPages}`
                        }
                    />
                </View>
            ) : null}
        </Page>,
    );

    // PAGE 3+: LAMPIRAN 1 - FORMULIR PENYELIDIKAN EPIDEMIOLOGIS (PE) TABEL 40+ RUMAH
    pages.push(renderPeLampiran1Page(report, households, meta));

    return pages;
}

function renderSuratKadinkesPage(
    report: ReportDetail,
    documentDefaults?: PeDocumentDefaults | null,
) {
    const meta = getDocMeta(report, documentDefaults);
    const isPositif = report.pe?.transmissionRisk === 'POSITIF_PENULARAN';
    const peDateStr = fmtDate(report.pe?.peDate ?? new Date());
    const letterDate = meta.letterDateText || peDateStr;
    const vars = buildPeLetterVars(report, peDateStr, meta);
    const t = (tpl: string) => interpolatePeLetterTemplate(tpl, vars);
    const pageStyle = pageStyleForMeta(meta);

    const nomor = t(meta.kadinkesNomor);
    const sifat = t(meta.kadinkesSifat);
    const lampiran = t(meta.kadinkesLampiran);
    const perihal = t(meta.kadinkesPerihal);
    const kepadaPrefix = t(meta.kadinkesKepadaPrefix);
    const kepada = t(meta.kadinkesKepada);
    const salam = t(meta.kadinkesSalam);
    const pembuka = t(meta.kadinkesPembuka);
    const tlTitle = t(meta.kadinkesTindakLanjutTitle);
    const tlBody = meta.kadinkesTindakLanjutBody.trim()
        ? t(meta.kadinkesTindakLanjutBody)
        : (report.pe?.recommendation ??
          (isPositif
              ? 'Direkomendasikan pelaksanaan Fogging Fokus 2 Siklus (H+0 dan H+7), Larvasidasi (Abatisasi), serta gerakan PSN 3M Plus serentak di lokasi fokus.'
              : 'Tidak diperlukan fogging fokus. Dilaksanakan PSN 3M Plus, abatisasi selektif, serta penyuluhan Jumantik mandiri di tingkat RT/RW.'));
    const isiTambahan = meta.kadinkesIsiTambahan.trim()
        ? t(meta.kadinkesIsiTambahan)
        : '';
    const penutup = t(meta.kadinkesPenutup);
    const tembusanTitle = t(meta.kadinkesTembusanTitle);
    const tembusanLines = meta.kadinkesTembusan
        ? t(meta.kadinkesTembusan)
              .split('\n')
              .map((line) => line.trim())
              .filter(Boolean)
        : [];

    return (
        <Page key="surat-kadinkes" size="A4" style={pageStyle}>
            <KopSurat meta={meta} />

            <View style={styles.letterHeaderTable}>
                <View style={styles.row}>
                    <Text style={{ width: 70 }}>Nomor</Text>
                    <Text style={{ width: 10 }}>:</Text>
                    <Text style={{ flex: 1 }}>{nomor}</Text>
                    <Text style={{ width: 170, textAlign: 'right' }}>
                        {meta.signatureCity}, {letterDate}
                    </Text>
                </View>
                {sifat ? (
                    <View style={styles.row}>
                        <Text style={{ width: 70 }}>Sifat</Text>
                        <Text style={{ width: 10 }}>:</Text>
                        <Text style={{ flex: 1, fontWeight: 'bold' }}>
                            {sifat}
                        </Text>
                    </View>
                ) : null}
                {lampiran ? (
                    <View style={styles.row}>
                        <Text style={{ width: 70 }}>Lampiran</Text>
                        <Text style={{ width: 10 }}>:</Text>
                        <Text style={{ flex: 1 }}>{lampiran}</Text>
                    </View>
                ) : null}
                <View style={styles.row}>
                    <Text style={{ width: 70 }}>Perihal</Text>
                    <Text style={{ width: 10 }}>:</Text>
                    <Text style={{ flex: 1, fontWeight: 'bold' }}>
                        {perihal}
                    </Text>
                </View>
            </View>

            <View style={{ marginBottom: 10 }}>
                {kepadaPrefix ? <Text>{kepadaPrefix}</Text> : null}
                {renderRecipientLines(kepada)}
            </View>

            {salam ? <Text style={styles.letterBody}>{salam}</Text> : null}
            {renderMultilineParagraphs(pembuka, styles.letterBody)}

            {meta.kadinkesShowTable ? (
                <View style={styles.table}>
                    <View style={styles.tableRowHeader}>
                        <Text style={[styles.cell, { flex: 1.5 }]}>
                            Indikator Entomologi &amp; Kasus
                        </Text>
                        <Text
                            style={[
                                styles.cell,
                                { width: 110, textAlign: 'right' },
                            ]}
                        >
                            Hasil Survei
                        </Text>
                        <Text style={[styles.cellLast, { flex: 1.4 }]}>
                            Keterangan
                        </Text>
                    </View>
                    <View style={styles.tableRow}>
                        <Text style={[styles.cell, { flex: 1.5 }]}>
                            Angka Bebas Jentik (ABJ)
                        </Text>
                        <Text
                            style={[
                                styles.cell,
                                {
                                    width: 110,
                                    textAlign: 'right',
                                    fontWeight: 'bold',
                                },
                            ]}
                        >
                            {report.pe?.abj ?? '-'}%
                        </Text>
                        <Text style={[styles.cellLast, { flex: 1.4 }]}>
                            Target Kemenkes &gt;= 95%
                        </Text>
                    </View>
                    <View style={styles.tableRow}>
                        <Text style={[styles.cell, { flex: 1.5 }]}>
                            House Index (HI)
                        </Text>
                        <Text
                            style={[
                                styles.cell,
                                {
                                    width: 110,
                                    textAlign: 'right',
                                    fontWeight: 'bold',
                                },
                            ]}
                        >
                            {report.pe?.houseIndex ?? '-'}%
                        </Text>
                        <Text style={[styles.cellLast, { flex: 1.4 }]}>
                            {report.pe?.housesPositive ?? 0} dari{' '}
                            {report.pe?.housesInspected ?? 0} rumah positif
                        </Text>
                    </View>
                    <View style={styles.tableRow}>
                        <Text style={[styles.cell, { flex: 1.5 }]}>
                            Container Index (CI) / BI
                        </Text>
                        <Text
                            style={[
                                styles.cell,
                                {
                                    width: 110,
                                    textAlign: 'right',
                                    fontWeight: 'bold',
                                },
                            ]}
                        >
                            {report.pe?.containerIndex ?? '-'}% /{' '}
                            {report.pe?.breteauIndex ?? '-'}%
                        </Text>
                        <Text style={[styles.cellLast, { flex: 1.4 }]}>
                            {report.pe?.containersPositive ?? 0} dari{' '}
                            {report.pe?.containersInspected ?? 0} TPA positif
                        </Text>
                    </View>
                    <View style={styles.tableRowLast}>
                        <Text style={[styles.cell, { flex: 1.5 }]}>
                            Status Risiko Penularan
                        </Text>
                        <Text
                            style={[
                                styles.cell,
                                {
                                    width: 110,
                                    textAlign: 'right',
                                    fontWeight: 'bold',
                                },
                            ]}
                        >
                            {isPositif
                                ? 'POSITIF PENULARAN'
                                : 'NEGATIF PENULARAN'}
                        </Text>
                        <Text style={[styles.cellLast, { flex: 1.4 }]}>
                            {report.pe?.foggingRecommended
                                ? 'Direkomendasikan Fogging'
                                : 'PSN 3M Plus'}
                        </Text>
                    </View>
                </View>
            ) : null}

            {meta.kadinkesShowTindakLanjutBox ? (
                <View style={styles.box}>
                    <Text style={{ fontWeight: 'bold', marginBottom: 3 }}>
                        {tlTitle}
                    </Text>
                    {renderMultilineParagraphs(tlBody, { marginBottom: 2 })}
                </View>
            ) : null}

            {isiTambahan
                ? renderMultilineParagraphs(isiTambahan, styles.letterBody)
                : null}

            {renderMultilineParagraphs(penutup, styles.letterBody)}

            {meta.kadinkesSignerMode === 'both' ? (
                <View style={styles.sigContainer}>
                    <SignatureBlock
                        topLine1={meta.headPrefix}
                        topLine2={meta.headTitle}
                        name={meta.headOfPuskesmasName}
                        nip={meta.headOfPuskesmasNip}
                        signatureDataUrl={meta.headSignatureDataUrl}
                    />
                    <SignatureBlock
                        topLine1={`${meta.signatureCity}, ${letterDate}`}
                        topLine2={meta.officerTitle}
                        name={meta.officerName}
                        nip={meta.officerNip}
                        signatureDataUrl={meta.officerSignatureDataUrl}
                    />
                </View>
            ) : (
                <View style={styles.sigContainer}>
                    <View style={styles.sigBox} />
                    <SignatureBlock
                        topLine1={meta.headPrefix}
                        topLine2={meta.headTitle}
                        name={meta.headOfPuskesmasName}
                        nip={meta.headOfPuskesmasNip}
                        signatureDataUrl={meta.headSignatureDataUrl}
                    />
                </View>
            )}

            {tembusanLines.length > 0 ? (
                <View style={{ marginTop: 12 }}>
                    <Text
                        style={{
                            fontWeight: 'bold',
                            fontSize: 8.5,
                            marginBottom: 2,
                        }}
                    >
                        {tembusanTitle}
                    </Text>
                    {tembusanLines.map((line, idx) => (
                        <Text
                            key={`${idx}-${line.slice(0, 16)}`}
                            style={{ fontSize: 8.5 }}
                        >
                            {line}
                        </Text>
                    ))}
                </View>
            ) : null}

            {meta.showFooter ? (
                <View style={styles.pageFooter} fixed>
                    <Text>
                        {meta.footerText} · Surat Kadinkes ·{' '}
                        {report.reportNumber}
                    </Text>
                    <Text
                        render={({ pageNumber, totalPages }) =>
                            `Halaman ${pageNumber} dari ${totalPages}`
                        }
                    />
                </View>
            ) : null}
        </Page>
    );
}

function renderSuratCamatLurahPage(
    report: ReportDetail,
    documentDefaults?: PeDocumentDefaults | null,
) {
    const meta = getDocMeta(report, documentDefaults);
    const isPositif = report.pe?.transmissionRisk === 'POSITIF_PENULARAN';
    const peDateStr = fmtDate(report.pe?.peDate ?? new Date());
    const letterDate = meta.letterDateText || peDateStr;
    const vars = buildPeLetterVars(report, peDateStr, meta);
    const t = (tpl: string) => interpolatePeLetterTemplate(tpl, vars);
    const pageStyle = pageStyleForMeta(meta);

    const nomor = t(meta.camatNomor);
    const sifat = t(meta.camatSifat);
    const lampiran = t(meta.camatLampiran);
    const perihal = t(meta.camatPerihal);
    const kepadaPrefix = t(meta.camatKepadaPrefix);
    const kepada = t(meta.camatKepada);
    const salam = t(meta.camatSalam);
    const pembuka = t(meta.camatPembuka);
    const dukunganTitle = t(meta.camatDukunganTitle);
    const dukunganBody = t(meta.camatDukunganBody);
    const isiTambahan = meta.camatIsiTambahan.trim()
        ? t(meta.camatIsiTambahan)
        : '';
    const penutup = t(meta.camatPenutup);
    const tembusanTitle = t(meta.camatTembusanTitle);
    const tembusanLines = meta.camatTembusan
        ? t(meta.camatTembusan)
              .split('\n')
              .map((line) => line.trim())
              .filter(Boolean)
        : [];

    return (
        <Page key="surat-camat-lurah" size="A4" style={pageStyle}>
            <KopSurat meta={meta} />

            <View style={styles.letterHeaderTable}>
                <View style={styles.row}>
                    <Text style={{ width: 70 }}>Nomor</Text>
                    <Text style={{ width: 10 }}>:</Text>
                    <Text style={{ flex: 1 }}>{nomor}</Text>
                    <Text style={{ width: 170, textAlign: 'right' }}>
                        {meta.signatureCity}, {letterDate}
                    </Text>
                </View>
                {sifat ? (
                    <View style={styles.row}>
                        <Text style={{ width: 70 }}>Sifat</Text>
                        <Text style={{ width: 10 }}>:</Text>
                        <Text style={{ flex: 1, fontWeight: 'bold' }}>
                            {sifat}
                        </Text>
                    </View>
                ) : null}
                {lampiran ? (
                    <View style={styles.row}>
                        <Text style={{ width: 70 }}>Lampiran</Text>
                        <Text style={{ width: 10 }}>:</Text>
                        <Text style={{ flex: 1 }}>{lampiran}</Text>
                    </View>
                ) : null}
                <View style={styles.row}>
                    <Text style={{ width: 70 }}>Perihal</Text>
                    <Text style={{ width: 10 }}>:</Text>
                    <Text style={{ flex: 1, fontWeight: 'bold' }}>
                        {perihal}
                    </Text>
                </View>
            </View>

            <View style={{ marginBottom: 10 }}>
                {kepadaPrefix ? <Text>{kepadaPrefix}</Text> : null}
                {renderRecipientLines(kepada)}
            </View>

            {salam ? <Text style={styles.letterBody}>{salam}</Text> : null}
            {renderMultilineParagraphs(pembuka, styles.letterBody)}

            {meta.camatShowTable ? (
                <View style={styles.table}>
                    <View style={styles.tableRowHeader}>
                        <Text style={[styles.cell, { width: 170 }]}>
                            Parameter Lapangan
                        </Text>
                        <Text style={[styles.cellLast, { flex: 1 }]}>
                            Keterangan
                        </Text>
                    </View>
                    <View style={styles.tableRow}>
                        <Text style={[styles.cell, { width: 170 }]}>
                            Status Risiko Penularan
                        </Text>
                        <Text
                            style={[
                                styles.cellLast,
                                { flex: 1, fontWeight: 'bold' },
                            ]}
                        >
                            {isPositif
                                ? 'POSITIF PENULARAN (Wajib Penanggulangan Fokus)'
                                : 'NEGATIF PENULARAN (Pemantauan & PSN 3M Plus)'}
                        </Text>
                    </View>
                    <View style={styles.tableRow}>
                        <Text style={[styles.cell, { width: 170 }]}>
                            ABJ / House Index (HI)
                        </Text>
                        <Text style={[styles.cellLast, { flex: 1 }]}>
                            ABJ {report.pe?.abj ?? '-'}% | HI{' '}
                            {report.pe?.houseIndex ?? '-'}% (
                            {report.pe?.housesPositive ?? 0} dari{' '}
                            {report.pe?.housesInspected ?? 0} rumah positif
                            jentik)
                        </Text>
                    </View>
                    <View style={styles.tableRowLast}>
                        <Text style={[styles.cell, { width: 170 }]}>
                            Jadwal Pengasapan (Fogging)
                        </Text>
                        <Text style={[styles.cellLast, { flex: 1 }]}>
                            {report.foggingCycles.length > 0
                                ? report.foggingCycles
                                      .map(
                                          (c) =>
                                              `Siklus ${c.cycleNumber}: ${fmtShortDate(c.scheduledDate)} (${c.status})`,
                                      )
                                      .join(' | ')
                                : isPositif
                                  ? 'Menunggu penjadwalan Siklus 1 (H+0) dan Siklus 2 (H+7)'
                                  : 'Tidak dilakukan fogging; fokus pada PSN 3M Plus & abatisasi'}
                        </Text>
                    </View>
                </View>
            ) : null}

            {meta.camatShowDukunganBox ? (
                <View style={styles.box}>
                    <Text style={{ fontWeight: 'bold', marginBottom: 4 }}>
                        {dukunganTitle}
                    </Text>
                    {renderMultilineParagraphs(dukunganBody, {
                        marginBottom: 2,
                    })}
                </View>
            ) : null}

            {isiTambahan
                ? renderMultilineParagraphs(isiTambahan, styles.letterBody)
                : null}

            {renderMultilineParagraphs(penutup, styles.letterBody)}

            {meta.camatSignerMode === 'head_only' ? (
                <View style={styles.sigContainer}>
                    <View style={styles.sigBox} />
                    <SignatureBlock
                        topLine1={meta.headPrefix}
                        topLine2={meta.headTitle}
                        name={meta.headOfPuskesmasName}
                        nip={meta.headOfPuskesmasNip}
                        signatureDataUrl={meta.headSignatureDataUrl}
                    />
                </View>
            ) : (
                <View style={styles.sigContainer}>
                    <SignatureBlock
                        topLine1={meta.headPrefix}
                        topLine2={meta.headTitle}
                        name={meta.headOfPuskesmasName}
                        nip={meta.headOfPuskesmasNip}
                        signatureDataUrl={meta.headSignatureDataUrl}
                    />
                    <SignatureBlock
                        topLine1={`${meta.signatureCity}, ${letterDate}`}
                        topLine2={meta.officerTitle}
                        name={meta.officerName}
                        nip={meta.officerNip}
                        signatureDataUrl={meta.officerSignatureDataUrl}
                    />
                </View>
            )}

            {tembusanLines.length > 0 ? (
                <View style={{ marginTop: 12 }}>
                    <Text
                        style={{
                            fontWeight: 'bold',
                            fontSize: 8.5,
                            marginBottom: 2,
                        }}
                    >
                        {tembusanTitle}
                    </Text>
                    {tembusanLines.map((line, idx) => (
                        <Text
                            key={`${idx}-${line.slice(0, 16)}`}
                            style={{ fontSize: 8.5 }}
                        >
                            {line}
                        </Text>
                    ))}
                </View>
            ) : null}

            {meta.showFooter ? (
                <View style={styles.pageFooter} fixed>
                    <Text>
                        {meta.footerText} · Camat &amp; Lurah ·{' '}
                        {report.reportNumber}
                    </Text>
                    <Text
                        render={({ pageNumber, totalPages }) =>
                            `Halaman ${pageNumber} dari ${totalPages}`
                        }
                    />
                </View>
            ) : null}
        </Page>
    );
}

function renderSuratSrikandiPageContent(params: {
    report?: ReportDetail | null;
    meta: ResolvedPeDocumentMeta;
    puskesmasName?: string | null;
    kota?: string | null;
}) {
    const { report, meta, puskesmasName, kota } = params;
    const isPositif = report?.pe?.transmissionRisk === 'POSITIF_PENULARAN';
    const peDateStr = report
        ? fmtDate(report.pe?.peDate ?? new Date())
        : fmtDate(new Date());
    const vars: Record<string, string | number | null | undefined> = report
        ? buildPeLetterVars(report, peDateStr, meta)
        : {
              puskesmas: puskesmasName ?? meta.kopLine3,
              kota: kota ?? meta.signatureCity,
              tanggal_pe: peDateStr,
              nama_kk: '-',
              rt: '-',
              rw: '-',
              tanggal_fogging:
                  meta.srikandiFoggingDateText.trim() ||
                  '........................................',
              petugas_pe: meta.officerName,
              kepala_puskesmas: meta.headOfPuskesmasName || '-',
          };
    const t = (tpl: string) => interpolatePeLetterTemplate(tpl, vars);
    const pageStyle = pageStyleForMeta(meta);

    const fd = report ? getFormData(report) : {};
    const fdRt = typeof fd.rt === 'string' ? fd.rt : null;
    const fdRw = typeof fd.rw === 'string' ? fd.rw : null;
    const rtVal = fdRt ?? report?.rt ?? null;
    const rwVal = fdRw ?? report?.rw ?? null;
    const foggingDateDisplay =
        meta.srikandiFoggingDateText.trim() ||
        (report?.foggingCycles[0]?.scheduledDate
            ? fmtDate(report.foggingCycles[0].scheduledDate)
            : '........................................');
    const hasPosLarva =
        Boolean(report) &&
        ((report?.pe?.housesPositive ?? 0) > 0 ||
            isPositif ||
            Boolean(report?.pe?.foggingRecommended));
    const hasFoggingPlan =
        Boolean(report) &&
        (Boolean(report?.pe?.foggingRecommended) ||
            isPositif ||
            (report?.foggingCycles.length ?? 0) > 0);

    const tanggalText = t(meta.srikandiTanggalText);
    const nomor = t(meta.srikandiNomor);
    const sifat = t(meta.srikandiSifat);
    const lampiran = t(meta.srikandiLampiran);
    const hal = t(meta.srikandiHal);
    const kepadaPrefix = t(meta.srikandiKepadaPrefix).trim();
    const tujuanLines = t(meta.srikandiTujuan)
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean);
    if (tujuanLines.length === 0) {
        // biome-ignore lint/suspicious/noTemplateCurlyInString: SRIKANDI TTE placeholder: the literal ${...} token must reach the exported PDF/DOCX unchanged so SRIKANDI can fill it with the signed value
        tujuanLines.push('${jabatan_tujuan}');
    }
    const tujuanKota = t(meta.srikandiTujuanKota).trim() || meta.signatureCity;
    const salam = t(meta.srikandiSalam);
    const pembuka = t(meta.srikandiPembuka);
    const tlTitle = t(meta.srikandiTindakLanjutTitle);
    const tlBody = meta.srikandiTindakLanjutBody.trim()
        ? t(meta.srikandiTindakLanjutBody)
        : report
          ? (report.pe?.recommendation ??
            (isPositif
                ? 'Direkomendasikan pelaksanaan Fogging Fokus 2 Siklus (H+0 dan H+7), Larvasidasi (Abatisasi), serta gerakan PSN 3M Plus serentak di lokasi fokus.'
                : 'Tidak diperlukan fogging fokus. Dilaksanakan PSN 3M Plus, abatisasi selektif, serta penyuluhan Jumantik mandiri di tingkat RT/RW.'))
          : '';
    const isiTambahan = meta.srikandiIsiTambahan.trim()
        ? t(meta.srikandiIsiTambahan)
        : '';
    const penutup = t(meta.srikandiPenutup);
    const tembusanTitle = t(meta.srikandiTembusanTitle);
    const tembusanLines = meta.srikandiTembusan.trim()
        ? t(meta.srikandiTembusan)
              .split('\n')
              .map((l) => l.trim())
              .filter(Boolean)
        : [];

    const unitLabel = puskesmasName ?? meta.kopLine3;

    return (
        <Page key="surat-srikandi" size="A4" style={pageStyle}>
            <KopSurat meta={meta} />

            {/* Tanggal kanan atas langsung di bawah kop */}
            <View style={{ alignItems: 'flex-end', marginBottom: 6 }}>
                <Text>
                    {meta.signatureCity}, {tanggalText}
                </Text>
            </View>

            {/* Blok header kiri: Nomor, Sifat, Lampiran, Hal */}
            <View style={styles.letterHeaderTable}>
                <View style={styles.row}>
                    <Text style={{ width: 66 }}>Nomor</Text>
                    <Text style={{ width: 10 }}>:</Text>
                    <Text style={{ flex: 1 }}>{nomor}</Text>
                </View>
                {sifat ? (
                    <View style={styles.row}>
                        <Text style={{ width: 66 }}>Sifat</Text>
                        <Text style={{ width: 10 }}>:</Text>
                        <Text style={{ flex: 1 }}>{sifat}</Text>
                    </View>
                ) : null}
                {lampiran ? (
                    <View style={styles.row}>
                        <Text style={{ width: 66 }}>Lampiran</Text>
                        <Text style={{ width: 10 }}>:</Text>
                        <Text style={{ flex: 1 }}>{lampiran}</Text>
                    </View>
                ) : null}
                <View style={styles.row}>
                    <Text style={{ width: 66 }}>Hal</Text>
                    <Text style={{ width: 10 }}>:</Text>
                    <Text style={{ flex: 1 }}>{hal}</Text>
                </View>
            </View>

            {/* Tujuan Surat */}
            <View style={{ marginTop: 4, marginBottom: 12 }}>
                {tujuanLines.map((line, idx) => (
                    <Text key={`${idx}-${line.slice(0, 16)}`}>
                        {idx === 0 && kepadaPrefix
                            ? `${kepadaPrefix} ${line}`
                            : line}
                    </Text>
                ))}
                <Text style={{ paddingLeft: 24 }}>di</Text>
                <Text style={{ paddingLeft: 24 }}>{tujuanKota}</Text>
            </View>

            {salam ? <Text style={styles.letterBody}>{salam}</Text> : null}
            {renderMultilineParagraphs(pembuka, [
                styles.letterBody,
                { textIndent: 28, marginBottom: 4 },
            ])}

            {meta.srikandiShowCaseDetails ? (
                <View style={{ marginBottom: 8 }}>
                    <View style={{ paddingLeft: 28, marginBottom: 6 }}>
                        <View style={styles.row}>
                            <Text style={{ width: 92 }}>Nama Penderita</Text>
                            <Text style={{ width: 10 }}>:</Text>
                            <Text
                                style={{
                                    flex: 1,
                                    fontWeight: report ? 'bold' : 'normal',
                                }}
                            >
                                {report
                                    ? report.patient.name
                                    : '.................................................................'}
                            </Text>
                        </View>
                        <View style={styles.row}>
                            <Text style={{ width: 92 }}>Umur</Text>
                            <Text style={{ width: 10 }}>:</Text>
                            <Text style={{ flex: 1 }}>
                                {report
                                    ? report.patient.age != null
                                        ? `${report.patient.age} tahun`
                                        : '-'
                                    : '.................................................................'}
                            </Text>
                        </View>
                        <View style={styles.row}>
                            <Text style={{ width: 92 }}>Nama KK</Text>
                            <Text style={{ width: 10 }}>:</Text>
                            <Text style={{ flex: 1 }}>
                                {report
                                    ? report.pe?.respondentName?.trim() || '-'
                                    : '.................................................................'}
                            </Text>
                        </View>
                        <View style={styles.row}>
                            <Text style={{ width: 92 }}>Alamat</Text>
                            <Text style={{ width: 10 }}>:</Text>
                            <Text style={{ flex: 1 }}>
                                {report
                                    ? report.patient.address || '-'
                                    : '.................................................................'}
                            </Text>
                        </View>
                        <View style={styles.row}>
                            <Text style={{ width: 102 }} />
                            <Text style={{ flex: 1 }}>
                                {report
                                    ? `RT : ${rtVal || '.......'}   RW : ${rwVal || '.......'}   Kel/Desa : ${report.kelurahan || '..................'}`
                                    : 'RT : ..........   RW : ..........   Kel/Desa : .............................'}
                            </Text>
                        </View>
                    </View>

                    <Text style={[styles.letterBody, { marginBottom: 3 }]}>
                        dapat disimpulkan bahwa{' '}
                        {report ? (
                            isPositif ? (
                                <>
                                    <Text style={{ fontWeight: 'bold' }}>
                                        terdapat
                                    </Text>
                                    <Text> / </Text>
                                    <Text
                                        style={{
                                            textDecoration: 'line-through',
                                        }}
                                    >
                                        tidak terdapat
                                    </Text>
                                </>
                            ) : (
                                <>
                                    <Text
                                        style={{
                                            textDecoration: 'line-through',
                                        }}
                                    >
                                        terdapat
                                    </Text>
                                    <Text> / </Text>
                                    <Text style={{ fontWeight: 'bold' }}>
                                        tidak terdapat
                                    </Text>
                                </>
                            )
                        ) : (
                            <Text style={{ fontWeight: 'bold' }}>
                                terdapat / tidak terdapat
                            </Text>
                        )}
                        *) tanda-tanda penularan demam berdarah di wilayah
                        tersebut.
                    </Text>

                    <Text style={[styles.letterBody, { marginBottom: 5 }]}>
                        {report
                            ? `Oleh karena itu di wilayah RT/RW ${rtVal || '....'}/${rwVal || '....'} Kel/Desa ${report.kelurahan || '..................'} perlu dilakukan:`
                            : 'Oleh karena itu di wilayah RT/RW ............... Kel/Desa ............................. perlu dilakukan:'}
                    </Text>

                    <View style={{ paddingLeft: 28, gap: 4 }}>
                        {[
                            {
                                checked: Boolean(report),
                                label: 'Penyuluhan kepada masyarakat.',
                            },
                            {
                                checked: Boolean(report),
                                label: 'Penggerakan masyarakat untuk melakukan Pemberantasan Sarang Nyamuk (PSN 3M Plus).',
                            },
                            {
                                checked: hasPosLarva,
                                label: 'Larvasidasi.',
                            },
                            {
                                checked: hasFoggingPlan,
                                label: `Pengasapan (fogging), rencananya akan kami lakukan pada tanggal ${foggingDateDisplay}.`,
                            },
                        ].map((act, idx) => (
                            <View
                                key={idx}
                                style={{
                                    flexDirection: 'row',
                                    alignItems: 'flex-start',
                                    gap: 6,
                                }}
                            >
                                <CheckBox checked={act.checked} />
                                <Text style={{ flex: 1 }}>{act.label}</Text>
                            </View>
                        ))}
                    </View>

                    <Text
                        style={{
                            fontSize: 7.5,
                            fontStyle: 'italic',
                            color: '#4B5563',
                            marginTop: 5,
                        }}
                    >
                        *) Coret yang tidak perlu.
                    </Text>
                </View>
            ) : null}

            {report && meta.srikandiShowTable ? (
                <View style={styles.table}>
                    <View style={styles.tableRowHeader}>
                        <Text style={[styles.cell, { flex: 1.5 }]}>
                            Indikator Entomologi &amp; Kasus
                        </Text>
                        <Text
                            style={[
                                styles.cell,
                                { width: 110, textAlign: 'right' },
                            ]}
                        >
                            Hasil Survei
                        </Text>
                        <Text style={[styles.cellLast, { flex: 1.4 }]}>
                            Keterangan
                        </Text>
                    </View>
                    <View style={styles.tableRow}>
                        <Text style={[styles.cell, { flex: 1.5 }]}>
                            Angka Bebas Jentik (ABJ)
                        </Text>
                        <Text
                            style={[
                                styles.cell,
                                {
                                    width: 110,
                                    textAlign: 'right',
                                    fontWeight: 'bold',
                                },
                            ]}
                        >
                            {report.pe?.abj ?? '-'}%
                        </Text>
                        <Text style={[styles.cellLast, { flex: 1.4 }]}>
                            Target Kemenkes &gt;= 95%
                        </Text>
                    </View>
                    <View style={styles.tableRow}>
                        <Text style={[styles.cell, { flex: 1.5 }]}>
                            House Index (HI)
                        </Text>
                        <Text
                            style={[
                                styles.cell,
                                {
                                    width: 110,
                                    textAlign: 'right',
                                    fontWeight: 'bold',
                                },
                            ]}
                        >
                            {report.pe?.houseIndex ?? '-'}%
                        </Text>
                        <Text style={[styles.cellLast, { flex: 1.4 }]}>
                            {report.pe?.housesPositive ?? 0} dari{' '}
                            {report.pe?.housesInspected ?? 0} rumah positif
                        </Text>
                    </View>
                    <View style={styles.tableRow}>
                        <Text style={[styles.cell, { flex: 1.5 }]}>
                            Container Index (CI) / BI
                        </Text>
                        <Text
                            style={[
                                styles.cell,
                                {
                                    width: 110,
                                    textAlign: 'right',
                                    fontWeight: 'bold',
                                },
                            ]}
                        >
                            {report.pe?.containerIndex ?? '-'}% /{' '}
                            {report.pe?.breteauIndex ?? '-'}%
                        </Text>
                        <Text style={[styles.cellLast, { flex: 1.4 }]}>
                            {report.pe?.containersPositive ?? 0} dari{' '}
                            {report.pe?.containersInspected ?? 0} TPA positif
                        </Text>
                    </View>
                    <View style={styles.tableRowLast}>
                        <Text style={[styles.cell, { flex: 1.5 }]}>
                            Status Risiko Penularan
                        </Text>
                        <Text
                            style={[
                                styles.cell,
                                {
                                    width: 110,
                                    textAlign: 'right',
                                    fontWeight: 'bold',
                                },
                            ]}
                        >
                            {isPositif
                                ? 'POSITIF PENULARAN'
                                : 'NEGATIF PENULARAN'}
                        </Text>
                        <Text style={[styles.cellLast, { flex: 1.4 }]}>
                            {report.pe?.foggingRecommended
                                ? 'Direkomendasikan Fogging'
                                : 'PSN 3M Plus'}
                        </Text>
                    </View>
                </View>
            ) : null}

            {meta.srikandiShowTindakLanjutBox && tlBody.trim() ? (
                <View style={styles.box}>
                    <Text style={{ fontWeight: 'bold', marginBottom: 3 }}>
                        {tlTitle}
                    </Text>
                    {renderMultilineParagraphs(tlBody, { marginBottom: 2 })}
                </View>
            ) : null}

            {isiTambahan
                ? renderMultilineParagraphs(isiTambahan, [
                      styles.letterBody,
                      { textIndent: 28 },
                  ])
                : null}

            {renderMultilineParagraphs(penutup, styles.letterBody)}

            {/* Blok TTE SRIKANDI (kanan bawah terpusat, tanpa gambar TTD manual) */}
            <View
                style={{
                    marginTop: 22,
                    flexDirection: 'row',
                }}
            >
                <View style={{ width: '54%' }} />
                <View style={{ width: '46%', alignItems: 'center' }}>
                    <Text style={{ textAlign: 'center' }}>
                        {t(meta.srikandiJabatanPengirim)}
                    </Text>
                    <View style={{ height: 24 }} />
                    <Text style={{ textAlign: 'center' }}>
                        {t(meta.srikandiTtdPlaceholder)}
                    </Text>
                    <View style={{ height: 24 }} />
                    {meta.srikandiNamaPengirim.trim() ? (
                        <Text style={{ textAlign: 'center' }}>
                            {t(meta.srikandiNamaPengirim)}
                        </Text>
                    ) : null}
                    {meta.srikandiPangkatPengirim.trim() ? (
                        <Text style={{ textAlign: 'center' }}>
                            {t(meta.srikandiPangkatPengirim)}
                        </Text>
                    ) : null}
                    {meta.srikandiNipPengirim.trim() ? (
                        <Text style={{ textAlign: 'center' }}>
                            {t(meta.srikandiNipPengirim)}
                        </Text>
                    ) : null}
                </View>
            </View>

            {tembusanLines.length > 0 ? (
                <View style={{ marginTop: 14 }}>
                    <Text
                        style={{
                            fontWeight: 'bold',
                            fontSize: 8.5,
                            marginBottom: 2,
                        }}
                    >
                        {tembusanTitle}
                    </Text>
                    {tembusanLines.map((line, idx) => (
                        <Text
                            key={`${idx}-${line.slice(0, 16)}`}
                            style={{ fontSize: 8.5 }}
                        >
                            {line}
                        </Text>
                    ))}
                </View>
            ) : null}

            {meta.srikandiShowElectronicFooter &&
            meta.srikandiElectronicFooterText.trim() ? (
                <View
                    style={[
                        styles.pageFooter,
                        { justifyContent: 'center', textAlign: 'center' },
                    ]}
                    fixed
                >
                    <Text>{t(meta.srikandiElectronicFooterText)}</Text>
                </View>
            ) : meta.showFooter ? (
                <View style={styles.pageFooter} fixed>
                    <Text>
                        {meta.footerText} · SRIKANDI TTE ·{' '}
                        {report ? report.reportNumber : unitLabel}
                    </Text>
                    <Text
                        render={({ pageNumber, totalPages }) =>
                            `Halaman ${pageNumber} dari ${totalPages}`
                        }
                    />
                </View>
            ) : null}
        </Page>
    );
}

export function SuratSrikandiDocument({
    report,
    households,
    documentDefaults,
}: {
    report: ReportDetail;
    households?: PeHouseholdPdfRow[];
    documentDefaults?: PeDocumentDefaults | null;
}) {
    const meta = getDocMeta(report, documentDefaults);
    return (
        <Document
            title={`Surat SRIKANDI TTE — ${report.reportNumber}`}
            author="VEKTORIS — Vektor dan Zoonosis Reporting Information System"
        >
            {renderSuratSrikandiPageContent({ report, meta })}
            {meta.srikandiIncludeLampiranJentik
                ? renderPeLampiran1Page(
                      report,
                      households ?? [],
                      meta,
                      'srikandi-lampiran-jentik',
                  )
                : null}
        </Document>
    );
}

export function SuratSrikandiTemplateDocument({
    meta,
    puskesmasName,
    kota,
}: {
    meta: ResolvedPeDocumentMeta;
    puskesmasName?: string | null;
    kota?: string | null;
}) {
    const unitLabel = puskesmasName ?? meta.kopLine3;
    return (
        <Document
            title={`Format Surat SRIKANDI TTE — ${unitLabel}`}
            author="VEKTORIS — Vektor dan Zoonosis Reporting Information System"
        >
            {renderSuratSrikandiPageContent({
                report: null,
                meta,
                puskesmasName,
                kota,
            })}
            {meta.srikandiIncludeLampiranJentik
                ? renderBlankLampiranJentikPage({ meta, puskesmasName, kota })
                : null}
        </Document>
    );
}

export function PeLampiranDocument({
    report,
    households,
    documentDefaults,
}: {
    report: ReportDetail;
    households: PeHouseholdPdfRow[];
    documentDefaults?: PeDocumentDefaults | null;
}) {
    return (
        <Document
            title={`Formulir PE & Lampiran 1 — ${report.reportNumber}`}
            author="VEKTORIS — Vektor dan Zoonosis Reporting Information System"
        >
            {renderPeFormulirPages(report, households, documentDefaults)}
        </Document>
    );
}

export function SuratHasilKadinkesDocument({
    report,
    households,
    documentDefaults,
}: {
    report: ReportDetail;
    households?: PeHouseholdPdfRow[];
    documentDefaults?: PeDocumentDefaults | null;
}) {
    const meta = getDocMeta(report, documentDefaults);
    return (
        <Document
            title={`Surat Hasil PE Kadinkes — ${report.reportNumber}`}
            author="VEKTORIS — Vektor dan Zoonosis Reporting Information System"
        >
            {renderSuratKadinkesPage(report, documentDefaults)}
            {households !== undefined
                ? renderPeLampiran1Page(
                      report,
                      households,
                      meta,
                      'kadinkes-lampiran-jentik',
                  )
                : null}
        </Document>
    );
}

export function SuratCamatLurahDocument({
    report,
    documentDefaults,
}: {
    report: ReportDetail;
    documentDefaults?: PeDocumentDefaults | null;
}) {
    return (
        <Document
            title={`Surat Pemberitahuan Camat & Lurah — ${report.reportNumber}`}
            author="VEKTORIS — Vektor dan Zoonosis Reporting Information System"
        >
            {renderSuratCamatLurahPage(report, documentDefaults)}
        </Document>
    );
}

export function PeLengkapDocument({
    report,
    households,
    documentDefaults,
}: {
    report: ReportDetail;
    households: PeHouseholdPdfRow[];
    documentDefaults?: PeDocumentDefaults | null;
}) {
    return (
        <Document
            title={`Berkas Lengkap PE DBD — ${report.reportNumber}`}
            author="VEKTORIS — Vektor dan Zoonosis Reporting Information System"
        >
            {renderPeFormulirPages(report, households, documentDefaults)}
            {renderSuratKadinkesPage(report, documentDefaults)}
            {renderSuratCamatLurahPage(report, documentDefaults)}
        </Document>
    );
}

function BlankFieldRow({
    num,
    label,
    fillText,
}: {
    num: string;
    label: string;
    fillText?: string;
}) {
    return (
        <View style={styles.row}>
            <Text style={styles.numCol}>{num}</Text>
            <Text style={styles.label}>{label}</Text>
            <Text style={styles.colon}>:</Text>
            <Text style={styles.valueRegular}>
                {fillText ??
                    '................................................................................'}
            </Text>
        </View>
    );
}

function BlankHouseRows({ start, count }: { start: number; count: number }) {
    return (
        <View style={styles.table}>
            <View style={styles.tableRowHeader}>
                <Text style={[styles.cell, { width: 22, textAlign: 'center' }]}>
                    No
                </Text>
                <Text style={[styles.cell, { flex: 2.1 }]}>
                    Nama KK / Alamat Rumah
                </Text>
                <Text style={[styles.cell, { width: 28, textAlign: 'center' }]}>
                    Jiwa
                </Text>
                <Text style={[styles.cell, { width: 38, textAlign: 'center' }]}>
                    Demam*
                </Text>
                <Text style={[styles.cell, { width: 40, textAlign: 'center' }]}>
                    RL/DBD+
                </Text>
                <Text style={[styles.cell, { width: 36, textAlign: 'center' }]}>
                    Dlm (+)
                </Text>
                <Text style={[styles.cell, { width: 36, textAlign: 'center' }]}>
                    Luar (+)
                </Text>
                <Text style={[styles.cell, { width: 44, textAlign: 'center' }]}>
                    TPA P/(+)
                </Text>
                <Text style={[styles.cell, { width: 34, textAlign: 'center' }]}>
                    Abate
                </Text>
                <Text style={[styles.cellLast, { flex: 1 }]}>Ket / Suspek</Text>
            </View>
            {Array.from({ length: count }, (_, idx) => {
                const no = start + idx;
                const isLast = idx === count - 1;
                return (
                    <View
                        key={no}
                        style={[
                            isLast ? styles.tableRowLast : styles.tableRow,
                            { minHeight: 22 },
                        ]}
                    >
                        <Text
                            style={[
                                styles.cell,
                                { width: 22, textAlign: 'center' },
                            ]}
                        >
                            {no}
                        </Text>
                        <Text style={[styles.cell, { flex: 2.1 }]} />
                        <Text style={[styles.cell, { width: 28 }]} />
                        <Text style={[styles.cell, { width: 38 }]} />
                        <Text style={[styles.cell, { width: 40 }]} />
                        <Text style={[styles.cell, { width: 36 }]} />
                        <Text style={[styles.cell, { width: 36 }]} />
                        <Text style={[styles.cell, { width: 44 }]} />
                        <Text style={[styles.cell, { width: 34 }]} />
                        <Text style={[styles.cellLast, { flex: 1 }]} />
                    </View>
                );
            })}
        </View>
    );
}

export function PeBlankoDocument({
    meta,
    puskesmasName,
    kota,
}: {
    meta: ResolvedPeDocumentMeta;
    puskesmasName?: string | null;
    kota?: string | null;
}) {
    const unitLabel = puskesmasName ?? meta.kopLine3;
    const pageStyle = pageStyleForMeta(meta);
    const symptomList = [
        'Demam',
        'Mual',
        'Muntah',
        'Sakit kepala',
        'Tidak nafsu makan',
        'Nyeri otot / sendi',
        'Ruam / bintik merah (petekie)',
        'Uji Torniket positif',
        'Mimisan / gusi berdarah',
    ];

    return (
        <Document
            title={`Format Blanko Offline PE DBD — ${unitLabel}`}
            author="VEKTORIS — Vektor dan Zoonosis Reporting Information System"
        >
            {/* PAGE 1: Blanko Formulir PE Bagian I - III */}
            <Page size="A4" style={pageStyle}>
                <KopSurat meta={meta} />

                <View style={styles.docHeadingCenter}>
                    <Text style={styles.docTitle}>{meta.peFormTitle}</Text>
                    <Text style={styles.docSubtitle}>
                        {meta.peBlankoSubtitle}
                    </Text>
                </View>

                <View style={styles.metaGrid}>
                    <BlankFieldRow
                        num="1."
                        label="Puskesmas / Wilayah Kerja"
                        fillText={unitLabel}
                    />
                    <BlankFieldRow
                        num="2."
                        label="Nomor Laporan Kasus (jika ada)"
                    />
                    <BlankFieldRow
                        num="3."
                        label="Tanggal Pelaksanaan PE"
                        fillText="..... / ..... / 20...."
                    />
                </View>

                <View style={styles.section}>
                    <Text style={styles.sectionHeader}>
                        I. Identitas Responden / Kepala Keluarga
                    </Text>
                    <BlankFieldRow num="1." label="Nama Responden / KK" />
                    <BlankFieldRow num="2." label="Umur / Pekerjaan" />
                    <BlankFieldRow num="3." label="Hubungan dengan Penderita" />
                    <BlankFieldRow num="4." label="Alamat Lengkap" />
                </View>

                <View style={styles.section}>
                    <Text style={styles.sectionHeader}>
                        II. Identitas Penderita
                    </Text>
                    <BlankFieldRow num="1." label="Nama Penderita" />
                    <BlankFieldRow num="2." label="NIK" />
                    <BlankFieldRow
                        num="3."
                        label="Umur / Jenis Kelamin"
                        fillText="....... tahun   /   [  ] Laki-laki   [  ] Perempuan"
                    />
                    <BlankFieldRow
                        num="4."
                        label="Alamat Domisili (Jalan/No)"
                    />
                    <BlankFieldRow
                        num="5."
                        label="RT / RW · Kelurahan / Kecamatan"
                        fillText={`RT .... / RW .... · Kel. ........................ · Kec. ........................ · ${kota ?? 'Kota/Kab. ..............'}`}
                    />
                    <BlankFieldRow
                        num="6."
                        label="Tgl Mulai Sakit / Masuk RS"
                        fillText="Mulai sakit: ..../..../20.... · Masuk RS: ..../..../20...."
                    />
                    <BlankFieldRow
                        num="7."
                        label="RS / Faskes Pelapor & Diagnosis"
                    />
                </View>

                <View style={styles.section}>
                    <Text style={styles.sectionHeader}>
                        III. Riwayat Penyakit &amp; Gejala Klinis
                    </Text>
                    <BlankFieldRow num="1." label="Keluhan Utama" />
                    <BlankFieldRow
                        num="2."
                        label="Riwayat Perjalanan 14 Hari Terakhir"
                    />
                    <BlankFieldRow
                        num="3."
                        label="Penderita Demam/DBD Lain di Sekitar"
                        fillText="[  ] Ada (Jumlah: ..... orang)   [  ] Tidak Ada"
                    />
                    <View style={[styles.table, { marginTop: 4 }]}>
                        <View style={styles.tableRowHeader}>
                            <Text style={[styles.cell, { flex: 2 }]}>
                                Gejala Klinis yang Ditemukan
                            </Text>
                            <Text
                                style={[
                                    styles.cell,
                                    { width: 60, textAlign: 'center' },
                                ]}
                            >
                                Ya
                            </Text>
                            <Text
                                style={[
                                    styles.cellLast,
                                    { width: 60, textAlign: 'center' },
                                ]}
                            >
                                Tidak
                            </Text>
                        </View>
                        {symptomList.map((sym, idx) => (
                            <View
                                key={sym}
                                style={
                                    idx === symptomList.length - 1
                                        ? styles.tableRowLast
                                        : styles.tableRow
                                }
                            >
                                <Text style={[styles.cell, { flex: 2 }]}>
                                    {sym}
                                </Text>
                                <Text
                                    style={[
                                        styles.cell,
                                        { width: 60, textAlign: 'center' },
                                    ]}
                                >
                                    [ ]
                                </Text>
                                <Text
                                    style={[
                                        styles.cellLast,
                                        { width: 60, textAlign: 'center' },
                                    ]}
                                >
                                    [ ]
                                </Text>
                            </View>
                        ))}
                    </View>
                </View>

                {meta.showFooter ? (
                    <View style={styles.pageFooter} fixed>
                        <Text>
                            {meta.footerText} · Blanko Offline ({unitLabel})
                        </Text>
                        <Text
                            render={({ pageNumber, totalPages }) =>
                                `Halaman ${pageNumber} dari ${totalPages}`
                            }
                        />
                    </View>
                ) : null}
            </Page>

            {/* PAGE 2: Lab, Ringkasan Jentik, Kesimpulan, Pengesahan 2 Kolom */}
            <Page size="A4" style={pageStyle}>
                <KopSurat meta={meta} />

                <View style={styles.section}>
                    <Text style={styles.sectionHeader}>
                        IV. Spesimen Diperiksa &amp; Hasil Laboratorium
                    </Text>
                    <View style={styles.table}>
                        <View style={styles.tableRowHeader}>
                            <Text
                                style={[
                                    styles.cell,
                                    { width: 28, textAlign: 'center' },
                                ]}
                            >
                                No
                            </Text>
                            <Text style={[styles.cell, { flex: 1.5 }]}>
                                Jenis Pemeriksaan
                            </Text>
                            <Text style={[styles.cell, { flex: 1.4 }]}>
                                Hasil / Nilai
                            </Text>
                            <Text style={[styles.cellLast, { flex: 1.4 }]}>
                                Keterangan
                            </Text>
                        </View>
                        {[
                            'RDT NS1 Dengue',
                            'IgM Anti-Dengue',
                            'IgG Anti-Dengue',
                            'Trombosit (/µL)',
                            'Hematokrit (%)',
                        ].map((lab, idx, arr) => (
                            <View
                                key={lab}
                                style={[
                                    idx === arr.length - 1
                                        ? styles.tableRowLast
                                        : styles.tableRow,
                                    { minHeight: 20 },
                                ]}
                            >
                                <Text
                                    style={[
                                        styles.cell,
                                        { width: 28, textAlign: 'center' },
                                    ]}
                                >
                                    {idx + 1}
                                </Text>
                                <Text style={[styles.cell, { flex: 1.5 }]}>
                                    {lab}
                                </Text>
                                <Text style={[styles.cell, { flex: 1.4 }]} />
                                <Text
                                    style={[styles.cellLast, { flex: 1.4 }]}
                                />
                            </View>
                        ))}
                    </View>
                </View>

                <View style={styles.section}>
                    <Text style={styles.sectionHeader}>
                        V. Ringkasan Pemeriksaan Jentik (Radius 100 Meter)
                    </Text>
                    <BlankFieldRow
                        num="1."
                        label="Jumlah Rumah / Bangunan Diperiksa"
                        fillText="........ rumah   (Positif jentik: ........ rumah)"
                    />
                    <BlankFieldRow
                        num="2."
                        label="Jumlah Kontainer (TPA) Diperiksa"
                        fillText="........ TPA     (Positif jentik: ........ TPA)"
                    />
                    <BlankFieldRow
                        num="3."
                        label="Indikator Entomologi"
                        fillText="ABJ: .......%   |   HI: .......%   |   CI: .......%   |   BI: .......%"
                    />
                    <BlankFieldRow
                        num="4."
                        label="Sumber Penularan / Lokasi Fokus"
                    />
                </View>

                <View style={styles.section}>
                    <Text style={styles.sectionHeader}>
                        VI. Pengobatan, Kesimpulan &amp; Rencana Tindak Lanjut
                    </Text>
                    <BlankFieldRow
                        num="1."
                        label="Tindakan / Pengobatan Diberikan"
                    />
                    <BlankFieldRow
                        num="2."
                        label="Kondisi Terakhir Penderita"
                    />
                    <BlankFieldRow
                        num="3."
                        label="Kesimpulan Penularan PE"
                        fillText="[  ] POSITIF PENULARAN (Wajib Fogging)   [  ] NEGATIF PENULARAN"
                    />
                    <BlankFieldRow
                        num="4."
                        label="Rencana Tindak Lanjut"
                        fillText="[  ] Fogging Fokus 2 Siklus   [  ] PSN 3M Plus   [  ] Abatisasi   [  ] Penyuluhan"
                    />
                    <BlankFieldRow num="5." label="Catatan Lapangan" />
                </View>

                <View style={styles.sigContainer}>
                    <SignatureBlock
                        topLine1={meta.headPrefix}
                        topLine2={meta.headTitle}
                        name={meta.headOfPuskesmasName}
                        nip={meta.headOfPuskesmasNip}
                        signatureDataUrl={meta.headSignatureDataUrl}
                    />
                    <SignatureBlock
                        topLine1={`${meta.signatureCity}, ${meta.letterDateText || '....................... 20....'}`}
                        topLine2={meta.officerTitle}
                        name={meta.officerName}
                        nip={meta.officerNip}
                        signatureDataUrl={meta.officerSignatureDataUrl}
                    />
                </View>

                {meta.showFooter ? (
                    <View style={styles.pageFooter} fixed>
                        <Text>
                            {meta.footerText} · Blanko Offline ({unitLabel})
                        </Text>
                        <Text
                            render={({ pageNumber, totalPages }) =>
                                `Halaman ${pageNumber} dari ${totalPages}`
                            }
                        />
                    </View>
                ) : null}
            </Page>

            {/* PAGE 3: Lampiran 1 Rumah 1 - 20 */}
            <Page size="A4" style={pageStyle}>
                <Text style={styles.lampiranTag}>
                    {meta.peLampiranTag} — Lembar 1/2
                </Text>
                <View style={styles.docHeadingCenter}>
                    <Text style={styles.docTitle}>{meta.peLampiranTitle}</Text>
                    <Text style={styles.docSubtitle}>
                        Nama Penderita: ................................. ·
                        Kel./RT/RW: ................................. · Tgl PE:
                        ..../..../20....
                    </Text>
                </View>

                <BlankHouseRows start={1} count={20} />

                {meta.showFooter ? (
                    <View style={styles.pageFooter} fixed>
                        <Text>{meta.footerText} · Lampiran 1 (Rumah 1–20)</Text>
                        <Text
                            render={({ pageNumber, totalPages }) =>
                                `Halaman ${pageNumber} dari ${totalPages}`
                            }
                        />
                    </View>
                ) : null}
            </Page>

            {/* PAGE 4: Lampiran 1 Rumah 21 - 40 + Total + TTD */}
            <Page size="A4" style={pageStyle}>
                <Text style={styles.lampiranTag}>
                    {meta.peLampiranTag} — Lembar 2/2
                </Text>
                <View style={styles.docHeadingCenter}>
                    <Text style={styles.docTitle}>
                        LANJUTAN PEMERIKSAAN JENTIK RUMAH (NO. 21 – 40)
                    </Text>
                </View>

                <BlankHouseRows start={21} count={20} />

                <View style={[styles.table, { marginTop: 2 }]}>
                    <View style={[styles.tableRowLast, { fontWeight: 'bold' }]}>
                        <Text
                            style={[
                                styles.cell,
                                { width: 22, textAlign: 'center' },
                            ]}
                        >
                            Σ
                        </Text>
                        <Text style={[styles.cell, { flex: 2.1 }]}>
                            TOTAL (40 Rumah)
                        </Text>
                        <Text style={[styles.cell, { width: 28 }]} />
                        <Text style={[styles.cell, { width: 38 }]} />
                        <Text style={[styles.cell, { width: 40 }]} />
                        <Text style={[styles.cell, { width: 36 }]} />
                        <Text style={[styles.cell, { width: 36 }]} />
                        <Text style={[styles.cell, { width: 44 }]} />
                        <Text style={[styles.cell, { width: 34 }]} />
                        <Text style={[styles.cellLast, { flex: 1 }]} />
                    </View>
                </View>

                <Text style={styles.noteText}>{meta.peLampiranFootnote}</Text>

                <View style={styles.sigContainer}>
                    <View style={styles.sigBox} />
                    <SignatureBlock
                        topLine1={`${meta.signatureCity}, ${meta.letterDateText || '....................... 20....'}`}
                        topLine2={meta.lampiranOfficerTitle}
                        name={meta.officerName}
                        nip={meta.officerNip}
                        signatureDataUrl={meta.officerSignatureDataUrl}
                    />
                </View>

                {meta.showFooter ? (
                    <View style={styles.pageFooter} fixed>
                        <Text>
                            {meta.footerText} · Lampiran 1 (Rumah 21–40)
                        </Text>
                        <Text
                            render={({ pageNumber, totalPages }) =>
                                `Halaman ${pageNumber} dari ${totalPages}`
                            }
                        />
                    </View>
                ) : null}
            </Page>
        </Document>
    );
}
