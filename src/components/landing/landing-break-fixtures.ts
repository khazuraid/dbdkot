import type {
    PublicPortalBranding,
    PublicSurveillanceSummary,
} from '@/components/landing/landing-content';
import type {
    PublicCaseGeoPoint,
    PublicGhprGeoPoint,
    PublicLeptoGeoPoint,
    PublicPaghbtbGeoPoint,
    PublicRabiesCenterPin,
} from '@/lib/domain/map-data';

export type LandingBreakMode = 'live' | 'thousands' | 'worst' | 'empty' | 'one';

export const LANDING_BREAK_MODES: readonly {
    id: LandingBreakMode;
    label: string;
}[] = [
    { id: 'live', label: 'Live' },
    { id: 'thousands', label: 'Ribuan' },
    { id: 'worst', label: 'Worst case' },
    { id: 'empty', label: 'Empty' },
    { id: 'one', label: 'One' },
];

export function parseLandingBreakMode(
    raw: string | undefined,
): LandingBreakMode {
    if (
        raw === 'thousands' ||
        raw === 'worst' ||
        raw === 'empty' ||
        raw === 'one'
    ) {
        return raw;
    }
    return 'live';
}

function makeSyntheticCases(count: number): PublicCaseGeoPoint[] {
    const kelurahans = [
        'Kalijaga Harjamukti Perbatasan Timur',
        'Kejaksan',
        'Pegambiran Pelabuhan',
        'Kesambi Barat',
        'Argasunya',
    ];
    return Array.from({ length: count }, (_, i) => {
        const ring = Math.floor(i / 24);
        const angle = (i % 24) * ((Math.PI * 2) / 24);
        const radius = 0.004 + ring * 0.003;
        const isClustered = i % 3 === 0;
        return {
            id: `break-${i}`,
            lat: -6.72 + Math.sin(angle) * radius,
            lng: 108.55 + Math.cos(angle) * radius,
            caseType: i % 5 === 0 ? 'DSS' : 'DBD',
            kelurahan: kelurahans[i % kelurahans.length] ?? null,
            clusterId: isClustered ? `cluster-${i % 7}` : null,
            createdAt: new Date(Date.now() - i * 3_600_000),
        };
    });
}

function makeSyntheticGhprCases(count: number): PublicGhprGeoPoint[] {
    const kelurahans = ['Kejaksan', 'Kesambi', 'Harjamukti', 'Pekalipan'];
    const animals = ['ANJING', 'KUCING', 'MONYET'];
    const cats = ['KATEGORI_1', 'KATEGORI_2', 'KATEGORI_3'];
    return Array.from({ length: count }, (_, i) => {
        const angle = (i % 16) * ((Math.PI * 2) / 16);
        const radius = 0.005 + Math.floor(i / 16) * 0.003;
        return {
            id: `break-ghpr-${i}`,
            lat: -6.722 + Math.sin(angle) * radius,
            lng: 108.555 + Math.cos(angle) * radius,
            exposureCategory: cats[i % cats.length] ?? 'KATEGORI_2',
            animalType: animals[i % animals.length] ?? 'KUCING',
            kelurahan: kelurahans[i % kelurahans.length] ?? null,
            kecamatan: 'Kejaksan',
            createdAt: new Date(Date.now() - i * 7_200_000),
        };
    });
}

function makeSyntheticPaghbtbCases(count: number): PublicPaghbtbGeoPoint[] {
    const kelurahans = ['Argasunya', 'Kalijaga', 'Pegambiran', 'Kesambi'];
    const agents = [
        'ULAR_KOBRA',
        'ULAR_VIPER',
        'KALAJENGKING',
        'SINGKONG_KARET',
    ];
    const grades = ['LOKAL', 'SISTEMIK_RINGAN', 'SISTEMIK_BERAT'];
    return Array.from({ length: count }, (_, i) => {
        const angle = (i % 14) * ((Math.PI * 2) / 14);
        const radius = 0.006 + Math.floor(i / 14) * 0.003;
        const agentType = agents[i % agents.length] ?? 'ULAR_KOBRA';
        return {
            id: `break-paghbtb-${i}`,
            lat: -6.726 + Math.sin(angle) * radius,
            lng: 108.548 + Math.cos(angle) * radius,
            agentCategory:
                agentType === 'SINGKONG_KARET'
                    ? 'TUMBUHAN_JAMUR_BERACUN'
                    : 'HEWAN_BERBISA',
            agentType,
            envenomationGrade: grades[i % grades.length] ?? 'LOKAL',
            antivenomGiven: i % 2 === 0,
            kelurahan: kelurahans[i % kelurahans.length] ?? null,
            kecamatan: 'Harjamukti',
            createdAt: new Date(Date.now() - i * 10_800_000),
        };
    });
}

function makeSyntheticLeptoCases(count: number): PublicLeptoGeoPoint[] {
    const kelurahans = ['Pegambiran', 'Kejaksan', 'Kesambi', 'Harjamukti'];
    const classes = ['SUSPEK', 'PROBABLE', 'KONFIRMASI'];
    return Array.from({ length: count }, (_, i) => {
        const angle = (i % 12) * ((Math.PI * 2) / 12);
        const radius = 0.005 + Math.floor(i / 12) * 0.003;
        return {
            id: `break-lepto-${i}`,
            lat: -6.718 + Math.sin(angle) * radius,
            lng: 108.552 + Math.cos(angle) * radius,
            caseClass: classes[i % classes.length] ?? 'SUSPEK',
            isKlbAlert: i % 7 === 0,
            kelurahan: kelurahans[i % kelurahans.length] ?? null,
            kecamatan: 'Lemahwungkuk',
            createdAt: new Date(Date.now() - i * 14_400_000),
        };
    });
}

export function getLandingBreakFixture(
    mode: Exclude<LandingBreakMode, 'live'>,
    baseBranding: PublicPortalBranding,
): {
    cases: PublicCaseGeoPoint[];
    ghprCases: PublicGhprGeoPoint[];
    paghbtbCases: PublicPaghbtbGeoPoint[];
    leptoCases: PublicLeptoGeoPoint[];
    rabiesCenterPins: PublicRabiesCenterPin[];
    summary: PublicSurveillanceSummary;
    branding: PublicPortalBranding;
} {
    if (mode === 'empty') {
        return {
            cases: [],
            ghprCases: [],
            paghbtbCases: [],
            leptoCases: [],
            rabiesCenterPins: [],
            summary: {
                totalThisMonth: 0,
                peCompleted: 0,
                foggingActive: 0,
                closedCases: 0,
                topKecamatan: [],
                abjSummary: {
                    abjPercent: null,
                    zone: 'NO_DATA',
                    kelurahanReported: 0,
                    kelurahanTotal: 22,
                    housesInspected: 0,
                    periodLabel: 'Bulan ini',
                },
                ghprSummary: {
                    totalThisMonth: 0,
                    varGivenCount: 0,
                    sarGivenCount: 0,
                    kat3Count: 0,
                    observingOrCompleted: 0,
                    topKecamatan: [],
                    rabiesCenters: [],
                },
                paghbtbSummary: {
                    totalThisMonth: 0,
                    hewanBerbisaCount: 0,
                    tumbuhanBeracunCount: 0,
                    antivenomGivenCount: 0,
                    severeCount: 0,
                    topKecamatan: [],
                },
                leptoSummary: {
                    totalThisMonth: 0,
                    suspekCount: 0,
                    probableConfirmedCount: 0,
                    peCompletedCount: 0,
                    klbAlertCount: 0,
                    topKecamatan: [],
                },
            },
            branding: baseBranding,
        };
    }

    if (mode === 'one') {
        return {
            cases: makeSyntheticCases(1),
            ghprCases: makeSyntheticGhprCases(1),
            paghbtbCases: makeSyntheticPaghbtbCases(1),
            leptoCases: makeSyntheticLeptoCases(1),
            rabiesCenterPins: [
                {
                    id: 'rc-1',
                    name: 'RSUD Gunung Jati',
                    type: 'RUMAH_SAKIT',
                    lat: -6.731,
                    lng: 108.555,
                    address: 'Jl. Kesambi No. 56, Kota Cirebon',
                    phoneNumber: '(0231) 206330',
                },
            ],
            summary: {
                totalThisMonth: 1,
                peCompleted: 1,
                foggingActive: 1,
                closedCases: 1,
                topKecamatan: [{ kecamatan: 'Kejaksan', count: 1 }],
                abjSummary: {
                    abjPercent: 95.0,
                    zone: 'AMAN',
                    kelurahanReported: 1,
                    kelurahanTotal: 22,
                    housesInspected: 20,
                    periodLabel: 'Bulan ini',
                },
                ghprSummary: {
                    totalThisMonth: 1,
                    varGivenCount: 1,
                    sarGivenCount: 0,
                    kat3Count: 0,
                    observingOrCompleted: 1,
                    topKecamatan: [{ kecamatan: 'Kejaksan', count: 1 }],
                    rabiesCenters: [
                        {
                            id: 'rc-1',
                            name: 'RSUD Gunung Jati',
                            type: 'RUMAH_SAKIT',
                            address: 'Jl. Kesambi No. 56, Kota Cirebon',
                            district: 'Kesambi',
                            phoneNumber: '(0231) 206330',
                        },
                    ],
                },
                paghbtbSummary: {
                    totalThisMonth: 1,
                    hewanBerbisaCount: 1,
                    tumbuhanBeracunCount: 0,
                    antivenomGivenCount: 1,
                    severeCount: 0,
                    topKecamatan: [{ kecamatan: 'Harjamukti', count: 1 }],
                },
                leptoSummary: {
                    totalThisMonth: 1,
                    suspekCount: 1,
                    probableConfirmedCount: 0,
                    peCompletedCount: 1,
                    klbAlertCount: 0,
                    topKecamatan: [{ kecamatan: 'Lemahwungkuk', count: 1 }],
                },
            },
            branding: baseBranding,
        };
    }

    if (mode === 'thousands') {
        return {
            cases: makeSyntheticCases(300),
            ghprCases: makeSyntheticGhprCases(60),
            paghbtbCases: makeSyntheticPaghbtbCases(45),
            leptoCases: makeSyntheticLeptoCases(32),
            rabiesCenterPins: [
                {
                    id: 'rc-1',
                    name: 'RSUD Gunung Jati',
                    type: 'RUMAH_SAKIT',
                    lat: -6.731,
                    lng: 108.555,
                    address: 'Jl. Kesambi No. 56, Kota Cirebon',
                    phoneNumber: '(0231) 206330',
                },
            ],
            summary: {
                totalThisMonth: 128450,
                peCompleted: 94310,
                foggingActive: 18640,
                closedCases: 75670,
                topKecamatan: [
                    { kecamatan: 'Harjamukti', count: 42180 },
                    { kecamatan: 'Kesambi', count: 31940 },
                    { kecamatan: 'Lemahwungkuk', count: 24890 },
                ],
                abjSummary: {
                    abjPercent: 96.4,
                    zone: 'AMAN',
                    kelurahanReported: 22,
                    kelurahanTotal: 22,
                    housesInspected: 48200,
                    periodLabel: 'Bulan ini',
                },
                ghprSummary: {
                    totalThisMonth: 412,
                    varGivenCount: 368,
                    sarGivenCount: 74,
                    kat3Count: 129,
                    observingOrCompleted: 310,
                    topKecamatan: [
                        { kecamatan: 'Kesambi', count: 145 },
                        { kecamatan: 'Harjamukti', count: 112 },
                        { kecamatan: 'Kejaksan', count: 84 },
                    ],
                    rabiesCenters: [
                        {
                            id: 'rc-1',
                            name: 'RSUD Gunung Jati',
                            type: 'RUMAH_SAKIT',
                            address: 'Jl. Kesambi No. 56, Kota Cirebon',
                            district: 'Kesambi',
                            phoneNumber: '(0231) 206330',
                        },
                        {
                            id: 'rc-2',
                            name: 'Puskesmas Jalan Kembang',
                            type: 'PUSKESMAS',
                            address: 'Jl. Dr. Wahidin No. 24, Kota Cirebon',
                            district: 'Kejaksan',
                            phoneNumber: '(0231) 8800721',
                        },
                    ],
                },
                paghbtbSummary: {
                    totalThisMonth: 186,
                    hewanBerbisaCount: 142,
                    tumbuhanBeracunCount: 44,
                    antivenomGivenCount: 89,
                    severeCount: 19,
                    topKecamatan: [
                        { kecamatan: 'Harjamukti', count: 78 },
                        { kecamatan: 'Kesambi', count: 54 },
                        { kecamatan: 'Lemahwungkuk', count: 31 },
                    ],
                },
                leptoSummary: {
                    totalThisMonth: 94,
                    suspekCount: 62,
                    probableConfirmedCount: 32,
                    peCompletedCount: 71,
                    klbAlertCount: 3,
                    topKecamatan: [
                        { kecamatan: 'Lemahwungkuk', count: 36 },
                        { kecamatan: 'Harjamukti', count: 29 },
                        { kecamatan: 'Kejaksan', count: 18 },
                    ],
                },
            },
            branding: baseBranding,
        };
    }

    // mode === 'worst': realistic schema-backed upper bounds (brandingSchema max lengths + broken logo + high counts)
    return {
        cases: makeSyntheticCases(300),
        ghprCases: makeSyntheticGhprCases(40),
        paghbtbCases: makeSyntheticPaghbtbCases(35),
        leptoCases: makeSyntheticLeptoCases(28),
        rabiesCenterPins: [
            {
                id: 'rc-worst-1',
                name: 'RSUD Gunung Jati Pusat Rujukan Zoonosis & Rabies Center Terpadu Kota Cirebon',
                type: 'RUMAH_SAKIT',
                lat: -6.731,
                lng: 108.555,
                address:
                    'Jl. Kesambi No. 56, Kec. Kesambi, Kota Cirebon, Jawa Barat 45134',
                phoneNumber: '(0231) 206330',
            },
        ],
        summary: {
            totalThisMonth: 1248950,
            peCompleted: 982410,
            foggingActive: 148320,
            closedCases: 834090,
            topKecamatan: [
                {
                    kecamatan: 'Harjamukti Selatan Perbatasan Wilayah Timur',
                    count: 412890,
                },
                {
                    kecamatan: 'Lemahwungkuk Pesisir Pelabuhan Utara',
                    count: 318420,
                },
                {
                    kecamatan: 'Kejaksan Pusat Administrasi Kota',
                    count: 204115,
                },
            ],
            abjSummary: {
                abjPercent: 78.2,
                zone: 'RAWAN',
                kelurahanReported: 18,
                kelurahanTotal: 22,
                housesInspected: 12450,
                periodLabel: 'Bulan ini',
            },
            ghprSummary: {
                totalThisMonth: 28410,
                varGivenCount: 24100,
                sarGivenCount: 4120,
                kat3Count: 8930,
                observingOrCompleted: 19450,
                topKecamatan: [
                    {
                        kecamatan:
                            'Harjamukti Selatan Perbatasan Wilayah Timur',
                        count: 11200,
                    },
                    {
                        kecamatan: 'Kesambi Pusat Layanan Rujukan Regional',
                        count: 8410,
                    },
                ],
                rabiesCenters: [
                    {
                        id: 'rc-worst-1',
                        name: 'RSUD Gunung Jati Pusat Rujukan Zoonosis & Rabies Center Terpadu Kota Cirebon',
                        type: 'RUMAH_SAKIT',
                        address:
                            'Jl. Kesambi No. 56, Kec. Kesambi, Kota Cirebon, Jawa Barat 45134',
                        district: 'Kesambi',
                        phoneNumber: '(0231) 206330',
                    },
                ],
            },
            paghbtbSummary: {
                totalThisMonth: 16240,
                hewanBerbisaCount: 12910,
                tumbuhanBeracunCount: 3330,
                antivenomGivenCount: 6410,
                severeCount: 1820,
                topKecamatan: [
                    {
                        kecamatan:
                            'Harjamukti Selatan Perbatasan Wilayah Timur',
                        count: 7420,
                    },
                    {
                        kecamatan: 'Lemahwungkuk Pesisir Pelabuhan Utara',
                        count: 4980,
                    },
                ],
            },
            leptoSummary: {
                totalThisMonth: 9840,
                suspekCount: 6210,
                probableConfirmedCount: 3630,
                peCompletedCount: 7410,
                klbAlertCount: 142,
                topKecamatan: [
                    {
                        kecamatan: 'Lemahwungkuk Pesisir Pelabuhan Utara',
                        count: 4120,
                    },
                    {
                        kecamatan:
                            'Harjamukti Selatan Perbatasan Wilayah Timur',
                        count: 3290,
                    },
                ],
            },
        },
        branding: {
            title: 'VEKTORIS KOTA CIREBON SURVEILANS TERPADU',
            tagline:
                'Sistem Kewaspadaan Dini & Respons Cepat Demam Berdarah Dengue Terintegrasi',
            logoUrl: '/_break-ui-missing-logo.png',
            institutionName:
                'Dinas Kesehatan Pemerintah Daerah Kota Cirebon — Bidang P2P Surveilans Epidemiologi',
            emergencyHotline: '119 / (0231) 204-819 ext. 102',
            supportEmail:
                'surveilans.epidemiologi.p2p-terpadu@dinkes-kota-cirebon.example.org',
        },
    };
}
