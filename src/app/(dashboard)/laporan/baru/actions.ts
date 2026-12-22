'use server';

import { revalidatePath } from 'next/cache';
import { requirePermission, requireProgram } from '@/lib/session';
import { getDb } from '@/db';
import { ensureDatabaseSchema } from '@/db/ensure-schema';
import { hashPii } from '@/lib/crypto';
import { toDateIsoJakarta } from '@/lib/domain/form-contracts';
import { createReport, createReportSchema } from '@/lib/domain/report-create';
import type { ReportStatus } from '@/lib/domain/report-labels';
import {
    findNikConflict,
    getPatientDbdHistoryByNikHash,
} from '@/lib/domain/report-nik';
import {
    geocodeDomicileAddress,
    type GeocodeResult,
} from '@/lib/actions/geocode';
import { consumeRateLimit } from '@/lib/rate-limit';
import { isValidUuid } from '@/lib/security';

export type { GeocodeResult };

export type FormState = {
    error?: string;
    fieldErrors?: Record<string, string>;
    ok?: boolean;
    id?: string;
    isDraft?: boolean;
    crossBorder?: boolean;
    episodeNumber?: number | null;
};

export async function submitReport(
    _prev: FormState,
    formData: FormData,
): Promise<FormState> {
    const parsed = createReportSchema.safeParse(Object.fromEntries(formData));

    if (!parsed.success) {
        const fieldErrors: Record<string, string> = {};
        for (const issue of parsed.error.issues) {
            const key = String(issue.path[0] ?? 'form');
            fieldErrors[key] ??= issue.message;
        }
        return { fieldErrors };
    }

    try {
        const actor = await requirePermission('dbd:create');
        const result = await createReport(actor, parsed.data);

        if (!result.ok) {
            if (result.duplicateNik) {
                return {
                    error: result.error,
                    fieldErrors: { patientNik: result.error },
                };
            }
            return { error: result.error };
        }

        revalidatePath('/laporan');
        revalidatePath('/laporan/rekap');
        revalidatePath('/dasbor');

        return {
            ok: true,
            id: result.id,
            isDraft: result.isDraft,
            crossBorder: result.crossBorder,
            episodeNumber: result.episodeNumber,
        };
    } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        console.error('[submitReport] unhandled error:', err);
        if (msg.includes('PII_ENCRYPTION_KEY is not set')) {
            return {
                error: 'PII_ENCRYPTION_KEY belum terbaca di runtime container. Pastikan variabel disetel untuk Runtime (bukan Build-only) lalu restart/redeploy.',
            };
        }
        if (msg.includes('PII_HASH_KEY is not set')) {
            return {
                error: 'PII_HASH_KEY belum terbaca di runtime container. Pastikan PII_HASH_KEY ikut disetel di env lalu redeploy.',
            };
        }
        if (msg.includes('PII_ENCRYPTION_KEY')) {
            return {
                error: `Format PII_ENCRYPTION_KEY tidak valid (${msg}). Gunakan 32 byte base64 (openssl rand -base64 32) atau 64 karakter hex (openssl rand -hex 32).`,
            };
        }
        return {
            error: 'Terjadi kesalahan pada server saat menyimpan laporan. Silakan coba lagi.',
        };
    }
}

export type DuplicateNikCheckResult =
    | {
          duplicate: false;
          reinfection?: boolean;
          nextEpisodeNumber?: number;
          previousEpisodes?: Array<{
              reportNumber: string;
              episodeNumber: number;
              admissionDate: string;
              caseType: string;
              status: ReportStatus;
              facilityName: string | null;
          }>;
      }
    | {
          duplicate: true;
          message: string;
          reportNumber: string;
          facilityName: string | null;
      };

export async function checkDuplicateNikAction(
    rawNik: string,
    excludeReportId?: string,
    admissionDateIso?: string,
): Promise<DuplicateNikCheckResult> {
    const actor = await requireProgram('DBD');
    const rate = await consumeRateLimit(`check-nik:${actor.userId}`, 60, 60);
    if (!rate.allowed) {
        return { duplicate: false };
    }

    const cleaned = (rawNik ?? '').trim().replace(/[\s_-]/g, '');
    if (!/^\d{16}$/.test(cleaned)) {
        return { duplicate: false };
    }

    await ensureDatabaseSchema();
    const db = getDb();
    const nikHash = hashPii(cleaned);
    const excludeId =
        excludeReportId && isValidUuid(excludeReportId)
            ? excludeReportId
            : undefined;
    const parsedAdm = admissionDateIso ? new Date(admissionDateIso) : null;
    const validAdmission =
        parsedAdm && !Number.isNaN(parsedAdm.getTime()) ? parsedAdm : null;

    const conflict = await findNikConflict(
        db,
        nikHash,
        validAdmission,
        excludeId,
    );

    if (conflict) {
        return {
            duplicate: true,
            message: conflict.message,
            reportNumber: conflict.reportNumber,
            facilityName: conflict.facilityName,
        };
    }

    const history = await getPatientDbdHistoryByNikHash(db, nikHash, {
        currentReportId: excludeId,
        viewerActor: actor,
    });
    const prior = excludeId
        ? history.episodes.filter((ep) => ep.id !== excludeId)
        : history.episodes;

    if (prior.length === 0) {
        return { duplicate: false };
    }

    const refTime = (validAdmission ?? new Date()).getTime();
    const nextEpisodeNumber =
        prior.filter((ep) => ep.admissionDate.getTime() <= refTime).length + 1;

    return {
        duplicate: false,
        reinfection: true,
        nextEpisodeNumber,
        previousEpisodes: prior.map((ep) => ({
            reportNumber: ep.reportNumber,
            episodeNumber: ep.episodeNumber,
            admissionDate: toDateIsoJakarta(ep.admissionDate),
            caseType: ep.caseType,
            status: ep.status,
            facilityName: ep.facilityName,
        })),
    };
}

export async function geocodePatientAddress(params: {
    address?: string;
    kelurahan?: string;
    kecamatan?: string;
    kota?: string;
}): Promise<GeocodeResult> {
    await requireProgram('DBD');
    return geocodeDomicileAddress(params);
}
