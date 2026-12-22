import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { eq, sql } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { getDb } from '@/db';
import { ensureDatabaseSchema } from '@/db/ensure-schema';
import { attachments } from '@/db/schema';
import {
    assertInsideUploadRoot,
    attachmentUploadSchema,
    buildStoragePath,
    isAllowedExtension,
    resolveUploadRoot,
    validateMagicBytes,
} from '@/lib/attachments';
import { audit } from '@/lib/audit';
import {
    deleteCaseAttachment,
    listAttachments,
    listGhprAttachments,
    listLeptoAttachments,
    listPaghbtbAttachments,
    listPeAttachments,
} from '@/lib/domain/attachments';
import { getGhprReportDetail } from '@/lib/domain/ghpr';
import { getLeptoReportDetail } from '@/lib/domain/lepto';
import { getPaghbtbReportDetail } from '@/lib/domain/paghbtb';
import { peDetail } from '@/lib/domain/pe';
import { getReport } from '@/lib/domain/report-detail';
import {
    canInputGhprAnimalMonitoring,
    canViewGhprAnimalMonitoring,
} from '@/lib/permissions';
import { consumeRateLimit } from '@/lib/rate-limit';
import { isValidUuid } from '@/lib/security';
import { actorHasPermission, requireActor, scopeToInstitution } from '@/lib/session';

/**
 * One attachment's bytes, for the download link the report page renders.
 * Listed by id, authorised through the owning report — never by path — so the
 * href carries no storage layout the caller could edit. Served as an
 * attachment with a sandboxed CSP: a stored SVG or PDF can never execute in
 * this origin.
 */
async function serve(request: Request) {
    // An anonymous probe of a file id is a 401, not an unhandled throw.
    const actor = await requireActor().catch(() => null);
    if (!actor) {
        return NextResponse.json({ error: 'Tidak masuk.' }, { status: 401 });
    }

    const id = new URL(request.url).searchParams.get('id') ?? '';
    if (!/^[0-9a-f-]{36}$/i.test(id)) {
        return NextResponse.json(
            { error: 'Berkas tidak ditemukan.' },
            { status: 404 },
        );
    }

    await ensureDatabaseSchema();
    const db = getDb();
    const [row] = await db
        .select({
            filePath: attachments.filePath,
            fileName: attachments.fileName,
            fileType: attachments.fileType,
            reportRSId: attachments.reportRSId,
            reportPEId: attachments.reportPEId,
            ghprReportId: attachments.ghprReportId,
            paghbtbReportId: attachments.paghbtbReportId,
            leptoReportId: attachments.leptoReportId,
            hasFileData: sql<boolean>`${attachments.fileData} is not null`,
        })
        .from(attachments)
        .where(eq(attachments.id, id))
        .limit(1);

    if (!row) {
        return NextResponse.json(
            { error: 'Berkas tidak ditemukan.' },
            { status: 404 },
        );
    }

    if (actor.role !== 'ADMIN') {
        let authorized = false;
        if (row.reportPEId) {
            if (actor.role !== 'RUMAH_SAKIT') {
                const pe = await peDetail(actor, row.reportPEId);
                if (pe) authorized = true;
            }
        } else if (row.reportRSId) {
            const report = await getReport(actor, row.reportRSId);
            if (report) authorized = true;
        } else if (row.ghprReportId) {
            if (
                actorHasPermission(actor, 'ghpr:view') ||
                canViewGhprAnimalMonitoring(actor)
            ) {
                const report = await getGhprReportDetail(
                    actor,
                    row.ghprReportId,
                );
                if (report) authorized = true;
            }
        } else if (row.paghbtbReportId) {
            if (actorHasPermission(actor, 'paghbtb:view')) {
                const report = await getPaghbtbReportDetail(
                    actor,
                    row.paghbtbReportId,
                );
                if (report) authorized = true;
            }
        } else if (row.leptoReportId) {
            if (actorHasPermission(actor, 'lepto:view')) {
                const report = await getLeptoReportDetail(
                    actor,
                    row.leptoReportId,
                    { includeHistory: false },
                );
                if (report) authorized = true;
            }
        }

        if (!authorized) {
            return NextResponse.json(
                { error: 'Berkas tidak ditemukan.' },
                { status: 404 },
            );
        }
    }

    let safeRel: string;
    try {
        safeRel = assertInsideUploadRoot(row.filePath);
    } catch {
        return NextResponse.json(
            { error: 'Berkas tidak ditemukan.' },
            { status: 404 },
        );
    }

    const uploadRoot = resolveUploadRoot();
    const absolute = resolve(uploadRoot, safeRel);
    if (!absolute.startsWith(`${uploadRoot}/`)) {
        return NextResponse.json(
            { error: 'Berkas tidak ditemukan.' },
            { status: 404 },
        );
    }

    let bytes: Uint8Array | null = null;
    try {
        bytes = new Uint8Array(await readFile(absolute));
        if (!row.hasFileData && bytes.byteLength > 0) {
            void db
                .update(attachments)
                .set({ fileData: Buffer.from(bytes) })
                .where(eq(attachments.id, id))
                .catch(() => {});
        }
    } catch {
        // Disk cache may be empty after a container redeploy; fall back to PostgreSQL.
        const [dbRow] = await db
            .select({ fileData: attachments.fileData })
            .from(attachments)
            .where(eq(attachments.id, id))
            .limit(1);
        if (dbRow?.fileData && dbRow.fileData.byteLength > 0) {
            const cachedBytes = new Uint8Array(dbRow.fileData);
            bytes = cachedBytes;
            // Narrowed into a const: inside the callback the outer `bytes`
            // widens back to its declared type.
            void mkdir(dirname(absolute), { recursive: true })
                .then(() => writeFile(absolute, cachedBytes))
                .catch(() => {});
        }
    }

    if (!bytes) {
        return NextResponse.json(
            { error: 'Berkas tidak ditemukan.' },
            { status: 404 },
        );
    }

    await audit({
        actor,
        action: 'READ_PII',
        entityType: 'ATTACHMENT',
        entityId: id,
        changes: {
            reportRSId: { from: null, to: row.reportRSId },
            reportPEId: { from: null, to: row.reportPEId },
            ghprReportId: { from: null, to: row.ghprReportId },
            paghbtbReportId: { from: null, to: row.paghbtbReportId },
            leptoReportId: { from: null, to: row.leptoReportId },
        },
    });

    const isInline = new URL(request.url).searchParams.get('inline') === 'true';
    const isImage = row.fileType.startsWith('image/');
    const isPdf = row.fileType === 'application/pdf';

    return new Response(bytes as BodyInit, {
        headers: {
            'Content-Type': row.fileType,
            'Content-Disposition': `${isInline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(row.fileName)}`,
            'X-Content-Type-Options': 'nosniff',
            'X-Frame-Options': 'SAMEORIGIN',
            'Content-Security-Policy':
                isInline && (isImage || isPdf)
                    ? "default-src 'self'; img-src 'self' data: blob:; style-src 'unsafe-inline'; object-src 'self'; frame-ancestors 'self'"
                    : "default-src 'none'; sandbox",
            'Cache-Control': 'private, no-store',
        },
    });
}

/**
 * Attachments for one report or PE report. Reads are scoped by tenant check.
 */
export async function GET(request: Request) {
    if (new URL(request.url).searchParams.has('id')) return serve(request);

    const actor = await requireActor().catch(() => null);
    if (!actor) {
        return NextResponse.json({ error: 'Tidak masuk.' }, { status: 401 });
    }
    scopeToInstitution(actor);

    const params = new URL(request.url).searchParams;

    const ghprReportId = params.get('ghprReportId');
    if (ghprReportId) {
        if (!isValidUuid(ghprReportId)) {
            return NextResponse.json(
                { error: 'ghprReportId tidak valid.' },
                { status: 400 },
            );
        }
        const rows = await listGhprAttachments(actor, ghprReportId);
        if (!rows) {
            return NextResponse.json(
                { error: 'Laporan GHPR tidak ditemukan.' },
                { status: 404 },
            );
        }
        return NextResponse.json({ rows });
    }

    const paghbtbReportId = params.get('paghbtbReportId');
    if (paghbtbReportId) {
        if (!isValidUuid(paghbtbReportId)) {
            return NextResponse.json(
                { error: 'paghbtbReportId tidak valid.' },
                { status: 400 },
            );
        }
        const rows = await listPaghbtbAttachments(actor, paghbtbReportId);
        if (!rows) {
            return NextResponse.json(
                { error: 'Laporan PAGHBTB tidak ditemukan.' },
                { status: 404 },
            );
        }
        return NextResponse.json({ rows });
    }

    const leptoReportId = params.get('leptoReportId');
    if (leptoReportId) {
        if (!isValidUuid(leptoReportId)) {
            return NextResponse.json(
                { error: 'leptoReportId tidak valid.' },
                { status: 400 },
            );
        }
        const rows = await listLeptoAttachments(actor, leptoReportId);
        if (!rows) {
            return NextResponse.json(
                { error: 'Laporan Leptospirosis tidak ditemukan.' },
                { status: 404 },
            );
        }
        return NextResponse.json({ rows });
    }

    const reportPEId = params.get('reportPEId');
    if (reportPEId) {
        if (actor.role === 'RUMAH_SAKIT') {
            return NextResponse.json(
                { error: 'Tidak memiliki izin melihat lampiran PE.' },
                { status: 403 },
            );
        }
        const rows = await listPeAttachments(actor, reportPEId);
        if (!rows) {
            return NextResponse.json(
                { error: 'Laporan PE tidak ditemukan.' },
                { status: 404 },
            );
        }
        return NextResponse.json({ rows });
    }

    const reportRSId = params.get('reportRSId');
    if (!reportRSId) {
        return NextResponse.json(
            {
                error: 'reportRSId, reportPEId, ghprReportId, paghbtbReportId, atau leptoReportId wajib diisi.',
            },
            { status: 400 },
        );
    }

    const rows = await listAttachments(actor, reportRSId);
    if (!rows) {
        return NextResponse.json(
            { error: 'Laporan tidak ditemukan.' },
            { status: 404 },
        );
    }

    return NextResponse.json({ rows });
}

export async function POST(request: Request) {
    const actor = await requireActor().catch(() => null);
    if (!actor) {
        return NextResponse.json({ error: 'Tidak masuk.' }, { status: 401 });
    }
    const instId = scopeToInstitution(actor);

    const rate = await consumeRateLimit(`upload:att:${actor.userId}`, 60, 30);
    if (!rate.allowed) {
        return NextResponse.json(
            { error: 'Terlalu banyak unggahan. Coba sebentar lagi.' },
            {
                status: 429,
                headers: { 'Retry-After': String(rate.retryAfter ?? 60) },
            },
        );
    }

    const form = await request.formData();
    const file = form.get('file');
    const reportRSId = form.get('reportRSId')
        ? String(form.get('reportRSId'))
        : null;
    const reportPEId = form.get('reportPEId')
        ? String(form.get('reportPEId'))
        : null;
    const ghprReportId = form.get('ghprReportId')
        ? String(form.get('ghprReportId'))
        : null;
    const paghbtbReportId = form.get('paghbtbReportId')
        ? String(form.get('paghbtbReportId'))
        : null;
    const leptoReportId = form.get('leptoReportId')
        ? String(form.get('leptoReportId'))
        : null;

    if (!(file instanceof File)) {
        return NextResponse.json(
            { error: 'Berkas wajib dikirim.' },
            { status: 400 },
        );
    }

    const moduleTargets = [
        reportRSId || reportPEId ? 'dbd' : null,
        ghprReportId ? 'ghpr' : null,
        paghbtbReportId ? 'paghbtb' : null,
        leptoReportId ? 'lepto' : null,
    ].filter(Boolean);

    if (moduleTargets.length === 0) {
        return NextResponse.json(
            {
                error: 'reportRSId, reportPEId, ghprReportId, paghbtbReportId, atau leptoReportId wajib diisi.',
            },
            { status: 400 },
        );
    }

    if (moduleTargets.length > 1) {
        return NextResponse.json(
            { error: 'Unggahan hanya boleh menargetkan satu modul laporan.' },
            { status: 400 },
        );
    }

    if (
        (reportRSId && !isValidUuid(reportRSId)) ||
        (reportPEId && !isValidUuid(reportPEId)) ||
        (ghprReportId && !isValidUuid(ghprReportId)) ||
        (paghbtbReportId && !isValidUuid(paghbtbReportId)) ||
        (leptoReportId && !isValidUuid(leptoReportId))
    ) {
        return NextResponse.json(
            { error: 'Identitas laporan tidak valid.' },
            { status: 400 },
        );
    }

    let targetReportRSId = reportRSId;
    if (ghprReportId) {
        const canUploadGhpr =
            actorHasPermission(actor, 'ghpr:update') ||
            actorHasPermission(actor, 'ghpr:create') ||
            canInputGhprAnimalMonitoring(actor);
        if (!canUploadGhpr) {
            return NextResponse.json(
                {
                    error: 'Tidak memiliki izin mengunggah lampiran GHPR.',
                },
                { status: 403 },
            );
        }
        const report = await getGhprReportDetail(actor, ghprReportId);
        if (!report) {
            return NextResponse.json(
                { error: 'Laporan GHPR tidak ditemukan atau tidak diizinkan.' },
                { status: 403 },
            );
        }
        if (
            actor.role === 'RUMAH_SAKIT' &&
            report.institutionId !== instId &&
            report.rabiesCenterInstitutionId !== instId
        ) {
            return NextResponse.json(
                {
                    error: 'Tidak memiliki izin mengunggah lampiran GHPR ini.',
                },
                { status: 403 },
            );
        }
    } else if (paghbtbReportId) {
        if (
            !actorHasPermission(actor, 'paghbtb:update') &&
            !actorHasPermission(actor, 'paghbtb:create')
        ) {
            return NextResponse.json(
                {
                    error: 'Tidak memiliki izin mengunggah lampiran PAGHBTB.',
                },
                { status: 403 },
            );
        }
        const report = await getPaghbtbReportDetail(actor, paghbtbReportId);
        if (!report) {
            return NextResponse.json(
                {
                    error: 'Laporan PAGHBTB tidak ditemukan atau tidak diizinkan.',
                },
                { status: 403 },
            );
        }
        if (actor.role === 'RUMAH_SAKIT' && report.institutionId !== instId) {
            return NextResponse.json(
                {
                    error: 'Tidak memiliki izin mengunggah lampiran PAGHBTB ini.',
                },
                { status: 403 },
            );
        }
    } else if (leptoReportId) {
        if (
            !actorHasPermission(actor, 'lepto:update') &&
            !actorHasPermission(actor, 'lepto:create')
        ) {
            return NextResponse.json(
                {
                    error: 'Tidak memiliki izin mengunggah lampiran Leptospirosis.',
                },
                { status: 403 },
            );
        }
        const report = await getLeptoReportDetail(actor, leptoReportId, {
            includeHistory: false,
        });
        if (!report) {
            return NextResponse.json(
                {
                    error: 'Laporan Leptospirosis tidak ditemukan atau tidak diizinkan.',
                },
                { status: 403 },
            );
        }
        if (actor.role === 'RUMAH_SAKIT' && report.institutionId !== instId) {
            return NextResponse.json(
                {
                    error: 'Tidak memiliki izin mengunggah lampiran Leptospirosis ini.',
                },
                { status: 403 },
            );
        }
    } else if (reportPEId) {
        if (actor.role === 'RUMAH_SAKIT' || !actorHasPermission(actor, 'pe:update')) {
            return NextResponse.json(
                { error: 'Tidak memiliki izin mengunggah lampiran PE.' },
                { status: 403 },
            );
        }
        const pe = await peDetail(actor, reportPEId);
        if (!pe) {
            return NextResponse.json(
                { error: 'Laporan PE tidak ditemukan.' },
                { status: 404 },
            );
        }
        if (actor.role === 'PUSKESMAS' && pe.pe.status === 'VERIFIED') {
            return NextResponse.json(
                {
                    error: 'Laporan PE yang sudah diverifikasi tidak dapat ditambah lampiran.',
                },
                { status: 403 },
            );
        }
        if (!targetReportRSId) targetReportRSId = pe.reportRSId;
    } else if (reportRSId) {
        if (!actorHasPermission(actor, 'dbd:update')) {
            return NextResponse.json(
                {
                    error: 'Tidak memiliki izin mengunggah lampiran pada laporan ini.',
                },
                { status: 403 },
            );
        }
        const report = await getReport(actor, reportRSId);
        if (!report) {
            return NextResponse.json(
                { error: 'Laporan tidak ditemukan.' },
                { status: 404 },
            );
        }
        // Only the originating facility, assigned Puskesmas, Dinkes, or Admin may attach files
        if (actor.role === 'RUMAH_SAKIT' && report.institutionId !== instId) {
            return NextResponse.json(
                {
                    error: 'Tidak memiliki izin mengunggah lampiran pada laporan ini.',
                },
                { status: 403 },
            );
        }
    }

    const parsed = attachmentUploadSchema.safeParse({
        fileName: file.name,
        fileType: file.type,
        fileSize: file.size,
    });

    if (!parsed.success) {
        return NextResponse.json(
            { error: 'Tipe atau ukuran berkas tidak diizinkan.' },
            { status: 415 },
        );
    }

    if (!isAllowedExtension(file.name)) {
        return NextResponse.json(
            { error: 'Ekstensi berkas tidak diizinkan.' },
            { status: 415 },
        );
    }

    const rawBytes = new Uint8Array(await file.arrayBuffer());
    const magic = validateMagicBytes(rawBytes, file.type, file.name);
    if (!magic.ok) {
        return NextResponse.json({ error: magic.error }, { status: 415 });
    }

    // `targetReportRSId` is still nullable here: a PE upload inherits it from
    // `pe.reportRSId`, which the PE row itself may leave empty. Without this
    // guard the storage folder became the literal string "null".
    let folderPrefix: string;
    if (ghprReportId) {
        folderPrefix = `ghpr_${ghprReportId}`;
    } else if (paghbtbReportId) {
        folderPrefix = `paghbtb_${paghbtbReportId}`;
    } else if (leptoReportId) {
        folderPrefix = `lepto_${leptoReportId}`;
    } else if (reportPEId) {
        folderPrefix = `pe_${reportPEId}`;
    } else if (targetReportRSId) {
        folderPrefix = targetReportRSId;
    } else {
        return NextResponse.json(
            { error: 'Laporan tidak memiliki induk untuk lampiran ini.' },
            { status: 409 },
        );
    }
    const storagePath = assertInsideUploadRoot(
        buildStoragePath(folderPrefix, file.name),
    );
    await ensureDatabaseSchema();
    const db = getDb();

    const [duplicate] = await db
        .select({ id: attachments.id })
        .from(attachments)
        .where(eq(attachments.filePath, storagePath))
        .limit(1);
    if (duplicate) {
        return NextResponse.json(
            { error: 'Nama berkas sudah dipakai di laporan ini.' },
            { status: 409 },
        );
    }

    const [row] = await db
        .insert(attachments)
        .values({
            reportRSId: targetReportRSId,
            reportPEId: reportPEId,
            ghprReportId,
            paghbtbReportId,
            leptoReportId,
            fileName: file.name,
            filePath: storagePath,
            fileType: magic.mime,
            fileSize: rawBytes.byteLength,
            fileData: Buffer.from(rawBytes),
            uploadedBy: actor.userId,
        })
        .returning({ id: attachments.id });

    // Best-effort local disk cache; PostgreSQL is the durable primary store across deploys.
    const uploadRoot = resolveUploadRoot();
    const absolute = resolve(uploadRoot, storagePath);
    if (absolute.startsWith(`${uploadRoot}/`)) {
        try {
            await mkdir(dirname(absolute), { recursive: true });
            await writeFile(absolute, rawBytes);
        } catch (err) {
            console.warn('[attachments] disk cache write skipped:', err);
        }
    }

    await audit({
        actor,
        action: 'UPDATE',
        entityType: 'ATTACHMENT',
        entityId: row.id,
        changes: {
            reportRSId: { from: null, to: targetReportRSId },
            reportPEId: { from: null, to: reportPEId },
            ghprReportId: { from: null, to: ghprReportId },
            paghbtbReportId: { from: null, to: paghbtbReportId },
            leptoReportId: { from: null, to: leptoReportId },
        },
    });

    return NextResponse.json({ id: row.id, fileName: file.name });
}

export async function DELETE(request: Request) {
    const actor = await requireActor().catch(() => null);
    if (!actor) {
        return NextResponse.json({ error: 'Tidak masuk.' }, { status: 401 });
    }

    const id = new URL(request.url).searchParams.get('id') ?? '';
    const res = await deleteCaseAttachment(actor, id);
    if (!res.ok) {
        return NextResponse.json({ error: res.error }, { status: res.status });
    }

    return NextResponse.json({ ok: true });
}
