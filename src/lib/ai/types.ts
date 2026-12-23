export type AiAlertCategory =
    | 'KLB_ANOMALY'
    | 'CLUSTER_MULTI'
    | 'STOCK_CRITICAL'
    | 'LOGISTICS_LOW'
    | 'SILENT_FACILITY'
    | 'SLA_RISK'
    | 'MULTI_HAZARD'
    | 'FOGGING_REBOUND'
    | 'VAR_DROPOUT'
    | 'CROSS_BORDER_SURGE'
    | 'DATA_QUALITY'
    | 'INPUT_DATA_ERROR'
    | 'SECURITY_ANOMALY';

export type AiAlertSeverity = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';

export type AiProgram = 'DBD' | 'GHPR' | 'PAGHBTB' | 'LEPTO' | 'ALL';

export type AiEntityType =
    | 'REPORT_RS'
    | 'REPORT_PE'
    | 'ABJ_SURVEY'
    | 'GHPR_REPORT'
    | 'PAGHBTB_REPORT'
    | 'LEPTO_REPORT'
    | 'FOGGING_CYCLE'
    | 'GHPR_SERUM_STOCK'
    | 'ASSET';

export type AiAlertStatus = 'ACTIVE' | 'ACKNOWLEDGED' | 'RESOLVED';

export type AiAlertFactor = {
    code: string;
    label: string;
    points?: number;
    detail?: string;
    field?: string;
    suggestion?: string;
};

export type AiAlertRecord = {
    id: string;
    alertKey: string;
    shortCode: string;
    category: AiAlertCategory;
    program: AiProgram;
    severity: AiAlertSeverity;
    entityType: AiEntityType | null;
    entityId: string | null;
    kelurahan: string | null;
    kecamatan?: string | null;
    institutionId: string | null;
    title: string;
    summary: string;
    factors: AiAlertFactor[];
    status: AiAlertStatus;
    notifiedAt: string | null;
    acknowledgedBy: string | null;
    acknowledgedAt: string | null;
    createdAt: string;
    updatedAt: string;
};

export type EarsLevel = 'NORMAL' | 'WATCH' | 'ALERT' | 'KLB_CANDIDATE';

export type EarsMetrics = {
    current: number;
    baselineMean: number;
    baselineStdDev: number;
    c1Threshold: number;
    c2Threshold: number;
    c3Value: number;
    c3Threshold: number;
    zScore: number;
    level: EarsLevel;
    triggeredBy: Array<'C1' | 'C2' | 'C3'>;
};

export type RiskCategory = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';

export type RiskFactor = {
    code: string;
    label: string;
    points: number;
    detail: string;
};

export type KelurahanRiskItem = {
    kelurahan: string;
    kecamatan: string | null;
    puskesmasId: string | null;
    program: AiProgram;
    score: number;
    category: RiskCategory;
    cases14d: number;
    latestAbj: number | null;
    activeClusterCount: number;
    severeCases14d: number;
    overdueSlaCount: number;
    ears: EarsMetrics;
    factors: RiskFactor[];
};

export type EndemicZone = 'BELOW_MEDIAN' | 'NORMAL' | 'WATCH' | 'ABOVE_P90';

export type EndemicChannelWeek = {
    epiWeek: number;
    p50: number;
    p75: number;
    p90: number;
    currentYearCount: number;
};

export type TrendDirection = 'NAIK' | 'STABIL' | 'TURUN';

export type TrendForecastPoint = {
    weekOffset: number;
    label: string;
    predicted: number;
    low: number;
    high: number;
};

export type EndemicChannelSeries = {
    program: AiProgram;
    currentEpiWeek: number;
    currentCount: number;
    endemicZone: EndemicZone;
    direction: TrendDirection;
    weeks: EndemicChannelWeek[];
    forecastWeeks: TrendForecastPoint[];
    projectedTotal30d: number;
};

export type SpatialClusterItem = {
    clusterId: string;
    program: Exclude<AiProgram, 'ALL'>;
    radiusMeters: number;
    windowDays: number;
    caseCount: number;
    kelurahan: string | null;
    kecamatan: string | null;
    institutionId: string | null;
    centerLat: number;
    centerLng: number;
    severity: AiAlertSeverity;
    firstCaseAt: string;
    lastCaseAt: string;
    reportIds: string[];
};

export type StockRiskLevel = 'NORMAL' | 'MEDIUM' | 'HIGH' | 'CRITICAL';

export type StockForecastItem = {
    institutionId: string;
    institutionName: string;
    productType: 'SAR' | 'VAR' | 'SABU';
    currentStock: number;
    minimumStock: number;
    dailyBurnRate: number;
    daysOfSupply: number | null;
    riskLevel: StockRiskLevel;
    expiringSoonCount: number;
    expiringSoonQty: number;
    nearestExpiryDate: string | null;
};

export type StockReallocationSuggestion = {
    productType: 'SAR' | 'VAR' | 'SABU';
    fromInstitutionId: string;
    fromInstitutionName: string;
    toInstitutionId: string;
    toInstitutionName: string;
    suggestedQty: number;
    donorRemainingDos: number;
    recipientCurrentDos: number;
    reason: string;
};

export type VectorLogisticsItem = {
    assetId: string;
    name: string;
    category: 'ABATE' | 'INSECTICIDE' | 'FOGGER' | 'OTHER';
    unit: string;
    institutionId: string;
    institutionName: string;
    currentStock: number;
    minimumStock: number;
    dailyBurnRate: number;
    daysOfSupply: number | null;
    riskLevel: StockRiskLevel;
};

export type VectorLogisticsForecast = {
    items: VectorLogisticsItem[];
    lowItemsCount: number;
    foggerReadyCount: number;
    estimatedMonthlyAbateKg: number;
    estimatedMonthlyInsecticideLiter: number;
    estimatedNextMonthBudgetIdr: number;
    projectedDbdCases30d: number;
    summary: string;
};

export type SilentFacilityFinding = {
    institutionId: string;
    institutionName: string;
    institutionType: 'RUMAH_SAKIT' | 'PUSKESMAS' | 'DINAS_KESEHATAN';
    program: AiProgram;
    avgPer14d90d: number;
    recent14dCount: number;
    dropPercent: number;
    surroundingCases14d: number;
    severity: AiAlertSeverity;
    reason: string;
};

export type SlaRiskFinding = {
    entityType: AiEntityType;
    entityId: string;
    reportNumber: string;
    program: Exclude<AiProgram, 'ALL'>;
    institutionId: string | null;
    reporterInstitutionId?: string | null;
    institutionName: string | null;
    kelurahan: string | null;
    stage: 'ACCEPT_24H' | 'PE_72H';
    elapsedHours: number;
    limitHours: number;
    predictedTotalHours: number;
    remainingHours: number;
    severity: AiAlertSeverity;
    reason: string;
};

export type MultiHazardFinding = {
    kelurahan: string;
    kecamatan: string | null;
    institutionId: string | null;
    latestAbj: number;
    dbdCases30d: number;
    dbdDeltaPercent: number;
    leptoCases30d: number;
    severity: AiAlertSeverity;
    recommendation: string;
};

export type FoggingReboundFinding = {
    reportRSId: string;
    foggingCycleId: string;
    kelurahan: string | null;
    institutionId: string | null;
    executedAt: string;
    newCasesAfterFogging: number;
    daysSinceFogging: number;
    latestAbj: number | null;
    severity: AiAlertSeverity;
    recommendation: string;
};

export type VarDropoutFinding = {
    ghprReportId: string;
    reportNumber: string;
    institutionId: string | null;
    reporterInstitutionId?: string | null;
    assignedPuskesmasId?: string | null;
    kelurahan: string | null;
    exposureCategory: string;
    nextDoseLabel: string;
    scheduledDate: string;
    riskScore: number;
    severity: AiAlertSeverity;
    reasons: string[];
};

export type CrossBorderSurgeFinding = {
    originCity: string;
    program: AiProgram;
    cases14d: number;
    threshold: number;
    severity: AiAlertSeverity;
    affectedKelurahan: string[];
    recommendation: string;
};

export type ContainerBreedingIntel = {
    kelurahan: string;
    kecamatan: string | null;
    institutionId: string | null;
    surveyCount: number;
    topContainers: Array<{
        type: string;
        label: string;
        positiveCount: number;
        location: 'INDOOR' | 'OUTDOOR' | 'MIXED';
        sharePercent: number;
    }>;
    psnAdvice: string;
};

export type FieldDataQualityFinding = {
    kind: 'ABJ_CONTRADICTION' | 'DUPLICATE_GPS';
    kelurahan: string | null;
    institutionId: string | null;
    entityType: AiEntityType | null;
    entityId: string | null;
    severity: AiAlertSeverity;
    title: string;
    detail: string;
};

export type InputErrorSeverity = 'CRITICAL_ERROR' | 'WARNING';

export type InputErrorAutoFix = {
    field: string;
    value: unknown;
    label: string;
};

export type InputErrorFinding = {
    code: string;
    severity: InputErrorSeverity;
    field: string;
    message: string;
    suggestion: string;
    autoFix?: InputErrorAutoFix;
};

export type PostInputErrorFinding = {
    entityType: AiEntityType;
    entityId: string;
    reportNumber: string;
    program: AiProgram;
    institutionId: string | null;
    assignedPuskesmasId?: string | null;
    kelurahan: string | null;
    severity: AiAlertSeverity;
    errorCodes: string[];
    fields: string[];
    summary: string;
    createdAt: string;
    editPath: string;
};

export type FacilityQualityScore = {
    institutionId: string;
    institutionName: string;
    totalReports90d: number;
    errorCount: number;
    wrongDataRejections: number;
    score: number; // 0-100
};

export type SecurityAnomalyFinding = {
    id: string;
    kind: 'OFF_HOURS_BULK_PII' | 'CROSS_BORDER_PIN_SPIKE' | 'MASS_EXPORT';
    severity: AiAlertSeverity;
    title: string;
    detail: string;
    count: number;
    detectedAt: string;
};

export type OpenWaWebhookHealth = {
    healthy: boolean;
    sessionStatus: string | null;
    lastEventAt: string | null;
    lastAckAt: string | null;
    warnings: string[];
};

export type CityAlertStatus = 'AMAN' | 'WASPADA' | 'SIAGA' | 'KLB / KRITIS';

export type ExecutiveSummary = {
    cityStatus: CityAlertStatus;
    headline: string;
    paragraphs: string[];
    recommendations24to72h: string[];
    waBriefingText: string;
};

export type PriorityActionItem = {
    id: string;
    rank: number;
    title: string;
    subtitle: string;
    severity: AiAlertSeverity;
    category: AiAlertCategory | 'ROUTING' | 'CLINICAL';
    href: string;
    ctaLabel: string;
    program: AiProgram;
};

export type AiRadarSnapshot = {
    version: 1;
    generatedAt: string;
    sweepDurationMs: number;
    cityStatus: CityAlertStatus;
    activeAlertCount: number;
    criticalAlertCount: number;
    kelurahanRisks: KelurahanRiskItem[];
    endemicChannels: {
        DBD: EndemicChannelSeries;
        GHPR: EndemicChannelSeries;
        PAGHBTB: EndemicChannelSeries;
        LEPTO: EndemicChannelSeries;
    };
    clusters: SpatialClusterItem[];
    stockForecasts: StockForecastItem[];
    stockReallocations: StockReallocationSuggestion[];
    vectorLogistics: VectorLogisticsForecast;
    silentFacilities: SilentFacilityFinding[];
    slaRisks: SlaRiskFinding[];
    multiHazards: MultiHazardFinding[];
    foggingRebounds: FoggingReboundFinding[];
    varDropouts: VarDropoutFinding[];
    crossBorderSurges: CrossBorderSurgeFinding[];
    containerIntel: ContainerBreedingIntel[];
    dataQualityFindings: FieldDataQualityFinding[];
    inputErrorFindings: PostInputErrorFinding[];
    facilityQualityScores: FacilityQualityScore[];
    autoRoutingSuggestions: Array<
        AutoRoutingSuggestion & {
            reportId: string;
            reportNumber: string;
            program: Exclude<AiProgram, 'ALL'>;
            currentKelurahan: string | null;
            currentPuskesmasId: string | null;
        }
    >;
    securityAnomalies: SecurityAnomalyFinding[];
    puskesmasKelurahanMap?: Record<string, string[]>;
    webhookHealth: OpenWaWebhookHealth;
    executiveSummary: ExecutiveSummary;
    rolePriorities: Record<
        | 'SUPER_ADMIN'
        | 'DINKES'
        | 'DINKES_LINSEK'
        | 'DKPPP'
        | 'PUSKESMAS'
        | 'RUMAH_SAKIT',
        PriorityActionItem[]
    >;
};

export type TriageDuplicateCandidate = {
    similarityScore: number;
    reportNumberMasked: string;
    admissionDate: string | null;
    isCrossFacility: boolean;
    matchType: 'EXACT_NIK_HASH' | 'FUZZY_NAME';
    reportId?: string; // omitted for cross-facility matches (UU PDP)
};

export type ClinicalWarningAssessment = {
    level: 'NONE' | 'WATCH' | 'HIGH' | 'CRITICAL';
    score: number;
    badges: string[];
    findings: Array<{
        code: string;
        severity: AiAlertSeverity;
        message: string;
        recommendation: string;
    }>;
};

export type CoordinateValidationResult = {
    isValid: boolean;
    issue:
        | 'NONE'
        | 'NULL_ISLAND'
        | 'SWAPPED_LAT_LNG'
        | 'MISSING_MINUS_SIGN'
        | 'OUT_OF_POLYGON'
        | 'OUT_OF_REGION';
    message: string | null;
    detectedKelurahan: string | null;
    detectedKecamatan: string | null;
    distanceMeters: number | null;
    autoFixLat?: number;
    autoFixLng?: number;
    autoFixLabel?: string;
};

export type AutoRoutingSuggestion = {
    kelurahan: string;
    kecamatan: string | null;
    puskesmasId: string | null;
    puskesmasName: string | null;
    confidencePercent: number;
    reasons: string[];
};

export type TriageResponse = {
    ok: true;
    durationMs: number;
    duplicates: TriageDuplicateCandidate[];
    clinical: ClinicalWarningAssessment;
    coordinate: CoordinateValidationResult | null;
    autoRouting: AutoRoutingSuggestion | null;
    inputErrors: InputErrorFinding[];
    wilayahErrors: InputErrorFinding[];
};

export type PeDecisionAdvice = {
    decision: 'FOGGING_FOKUS_2_SIKLUS' | 'PSN_3M_PLUS_ABATISASI';
    confidenceLabel: 'Tinggi' | 'Sedang';
    reasons: string[];
    conclusionDraft: string;
    recommendationDraft: string;
};
