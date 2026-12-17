import { actorHasPermission, requirePermission } from '@/lib/session';
import {
    getAbjAnalytics,
    getAbjFormOptions,
    getAbjMapZones,
    listAbjSurveys,
} from '@/lib/domain/abj';
import type {
    AbjSurveyCategory,
    AbjSurveyStatus,
} from '@/lib/domain/abj-labels';
import { parsePeriodParams } from '@/lib/domain/report-period';
import { readPage } from '@/components/shell/pager-view';
import { AbjWorkspace } from './abj-workspace';

export const instant = false;

const VALID_TABS = new Set([
    'daftar',
    'peta',
    'analitik',
    'komparasi',
    'verifikasi',
]);
const VALID_CATEGORIES = new Set<AbjSurveyCategory>([
    'PJB_RUTIN',
    'G1R1J',
    'TTU',
    'PT',
    'TPP',
    'SURVEI_KHUSUS',
]);
const VALID_STATUSES = new Set<AbjSurveyStatus>([
    'DRAFT',
    'SUBMITTED',
    'VERIFIED',
    'REJECTED',
]);

export default async function AbjPage({
    searchParams,
}: {
    searchParams: Promise<{
        p?: string;
        y?: string;
        v?: string;
        d?: string;
        kec?: string;
        pk?: string;
        cat?: string;
        status?: string;
        verifiedOnly?: string;
        q?: string;
        tab?: string;
        page?: string;
    }>;
}) {
    const actor = await requirePermission(
        'abj:view',
        'PUSKESMAS',
        'DINKES',
        'ADMIN',
    );
    const sp = await searchParams;
    const period = parsePeriodParams(sp);
    const page = readPage(sp.page);

    const category =
        sp.cat && VALID_CATEGORIES.has(sp.cat as AbjSurveyCategory)
            ? (sp.cat as AbjSurveyCategory)
            : undefined;
    const status =
        sp.status && VALID_STATUSES.has(sp.status as AbjSurveyStatus)
            ? (sp.status as AbjSurveyStatus)
            : undefined;
    const verifiedOnly = sp.verifiedOnly === '1';
    const kecamatan = (sp.kec ?? '').trim();
    const puskesmasId = (sp.pk ?? '').trim();
    const q = (sp.q ?? '').trim();
    const canCreate = actorHasPermission(actor, 'abj:create');
    const canUpdate = actorHasPermission(actor, 'abj:update');
    const isCityVerifier =
        (actor.role === 'DINKES' || actor.role === 'ADMIN') && canUpdate;
    const initialTab =
        sp.tab &&
        VALID_TABS.has(sp.tab) &&
        (sp.tab !== 'verifikasi' || isCityVerifier)
            ? (sp.tab as
                  | 'daftar'
                  | 'peta'
                  | 'analitik'
                  | 'komparasi'
                  | 'verifikasi')
            : 'daftar';

    const commonFilters = {
        kecamatan: kecamatan || undefined,
        puskesmasId: puskesmasId || undefined,
        category,
        verifiedOnly,
    };

    const [filterOptions, surveys, analytics, mapZones, pendingVerify] =
        await Promise.all([
            getAbjFormOptions(actor),
            listAbjSurveys(actor, {
                ...commonFilters,
                period,
                status,
                q: q || undefined,
                page,
                perPage: 25,
            }),
            getAbjAnalytics(actor, period, commonFilters),
            getAbjMapZones(actor, period, commonFilters),
            isCityVerifier
                ? listAbjSurveys(actor, {
                      status: 'SUBMITTED',
                      page: 1,
                      perPage: 100,
                  })
                : Promise.resolve(null),
        ]);

    return (
        <AbjWorkspace
            role={actor.role}
            institutionId={actor.institutionId}
            canCreate={canCreate}
            canEdit={canUpdate}
            canVerify={isCityVerifier}
            period={period}
            initialTab={initialTab}
            filters={{
                kecamatan,
                puskesmasId,
                category: category ?? '',
                status: status ?? '',
                verifiedOnly,
                q,
            }}
            filterOptions={filterOptions}
            surveys={surveys}
            analytics={analytics}
            mapZones={mapZones}
            pendingVerificationRows={pendingVerify?.rows ?? []}
        />
    );
}
