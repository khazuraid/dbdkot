import {
    Document,
    Image,
    Page,
    renderToBuffer,
    StyleSheet,
    Text,
    View,
} from '@react-pdf/renderer';
import React from 'react';
import { resolveSafePdfLogoDataUrl } from './logo';
import { sanitizePdfText as safePdfText } from './pdf-text';

export type CrossBorderReferralProgram = 'DBD' | 'GHPR' | 'PAGHBTB' | 'LEPTO';

export const CROSS_BORDER_PROGRAM_LABEL: Record<
    CrossBorderReferralProgram,
    string
> = {
    DBD: 'Demam Berdarah Dengue (DBD)',
    GHPR: 'Gigitan Hewan Penular Rabies (GHPR)',
    PAGHBTB: 'PAGHBTB (Hewan Berbisa & Tumbuhan Beracun)',
    LEPTO: 'Leptospirosis',
};

export type CrossBorderReferralSnapshot = {
    program: CrossBorderReferralProgram;
    reportId: string;
    reportNumber: string;
    status: string;
    targetCity: string;
    sourceFacilityName: string;
    dispositionNotes: string | null;
    verifiedByName: string | null;
    verifiedAt: string | null;
    patientName: string;
    patientNik: string | null;
    patientAgeLabel: string;
    patientGenderLabel: string;
    patientPhone: string | null;
    patientAddress: string;
    kelurahan: string | null;
    kecamatan: string | null;
    kota: string | null;
    provinsi: string | null;
    rt: string | null;
    rw: string | null;
    incidentDateLabel: string | null;
    clinicalFields: Array<{ label: string; value: string }>;
};

const styles = StyleSheet.create({
    page: {
        paddingTop: 30,
        paddingBottom: 42,
        paddingHorizontal: 38,
        fontSize: 9.2,
        fontFamily: 'Helvetica',
        color: '#111827',
        lineHeight: 1.4,
    },
    kopRow: {
        flexDirection: 'row',
        alignItems: 'center',
        borderBottomWidth: 2,
        borderBottomColor: '#0f172a',
        paddingBottom: 8,
    },
    kopLogo: {
        width: 44,
        height: 44,
        objectFit: 'contain',
        marginRight: 10,
    },
    kopText: {
        flex: 1,
        alignItems: 'center',
    },
    kopTitle: {
        fontSize: 12.5,
        fontWeight: 'bold',
        letterSpacing: 0.4,
        color: '#0f172a',
    },
    kopSub: {
        fontSize: 8.5,
        color: '#475569',
        marginTop: 2,
    },
    thinLine: {
        borderBottomWidth: 0.75,
        borderBottomColor: '#0f172a',
        marginTop: 2,
        marginBottom: 12,
    },
    confidentialBanner: {
        backgroundColor: '#fff1f2',
        borderWidth: 1,
        borderColor: '#fecdd3',
        borderRadius: 4,
        paddingVertical: 6,
        paddingHorizontal: 10,
        marginBottom: 10,
    },
    confidentialText: {
        fontSize: 8.2,
        fontWeight: 'bold',
        color: '#9f1239',
        textAlign: 'center',
        letterSpacing: 0.5,
    },
    verifiedBox: {
        backgroundColor: '#ecfdf5',
        borderWidth: 1,
        borderColor: '#a7f3d0',
        borderRadius: 4,
        paddingVertical: 7,
        paddingHorizontal: 10,
        marginBottom: 12,
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
    },
    verifiedTitle: {
        fontSize: 8.5,
        fontWeight: 'bold',
        color: '#065f46',
        letterSpacing: 0.3,
    },
    verifiedMeta: {
        fontSize: 8,
        color: '#047857',
    },
    docHeader: {
        alignItems: 'center',
        marginBottom: 12,
    },
    docTitle: {
        fontSize: 11.5,
        fontWeight: 'bold',
        textDecoration: 'underline',
        color: '#0f172a',
    },
    docNumber: {
        fontSize: 9,
        color: '#334155',
        marginTop: 2,
    },
    section: {
        marginBottom: 10,
    },
    sectionTitle: {
        fontSize: 9,
        fontWeight: 'bold',
        color: '#0f766e',
        backgroundColor: '#f0fdfa',
        borderBottomWidth: 1,
        borderBottomColor: '#99f6e4',
        paddingVertical: 3.5,
        paddingHorizontal: 8,
        marginBottom: 5,
    },
    row: {
        flexDirection: 'row',
        paddingVertical: 2.5,
        paddingHorizontal: 8,
        borderBottomWidth: 0.5,
        borderBottomColor: '#f1f5f9',
    },
    label: {
        width: '34%',
        fontSize: 8.6,
        color: '#475569',
    },
    colon: {
        width: '3%',
        fontSize: 8.6,
        color: '#475569',
    },
    value: {
        width: '63%',
        fontSize: 8.8,
        color: '#0f172a',
    },
    valueBold: {
        width: '63%',
        fontSize: 8.8,
        fontWeight: 'bold',
        color: '#0f172a',
    },
    noteBox: {
        marginHorizontal: 8,
        marginTop: 4,
        padding: 8,
        borderWidth: 0.75,
        borderColor: '#cbd5e1',
        borderRadius: 3,
        backgroundColor: '#f8fafc',
        fontSize: 8.6,
        color: '#1e293b',
    },
    footer: {
        position: 'absolute',
        bottom: 20,
        left: 38,
        right: 38,
        borderTopWidth: 0.5,
        borderTopColor: '#cbd5e1',
        paddingTop: 6,
        flexDirection: 'row',
        justifyContent: 'space-between',
        fontSize: 7.4,
        color: '#64748b',
    },
});

function formatWibDateTime(input: string | Date | null): string {
    if (!input) return '-';
    const d = typeof input === 'string' ? new Date(input) : input;
    if (Number.isNaN(d.getTime())) return '-';
    return `${new Intl.DateTimeFormat('id-ID', {
        timeZone: 'Asia/Jakarta',
        day: '2-digit',
        month: 'long',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
    }).format(d)} WIB`;
}

function pdfText(v: string | null | undefined): string {
    return safePdfText(v && v.trim() ? v.trim() : '-');
}

export function CrossBorderReferralPdfDocument({
    snapshot,
    portalInstitutionName,
    logoSrc,
    printedAt,
}: {
    snapshot: CrossBorderReferralSnapshot;
    portalInstitutionName: string;
    logoSrc: string | null;
    printedAt: Date;
}) {
    const rtRw =
        snapshot.rt || snapshot.rw
            ? `RT ${snapshot.rt || '-'} / RW ${snapshot.rw || '-'}`
            : '-';
    const regionLine =
        [
            snapshot.kelurahan ? `Kel. ${snapshot.kelurahan}` : null,
            snapshot.kecamatan ? `Kec. ${snapshot.kecamatan}` : null,
            snapshot.kota,
            snapshot.provinsi,
        ]
            .filter(Boolean)
            .join(', ') || '-';

    return (
        <Document
            title={`Surat Rujukan Lintas Wilayah ${snapshot.reportNumber}`}
            author={safePdfText(portalInstitutionName)}
        >
            <Page size="A4" style={styles.page}>
                <View style={styles.kopRow}>
                    {logoSrc ? (
                        // eslint-disable-next-line jsx-a11y/alt-text
                        <Image src={logoSrc} style={styles.kopLogo} />
                    ) : null}
                    <View style={styles.kopText}>
                        <Text style={styles.kopTitle}>
                            {safePdfText(
                                (
                                    portalInstitutionName ||
                                    'DINAS KESEHATAN KOTA'
                                ).toUpperCase(),
                            )}
                        </Text>
                        <Text style={styles.kopSub}>
                            Sistem Surveilans Epidemiologi &amp; Kewaspadaan
                            Dini (VEKTORIS)
                        </Text>
                    </View>
                </View>
                <View style={styles.thinLine} />

                <View style={styles.confidentialBanner}>
                    <Text style={styles.confidentialText}>
                        RAHASIA MEDIS - SURAT RUJUKAN SURVEILANS LINTAS WILAYAH
                    </Text>
                </View>

                <View style={styles.verifiedBox}>
                    <View>
                        <Text style={styles.verifiedTitle}>
                            TERVERIFIKASI DINAS KESEHATAN
                        </Text>
                        <Text style={styles.verifiedMeta}>
                            Oleh: {pdfText(snapshot.verifiedByName)}
                        </Text>
                    </View>
                    <Text style={styles.verifiedMeta}>
                        {safePdfText(formatWibDateTime(snapshot.verifiedAt))}
                    </Text>
                </View>

                <View style={styles.docHeader}>
                    <Text style={styles.docTitle}>
                        NOTIFIKASI &amp; RUJUKAN KASUS{' '}
                        {safePdfText(snapshot.program)}
                    </Text>
                    <Text style={styles.docNumber}>
                        Nomor Laporan: {pdfText(snapshot.reportNumber)} |
                        Program:{' '}
                        {safePdfText(
                            CROSS_BORDER_PROGRAM_LABEL[snapshot.program],
                        )}
                    </Text>
                </View>

                <View style={styles.section}>
                    <Text style={styles.sectionTitle}>
                        A. Tujuan Rujukan &amp; Sumber Penemuan
                    </Text>
                    <View style={styles.row}>
                        <Text style={styles.label}>Dinkes Daerah Tujuan</Text>
                        <Text style={styles.colon}>:</Text>
                        <Text style={styles.valueBold}>
                            {pdfText(snapshot.targetCity)}
                        </Text>
                    </View>
                    <View style={styles.row}>
                        <Text style={styles.label}>
                            Fasilitas Kesehatan Penemu
                        </Text>
                        <Text style={styles.colon}>:</Text>
                        <Text style={styles.value}>
                            {pdfText(snapshot.sourceFacilityName)}
                        </Text>
                    </View>
                    <View style={styles.row}>
                        <Text style={styles.label}>Tanggal Kejadian/Onset</Text>
                        <Text style={styles.colon}>:</Text>
                        <Text style={styles.value}>
                            {pdfText(snapshot.incidentDateLabel)}
                        </Text>
                    </View>
                </View>

                <View style={styles.section}>
                    <Text style={styles.sectionTitle}>
                        B. Identitas &amp; Alamat Domisili Pasien
                    </Text>
                    <View style={styles.row}>
                        <Text style={styles.label}>Nama Pasien</Text>
                        <Text style={styles.colon}>:</Text>
                        <Text style={styles.valueBold}>
                            {pdfText(snapshot.patientName)}
                        </Text>
                    </View>
                    <View style={styles.row}>
                        <Text style={styles.label}>NIK</Text>
                        <Text style={styles.colon}>:</Text>
                        <Text style={styles.value}>
                            {pdfText(snapshot.patientNik)}
                        </Text>
                    </View>
                    <View style={styles.row}>
                        <Text style={styles.label}>Umur / Jenis Kelamin</Text>
                        <Text style={styles.colon}>:</Text>
                        <Text style={styles.value}>
                            {pdfText(
                                `${snapshot.patientAgeLabel} / ${snapshot.patientGenderLabel}`,
                            )}
                        </Text>
                    </View>
                    <View style={styles.row}>
                        <Text style={styles.label}>No. Telepon / HP</Text>
                        <Text style={styles.colon}>:</Text>
                        <Text style={styles.value}>
                            {pdfText(snapshot.patientPhone)}
                        </Text>
                    </View>
                    <View style={styles.row}>
                        <Text style={styles.label}>Alamat Lengkap</Text>
                        <Text style={styles.colon}>:</Text>
                        <Text style={styles.value}>
                            {pdfText(snapshot.patientAddress)}
                        </Text>
                    </View>
                    <View style={styles.row}>
                        <Text style={styles.label}>RT / RW</Text>
                        <Text style={styles.colon}>:</Text>
                        <Text style={styles.value}>{pdfText(rtRw)}</Text>
                    </View>
                    <View style={styles.row}>
                        <Text style={styles.label}>Wilayah Administratif</Text>
                        <Text style={styles.colon}>:</Text>
                        <Text style={styles.value}>{pdfText(regionLine)}</Text>
                    </View>
                </View>

                <View style={styles.section}>
                    <Text style={styles.sectionTitle}>
                        C. Ringkasan Klinis &amp; Epidemiologis
                    </Text>
                    {snapshot.clinicalFields.map((field) => (
                        <View key={field.label} style={styles.row}>
                            <Text style={styles.label}>
                                {pdfText(field.label)}
                            </Text>
                            <Text style={styles.colon}>:</Text>
                            <Text style={styles.value}>
                                {pdfText(field.value)}
                            </Text>
                        </View>
                    ))}
                </View>

                <View style={styles.section}>
                    <Text style={styles.sectionTitle}>
                        D. Catatan Disposisi Dinas Kesehatan
                    </Text>
                    <View style={styles.noteBox}>
                        <Text>
                            {pdfText(
                                snapshot.dispositionNotes ??
                                    'Mohon tindak lanjut penyelidikan epidemiologi dan pemantauan sesuai domisili pasien.',
                            )}
                        </Text>
                    </View>
                </View>

                <View style={styles.footer} fixed>
                    <Text>
                        Dokumen rahasia medis - hanya untuk petugas surveilans
                        resmi {safePdfText(snapshot.targetCity)}.
                    </Text>
                    <Text>
                        Dicetak: {safePdfText(formatWibDateTime(printedAt))}
                    </Text>
                </View>
            </Page>
        </Document>
    );
}

export async function renderCrossBorderReferralPdfBuffer(
    snapshot: CrossBorderReferralSnapshot,
    branding: { institutionName: string; logoUrl: string | null },
): Promise<Buffer> {
    const logoSrc = await resolveSafePdfLogoDataUrl(branding.logoUrl);
    const doc = React.createElement(CrossBorderReferralPdfDocument, {
        snapshot,
        portalInstitutionName:
            branding.institutionName || 'Dinas Kesehatan Kota',
        logoSrc,
        printedAt: new Date(),
    }) as unknown as Parameters<typeof renderToBuffer>[0];
    return renderToBuffer(doc);
}
