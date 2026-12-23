import { relations, sql } from 'drizzle-orm';
import {
    type AnyPgColumn,
    boolean,
    customType,
    doublePrecision,
    index,
    integer,
    jsonb,
    numeric,
    pgEnum,
    pgTable,
    text,
    timestamp,
    unique,
    uniqueIndex,
    uuid,
} from 'drizzle-orm/pg-core';
import type {
    ContainerBreakdownMap,
    PremiseContainerDetail,
} from '@/lib/abj-calculator';
import type { BoundaryGeoJson } from '@/lib/geo/boundary-schema';

const bytea = customType<{
    data: Buffer;
    driverData: Buffer | Uint8Array | string;
}>({
    dataType() {
        return 'bytea';
    },
    toDriver(value: Buffer): Buffer {
        return value;
    },
    fromDriver(value: Buffer | Uint8Array | string): Buffer {
        if (Buffer.isBuffer(value)) return value;
        if (value instanceof Uint8Array) return Buffer.from(value);
        if (typeof value === 'string') {
            if (value.startsWith('\\x')) {
                return Buffer.from(value.slice(2), 'hex');
            }
            return Buffer.from(value, 'base64');
        }
        return Buffer.alloc(0);
    },
});

const id = () => uuid('id').primaryKey().defaultRandom();
const createdAt = () =>
    timestamp('created_at', { withTimezone: true }).notNull().defaultNow();
const updatedAt = () =>
    timestamp('updated_at', { withTimezone: true })
        .notNull()
        .defaultNow()
        .$onUpdate(() => new Date());

export const userRole = pgEnum('UserRole', [
    'ADMIN',
    'DINKES',
    'PUSKESMAS',
    'RUMAH_SAKIT',
]);
export const programScope = pgEnum('ProgramScope', [
    'ALL',
    'ARBOVIROSIS',
    'ZOONOSIS',
    'PAGHBTB',
]);
/**
 * Account lifecycle, separate from `isActive`. `isActive` already means
 * "disabled by an administrator"; folding "waiting for approval" into it would
 * make the two states indistinguishable in the UI and unevaluable in the gate.
 */
export const accountStatus = pgEnum('AccountStatus', [
    'PENDING',
    'APPROVED',
    'REJECTED',
]);
export const institutionType = pgEnum('InstitutionType', [
    'RUMAH_SAKIT',
    'PUSKESMAS',
    'DINAS_KESEHATAN',
]);
export const caseType = pgEnum('CaseType', [
    'DENGUE',
    'SUSPECTED_DENGUE',
    'DHF',
    'DSS',
]);
export const gender = pgEnum('Gender', ['L', 'P']);
export const reportRSStatus = pgEnum('ReportRSStatus', [
    'DRAFT',
    'SUBMITTED',
    'CROSS_BORDER_PENDING',
    'ARCHIVED_CROSS_BORDER',
    'ASSIGNED',
    'ASSIGNED_ACCEPTED',
    'PUSKESMAS_REJECTED',
    'PE_IN_PROGRESS',
    'PE_COMPLETED',
    'VERIFIED',
    'FOGGING_REQUIRED',
    'SIKLUS_1_DONE',
    'SIKLUS_2_SCHEDULED',
    'SIKLUS_2_DONE',
    'CLOSED',
    'REJECTED',
]);
export const reportPEStatus = pgEnum('ReportPEStatus', [
    'DRAFT',
    'SUBMITTED',
    'VERIFIED',
    'REJECTED',
]);
export const taskStatus = pgEnum('TaskStatus', [
    'PENDING',
    'IN_PROGRESS',
    'COMPLETED',
    'OVERDUE',
]);
export const taskPriority = pgEnum('TaskPriority', [
    'LOW',
    'NORMAL',
    'HIGH',
    'CRITICAL',
]);
export const requestStatus = pgEnum('RequestStatus', [
    'PENDING',
    'APPROVED',
    'REJECTED',
]);
export const riskLevel = pgEnum('RiskLevel', [
    'LOW',
    'MEDIUM',
    'HIGH',
    'CRITICAL',
]);
export const entityType = pgEnum('EntityType', [
    'REPORT_RS',
    'REPORT_PE',
    'PE_TASK',
    'KOREKSI_WILAYAH',
    'USER',
    'INSTITUTION',
    'ABJ_SURVEY',
    'GHPR_REPORT',
    'GHPR_SERUM_STOCK',
    'PAGHBTB_REPORT',
    'LEPTO_REPORT',
]);

export const ghprReportStatus = pgEnum('GhprReportStatus', [
    'DRAFT',
    'SUBMITTED',
    'CROSS_BORDER_PENDING',
    'ARCHIVED_CROSS_BORDER',
    'ASSIGNED',
    'ACCEPTED',
    'PUSKESMAS_REJECTED',
    'IN_FOLLOW_UP',
    'FOLLOW_UP_COMPLETED',
    'VERIFIED',
    'CLOSED',
    'REJECTED',
]);

export const ghprAnimalType = pgEnum('GhprAnimalType', [
    'ANJING',
    'KUCING',
    'MONYET',
    'KELELAWAR',
    'MUSANG',
    'RUBAH',
    'LAINNYA',
]);

export const ghprAnimalOwnership = pgEnum('GhprAnimalOwnership', [
    'PELIHARAAN',
    'LIAR',
]);

export const ghprExposureCategory = pgEnum('GhprExposureCategory', [
    'KATEGORI_1',
    'KATEGORI_2',
    'KATEGORI_3',
]);

export const ghprVarRegimen = pgEnum('GhprVarRegimen', [
    'ZAGREB_211',
    'ESSEN_5',
    'ESSEN_4',
    'INTRADERMAL_222',
    'BOOSTER',
    'NONE',
    'CUSTOM',
]);

export const ghprDoseStatus = pgEnum('GhprDoseStatus', [
    'SCHEDULED',
    'COMPLETED',
    'STOPPED_HEALTHY_HPR',
    'MISSED',
    'NOT_REQUIRED',
]);

export const ghprObservationResult = pgEnum('GhprObservationResult', [
    'NOT_STARTED',
    'OBSERVING',
    'HEALTHY_14D',
    'RABIES_SYMPTOMS',
    'DIED',
    'ESCAPED_LOST',
]);

export const ghprPatientOutcome = pgEnum('GhprPatientOutcome', [
    'MONITORING',
    'RECOVERED_COMPLETED',
    'SUSPECT_LYSSA',
    'DIED_RABIES',
    'LOST_TO_FOLLOW_UP',
]);
export const paghbtbReportStatus = pgEnum('PaghbtbReportStatus', [
    'DRAFT',
    'SUBMITTED',
    'CROSS_BORDER_PENDING',
    'ARCHIVED_CROSS_BORDER',
    'ASSIGNED',
    'ACCEPTED',
    'PUSKESMAS_REJECTED',
    'IN_FOLLOW_UP',
    'FOLLOW_UP_COMPLETED',
    'VERIFIED',
    'CLOSED',
    'REJECTED',
]);
export const paghbtbAgentCategory = pgEnum('PaghbtbAgentCategory', [
    'HEWAN_BERBISA',
    'TUMBUHAN_JAMUR_BERACUN',
]);
export const paghbtbExposureMechanism = pgEnum('PaghbtbExposureMechanism', [
    'GIGITAN',
    'SENGATAN',
    'SEMBURAN_BISA',
    'TERTELAN_KONSUMSI',
    'KONTAK_KULIT_MUKOSA',
    'LAINNYA',
]);
export const paghbtbCarePlan = pgEnum('PaghbtbCarePlan', [
    'RAWAT_JALAN',
    'RAWAT_INAP',
    'APS',
    'RUJUK',
    'OBSERVASI_IGD',
]);
export const paghbtbOutcome = pgEnum('PaghbtbOutcome', [
    'MASIH_DIRAWAT',
    'SEMBUH',
    'DIRUJUK',
    'APS',
    'CACAT_DISABILITAS',
    'MENINGGAL',
]);
export const leptoReportStatus = pgEnum('LeptoReportStatus', [
    'DRAFT',
    'SUBMITTED',
    'CROSS_BORDER_PENDING',
    'ARCHIVED_CROSS_BORDER',
    'ASSIGNED',
    'ACCEPTED',
    'PUSKESMAS_REJECTED',
    'IN_FOLLOW_UP',
    'FOLLOW_UP_COMPLETED',
    'VERIFIED',
    'CLOSED',
    'REJECTED',
]);
export const leptoCaseClass = pgEnum('LeptoCaseClass', [
    'SUSPEK',
    'PROBABLE',
    'KONFIRMASI',
]);
export const leptoOccupation = pgEnum('LeptoOccupation', [
    'PETANI',
    'LABORATORIUM',
    'VETERINARIAN',
    'PETERNAK',
    'PETUGAS_KEBERSIHAN',
    'LAINNYA',
]);
export const leptoOutcome = pgEnum('LeptoOutcome', [
    'MASIH_DIRAWAT',
    'SEMBUH',
    'SAKIT_RS',
    'SAKIT_KLINIK',
    'SAKIT_RUMAH',
    'MENINGGAL',
]);
export const leptoSpecimenType = pgEnum('LeptoSpecimenType', [
    'SERUM_DARAH',
    'URINE',
]);
export const leptoHygieneFrequency = pgEnum('LeptoHygieneFrequency', [
    'YA',
    'KADANG_KADANG',
    'TIDAK_PERNAH',
]);
export const leptoWeeklyStatus = pgEnum('LeptoWeeklyStatus', [
    'DRAFT',
    'SUBMITTED',
    'VERIFIED',
    'REJECTED',
]);
export const abjSurveyCategory = pgEnum('AbjSurveyCategory', [
    'PJB_RUTIN',
    'G1R1J',
    'TTU',
    'PT',
    'TPP',
    'SURVEI_KHUSUS',
]);
export const abjInputMode = pgEnum('AbjInputMode', ['REKAP', 'DETAIL']);
export const abjSurveyStatus = pgEnum('AbjSurveyStatus', [
    'DRAFT',
    'SUBMITTED',
    'VERIFIED',
    'REJECTED',
]);
export const abjBuildingType = pgEnum('AbjBuildingType', [
    'RUMAH',
    'SEKOLAH',
    'TEMPAT_IBADAH',
    'PASAR',
    'KANTOR',
    'FASYANKES',
    'HOTEL_PENGINAPAN',
    'TERMINAL_STASIUN',
    'PERUSAHAAN_PT',
    'PABRIK_INDUSTRI',
    'GUDANG_WORKSHOP',
    'RESTORAN_RM',
    'DEPOT_AIR',
    'KANTIN_TPP',
    'KATERING_TPP',
    'TTU_LAINNYA',
]);
export const eventType = pgEnum('EventType', [
    'REPORT_CREATED',
    'REPORT_UPDATED',
    'REPORT_DELETED',
    'STATUS_CHANGE',
    'VERIFICATION',
    'CORRECTION',
    'ASSIGNMENT',
    'PE_TASK_CREATED',
    'NOTIFICATION_SENT',
    'COMMENT',
    'ATTACHMENT',
    'INVESTIGATION_STARTED',
    'FINDINGS_RECORDED',
    'DUE_DATE_UPDATED',
    'PRIORITY_UPDATED',
    'KOREKSI_REQUESTED',
    'KOREKSI_SUBMITTED',
    'KOREKSI_APPROVED',
    'KOREKSI_REJECTED',
]);
export const eventCategory = pgEnum('EventCategory', [
    'STATUS',
    'VERIFICATION',
    'ADMINISTRATION',
    'INVESTIGATION',
    'SYSTEM',
]);

export const institutions = pgTable(
    'institutions',
    {
        id: id(),
        name: text('name').notNull(),
        type: institutionType('type').notNull(),
        address: text('address'),
        province: text('province'),
        city: text('city'),
        district: text('district'),
        subDistrict: text('sub_district'),
        village: text('village'),
        phoneNumber: text('phone_number'),
        phone: text('phone'),
        latitude: doublePrecision('latitude'),
        longitude: doublePrecision('longitude'),
        kelurahanList: text('kelurahan_list')
            .array()
            .notNull()
            .default(sql`'{}'::text[]`),
        isRabiesCenter: boolean('is_rabies_center').notNull().default(false),
        isActive: boolean('is_active').notNull().default(true),
        createdAt: createdAt(),
        updatedAt: updatedAt(),
    },
    (t) => [index('institutions_type_idx').on(t.type)],
);

export const users = pgTable(
    'users',
    {
        id: id(),
        email: text('email').notNull().unique(),
        emailVerified: boolean('email_verified').notNull().default(false),
        username: text('username').unique(),
        displayUsername: text('display_username'),
        name: text('name').notNull(),
        image: text('image'),
        role: userRole('role').notNull().default('PUSKESMAS'),
        roleProfile: text('role_profile'),
        roleProfiles: text('role_profiles').array(),
        customPermissions: text('custom_permissions').array(),
        programScope: programScope('program_scope').notNull().default('ALL'),
        institutionId: uuid('institution_id').references(
            () => institutions.id,
            {
                onDelete: 'set null',
            },
        ),
        isActive: boolean('is_active').notNull().default(true),
        actAsDinkes: boolean('act_as_dinkes').notNull().default(false),
        whatsappPhone: text('whatsapp_phone'),
        whatsappOptIn: boolean('whatsapp_opt_in').notNull().default(true),
        /**
         * Existing rows predate approval and were created by an administrator,
         * so the default is APPROVED. Public sign-up sets PENDING explicitly.
         */
        status: accountStatus('status').notNull().default('APPROVED'),
        createdAt: createdAt(),
        updatedAt: updatedAt(),
    },
    (t) => [
        index('users_email_idx').on(t.email),
        index('users_institution_idx').on(t.institutionId),
        index('users_status_idx').on(t.status),
    ],
);

export const sessions = pgTable(
    'sessions',
    {
        id: id(),
        expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
        token: text('token').notNull().unique(),
        ipAddress: text('ip_address'),
        userAgent: text('user_agent'),
        userId: uuid('user_id')
            .notNull()
            .references(() => users.id, { onDelete: 'cascade' }),
        createdAt: createdAt(),
        updatedAt: updatedAt(),
    },
    (t) => [index('sessions_user_idx').on(t.userId)],
);

export const accounts = pgTable(
    'accounts',
    {
        id: id(),
        accountId: text('account_id').notNull(),
        providerId: text('provider_id').notNull(),
        userId: uuid('user_id')
            .notNull()
            .references(() => users.id, { onDelete: 'cascade' }),
        accessToken: text('access_token'),
        refreshToken: text('refresh_token'),
        idToken: text('id_token'),
        accessTokenExpiresAt: timestamp('access_token_expires_at', {
            withTimezone: true,
        }),
        refreshTokenExpiresAt: timestamp('refresh_token_expires_at', {
            withTimezone: true,
        }),
        scope: text('scope'),
        password: text('password'),
        createdAt: createdAt(),
        updatedAt: updatedAt(),
    },
    (t) => [index('accounts_user_idx').on(t.userId)],
);

export const verifications = pgTable(
    'verifications',
    {
        id: id(),
        identifier: text('identifier').notNull(),
        value: text('value').notNull(),
        expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
        createdAt: createdAt(),
        updatedAt: updatedAt(),
    },
    (t) => [index('verifications_identifier_idx').on(t.identifier)],
);

export const reportsRS = pgTable(
    'reports_rs',
    {
        id: id(),
        reportNumber: text('report_number').notNull().unique(),
        patientNameEncrypted: text('patient_name_encrypted').notNull(),
        patientNikEncrypted: text('patient_nik_encrypted'),
        // Keyed hash of the NIK so exact lookups stay possible without
        // decrypting (or indexing) plaintext. See src/lib/crypto.ts.
        patientNikHash: text('patient_nik_hash'),
        patientBirthDate: timestamp('patient_birth_date', {
            withTimezone: true,
        }),
        patientAddressEncrypted: text('patient_address_encrypted').notNull(),
        patientAge: integer('patient_age').notNull(),
        patientGender: gender('patient_gender').notNull(),
        caseType: caseType('case_type').notNull(),
        // Ciphertext like the other patient identifiers: this is a contact
        // number for a named dengue patient, and it was the one PII column
        // still sitting in the clear (renamed so no plaintext value can be
        // mistaken for encrypted after the migration).
        phoneNumberEncrypted: text('phone_number_encrypted'),
        initialDiagnosis: text('initial_diagnosis'),
        finalDiagnosis: text('final_diagnosis'),
        symptomOnsetDate: timestamp('symptom_onset_date', {
            withTimezone: true,
        }),
        admissionDate: timestamp('admission_date', {
            withTimezone: true,
        }).notNull(),
        diagnosisDate: timestamp('diagnosis_date', { withTimezone: true }),
        dischargeDate: timestamp('discharge_date', { withTimezone: true }),
        dischargeStatus: text('discharge_status'),
        fever: text('fever'),
        bleeding: text('bleeding'),
        tourniquetTest: text('tourniquet_test'),
        hepatomegaly: text('hepatomegaly'),
        shock: text('shock'),
        plateletCount: integer('platelet_count'),
        hematocrit: numeric('hematocrit', { precision: 5, scale: 2 }),
        dengueBlot: text('dengue_blot'),
        igg: text('igg'),
        igm: text('igm'),
        diagnosis: text('diagnosis'),
        kota: text('kota'),
        provinsi: text('provinsi'),
        kelurahan: text('kelurahan'),
        kecamatan: text('kecamatan'),
        rt: text('rt'),
        rw: text('rw'),
        latitude: doublePrecision('latitude'),
        longitude: doublePrecision('longitude'),
        clusterId: uuid('cluster_id'),
        sourceType: text('source_type').notNull().default('RS'),
        sourceInstitutionId: uuid('source_institution_id').references(
            () => institutions.id,
            { onDelete: 'set null' },
        ),
        sourceFacilityName: text('source_facility_name'),
        crossBorderTargetCity: text('cross_border_target_city'),
        crossBorderNotes: text('cross_border_notes'),
        assignedAt: timestamp('assigned_at', { withTimezone: true }),
        acceptedAt: timestamp('accepted_at', { withTimezone: true }),
        institutionId: uuid('institution_id')
            .notNull()
            .references(() => institutions.id),
        assignedPuskesmasId: uuid('assigned_puskesmas_id').references(
            () => institutions.id,
        ),
        createdById: uuid('created_by_id')
            .notNull()
            .references(() => users.id),
        assignedToId: uuid('assigned_to_id').references(() => users.id),
        updatedById: uuid('updated_by_id').references(() => users.id),
        status: reportRSStatus('status').notNull().default('DRAFT'),
        createdAt: createdAt(),
        updatedAt: updatedAt(),
        puskesmasReviewedAt: timestamp('puskesmas_reviewed_at', {
            withTimezone: true,
        }),
        rejectionReason: text('rejection_reason'),
        rejectionCategory: text('rejection_category'),
        rejectedBy: uuid('rejected_by'),
    },
    (t) => [
        index('reports_rs_institution_idx').on(t.institutionId),
        index('reports_rs_assigned_idx').on(t.assignedPuskesmasId),
        index('reports_rs_status_idx').on(t.status),
        index('reports_rs_updated_at_idx').on(t.updatedAt),
        index('reports_rs_nik_hash_idx').on(t.patientNikHash),
    ],
);

export const reportsPE = pgTable(
    'reports_pe',
    {
        id: id(),
        reportRSId: uuid('report_rs_id')
            .notNull()
            .unique()
            .references(() => reportsRS.id, { onDelete: 'cascade' }),
        institutionId: uuid('institution_id')
            .notNull()
            .references(() => institutions.id),
        peDate: timestamp('pe_date', { withTimezone: true }).notNull(),
        investigationDate: timestamp('investigation_date', {
            withTimezone: true,
        }),
        investigatorName: text('investigator_name'),
        officerName: text('officer_name').notNull(),
        officerId: uuid('officer_id')
            .notNull()
            .references(() => users.id),
        createdById: uuid('created_by_id').references(() => users.id),
        updatedById: uuid('updated_by_id').references(() => users.id),
        houseIndex: numeric('house_index', { precision: 5, scale: 2 }),
        containerIndex: numeric('container_index', { precision: 5, scale: 2 }),
        breteauIndex: numeric('breteau_index', { precision: 5, scale: 2 }),
        abj: numeric('abj', { precision: 5, scale: 2 }),
        housesInspected: integer('houses_inspected').notNull().default(0),
        housesPositive: integer('houses_positive').notNull().default(0),
        containersInspected: integer('containers_inspected')
            .notNull()
            .default(0),
        containersPositive: integer('containers_positive').notNull().default(0),
        otherFeverCasesCount: integer('other_fever_cases_count')
            .notNull()
            .default(0),
        transmissionRisk: text('transmission_risk'),
        foggingRecommended: boolean('fogging_recommended')
            .notNull()
            .default(false),
        respondentName: text('respondent_name'),
        respondentRelation: text('respondent_relation'),
        travelHistory14d: text('travel_history_14d'),
        rt: text('rt'),
        rw: text('rw'),
        officerNip: text('officer_nip'),
        headOfPuskesmasName: text('head_of_puskesmas_name'),
        headOfPuskesmasNip: text('head_of_puskesmas_nip'),
        sourceInvestigationDone: boolean('source_investigation_done'),
        sourceLocation: text('source_location'),
        formData: jsonb('form_data'),
        conclusion: text('conclusion'),
        recommendation: text('recommendation'),
        version: integer('version').notNull().default(1),
        status: reportPEStatus('status').notNull().default('DRAFT'),
        createdAt: createdAt(),
        updatedAt: updatedAt(),
    },
    (t) => [
        index('reports_pe_report_rs_idx').on(t.reportRSId),
        index('reports_pe_institution_idx').on(t.institutionId),
    ],
);

export const peTasks = pgTable(
    'pe_tasks',
    {
        id: id(),
        reportPEId: uuid('report_pe_id')
            .notNull()
            .references(() => reportsPE.id, { onDelete: 'cascade' }),
        assignedPuskesmasId: uuid('assigned_puskesmas_id'),
        assignedUserId: uuid('assigned_user_id').references(() => users.id),
        createdById: uuid('created_by_id')
            .notNull()
            .references(() => users.id),
        status: taskStatus('status').notNull().default('PENDING'),
        priority: taskPriority('priority').notNull().default('NORMAL'),
        dueDate: timestamp('due_date', { withTimezone: true }).notNull(),
        completedAt: timestamp('completed_at', { withTimezone: true }),
        notes: text('notes'),
        createdAt: createdAt(),
        updatedAt: updatedAt(),
    },
    (t) => [
        index('pe_tasks_report_pe_idx').on(t.reportPEId),
        index('pe_tasks_assigned_user_idx').on(t.assignedUserId),
        index('pe_tasks_status_idx').on(t.status),
    ],
);

export const assets = pgTable(
    'assets',
    {
        id: id(),
        name: text('name').notNull(),
        code: text('code').notNull().unique(),
        category: text('category').notNull(),
        unit: text('unit').notNull(),
        currentStock: integer('current_stock').notNull().default(0),
        minimumStock: integer('minimum_stock').notNull().default(10),
        institutionId: uuid('institution_id')
            .notNull()
            .references(() => institutions.id),
        createdById: uuid('created_by_id')
            .notNull()
            .references(() => users.id),
        isActive: boolean('is_active').notNull().default(true),
        createdAt: createdAt(),
        updatedAt: updatedAt(),
    },
    (t) => [
        index('assets_code_idx').on(t.code),
        index('assets_institution_idx').on(t.institutionId),
    ],
);

export const assetRequests = pgTable(
    'asset_requests',
    {
        id: id(),
        assetId: uuid('asset_id')
            .notNull()
            .references(() => assets.id),
        institutionId: uuid('institution_id')
            .notNull()
            .references(() => institutions.id),
        quantity: integer('quantity').notNull(),
        status: requestStatus('status').notNull().default('PENDING'),
        requestedById: uuid('requested_by_id')
            .notNull()
            .references(() => users.id),
        requestedAt: timestamp('requested_at', { withTimezone: true })
            .notNull()
            .defaultNow(),
        approvedAt: timestamp('approved_at', { withTimezone: true }),
        approvedById: uuid('approved_by_id').references(() => users.id),
        notes: text('notes'),
    },
    (t) => [
        index('asset_requests_asset_idx').on(t.assetId),
        index('asset_requests_institution_idx').on(t.institutionId),
        index('asset_requests_status_idx').on(t.status),
    ],
);

export const assetTransactions = pgTable(
    'asset_transactions',
    {
        id: id(),
        assetId: uuid('asset_id')
            .notNull()
            .references(() => assets.id),
        type: text('type').notNull(),
        quantity: integer('quantity').notNull(),
        reference: text('reference'),
        notes: text('notes'),
        createdAt: createdAt(),
    },
    (t) => [index('asset_transactions_asset_idx').on(t.assetId)],
);

export const riskPredictions = pgTable(
    'risk_predictions',
    {
        id: id(),
        modelType: text('model_type').notNull(),
        predictionData: jsonb('prediction_data').notNull(),
        riskLevel: text('risk_level').notNull(),
        confidence: numeric('confidence', { precision: 5, scale: 4 }).notNull(),
        createdById: uuid('created_by_id')
            .notNull()
            .references(() => users.id),
        modelVersion: text('model_version'),
        featuresUsed: jsonb('features_used'),
        targetId: text('target_id').notNull(),
        targetType: text('target_type').notNull(),
        createdAt: createdAt(),
        updatedAt: updatedAt(),
    },
    (t) => [
        index('risk_predictions_model_type_idx').on(t.modelType),
        index('risk_predictions_target_idx').on(t.targetId, t.targetType),
        index('risk_predictions_risk_level_idx').on(t.riskLevel),
        index('risk_predictions_created_at_idx').on(t.createdAt),
    ],
);

export const dataQualityAlerts = pgTable(
    'data_quality_alerts',
    {
        id: id(),
        type: text('type').notNull(),
        severity: text('severity').notNull(),
        description: text('description').notNull(),
        reportId: text('report_id'),
        institution: text('institution'),
        isResolved: boolean('is_resolved').notNull().default(false),
        resolvedAt: timestamp('resolved_at', { withTimezone: true }),
        createdAt: createdAt(),
    },
    (t) => [index('data_quality_alerts_resolved_idx').on(t.isResolved)],
);

export const notifications = pgTable(
    'notifications',
    {
        id: id(),
        userId: uuid('user_id')
            .notNull()
            .references(() => users.id, { onDelete: 'cascade' }),
        title: text('title').notNull(),
        message: text('message').notNull(),
        type: text('type').notNull(),
        entityType: text('entity_type'),
        entityId: text('entity_id'),
        isRead: boolean('is_read').notNull().default(false),
        readAt: timestamp('read_at', { withTimezone: true }),
        createdAt: createdAt(),
    },
    (t) => [
        index('notifications_user_idx').on(t.userId),
        index('notifications_is_read_idx').on(t.isRead),
        // One SLA breach notice per report per user per day. Declared here so
        // `generate` sees it; the worker relies on it to dedupe safely under
        // concurrency instead of a check-then-insert.
        uniqueIndex('notifications_sla_once_per_day')
            .on(
                t.userId,
                t.entityId,
                t.type,
                // The zone is pinned: `date_trunc` on a timestamptz reads the
                // session timezone, so it is not IMMUTABLE and Postgres refuses
                // it in an index until the value no longer depends on the session.
                sql`date_trunc('day', ${t.createdAt} AT TIME ZONE 'Asia/Jakarta')`,
            )
            .where(sql`${t.type} = 'SLA_BREACH'`),
    ],
);

export const conversations = pgTable('conversations', {
    id: id(),
    name: text('name'),
    type: text('type').notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
});

export const conversationUsers = pgTable(
    'conversation_users',
    {
        id: id(),
        conversationId: uuid('conversation_id')
            .notNull()
            .references(() => conversations.id, { onDelete: 'cascade' }),
        userId: uuid('user_id')
            .notNull()
            .references(() => users.id, { onDelete: 'cascade' }),
        joinedAt: timestamp('joined_at', { withTimezone: true })
            .notNull()
            .defaultNow(),
    },
    (t) => [
        unique('conversation_users_conversation_user_key').on(
            t.conversationId,
            t.userId,
        ),
        index('conversation_users_user_idx').on(t.userId),
    ],
);

export const messages = pgTable(
    'messages',
    {
        id: id(),
        conversationId: uuid('conversation_id')
            .notNull()
            .references(() => conversations.id, { onDelete: 'cascade' }),
        senderId: uuid('sender_id')
            .notNull()
            .references(() => users.id),
        content: text('content').notNull(),
        isRead: boolean('is_read').notNull().default(false),
        readAt: timestamp('read_at', { withTimezone: true }),
        createdAt: createdAt(),
    },
    (t) => [
        index('messages_conversation_idx').on(t.conversationId),
        index('messages_sender_idx').on(t.senderId),
    ],
);

export const comments = pgTable(
    'comments',
    {
        id: id(),
        reportRSId: uuid('report_rs_id')
            .notNull()
            .references(() => reportsRS.id, { onDelete: 'cascade' }),
        userId: uuid('user_id')
            .notNull()
            .references(() => users.id),
        content: text('content').notNull(),
        createdAt: createdAt(),
        updatedAt: updatedAt(),
    },
    (t) => [
        index('comments_report_rs_idx').on(t.reportRSId),
        index('comments_user_idx').on(t.userId),
    ],
);

export const auditLogs = pgTable(
    'audit_logs',
    {
        id: id(),
        userId: uuid('user_id')
            .notNull()
            .references(() => users.id),
        action: text('action').notNull(),
        entityType: text('entity_type').notNull(),
        entityId: text('entity_id').notNull(),
        changes: jsonb('changes'),
        ipAddress: text('ip_address'),
        userAgent: text('user_agent'),
        createdAt: createdAt(),
    },
    (t) => [
        index('audit_logs_user_idx').on(t.userId),
        index('audit_logs_entity_idx').on(t.entityType, t.entityId),
        index('audit_logs_created_at_idx').on(t.createdAt),
    ],
);

export const systemSettings = pgTable(
    'system_settings',
    {
        id: id(),
        key: text('key').notNull().unique(),
        value: text('value').notNull(),
        type: text('type').notNull(),
        category: text('category'),
        description: text('description'),
        isPublic: boolean('is_public').notNull().default(false),
        createdAt: createdAt(),
        updatedAt: updatedAt(),
    },
    (t) => [index('system_settings_key_idx').on(t.key)],
);

export const roles = pgTable('roles', {
    id: id(),
    name: text('name').notNull().unique(),
    description: text('description'),
    permissions: jsonb('permissions'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
});

export const permissions = pgTable(
    'permissions',
    {
        id: id(),
        resource: text('resource').notNull(),
        action: text('action').notNull(),
        description: text('description'),
        createdAt: createdAt(),
    },
    (t) => [unique('permissions_resource_action_key').on(t.resource, t.action)],
);

export const caseReassignments = pgTable(
    'case_reassignments',
    {
        id: id(),
        reportRSId: uuid('report_rs_id').notNull(),
        fromUserId: uuid('from_user_id').notNull(),
        toUserId: uuid('to_user_id').notNull(),
        reason: text('reason').notNull(),
        reassignedBy: uuid('reassigned_by').notNull(),
        reassignedAt: timestamp('reassigned_at', { withTimezone: true })
            .notNull()
            .defaultNow(),
    },
    (t) => [index('case_reassignments_report_rs_idx').on(t.reportRSId)],
);

export const attachments = pgTable(
    'attachments',
    {
        id: id(),
        reportRSId: uuid('report_rs_id').references(() => reportsRS.id, {
            onDelete: 'cascade',
        }),
        reportPEId: uuid('report_pe_id').references(() => reportsPE.id, {
            onDelete: 'cascade',
        }),
        ghprReportId: uuid('ghpr_report_id').references(() => ghprReports.id, {
            onDelete: 'cascade',
        }),
        paghbtbReportId: uuid('paghbtb_report_id').references(
            () => paghbtbReports.id,
            {
                onDelete: 'cascade',
            },
        ),
        leptoReportId: uuid('lepto_report_id').references(
            () => leptospirosisReports.id,
            {
                onDelete: 'cascade',
            },
        ),
        fileName: text('file_name').notNull(),
        filePath: text('file_path').notNull(),
        fileType: text('file_type').notNull(),
        fileSize: integer('file_size').notNull(),
        fileData: bytea('file_data'),
        uploadedBy: uuid('uploaded_by').notNull(),
        createdAt: createdAt(),
    },
    (t) => [
        index('attachments_report_rs_idx').on(t.reportRSId),
        index('attachments_report_pe_idx').on(t.reportPEId),
        index('attachments_ghpr_report_idx').on(t.ghprReportId),
        index('attachments_paghbtb_report_idx').on(t.paghbtbReportId),
        index('attachments_lepto_report_idx').on(t.leptoReportId),
    ],
);

export const masterData = pgTable(
    'master_data',
    {
        id: id(),
        type: text('type').notNull(),
        code: text('code').notNull().unique(),
        name: text('name').notNull(),
        parentId: uuid('parent_id'),
        isActive: boolean('is_active').notNull().default(true),
        createdAt: createdAt(),
        updatedAt: updatedAt(),
    },
    (t) => [
        index('master_data_type_idx').on(t.type),
        index('master_data_parent_idx').on(t.parentId),
    ],
);

export const peHouseholdSurveys = pgTable(
    'pe_household_surveys',
    {
        id: id(),
        reportPEId: uuid('report_pe_id')
            .notNull()
            .references(() => reportsPE.id, { onDelete: 'cascade' }),
        address: text('address').notNull(),
        houseCount: integer('house_count').notNull(),
        population: integer('population').notNull(),
        larvaCount: integer('larva_count').notNull(),
        larvaType: text('larva_type'),
        abateUsed: boolean('abate_used').notNull().default(false),
        notes: text('notes'),
        createdAt: createdAt(),
        updatedAt: updatedAt(),
    },
    (t) => [index('pe_household_surveys_report_pe_idx').on(t.reportPEId)],
);

export const entityHistory = pgTable(
    'entity_history',
    {
        id: id(),
        entityType: entityType('entity_type').notNull(),
        entityId: uuid('entity_id').notNull(),
        eventType: eventType('event_type').notNull(),
        eventDate: timestamp('event_date', { withTimezone: true })
            .notNull()
            .defaultNow(),
        description: text('description').notNull(),
        performedById: uuid('performed_by_id').references(() => users.id, {
            onDelete: 'set null',
        }),
        previousValue: text('previous_value'),
        newValue: text('new_value'),
        metadata: jsonb('metadata'),
        category: eventCategory('category').notNull().default('STATUS'),
        relatedReportId: uuid('related_report_id'),
        createdAt: createdAt(),
    },
    (t) => [
        index('entity_history_entity_idx').on(
            t.entityType,
            t.entityId,
            t.eventDate,
        ),
        index('entity_history_performer_idx').on(t.performedById),
        index('entity_history_related_report_idx').on(t.relatedReportId),
    ],
);

export const kelurahan = pgTable(
    'kelurahan',
    {
        id: id(),
        name: text('name').notNull(),
        kecamatan: text('kecamatan').notNull(),
        kota: text('kota').notNull(),
        provinsi: text('provinsi').notNull(),
        boundaryGeojson: jsonb(
            'boundary_geojson',
        ).$type<BoundaryGeoJson | null>(),
        rtCountsByRw: jsonb('rt_counts_by_rw').$type<number[] | null>(),
        createdAt: createdAt(),
        updatedAt: updatedAt(),
    },
    (t) => [
        index('kelurahan_kecamatan_idx').on(t.kecamatan),
        index('kelurahan_kota_idx').on(t.kota),
    ],
);

export const foggingCycles = pgTable(
    'fogging_cycles',
    {
        id: id(),
        reportRSId: uuid('report_rs_id')
            .notNull()
            .references(() => reportsRS.id, { onDelete: 'cascade' }),
        reportPEId: uuid('report_pe_id').references(() => reportsPE.id, {
            onDelete: 'set null',
        }),
        institutionId: uuid('institution_id')
            .notNull()
            .references(() => institutions.id),
        cycleNumber: integer('cycle_number').notNull(), // 1 or 2
        status: text('status').notNull().default('SCHEDULED'), // SCHEDULED | DONE | CANCELLED
        scheduledDate: timestamp('scheduled_date', {
            withTimezone: true,
        }).notNull(),
        executedAt: timestamp('executed_at', { withTimezone: true }),
        abateUsedKg: numeric('abate_used_kg', { precision: 8, scale: 2 })
            .notNull()
            .default('0'),
        insecticideUsedLiter: numeric('insecticide_used_liter', {
            precision: 8,
            scale: 2,
        })
            .notNull()
            .default('0'),
        foggerMachinesCount: integer('fogger_machines_count')
            .notNull()
            .default(1),
        materialCost: integer('material_cost').notNull().default(0),
        honorCost: integer('honor_cost').notNull().default(0),
        maintenanceCost: integer('maintenance_cost').notNull().default(0),
        totalBudget: integer('total_budget').notNull().default(0),
        notes: text('notes'),
        executedById: uuid('executed_by_id').references(() => users.id),
        createdAt: createdAt(),
        updatedAt: updatedAt(),
    },
    (t) => [
        index('fogging_cycles_report_idx').on(t.reportRSId),
        index('fogging_cycles_institution_idx').on(t.institutionId),
        index('fogging_cycles_status_idx').on(t.status),
        unique('fogging_cycles_report_cycle_key').on(
            t.reportRSId,
            t.cycleNumber,
        ),
    ],
);

export const waDispatches = pgTable(
    'wa_dispatches',
    {
        id: id(),
        recipientPhone: text('recipient_phone').notNull(),
        recipientRole: text('recipient_role'),
        institutionId: uuid('institution_id').references(
            () => institutions.id,
            {
                onDelete: 'set null',
            },
        ),
        reportRSId: uuid('report_rs_id').references(() => reportsRS.id, {
            onDelete: 'set null',
        }),
        ghprReportId: uuid('ghpr_report_id').references(() => ghprReports.id, {
            onDelete: 'set null',
        }),
        paghbtbReportId: uuid('paghbtb_report_id').references(
            () => paghbtbReports.id,
            { onDelete: 'set null' },
        ),
        leptoReportId: uuid('lepto_report_id').references(
            () => leptospirosisReports.id,
            { onDelete: 'set null' },
        ),
        eventKind: text('event_kind').notNull(),
        message: text('message').notNull(),
        providerMode: text('provider_mode').notNull().default('LOCAL_FALLBACK'),
        deliveryStatus: text('delivery_status')
            .notNull()
            .default('FALLBACK_LOGGED'),
        externalMessageId: text('external_message_id'),
        responseMeta: jsonb('response_meta'),
        createdAt: createdAt(),
    },
    (t) => [
        index('wa_dispatches_report_idx').on(t.reportRSId),
        index('wa_dispatches_ghpr_idx').on(t.ghprReportId),
        index('wa_dispatches_paghbtb_idx').on(t.paghbtbReportId),
        index('wa_dispatches_lepto_idx').on(t.leptoReportId),
        index('wa_dispatches_institution_idx').on(t.institutionId),
        index('wa_dispatches_created_idx').on(t.createdAt),
        index('wa_dispatches_external_msg_idx').on(t.externalMessageId),
    ],
);

export const waWebhookEvents = pgTable(
    'wa_webhook_events',
    {
        id: id(),
        idempotencyKey: text('idempotency_key').notNull(),
        sessionId: text('session_id'),
        eventType: text('event_type').notNull(),
        externalMessageId: text('external_message_id'),
        statusSummary: text('status_summary'),
        payloadMeta: jsonb('payload_meta'),
        receivedAt: createdAt(),
    },
    (t) => [
        unique('wa_webhook_events_idempotency_key').on(t.idempotencyKey),
        index('wa_webhook_events_received_idx').on(t.receivedAt),
    ],
);

export const waContactTrust = pgTable(
    'wa_contact_trust',
    {
        id: id(),
        phone: text('phone').notNull(),
        lastInboundAt: timestamp('last_inbound_at'),
        lastOutboundAt: timestamp('last_outbound_at'),
        lastDeliveredAt: timestamp('last_delivered_at'),
        lastReadAt: timestamp('last_read_at'),
        consecutiveFailures: integer('consecutive_failures')
            .notNull()
            .default(0),
        isSuppressed: boolean('is_suppressed').notNull().default(false),
        suppressReason: text('suppress_reason'),
        createdAt: createdAt(),
        updatedAt: updatedAt(),
    },
    (t) => [
        unique('wa_contact_trust_phone_key').on(t.phone),
        index('wa_contact_trust_suppressed_idx').on(t.isSuppressed),
    ],
);

export const abjSurveys = pgTable(
    'abj_surveys',
    {
        id: id(),
        surveyNumber: text('survey_number').notNull().unique(),
        institutionId: uuid('institution_id')
            .notNull()
            .references(() => institutions.id),
        kelurahanId: uuid('kelurahan_id').references(() => kelurahan.id, {
            onDelete: 'set null',
        }),
        kelurahanName: text('kelurahan_name').notNull(),
        kecamatan: text('kecamatan').notNull(),
        kota: text('kota'),
        provinsi: text('provinsi'),
        rw: text('rw'),
        rt: text('rt'),
        locationName: text('location_name'),
        locationSubtype: text('location_subtype'),
        surveyDate: timestamp('survey_date', { withTimezone: true }).notNull(),
        periodYear: integer('period_year').notNull(),
        periodMonth: integer('period_month').notNull(),
        periodWeek: integer('period_week').notNull(),
        category: abjSurveyCategory('category').notNull().default('PJB_RUTIN'),
        inputMode: abjInputMode('input_mode').notNull().default('REKAP'),
        officerName: text('officer_name').notNull(),
        officerId: uuid('officer_id')
            .notNull()
            .references(() => users.id),
        jumantikCount: integer('jumantik_count').notNull().default(0),
        housesInspected: integer('houses_inspected').notNull().default(0),
        housesPositive: integer('houses_positive').notNull().default(0),
        housesFree: integer('houses_free').notNull().default(0),
        containersInspected: integer('containers_inspected')
            .notNull()
            .default(0),
        containersPositive: integer('containers_positive').notNull().default(0),
        containersInsideInspected: integer('containers_inside_inspected')
            .notNull()
            .default(0),
        containersInsidePositive: integer('containers_inside_positive')
            .notNull()
            .default(0),
        containersOutsideInspected: integer('containers_outside_inspected')
            .notNull()
            .default(0),
        containersOutsidePositive: integer('containers_outside_positive')
            .notNull()
            .default(0),
        containerBreakdown: jsonb(
            'container_breakdown',
        ).$type<ContainerBreakdownMap | null>(),
        abj: numeric('abj', { precision: 5, scale: 2 }).notNull(),
        houseIndex: numeric('house_index', {
            precision: 5,
            scale: 2,
        }).notNull(),
        containerIndex: numeric('container_index', {
            precision: 5,
            scale: 2,
        }).notNull(),
        breteauIndex: numeric('breteau_index', {
            precision: 6,
            scale: 2,
        }).notNull(),
        abjZone: text('abj_zone').notNull(),
        abateDistributed: boolean('abate_distributed').notNull().default(false),
        abateGram: numeric('abate_gram', { precision: 8, scale: 2 })
            .notNull()
            .default('0'),
        psnDone: boolean('psn_done').notNull().default(false),
        notes: text('notes'),
        status: abjSurveyStatus('status').notNull().default('DRAFT'),
        submittedAt: timestamp('submitted_at', { withTimezone: true }),
        verifiedAt: timestamp('verified_at', { withTimezone: true }),
        verifiedById: uuid('verified_by_id').references(() => users.id, {
            onDelete: 'set null',
        }),
        verificationNotes: text('verification_notes'),
        createdById: uuid('created_by_id')
            .notNull()
            .references(() => users.id),
        updatedById: uuid('updated_by_id').references(() => users.id, {
            onDelete: 'set null',
        }),
        createdAt: createdAt(),
        updatedAt: updatedAt(),
    },
    (t) => [
        index('abj_surveys_inst_period_idx').on(
            t.institutionId,
            t.periodYear,
            t.periodMonth,
        ),
        index('abj_surveys_kel_id_period_idx').on(
            t.kelurahanId,
            t.periodYear,
            t.periodMonth,
        ),
        index('abj_surveys_kel_name_period_idx').on(
            t.kelurahanName,
            t.periodYear,
            t.periodMonth,
        ),
        index('abj_surveys_status_date_idx').on(t.status, t.surveyDate),
        index('abj_surveys_category_idx').on(t.category),
        index('abj_surveys_location_lookup_idx').on(
            t.kelurahanId,
            t.category,
            t.locationName,
        ),
    ],
);

export const abjSurveyPremises = pgTable(
    'abj_survey_premises',
    {
        id: id(),
        surveyId: uuid('survey_id')
            .notNull()
            .references(() => abjSurveys.id, { onDelete: 'cascade' }),
        sequenceNumber: integer('sequence_number').notNull(),
        buildingType: abjBuildingType('building_type')
            .notNull()
            .default('RUMAH'),
        ownerOrPlaceName: text('owner_or_place_name').notNull(),
        addressDetail: text('address_detail'),
        rt: text('rt'),
        rw: text('rw'),
        latitude: doublePrecision('latitude'),
        longitude: doublePrecision('longitude'),
        insideContainersInspected: integer('inside_containers_inspected')
            .notNull()
            .default(0),
        insideContainersPositive: integer('inside_containers_positive')
            .notNull()
            .default(0),
        outsideContainersInspected: integer('outside_containers_inspected')
            .notNull()
            .default(0),
        outsideContainersPositive: integer('outside_containers_positive')
            .notNull()
            .default(0),
        isPositive: boolean('is_positive').notNull().default(false),
        containerDetails: jsonb('container_details').$type<
            PremiseContainerDetail[] | null
        >(),
        abateGiven: boolean('abate_given').notNull().default(false),
        notes: text('notes'),
        createdAt: createdAt(),
        updatedAt: updatedAt(),
    },
    (t) => [index('abj_survey_premises_survey_idx').on(t.surveyId)],
);

export const ghprReports = pgTable(
    'ghpr_reports',
    {
        id: id(),
        reportNumber: text('report_number').notNull().unique(),
        medicalRecordNumber: text('medical_record_number'),
        patientNameEncrypted: text('patient_name_encrypted').notNull(),
        patientNikEncrypted: text('patient_nik_encrypted'),
        patientNikHash: text('patient_nik_hash'),
        patientBirthPlace: text('patient_birth_place'),
        patientBirthDate: timestamp('patient_birth_date', {
            withTimezone: true,
        }),
        patientAge: integer('patient_age').notNull(),
        patientGender: gender('patient_gender').notNull(),
        patientOccupation: text('patient_occupation'),
        phonePrimaryEncrypted: text('phone_primary_encrypted'),
        phoneSecondaryEncrypted: text('phone_secondary_encrypted'),
        patientAddressEncrypted: text('patient_address_encrypted').notNull(),
        incidentAddressEncrypted: text('incident_address_encrypted'),
        incidentSameAsDomicile: boolean('incident_same_as_domicile')
            .notNull()
            .default(false),
        provinsi: text('provinsi'),
        kota: text('kota'),
        kecamatan: text('kecamatan'),
        kelurahan: text('kelurahan'),
        rt: text('rt'),
        rw: text('rw'),
        latitude: doublePrecision('latitude'),
        longitude: doublePrecision('longitude'),
        incidentKelurahan: text('incident_kelurahan'),
        incidentKecamatan: text('incident_kecamatan'),
        incidentKota: text('incident_kota'),
        incidentLatitude: doublePrecision('incident_latitude'),
        incidentLongitude: doublePrecision('incident_longitude'),
        treatmentDate: timestamp('treatment_date', { withTimezone: true }),
        incidentAt: timestamp('incident_at', { withTimezone: true }).notNull(),
        chronology: text('chronology'),
        hasProvocation: boolean('has_provocation').notNull().default(false),
        animalType: ghprAnimalType('animal_type').notNull(),
        animalTypeOther: text('animal_type_other'),
        animalOwnership: ghprAnimalOwnership('animal_ownership').notNull(),
        animalConditionAtIncident: text('animal_condition_at_incident'),
        animalVaccinatedLastYear: text('animal_vaccinated_last_year')
            .notNull()
            .default('TIDAK'),
        exposureCategory: ghprExposureCategory('exposure_category').notNull(),
        isHighRiskWound: boolean('is_high_risk_wound').notNull().default(false),
        woundBodyAreas: text('wound_body_areas')
            .array()
            .notNull()
            .default(sql`'{}'::text[]`),
        woundAreaSpecific: text('wound_area_specific'),
        woundType: text('wound_type'),
        deferralAnimalHealthyOwned: boolean('deferral_animal_healthy_owned')
            .notNull()
            .default(false),
        deferralObservable14d: boolean('deferral_observable_14d')
            .notNull()
            .default(false),
        prepStatus: text('prep_status').notNull().default('BELUM_PERNAH'),
        pepStatus: text('pep_status').notNull().default('BELUM_PERNAH'),
        previousExposureInterval: text('previous_exposure_interval'),
        woundWashTiming: text('wound_wash_timing').notNull().default('LE_12H'),
        woundWashWithSoap15m: boolean('wound_wash_with_soap_15m')
            .notNull()
            .default(true),
        woundAntisepticGiven: boolean('wound_antiseptic_given')
            .notNull()
            .default(true),
        varGiven: boolean('var_given').notNull().default(false),
        varActionType: text('var_action_type'),
        varInitialDay: integer('var_initial_day'),
        varRegimen: ghprVarRegimen('var_regimen')
            .notNull()
            .default('ZAGREB_211'),
        varRoute: text('var_route'),
        sarGiven: boolean('sar_given').notNull().default(false),
        sarType: text('sar_type'),
        sarDate: timestamp('sar_date', { withTimezone: true }),
        sarDose: text('sar_dose'),
        sarSkinTestResult: text('sar_skin_test_result'),
        observationStartDate: timestamp('observation_start_date', {
            withTimezone: true,
        }),
        observationTargetEndDate: timestamp('observation_target_end_date', {
            withTimezone: true,
        }),
        observationResult: ghprObservationResult('observation_result')
            .notNull()
            .default('NOT_STARTED'),
        observationNotes: text('observation_notes'),
        disnakOfficerName: text('disnak_officer_name'),
        animalMonitoringCompletedAt: timestamp(
            'animal_monitoring_completed_at',
            {
                withTimezone: true,
            },
        ),
        animalMonitoringCompletedById: uuid(
            'animal_monitoring_completed_by_id',
        ).references(() => users.id, { onDelete: 'set null' }),
        labSpecimenTested: boolean('lab_specimen_tested')
            .notNull()
            .default(false),
        labSpecimenResult: text('lab_specimen_result'),
        patientOutcome: ghprPatientOutcome('patient_outcome')
            .notNull()
            .default('MONITORING'),
        outcomeNotes: text('outcome_notes'),
        isKlbAlert: boolean('is_klb_alert').notNull().default(false),
        sourceType: text('source_type').notNull().default('RS'),
        sourceInstitutionId: uuid('source_institution_id').references(
            () => institutions.id,
            { onDelete: 'set null' },
        ),
        sourceFacilityName: text('source_facility_name'),
        institutionId: uuid('institution_id')
            .notNull()
            .references(() => institutions.id),
        assignedPuskesmasId: uuid('assigned_puskesmas_id').references(
            () => institutions.id,
        ),
        assignedToId: uuid('assigned_to_id').references(() => users.id),
        rabiesCenterInstitutionId: uuid(
            'rabies_center_institution_id',
        ).references(() => institutions.id, { onDelete: 'set null' }),
        crossBorderTargetCity: text('cross_border_target_city'),
        crossBorderNotes: text('cross_border_notes'),
        status: ghprReportStatus('status').notNull().default('DRAFT'),
        assignedAt: timestamp('assigned_at', { withTimezone: true }),
        acceptedAt: timestamp('accepted_at', { withTimezone: true }),
        puskesmasReviewedAt: timestamp('puskesmas_reviewed_at', {
            withTimezone: true,
        }),
        rejectionReason: text('rejection_reason'),
        rejectionCategory: text('rejection_category'),
        rejectedBy: uuid('rejected_by'),
        verifiedById: uuid('verified_by_id').references(() => users.id, {
            onDelete: 'set null',
        }),
        verifiedAt: timestamp('verified_at', { withTimezone: true }),
        createdById: uuid('created_by_id')
            .notNull()
            .references(() => users.id),
        updatedById: uuid('updated_by_id').references(() => users.id),
        createdAt: createdAt(),
        updatedAt: updatedAt(),
    },
    (t) => [
        index('ghpr_reports_institution_idx').on(t.institutionId),
        index('ghpr_reports_assigned_idx').on(t.assignedPuskesmasId),
        index('ghpr_reports_rabies_center_idx').on(t.rabiesCenterInstitutionId),
        index('ghpr_reports_status_idx').on(t.status),
        index('ghpr_reports_nik_hash_idx').on(t.patientNikHash),
        index('ghpr_reports_incident_at_idx').on(t.incidentAt),
    ],
);

export const ghprVarDoses = pgTable(
    'ghpr_var_doses',
    {
        id: id(),
        ghprReportId: uuid('ghpr_report_id')
            .notNull()
            .references(() => ghprReports.id, { onDelete: 'cascade' }),
        dayLabel: text('day_label').notNull(),
        dayNumber: integer('day_number').notNull(),
        doseType: text('dose_type').notNull().default('VAR'),
        doseCount: integer('dose_count').notNull().default(1),
        scheduledDate: timestamp('scheduled_date', { withTimezone: true }),
        administeredAt: timestamp('administered_at', { withTimezone: true }),
        status: ghprDoseStatus('status').notNull().default('SCHEDULED'),
        administeredInstitutionId: uuid(
            'administered_institution_id',
        ).references(() => institutions.id, { onDelete: 'set null' }),
        administeredFacilityName: text('administered_facility_name'),
        administeredByName: text('administered_by_name'),
        vaccineBrand: text('vaccine_brand'),
        batchNumber: text('batch_number'),
        route: text('route'),
        notes: text('notes'),
        recordedById: uuid('recorded_by_id').references(() => users.id, {
            onDelete: 'set null',
        }),
        serumStockId: uuid('serum_stock_id').references(
            (): AnyPgColumn => ghprSerumStocks.id,
            { onDelete: 'set null' },
        ),
        stockSourceInstitutionId: uuid(
            'stock_source_institution_id',
        ).references(() => institutions.id, { onDelete: 'set null' }),
        stockDeductedQty: integer('stock_deducted_qty').notNull().default(0),
        createdAt: createdAt(),
        updatedAt: updatedAt(),
    },
    (t) => [
        unique('ghpr_var_doses_report_day_key').on(t.ghprReportId, t.dayLabel),
        index('ghpr_var_doses_report_idx').on(t.ghprReportId),
        index('ghpr_var_doses_scheduled_idx').on(t.scheduledDate, t.status),
    ],
);

export const wilayahMaster = pgTable(
    'wilayah_master',
    {
        code: text('code').primaryKey(),
        parentCode: text('parent_code'),
        level: text('level').notNull(), // 'PROVINCE' | 'REGENCY' | 'DISTRICT' | 'VILLAGE'
        name: text('name').notNull(),
        type: text('type'), // 'kota' | 'kabupaten' | 'kelurahan' | 'desa' | null
        syncedAt: timestamp('synced_at').defaultNow().notNull(),
    },
    (t) => [index('wilayah_master_level_parent_idx').on(t.level, t.parentCode)],
);

export const paghbtbReports = pgTable(
    'paghbtb_reports',
    {
        id: id(),
        reportNumber: text('report_number').notNull().unique(),
        medicalRecordNumber: text('medical_record_number'),
        patientNameEncrypted: text('patient_name_encrypted').notNull(),
        patientNikEncrypted: text('patient_nik_encrypted'),
        patientNikHash: text('patient_nik_hash'),
        patientBirthPlace: text('patient_birth_place'),
        patientBirthDate: timestamp('patient_birth_date', {
            withTimezone: true,
        }),
        patientAge: integer('patient_age').notNull(),
        patientGender: gender('patient_gender').notNull(),
        phonePrimaryEncrypted: text('phone_primary_encrypted'),
        phoneSecondaryEncrypted: text('phone_secondary_encrypted'),
        patientAddressEncrypted: text('patient_address_encrypted').notNull(),
        patientOccupation: text('patient_occupation'),
        provinsi: text('provinsi'),
        kota: text('kota'),
        kecamatan: text('kecamatan'),
        kelurahan: text('kelurahan'),
        rt: text('rt'),
        rw: text('rw'),
        latitude: doublePrecision('latitude'),
        longitude: doublePrecision('longitude'),
        treatmentDate: timestamp('treatment_date', { withTimezone: true }),
        incidentAt: timestamp('incident_at', { withTimezone: true }).notNull(),
        incidentSameAsDomicile: boolean('incident_same_as_domicile')
            .notNull()
            .default(true),
        incidentAddressEncrypted: text('incident_address_encrypted'),
        incidentKelurahan: text('incident_kelurahan'),
        incidentKecamatan: text('incident_kecamatan'),
        incidentKota: text('incident_kota'),
        agentCategory: paghbtbAgentCategory('agent_category')
            .notNull()
            .default('HEWAN_BERBISA'),
        agentType: text('agent_type').notNull(),
        agentDetail: text('agent_detail'),
        chronology: text('chronology'),
        activityAtIncident: text('activity_at_incident'),
        exposureMechanism: paghbtbExposureMechanism('exposure_mechanism')
            .notNull()
            .default('GIGITAN'),
        biteCount: integer('bite_count').notNull().default(1),
        affectedBodyAreas: text('affected_body_areas')
            .array()
            .notNull()
            .default(sql`'{}'::text[]`),
        affectedBodyDetail: text('affected_body_detail'),
        envenomationGrade: text('envenomation_grade')
            .notNull()
            .default('LOKAL'),
        symptomTags: text('symptom_tags')
            .array()
            .notNull()
            .default(sql`'{}'::text[]`),
        firstAidTags: text('first_aid_tags')
            .array()
            .notNull()
            .default(sql`'{}'::text[]`),
        igdInitialTreatment: text('igd_initial_treatment'),
        carePlan: paghbtbCarePlan('care_plan').notNull().default('RAWAT_JALAN'),
        dpjpName: text('dpjp_name'),
        dpjpFollowUpTreatment: text('dpjp_follow_up_treatment'),
        antivenomGiven: boolean('antivenom_given').notNull().default(false),
        antivenomType: text('antivenom_type'),
        antivenomVialCount: integer('antivenom_vial_count'),
        antivenomAdministeredAt: timestamp('antivenom_administered_at', {
            withTimezone: true,
        }),
        antivenomBrand: text('antivenom_brand'),
        antivenomBatch: text('antivenom_batch'),
        antivenomRoute: text('antivenom_route'),
        antivenomRepeatGiven: boolean('antivenom_repeat_given')
            .notNull()
            .default(false),
        antivenomTotalVials: integer('antivenom_total_vials'),
        antivenomAdverseReaction: boolean('antivenom_adverse_reaction')
            .notNull()
            .default(false),
        antivenomAdverseNotes: text('antivenom_adverse_notes'),
        patientOutcome: paghbtbOutcome('patient_outcome')
            .notNull()
            .default('MASIH_DIRAWAT'),
        dischargeDate: timestamp('discharge_date', { withTimezone: true }),
        outcomeNotes: text('outcome_notes'),
        isSevereAlert: boolean('is_severe_alert').notNull().default(false),
        sourceType: text('source_type').notNull().default('RS'),
        sourceInstitutionId: uuid('source_institution_id').references(
            () => institutions.id,
            { onDelete: 'set null' },
        ),
        sourceFacilityName: text('source_facility_name'),
        institutionId: uuid('institution_id')
            .notNull()
            .references(() => institutions.id),
        assignedPuskesmasId: uuid('assigned_puskesmas_id').references(
            () => institutions.id,
        ),
        assignedToId: uuid('assigned_to_id').references(() => users.id),
        crossBorderTargetCity: text('cross_border_target_city'),
        crossBorderNotes: text('cross_border_notes'),
        status: paghbtbReportStatus('status').notNull().default('DRAFT'),
        assignedAt: timestamp('assigned_at', { withTimezone: true }),
        acceptedAt: timestamp('accepted_at', { withTimezone: true }),
        puskesmasReviewedAt: timestamp('puskesmas_reviewed_at', {
            withTimezone: true,
        }),
        rejectionReason: text('rejection_reason'),
        rejectionCategory: text('rejection_category'),
        rejectedBy: uuid('rejected_by'),
        verifiedById: uuid('verified_by_id').references(() => users.id, {
            onDelete: 'set null',
        }),
        verifiedAt: timestamp('verified_at', { withTimezone: true }),
        createdById: uuid('created_by_id')
            .notNull()
            .references(() => users.id),
        updatedById: uuid('updated_by_id').references(() => users.id),
        createdAt: createdAt(),
        updatedAt: updatedAt(),
    },
    (t) => [
        index('paghbtb_reports_institution_idx').on(t.institutionId),
        index('paghbtb_reports_assigned_idx').on(t.assignedPuskesmasId),
        index('paghbtb_reports_status_idx').on(t.status),
        index('paghbtb_reports_incident_at_idx').on(t.incidentAt),
        index('paghbtb_reports_agent_idx').on(t.agentCategory),
        index('paghbtb_reports_nik_hash_idx').on(t.patientNikHash),
    ],
);

export const leptospirosisReports = pgTable(
    'leptospirosis_reports',
    {
        id: id(),
        reportNumber: text('report_number').notNull().unique(),
        medicalRecordNumber: text('medical_record_number'),
        // Pasien (PII terenkripsi, pola ghprReports)
        patientNameEncrypted: text('patient_name_encrypted').notNull(),
        patientNikEncrypted: text('patient_nik_encrypted'),
        patientNikHash: text('patient_nik_hash'),
        patientBirthDate: timestamp('patient_birth_date', {
            withTimezone: true,
        }),
        patientAge: integer('patient_age').notNull(),
        patientAgeMonths: integer('patient_age_months'),
        patientGender: gender('patient_gender').notNull(),
        parentOrKKName: text('parent_or_kk_name'),
        phoneEncrypted: text('phone_encrypted'),
        patientAddressEncrypted: text('patient_address_encrypted').notNull(),
        occupation: leptoOccupation('occupation'),
        occupationOther: text('occupation_other'),
        workAddress: text('work_address'),
        relativeName: text('relative_name'),
        relativeAddress: text('relative_address'),
        relativePhoneEncrypted: text('relative_phone_encrypted'),
        // Wilayah domisili
        provinsi: text('provinsi'),
        kota: text('kota'),
        kecamatan: text('kecamatan'),
        kelurahan: text('kelurahan'),
        rt: text('rt'),
        rw: text('rw'),
        latitude: doublePrecision('latitude'),
        longitude: doublePrecision('longitude'),
        // Riwayat sakit
        onsetDate: timestamp('onset_date', { withTimezone: true }).notNull(),
        admissionDate: timestamp('admission_date', { withTimezone: true }),
        wardName: text('ward_name'),
        hospitalHistory: jsonb('hospital_history'),
        outcome: leptoOutcome('outcome').notNull().default('MASIH_DIRAWAT'),
        outcomeDate: timestamp('outcome_date', { withTimezone: true }),
        medicationDate: timestamp('medication_date', { withTimezone: true }),
        // Gejala klinis
        symFever: boolean('sym_fever').notNull().default(false),
        symHeadache: boolean('sym_headache').notNull().default(false),
        symMyalgia: boolean('sym_myalgia').notNull().default(false),
        symMalaise: boolean('sym_malaise').notNull().default(false),
        symConjunctivalSuffusion: boolean('sym_conjunctival_suffusion')
            .notNull()
            .default(false),
        symCalfPain: boolean('sym_calf_pain').notNull().default(false),
        symJaundice: boolean('sym_jaundice').notNull().default(false),
        symCoughBlood: boolean('sym_cough_blood').notNull().default(false),
        symHemorrhage: boolean('sym_hemorrhage').notNull().default(false),
        symAnuriaAlogoria: boolean('sym_anuria_alogoria')
            .notNull()
            .default(false),
        symArrhythmia: boolean('sym_arrhythmia').notNull().default(false),
        symRenalFailure: boolean('sym_renal_failure').notNull().default(false),
        // Hasil pemeriksaan penunjang
        labLeukocyte: text('lab_leukocyte'),
        labPlateletMin: text('lab_platelet_min'),
        labBilirubin: text('lab_bilirubin'),
        labSgotSgptMax: text('lab_sgot_sgpt_max'),
        labChestXray: text('lab_chest_xray'),
        labCreatinine: text('lab_creatinine'),
        // Klasifikasi & flag
        caseClass: leptoCaseClass('case_class').notNull().default('SUSPEK'),
        isKlbAlert: boolean('is_klb_alert').notNull().default(false),
        clinicalNotes: text('clinical_notes'),
        // Routing & workflow
        sourceType: text('source_type').notNull().default('RS'),
        sourceInstitutionId: uuid('source_institution_id').references(
            () => institutions.id,
            { onDelete: 'set null' },
        ),
        sourceFacilityName: text('source_facility_name'),
        institutionId: uuid('institution_id')
            .notNull()
            .references(() => institutions.id),
        assignedPuskesmasId: uuid('assigned_puskesmas_id').references(
            () => institutions.id,
        ),
        assignedToId: uuid('assigned_to_id').references(() => users.id),
        crossBorderTargetCity: text('cross_border_target_city'),
        crossBorderNotes: text('cross_border_notes'),
        status: leptoReportStatus('status').notNull().default('DRAFT'),
        assignedAt: timestamp('assigned_at', { withTimezone: true }),
        acceptedAt: timestamp('accepted_at', { withTimezone: true }),
        puskesmasReviewedAt: timestamp('puskesmas_reviewed_at', {
            withTimezone: true,
        }),
        rejectionReason: text('rejection_reason'),
        rejectionCategory: text('rejection_category'),
        rejectedBy: uuid('rejected_by'),
        verifiedById: uuid('verified_by_id').references(() => users.id, {
            onDelete: 'set null',
        }),
        verifiedAt: timestamp('verified_at', { withTimezone: true }),
        createdById: uuid('created_by_id')
            .notNull()
            .references(() => users.id),
        updatedById: uuid('updated_by_id').references(() => users.id),
        createdAt: createdAt(),
        updatedAt: updatedAt(),
    },
    (t) => [
        index('lepto_reports_institution_idx').on(t.institutionId),
        index('lepto_reports_assigned_idx').on(t.assignedPuskesmasId),
        index('lepto_reports_status_idx').on(t.status),
        index('lepto_reports_onset_idx').on(t.onsetDate),
        index('lepto_reports_nik_hash_idx').on(t.patientNikHash),
    ],
);

export const leptoPeInvestigations = pgTable(
    'lepto_pe_investigations',
    {
        id: id(),
        reportId: uuid('report_id')
            .notNull()
            .unique()
            .references(() => leptospirosisReports.id, {
                onDelete: 'cascade',
            }),
        peDate: timestamp('pe_date', { withTimezone: true }).notNull(),
        investigationDate: timestamp('investigation_date', {
            withTimezone: true,
        }),
        investigatorName: text('investigator_name'),
        officerName: text('officer_name').notNull(),
        officerId: uuid('officer_id')
            .notNull()
            .references(() => users.id),
        officerNip: text('officer_nip'),
        // I. Identitas Pelapor
        repName: text('rep_name'),
        repOfficeJabatan: text('rep_office_jabatan'),
        repKabKota: text('rep_kab_kota'),
        repProvinsi: text('rep_provinsi'),
        // II. Identitas Penderita (mirror form)
        noEpid: text('no_epid'),
        peKelurahan: text('pe_kelurahan'),
        peKecamatan: text('pe_kecamatan'),
        peKabKota: text('pe_kab_kota'),
        peProvinsi: text('pe_provinsi'),
        pePhoneEncrypted: text('pe_phone_encrypted'),
        // III. Riwayat sakit (nilai gejala + lab pada saat PE)
        symptomValues: jsonb('symptom_values'),
        diseaseTimeline: jsonb('disease_timeline'),
        peOutcome: leptoOutcome('pe_outcome'),
        peOutcomeDate: timestamp('pe_outcome_date', { withTimezone: true }),
        peMedicationDate: timestamp('pe_medication_date', {
            withTimezone: true,
        }),
        treatedAt: jsonb('treated_at'),
        // IV. Kondisi lingkungan rumah
        neighborsSimilarIllness: text('neighbors_similar_illness'),
        neighborsIllnessWhen: text('neighbors_illness_when'),
        floodTwoWeeks: text('flood_two_weeks'),
        floodDurationText: text('flood_duration_text'),
        drainCondition: text('drain_condition'),
        ratsAtHome: text('rats_at_home'),
        livestockAtHome: text('livestock_at_home'),
        // V. Riwayat kontak faktor risiko
        visitedForestField: text('visited_forest_field'),
        floodContactCommute: text('flood_contact_commute'),
        ratsAtWork: text('rats_at_work'),
        animalsAtWork: text('animals_at_work'),
        // VI. Kebiasaan responden
        actCleanDrainApd: text('act_clean_drain_apd'),
        actIrrigationApd: text('act_irrigation_apd'),
        actFloodContactApd: text('act_flood_contact_apd'),
        actWashRiver: text('act_wash_river'),
        actBatheRiver: text('act_bathe_river'),
        actMineFishRiver: text('act_mine_fish_river'),
        contactRatApd: text('contact_rat_apd'),
        contactLivestockApd: text('contact_livestock_apd'),
        hygieneWashFrequency: leptoHygieneFrequency('hygiene_wash_frequency'),
        hygieneSoapDisinfectant: text('hygiene_soap_disinfectant'),
        hasSkinWound: text('has_skin_wound'),
        woundCare: text('wound_care'),
        rawFoodStock: text('raw_food_stock'),
        rawFoodStorage: text('raw_food_storage'),
        readyFoodStorage: text('ready_food_storage'),
        ratControlDone: text('rat_control_done'),
        ratControlAction: text('rat_control_action'),
        // Tabel berulang
        similarCases: jsonb('similar_cases'),
        specimens: jsonb('specimens'),
        contactOfficers: jsonb('contact_officers'),
        investigationTeam: jsonb('investigation_team'),
        // H. Pemantauan KLB/bencana
        klbPopulationAtRisk: integer('klb_population_at_risk'),
        klbRodentContacts: integer('klb_rodent_contacts'),
        klbFloodMonitored: integer('klb_flood_monitored'),
        klbFloodFever: integer('klb_flood_fever'),
        klbFloodBloodRoutine: integer('klb_flood_blood_routine'),
        klbFloodLeukocytosis: integer('klb_flood_leukocytosis'),
        klbFloodSerumTaken: integer('klb_flood_serum_taken'),
        klbFloodRdtPositive: integer('klb_flood_rdt_positive'),
        klbFloodRdtNegative: integer('klb_flood_rdt_negative'),
        formData: jsonb('form_data'),
        conclusion: text('conclusion'),
        recommendation: text('recommendation'),
        version: integer('version').notNull().default(1),
        status: reportPEStatus('status').notNull().default('DRAFT'),
        createdAt: createdAt(),
        updatedAt: updatedAt(),
    },
    (t) => [
        index('lepto_pe_report_idx').on(t.reportId),
        index('lepto_pe_institution_officer_idx').on(t.officerId),
    ],
);

export const leptoWeeklyMonitorings = pgTable(
    'lepto_weekly_monitorings',
    {
        id: id(),
        institutionId: uuid('institution_id')
            .notNull()
            .references(() => institutions.id),
        year: integer('year').notNull(),
        weekNumber: integer('week_number').notNull(),
        reportDate: timestamp('report_date', { withTimezone: true }),
        entries: jsonb('entries'),
        isNil: boolean('is_nil').notNull().default(false),
        riskNote: text('risk_note'),
        status: leptoWeeklyStatus('status').notNull().default('DRAFT'),
        officerId: uuid('officer_id')
            .notNull()
            .references(() => users.id),
        officerName: text('officer_name'),
        verifiedById: uuid('verified_by_id').references(() => users.id, {
            onDelete: 'set null',
        }),
        verifiedAt: timestamp('verified_at', { withTimezone: true }),
        rejectionReason: text('rejection_reason'),
        createdById: uuid('created_by_id')
            .notNull()
            .references(() => users.id),
        updatedById: uuid('updated_by_id').references(() => users.id),
        createdAt: createdAt(),
        updatedAt: updatedAt(),
    },
    (t) => [
        unique('lepto_weekly_institution_week_key').on(
            t.institutionId,
            t.year,
            t.weekNumber,
        ),
        index('lepto_weekly_institution_idx').on(t.institutionId),
        index('lepto_weekly_status_idx').on(t.status),
    ],
);

export const shortLinks = pgTable(
    'short_links',
    {
        code: text('code').primaryKey(),
        targetPath: text('target_path').notNull().unique(),
        createdAt: createdAt(),
    },
    (t) => [index('short_links_created_at_idx').on(t.createdAt)],
);

export const announcements = pgTable(
    'announcements',
    {
        id: id(),
        title: text('title').notNull(),
        content: text('content').notNull(),
        priority: text('priority').notNull().default('INFO'),
        targetRoles: text('target_roles')
            .array()
            .notNull()
            .default(sql`'{}'::text[]`),
        isPinned: boolean('is_pinned').notNull().default(false),
        isActive: boolean('is_active').notNull().default(true),
        expiresAt: timestamp('expires_at', { withTimezone: true }),
        createdById: uuid('created_by_id')
            .notNull()
            .references(() => users.id, { onDelete: 'cascade' }),
        createdAt: createdAt(),
        updatedAt: updatedAt(),
    },
    (t) => [
        index('announcements_active_idx').on(
            t.isActive,
            t.isPinned,
            t.createdAt,
        ),
    ],
);

export const rolePermissions = pgTable('role_permissions', {
    roleProfile: text('role_profile').primaryKey(),
    permissions: text('permissions')
        .array()
        .notNull()
        .default(sql`'{}'::text[]`),
    updatedById: uuid('updated_by_id').references(() => users.id, {
        onDelete: 'set null',
    }),
    updatedAt: updatedAt(),
});

// Re-exported with better-auth's expected singular names.
export const user = users;
export const session = sessions;
export const account = accounts;
export const verification = verifications;

export const crossBorderWaContacts = pgTable(
    'cross_border_wa_contacts',
    {
        id: id(),
        targetCity: text('target_city').notNull(),
        targetCityNorm: text('target_city_norm').notNull(),
        institutionName: text('institution_name').notNull(),
        picName: text('pic_name'),
        whatsappPhone: text('whatsapp_phone').notNull(),
        programScope: text('program_scope').notNull().default('ALL'),
        isActive: boolean('is_active').notNull().default(true),
        notes: text('notes'),
        createdById: uuid('created_by_id').references(() => users.id, {
            onDelete: 'set null',
        }),
        updatedById: uuid('updated_by_id').references(() => users.id, {
            onDelete: 'set null',
        }),
        createdAt: createdAt(),
        updatedAt: updatedAt(),
    },
    (t) => [
        index('cross_border_wa_contacts_city_active_idx').on(
            t.targetCityNorm,
            t.isActive,
        ),
        index('cross_border_wa_contacts_phone_idx').on(t.whatsappPhone),
    ],
);

export const crossBorderReferrals = pgTable(
    'cross_border_referrals',
    {
        id: id(),
        program: text('program').notNull(),
        reportId: uuid('report_id').notNull(),
        reportNumber: text('report_number').notNull(),
        targetCity: text('target_city').notNull(),
        dispositionNotes: text('disposition_notes'),
        verifiedById: uuid('verified_by_id').references(() => users.id, {
            onDelete: 'set null',
        }),
        verifiedByName: text('verified_by_name'),
        verifiedAt: timestamp('verified_at', { withTimezone: true }),
        tokenHash: text('token_hash').notNull().unique(),
        tokenPrefix: text('token_prefix').notNull(),
        pinHash: text('pin_hash').notNull(),
        failedPinAttempts: integer('failed_pin_attempts').notNull().default(0),
        pinLockedUntil: timestamp('pin_locked_until', { withTimezone: true }),
        expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
        revokedAt: timestamp('revoked_at', { withTimezone: true }),
        revokedById: uuid('revoked_by_id').references(() => users.id, {
            onDelete: 'set null',
        }),
        viewCount: integer('view_count').notNull().default(0),
        downloadCount: integer('download_count').notNull().default(0),
        lastAccessedAt: timestamp('last_accessed_at', { withTimezone: true }),
        acknowledgedAt: timestamp('acknowledged_at', { withTimezone: true }),
        acknowledgedByName: text('acknowledged_by_name'),
        acknowledgedInstitution: text('acknowledged_institution'),
        acknowledgedNote: text('acknowledged_note'),
        waStatus: text('wa_status').notNull().default('PENDING'),
        waRecipientsJson: jsonb('wa_recipients_json'),
        waLastSentAt: timestamp('wa_last_sent_at', { withTimezone: true }),
        createdById: uuid('created_by_id').references(() => users.id, {
            onDelete: 'set null',
        }),
        createdAt: createdAt(),
        updatedAt: updatedAt(),
    },
    (t) => [
        index('cross_border_referrals_program_report_idx').on(
            t.program,
            t.reportId,
        ),
        index('cross_border_referrals_expires_idx').on(t.expiresAt),
        index('cross_border_referrals_created_idx').on(t.createdAt),
    ],
);

// ---------------------------------------------------------------------------
// VEKTORIS Radar AI tables (Zero PII, lightweight)
// ---------------------------------------------------------------------------

export const aiAlerts = pgTable(
    'ai_alerts',
    {
        id: id(),
        alertKey: text('alert_key').notNull(),
        category: text('category').notNull(),
        program: text('program').notNull(),
        severity: text('severity').notNull(),
        entityType: text('entity_type'),
        entityId: uuid('entity_id'),
        kelurahan: text('kelurahan'),
        institutionId: uuid('institution_id').references(
            () => institutions.id,
            { onDelete: 'set null' },
        ),
        title: text('title').notNull(),
        summary: text('summary').notNull(),
        factorsJson: jsonb('factors_json')
            .notNull()
            .default(sql`'[]'::jsonb`),
        status: text('status').notNull().default('ACTIVE'),
        notifiedAt: timestamp('notified_at', { withTimezone: true }),
        acknowledgedBy: text('acknowledged_by'),
        acknowledgedAt: timestamp('acknowledged_at', { withTimezone: true }),
        createdAt: createdAt(),
        updatedAt: updatedAt(),
    },
    (t) => [
        unique('ai_alerts_alert_key_unique').on(t.alertKey),
        index('ai_alerts_status_severity_idx').on(
            t.status,
            t.severity,
            t.createdAt,
        ),
        index('ai_alerts_inst_program_idx').on(
            t.institutionId,
            t.program,
            t.status,
        ),
        index('ai_alerts_entity_status_idx').on(
            t.entityType,
            t.entityId,
            t.status,
        ),
    ],
);

export const aiWebhookEndpoints = pgTable('ai_webhook_endpoints', {
    id: id(),
    name: text('name').notNull(),
    url: text('url').notNull(),
    secretEncrypted: text('secret_encrypted').notNull(),
    events: text('events')
        .array()
        .notNull()
        .default(sql`'{}'::text[]`),
    minSeverity: text('min_severity').notNull().default('HIGH'),
    isActive: boolean('is_active').notNull().default(true),
    consecutiveFailures: integer('consecutive_failures').notNull().default(0),
    pausedUntil: timestamp('paused_until', { withTimezone: true }),
    lastDeliveryAt: timestamp('last_delivery_at', { withTimezone: true }),
    lastStatusCode: integer('last_status_code'),
    recentDeliveriesJson: jsonb('recent_deliveries_json')
        .notNull()
        .default(sql`'[]'::jsonb`),
    createdById: uuid('created_by_id').references(() => users.id, {
        onDelete: 'set null',
    }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
});

export const schema = {
    user,
    session,
    account,
    verification,
    institutions,
    users,
    sessions,
    accounts,
    verifications,
    reportsRS,
    reportsPE,
    peTasks,
    assets,
    assetRequests,
    assetTransactions,
    riskPredictions,
    dataQualityAlerts,
    notifications,
    conversations,
    conversationUsers,
    messages,
    comments,
    auditLogs,
    systemSettings,
    roles,
    permissions,
    caseReassignments,
    attachments,
    masterData,
    peHouseholdSurveys,
    entityHistory,
    kelurahan,
    foggingCycles,
    waDispatches,
    waWebhookEvents,
    waContactTrust,
    abjSurveys,
    abjSurveyPremises,
    ghprReports,
    ghprVarDoses,
    paghbtbReports,
    leptospirosisReports,
    leptoPeInvestigations,
    leptoWeeklyMonitorings,
    wilayahMaster,
    shortLinks,
    announcements,
    rolePermissions,
    crossBorderWaContacts,
    crossBorderReferrals,
    aiAlerts,
    aiWebhookEndpoints,
};

export const institutionsRelations = relations(institutions, ({ many }) => ({
    users: many(users),
    reportsRS: many(reportsRS),
}));

export const usersRelations = relations(users, ({ one, many }) => ({
    institution: one(institutions, {
        fields: [users.institutionId],
        references: [institutions.id],
    }),
    notifications: many(notifications),
}));

export const reportsRSRelations = relations(reportsRS, ({ one, many }) => ({
    institution: one(institutions, {
        fields: [reportsRS.institutionId],
        references: [institutions.id],
    }),
    createdBy: one(users, {
        fields: [reportsRS.createdById],
        references: [users.id],
    }),
    reportsPE: many(reportsPE),
    attachments: many(attachments),
    comments: many(comments),
}));

export const reportsPERelations = relations(reportsPE, ({ one, many }) => ({
    reportRS: one(reportsRS, {
        fields: [reportsPE.reportRSId],
        references: [reportsRS.id],
    }),
    tasks: many(peTasks),
    surveys: many(peHouseholdSurveys),
    attachments: many(attachments),
}));

export const abjSurveysRelations = relations(abjSurveys, ({ one, many }) => ({
    institution: one(institutions, {
        fields: [abjSurveys.institutionId],
        references: [institutions.id],
    }),
    kelurahan: one(kelurahan, {
        fields: [abjSurveys.kelurahanId],
        references: [kelurahan.id],
    }),
    officer: one(users, {
        fields: [abjSurveys.officerId],
        references: [users.id],
    }),
    premises: many(abjSurveyPremises),
}));

export const abjSurveyPremisesRelations = relations(
    abjSurveyPremises,
    ({ one }) => ({
        survey: one(abjSurveys, {
            fields: [abjSurveyPremises.surveyId],
            references: [abjSurveys.id],
        }),
    }),
);

export const ghprReportsRelations = relations(ghprReports, ({ one, many }) => ({
    institution: one(institutions, {
        fields: [ghprReports.institutionId],
        references: [institutions.id],
    }),
    assignedPuskesmas: one(institutions, {
        fields: [ghprReports.assignedPuskesmasId],
        references: [institutions.id],
    }),
    rabiesCenter: one(institutions, {
        fields: [ghprReports.rabiesCenterInstitutionId],
        references: [institutions.id],
    }),
    createdBy: one(users, {
        fields: [ghprReports.createdById],
        references: [users.id],
    }),
    doses: many(ghprVarDoses),
}));

export const ghprSerumProductType = pgEnum('GhprSerumProductType', [
    'SAR',
    'VAR',
    'SABU',
]);

export const paghbtbReportsRelations = relations(paghbtbReports, ({ one }) => ({
    institution: one(institutions, {
        fields: [paghbtbReports.institutionId],
        references: [institutions.id],
    }),
    assignedPuskesmas: one(institutions, {
        fields: [paghbtbReports.assignedPuskesmasId],
        references: [institutions.id],
    }),
    createdBy: one(users, {
        fields: [paghbtbReports.createdById],
        references: [users.id],
    }),
}));

export const ghprSerumMovementType = pgEnum('GhprSerumMovementType', [
    'IN',
    'OUT',
    'ADJUSTMENT',
]);

export const ghprSerumStocks = pgTable(
    'ghpr_serum_stocks',
    {
        id: id(),
        code: text('code').notNull().unique(),
        name: text('name').notNull(),
        productType: ghprSerumProductType('product_type')
            .notNull()
            .default('SAR'),
        sarSubtype: text('sar_subtype'),
        brand: text('brand'),
        batchNumber: text('batch_number').notNull(),
        expiryDate: timestamp('expiry_date', { withTimezone: true }).notNull(),
        unit: text('unit').notNull().default('vial'),
        currentStock: integer('current_stock').notNull().default(0),
        minimumStock: integer('minimum_stock').notNull().default(5),
        institutionId: uuid('institution_id')
            .notNull()
            .references(() => institutions.id),
        notes: text('notes'),
        isActive: boolean('is_active').notNull().default(true),
        createdById: uuid('created_by_id')
            .notNull()
            .references(() => users.id),
        updatedById: uuid('updated_by_id').references(() => users.id),
        createdAt: createdAt(),
        updatedAt: updatedAt(),
    },
    (t) => [
        index('ghpr_serum_stocks_inst_idx').on(t.institutionId),
        index('ghpr_serum_stocks_type_idx').on(t.productType),
        index('ghpr_serum_stocks_expiry_idx').on(t.expiryDate),
    ],
);

export const ghprSerumMovements = pgTable(
    'ghpr_serum_movements',
    {
        id: id(),
        stockId: uuid('stock_id')
            .notNull()
            .references(() => ghprSerumStocks.id, { onDelete: 'cascade' }),
        movementType: ghprSerumMovementType('movement_type').notNull(),
        quantity: integer('quantity').notNull(),
        stockBefore: integer('stock_before').notNull(),
        stockAfter: integer('stock_after').notNull(),
        reason: text('reason').notNull(),
        ghprReportId: uuid('ghpr_report_id').references(() => ghprReports.id, {
            onDelete: 'set null',
        }),
        ghprVarDoseId: uuid('ghpr_var_dose_id').references(
            () => ghprVarDoses.id,
            {
                onDelete: 'set null',
            },
        ),
        performedById: uuid('performed_by_id')
            .notNull()
            .references(() => users.id),
        createdAt: createdAt(),
    },
    (t) => [
        index('ghpr_serum_movements_stock_idx').on(t.stockId),
        index('ghpr_serum_movements_created_idx').on(t.createdAt),
        index('ghpr_serum_movements_report_idx').on(t.ghprReportId),
    ],
);

export const ghprVarDosesRelations = relations(ghprVarDoses, ({ one }) => ({
    report: one(ghprReports, {
        fields: [ghprVarDoses.ghprReportId],
        references: [ghprReports.id],
    }),
    administeredInstitution: one(institutions, {
        fields: [ghprVarDoses.administeredInstitutionId],
        references: [institutions.id],
    }),
}));

export const ghprSerumStocksRelations = relations(
    ghprSerumStocks,
    ({ one, many }) => ({
        institution: one(institutions, {
            fields: [ghprSerumStocks.institutionId],
            references: [institutions.id],
        }),
        createdBy: one(users, {
            fields: [ghprSerumStocks.createdById],
            references: [users.id],
        }),
        movements: many(ghprSerumMovements),
    }),
);

export const ghprSerumMovementsRelations = relations(
    ghprSerumMovements,
    ({ one }) => ({
        stock: one(ghprSerumStocks, {
            fields: [ghprSerumMovements.stockId],
            references: [ghprSerumStocks.id],
        }),
        performedBy: one(users, {
            fields: [ghprSerumMovements.performedById],
            references: [users.id],
        }),
    }),
);
