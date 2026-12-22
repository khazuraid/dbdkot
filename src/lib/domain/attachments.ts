import { unlink } from 'node:fs/promises';
import { resolve } from 'node:path';
import { and, count, desc, eq, ilike, or, sql, type SQL } from 'drizzle-orm';
import { getDb } from '@/db';
import { ensureDatabaseSchema } from '@/db/ensure-schema';
import {
    attachments,
    ghprReports,
    leptospirosisReports,
    paghbtbReports,
    reportsRS,
    users,
} from '@/db/schema';
import {
    assertInsideUploadRoot,
    attachmentFileExists,
    resolveUploadRoot,
} from '@/lib/attachments';
import { audit } from '@/lib/audit';
import {
    canViewGhprAnimalMonitoring,
    isDkpppOnlyActor,
} from '@/lib/permissions';
import { isValidUuid } from '@/lib/security';
import { actorHasPermission, scopeToInstitution, type Actor } from '@/lib/session';
import { getGhprReportDetail } from './ghpr';
import { getLeptoReportDetail } from './lepto';
import { getPaghbtbReportDetail } from './paghbtb';
import { getReport } from './report-detail';
import { peDetail } from './pe';

export type AttachmentRow = {
    id: string;
    fileName: string;
    fileType: string;
    fileSize: number;
    href: string;
    createdAt: Date;
    exists: boolean;
};

/**
 * Attachments for one report. Authorisation is `getReport`'s: the caller must
 * be party to the report before its file names are even listed, so this cannot
 * become an enumeration endpoint for another tenant's documents.
 *
 * `href` is the download endpoint, which streams the stored file with
 * Content-Disposition: attachment and a sandboxed CSP, so a stored HTML or SVG
 * can never render in the app's origin.
 */
export async function listAttachments(
    actor: Actor,
    reportRSId: string,
): Promise<AttachmentRow[] | null> {
    const report = await getReport(actor, reportRSId);
    if (!report) return null;

    await ensureDatabaseSchema();
    const rows = await getDb()
        .select({
            id: attachments.id,
            fileName: attachments.fileName,
            fileType: attachments.fileType,
            fileSize: attachments.fileSize,
            filePath: attachments.filePath,
            createdAt: attachments.createdAt,
            hasFileData: sql<boolean>`${attachments.fileData} is not null`,
        })
        .from(attachments)
        .where(eq(attachments.reportRSId, report.id))
        .orderBy(desc(attachments.createdAt));

    // The href addresses the row, not the storage path: the handler owns the
    // lookup and re-checks the report, so the URL a caller sees reveals
    // nothing about the upload layout.
    return Promise.all(
        rows.map(async (row) => ({
            id: row.id,
            fileName: row.fileName,
            fileType: row.fileType,
            fileSize: row.fileSize,
            createdAt: row.createdAt,
            href: `/api/attachments?id=${row.id}`,
            exists: await attachmentFileExists(
                row.filePath,
                Boolean(row.hasFileData),
            ),
        })),
    );
}

/**
 * Attachments for one PE report (field photos and official documents).
 */
export async function listPeAttachments(
    actor: Actor,
    reportPEId: string,
): Promise<AttachmentRow[] | null> {
    const detail = await peDetail(actor, reportPEId);
    if (!detail) return null;

    await ensureDatabaseSchema();
    const rows = await getDb()
        .select({
            id: attachments.id,
            fileName: attachments.fileName,
            fileType: attachments.fileType,
            fileSize: attachments.fileSize,
            filePath: attachments.filePath,
            createdAt: attachments.createdAt,
            hasFileData: sql<boolean>`${attachments.fileData} is not null`,
        })
        .from(attachments)
        .where(eq(attachments.reportPEId, reportPEId))
        .orderBy(desc(attachments.createdAt));

    return Promise.all(
        rows.map(async (row) => ({
            id: row.id,
            fileName: row.fileName,
            fileType: row.fileType,
            fileSize: row.fileSize,
            createdAt: row.createdAt,
            href: `/api/attachments?id=${row.id}`,
            exists: await attachmentFileExists(
                row.filePath,
                Boolean(row.hasFileData),
            ),
        })),
    );
}

async function mapAttachmentRows(
    rows: Array<{
        id: string;
        fileName: string;
        fileType: string;
        fileSize: number;
        filePath: string;
        createdAt: Date;
        hasFileData: boolean;
    }>,
): Promise<AttachmentRow[]> {
    return Promise.all(
        rows.map(async (row) => ({
            id: row.id,
            fileName: row.fileName,
            fileType: row.fileType,
            fileSize: row.fileSize,
            createdAt: row.createdAt,
            href: `/api/attachments?id=${row.id}`,
            exists: await attachmentFileExists(
                row.filePath,
                Boolean(row.hasFileData),
            ),
        })),
    );
}

export async function listGhprAttachments(
    actor: Actor,
    ghprReportId: string,
): Promise<AttachmentRow[] | null> {
    if (
        !actorHasPermission(actor, 'ghpr:view') &&
        !canViewGhprAnimalMonitoring(actor)
    ) {
        return null;
    }
    const report = await getGhprReportDetail(actor, ghprReportId);
    if (!report) return null;

    await ensureDatabaseSchema();
    const rows = await getDb()
        .select({
            id: attachments.id,
            fileName: attachments.fileName,
            fileType: attachments.fileType,
            fileSize: attachments.fileSize,
            filePath: attachments.filePath,
            createdAt: attachments.createdAt,
            hasFileData: sql<boolean>`${attachments.fileData} is not null`,
        })
        .from(attachments)
        .where(eq(attachments.ghprReportId, report.id))
        .orderBy(desc(attachments.createdAt));

    return mapAttachmentRows(rows);
}

export async function listPaghbtbAttachments(
    actor: Actor,
    paghbtbReportId: string,
): Promise<AttachmentRow[] | null> {
    if (!actorHasPermission(actor, 'paghbtb:view')) return null;
    const report = await getPaghbtbReportDetail(actor, paghbtbReportId);
    if (!report) return null;

    await ensureDatabaseSchema();
    const rows = await getDb()
        .select({
            id: attachments.id,
            fileName: attachments.fileName,
            fileType: attachments.fileType,
            fileSize: attachments.fileSize,
            filePath: attachments.filePath,
            createdAt: attachments.createdAt,
            hasFileData: sql<boolean>`${attachments.fileData} is not null`,
        })
        .from(attachments)
        .where(eq(attachments.paghbtbReportId, report.id))
        .orderBy(desc(attachments.createdAt));

    return mapAttachmentRows(rows);
}

export async function listLeptoAttachments(
    actor: Actor,
    leptoReportId: string,
): Promise<AttachmentRow[] | null> {
    if (!actorHasPermission(actor, 'lepto:view')) return null;
    const report = await getLeptoReportDetail(actor, leptoReportId, {
        includeHistory: false,
    });
    if (!report) return null;

    await ensureDatabaseSchema();
    const rows = await getDb()
        .select({
            id: attachments.id,
            fileName: attachments.fileName,
            fileType: attachments.fileType,
            fileSize: attachments.fileSize,
            filePath: attachments.filePath,
            createdAt: attachments.createdAt,
            hasFileData: sql<boolean>`${attachments.fileData} is not null`,
        })
        .from(attachments)
        .where(eq(attachments.leptoReportId, report.id))
        .orderBy(desc(attachments.createdAt));

    return mapAttachmentRows(rows);
}

export type AdminUploadedFileModule = 'DBD' | 'GHPR' | 'PAGHBTB' | 'LEPTO';

export type AdminUploadedFileRow = {
    id: string;
    fileName: string;
    fileType: string;
    fileSize: number;
    filePath: string;
    createdAt: Date;
    href: string;
    reportRSId: string | null;
    reportNumber: string | null;
    reportPEId: string | null;
    ghprReportId: string | null;
    paghbtbReportId: string | null;
    leptoReportId: string | null;
    reportModule: AdminUploadedFileModule | null;
    reportHref: string | null;
    uploaderId: string;
    uploaderName: string | null;
    uploaderEmail: string | null;
};

export type AdminUploadedFilesResult = {
    rows: AdminUploadedFileRow[];
    page: number;
    perPage: number;
    total: number;
    summary: {
        allCount: number;
        totalBytes: number;
        imageCount: number;
        pdfCount: number;
    };
};

function escapeLike(input: string): string {
    return input.replace(/[\\%_]/g, '\\$&');
}

export async function listAllUploadedFiles(
    actor: Actor,
    opts: {
        page?: number;
        perPage?: number;
        q?: string;
        kind?: 'image' | 'pdf';
    } = {},
): Promise<AdminUploadedFilesResult> {
    if (actor.role !== 'ADMIN') {
        throw new Error('Forbidden: only ADMIN can list all uploaded files');
    }

    await ensureDatabaseSchema();
    const db = getDb();
    const page = Math.max(1, opts.page ?? 1);
    const perPage = Math.min(100, Math.max(1, opts.perPage ?? 25));
    const offset = (page - 1) * perPage;

    const conditions: SQL[] = [];
    const q = opts.q?.trim();
    if (q) {
        const pattern = `%${escapeLike(q)}%`;
        const searchCond = or(
            ilike(attachments.fileName, pattern),
            ilike(attachments.fileType, pattern),
            ilike(reportsRS.reportNumber, pattern),
            ilike(ghprReports.reportNumber, pattern),
            ilike(paghbtbReports.reportNumber, pattern),
            ilike(leptospirosisReports.reportNumber, pattern),
            ilike(users.name, pattern),
            ilike(users.email, pattern),
        );
        if (searchCond) conditions.push(searchCond);
    }

    if (opts.kind === 'image') {
        conditions.push(ilike(attachments.fileType, 'image/%'));
    } else if (opts.kind === 'pdf') {
        conditions.push(eq(attachments.fileType, 'application/pdf'));
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    const [rows, [filteredCount], [summaryRow]] = await Promise.all([
        db
            .select({
                id: attachments.id,
                fileName: attachments.fileName,
                fileType: attachments.fileType,
                fileSize: attachments.fileSize,
                filePath: attachments.filePath,
                createdAt: attachments.createdAt,
                reportRSId: attachments.reportRSId,
                reportNumber: reportsRS.reportNumber,
                reportPEId: attachments.reportPEId,
                ghprReportId: attachments.ghprReportId,
                ghprReportNumber: ghprReports.reportNumber,
                paghbtbReportId: attachments.paghbtbReportId,
                paghbtbReportNumber: paghbtbReports.reportNumber,
                leptoReportId: attachments.leptoReportId,
                leptoReportNumber: leptospirosisReports.reportNumber,
                uploaderId: attachments.uploadedBy,
                uploaderName: users.name,
                uploaderEmail: users.email,
            })
            .from(attachments)
            .leftJoin(reportsRS, eq(attachments.reportRSId, reportsRS.id))
            .leftJoin(
                ghprReports,
                eq(attachments.ghprReportId, ghprReports.id),
            )
            .leftJoin(
                paghbtbReports,
                eq(attachments.paghbtbReportId, paghbtbReports.id),
            )
            .leftJoin(
                leptospirosisReports,
                eq(attachments.leptoReportId, leptospirosisReports.id),
            )
            .leftJoin(users, eq(attachments.uploadedBy, users.id))
            .where(whereClause)
            .orderBy(desc(attachments.createdAt))
            .limit(perPage)
            .offset(offset),
        db
            .select({ value: count() })
            .from(attachments)
            .leftJoin(reportsRS, eq(attachments.reportRSId, reportsRS.id))
            .leftJoin(
                ghprReports,
                eq(attachments.ghprReportId, ghprReports.id),
            )
            .leftJoin(
                paghbtbReports,
                eq(attachments.paghbtbReportId, paghbtbReports.id),
            )
            .leftJoin(
                leptospirosisReports,
                eq(attachments.leptoReportId, leptospirosisReports.id),
            )
            .leftJoin(users, eq(attachments.uploadedBy, users.id))
            .where(whereClause),
        db
            .select({
                allCount: count(),
                totalBytes: sql<number>`coalesce(sum(${attachments.fileSize}), 0)::bigint`,
                imageCount: sql<number>`count(*) filter (where ${attachments.fileType} like 'image/%')::int`,
                pdfCount: sql<number>`count(*) filter (where ${attachments.fileType} = 'application/pdf')::int`,
            })
            .from(attachments),
    ]);

    return {
        rows: rows.map((row) => {
            let reportModule: AdminUploadedFileModule | null = null;
            let reportHref: string | null = null;
            let resolvedNumber: string | null = null;

            if (row.ghprReportId) {
                reportModule = 'GHPR';
                reportHref = `/ghpr/${row.ghprReportId}`;
                resolvedNumber = row.ghprReportNumber ?? null;
            } else if (row.paghbtbReportId) {
                reportModule = 'PAGHBTB';
                reportHref = `/paghbtb/${row.paghbtbReportId}`;
                resolvedNumber = row.paghbtbReportNumber ?? null;
            } else if (row.leptoReportId) {
                reportModule = 'LEPTO';
                reportHref = `/lepto/${row.leptoReportId}`;
                resolvedNumber = row.leptoReportNumber ?? null;
            } else if (row.reportRSId) {
                reportModule = 'DBD';
                reportHref = `/laporan/${row.reportRSId}`;
                resolvedNumber = row.reportNumber ?? null;
            }

            return {
                id: row.id,
                fileName: row.fileName,
                fileType: row.fileType,
                fileSize: row.fileSize,
                filePath: row.filePath,
                createdAt: row.createdAt,
                href: `/api/attachments?id=${row.id}`,
                reportRSId: row.reportRSId,
                reportNumber: resolvedNumber,
                reportPEId: row.reportPEId,
                ghprReportId: row.ghprReportId,
                paghbtbReportId: row.paghbtbReportId,
                leptoReportId: row.leptoReportId,
                reportModule,
                reportHref,
                uploaderId: row.uploaderId,
                uploaderName: row.uploaderName,
                uploaderEmail: row.uploaderEmail,
            };
        }),
        page,
        perPage,
        total: Number(filteredCount?.value ?? 0),
        summary: {
            allCount: Number(summaryRow?.allCount ?? 0),
            totalBytes: Number(summaryRow?.totalBytes ?? 0),
            imageCount: Number(summaryRow?.imageCount ?? 0),
            pdfCount: Number(summaryRow?.pdfCount ?? 0),
        },
    };
}

export async function deleteUploadedFile(
    actor: Actor,
    id: string,
): Promise<{ ok: true } | { ok: false; message: string }> {
    if (actor.role !== 'ADMIN') {
        return {
            ok: false,
            message: 'Hanya administrator yang dapat menghapus berkas.',
        };
    }

    if (!/^[0-9a-f-]{36}$/i.test(id)) {
        return { ok: false, message: 'ID berkas tidak valid.' };
    }

    const db = getDb();
    const [existing] = await db
        .select({
            id: attachments.id,
            fileName: attachments.fileName,
            filePath: attachments.filePath,
            fileType: attachments.fileType,
            fileSize: attachments.fileSize,
            reportRSId: attachments.reportRSId,
        })
        .from(attachments)
        .where(eq(attachments.id, id))
        .limit(1);

    if (!existing) {
        return { ok: false, message: 'Berkas tidak ditemukan.' };
    }

    const safeRelPath = assertInsideUploadRoot(existing.filePath);
    const absolutePath = resolve(resolveUploadRoot(), safeRelPath);

    try {
        await unlink(absolutePath);
    } catch (err) {
        if ((err as { code?: string }).code !== 'ENOENT') {
            return {
                ok: false,
                message: 'Gagal menghapus berkas fisik dari penyimpanan.',
            };
        }
    }

    await db.delete(attachments).where(eq(attachments.id, id));

    await audit({
        actor,
        action: 'DELETE',
        entityType: 'ATTACHMENT',
        entityId: id,
        changes: {
            fileName: { from: existing.fileName, to: null },
            fileType: { from: existing.fileType, to: null },
            fileSize: { from: existing.fileSize, to: null },
            reportRSId: { from: existing.reportRSId, to: null },
        },
    });

    return { ok: true };
}

/**
 * Deletes a case/PE attachment when the underlying file is missing from both
 * PostgreSQL and disk (any authorized party to the report/PE may clean up the
 * orphaned row), or when the caller is ADMIN.
 */
export async function deleteCaseAttachment(
    actor: Actor,
    id: string,
): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
    if (!isValidUuid(id)) {
        return { ok: false, status: 400, error: 'ID berkas tidak valid.' };
    }

    await ensureDatabaseSchema();
    const db = getDb();
    const [existing] = await db
        .select({
            id: attachments.id,
            fileName: attachments.fileName,
            filePath: attachments.filePath,
            fileType: attachments.fileType,
            fileSize: attachments.fileSize,
            reportRSId: attachments.reportRSId,
            reportPEId: attachments.reportPEId,
            ghprReportId: attachments.ghprReportId,
            paghbtbReportId: attachments.paghbtbReportId,
            leptoReportId: attachments.leptoReportId,
            uploadedBy: attachments.uploadedBy,
            hasFileData: sql<boolean>`${attachments.fileData} is not null`,
        })
        .from(attachments)
        .where(eq(attachments.id, id))
        .limit(1);

    if (!existing) {
        return { ok: false, status: 404, error: 'Berkas tidak ditemukan.' };
    }

    if (actor.role !== 'ADMIN') {
        const instId = scopeToInstitution(actor);
        if (existing.reportPEId) {
            if (
                actor.role === 'RUMAH_SAKIT' ||
                (!actorHasPermission(actor, 'pe:delete') &&
                    !actorHasPermission(actor, 'pe:update'))
            ) {
                return {
                    ok: false,
                    status: 403,
                    error: 'Tidak memiliki izin menghapus lampiran PE.',
                };
            }
            const pe = await peDetail(actor, existing.reportPEId);
            if (!pe) {
                return {
                    ok: false,
                    status: 404,
                    error: 'Berkas tidak ditemukan.',
                };
            }
        } else if (existing.reportRSId) {
            if (
                !actorHasPermission(actor, 'dbd:delete') &&
                !actorHasPermission(actor, 'dbd:update')
            ) {
                return {
                    ok: false,
                    status: 403,
                    error: 'Tidak memiliki izin menghapus lampiran pada laporan ini.',
                };
            }
            const report = await getReport(actor, existing.reportRSId);
            if (!report) {
                return {
                    ok: false,
                    status: 404,
                    error: 'Berkas tidak ditemukan.',
                };
            }
            if (actor.role === 'RUMAH_SAKIT' && report.institutionId !== instId) {
                return {
                    ok: false,
                    status: 403,
                    error: 'Tidak memiliki izin menghapus lampiran pada laporan ini.',
                };
            }
        } else if (existing.ghprReportId) {
            if (
                isDkpppOnlyActor(actor) ||
                (!actorHasPermission(actor, 'ghpr:delete') &&
                    !actorHasPermission(actor, 'ghpr:update'))
            ) {
                return {
                    ok: false,
                    status: 403,
                    error: 'Tidak memiliki izin menghapus lampiran GHPR.',
                };
            }
            const report = await getGhprReportDetail(
                actor,
                existing.ghprReportId,
            );
            if (!report) {
                return {
                    ok: false,
                    status: 404,
                    error: 'Berkas tidak ditemukan.',
                };
            }
            if (
                actor.role === 'RUMAH_SAKIT' &&
                report.institutionId !== instId &&
                report.rabiesCenterInstitutionId !== instId &&
                existing.uploadedBy !== actor.userId
            ) {
                return {
                    ok: false,
                    status: 403,
                    error: 'Tidak memiliki izin menghapus lampiran GHPR ini.',
                };
            }
        } else if (existing.paghbtbReportId) {
            if (
                !actorHasPermission(actor, 'paghbtb:delete') &&
                !actorHasPermission(actor, 'paghbtb:update')
            ) {
                return {
                    ok: false,
                    status: 403,
                    error: 'Tidak memiliki izin menghapus lampiran PAGHBTB.',
                };
            }
            const report = await getPaghbtbReportDetail(
                actor,
                existing.paghbtbReportId,
            );
            if (!report) {
                return {
                    ok: false,
                    status: 404,
                    error: 'Berkas tidak ditemukan.',
                };
            }
            if (
                actor.role === 'RUMAH_SAKIT' &&
                report.institutionId !== instId &&
                existing.uploadedBy !== actor.userId
            ) {
                return {
                    ok: false,
                    status: 403,
                    error: 'Tidak memiliki izin menghapus lampiran PAGHBTB ini.',
                };
            }
        } else if (existing.leptoReportId) {
            if (
                !actorHasPermission(actor, 'lepto:delete') &&
                !actorHasPermission(actor, 'lepto:update')
            ) {
                return {
                    ok: false,
                    status: 403,
                    error: 'Tidak memiliki izin menghapus lampiran Leptospirosis.',
                };
            }
            const report = await getLeptoReportDetail(
                actor,
                existing.leptoReportId,
                { includeHistory: false },
            );
            if (!report) {
                return {
                    ok: false,
                    status: 404,
                    error: 'Berkas tidak ditemukan.',
                };
            }
            if (
                actor.role === 'RUMAH_SAKIT' &&
                report.institutionId !== instId &&
                existing.uploadedBy !== actor.userId
            ) {
                return {
                    ok: false,
                    status: 403,
                    error: 'Tidak memiliki izin menghapus lampiran Leptospirosis ini.',
                };
            }
        } else {
            return {
                ok: false,
                status: 403,
                error: 'Tidak memiliki izin menghapus berkas ini.',
            };
        }
    }

    const exists = await attachmentFileExists(
        existing.filePath,
        Boolean(existing.hasFileData),
    );
    if (exists && actor.role !== 'ADMIN') {
        return {
            ok: false,
            status: 403,
            error: 'Berkas yang masih tersedia hanya dapat dihapus oleh administrator.',
        };
    }

    try {
        const safeRel = assertInsideUploadRoot(existing.filePath);
        const absolutePath = resolve(resolveUploadRoot(), safeRel);
        if (absolutePath.startsWith(`${resolveUploadRoot()}/`)) {
            await unlink(absolutePath).catch(() => {});
        }
    } catch {
        // Ignore invalid/missing disk cache paths during orphan cleanup.
    }

    await db.delete(attachments).where(eq(attachments.id, id));

    await audit({
        actor,
        action: 'DELETE',
        entityType: 'ATTACHMENT',
        entityId: id,
        changes: {
            fileName: { from: existing.fileName, to: null },
            fileType: { from: existing.fileType, to: null },
            fileSize: { from: existing.fileSize, to: null },
            reportRSId: { from: existing.reportRSId, to: null },
            reportPEId: { from: existing.reportPEId, to: null },
            ghprReportId: { from: existing.ghprReportId, to: null },
            paghbtbReportId: { from: existing.paghbtbReportId, to: null },
            leptoReportId: { from: existing.leptoReportId, to: null },
            missingFileCleanup: { from: null, to: !exists },
        },
    });

    return { ok: true };
}

