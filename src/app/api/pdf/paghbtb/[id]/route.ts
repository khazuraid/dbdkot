import fs from 'node:fs/promises';
import path from 'node:path';
import React from 'react';
import { NextResponse } from 'next/server';
import { renderToBuffer } from '@react-pdf/renderer';
import { audit } from '@/lib/audit';
import { getPortalBranding } from '@/lib/branding';
import { getPaghbtbReportDetail } from '@/lib/domain/paghbtb';
import { PaghbtbFormPdfDocument } from '@/lib/pdf/paghbtb-templates';
import { consumeRateLimit } from '@/lib/rate-limit';
import { canAccessPaghbtb } from '@/lib/roles';
import { isSafeBrandingUrl, isValidUuid } from '@/lib/security';
import { actorHasPermission, requireActor, type Actor } from '@/lib/session';

async function resolveSafePdfLogoDataUrl(
    logoUrl: string | null,
): Promise<string | null> {
    if (!logoUrl || !isSafeBrandingUrl(logoUrl)) return null;
    if (logoUrl.startsWith('data:image/')) return logoUrl;
    if (logoUrl.startsWith('/')) {
        const safeRel = logoUrl.replace(/^\/+/, '');
        if (safeRel.includes('..')) return null;
        const absPath = path.join(process.cwd(), 'public', safeRel);
        try {
            const bytes = await fs.readFile(absPath);
            const ext = path.extname(safeRel).toLowerCase().replace('.', '');
            const mime = ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : 'image/png';
            return `data:${mime};base64,${bytes.toString('base64')}`;
        } catch {
            return null;
        }
    }
    return null;
}

export async function GET(
    _req: Request,
    context: { params: Promise<{ id: string }> },
) {
    let actor: Actor;
    try {
        actor = await requireActor();
    } catch {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    if (
        !canAccessPaghbtb(actor.role, actor.programScope, actor.permissions) ||
        (!actorHasPermission(actor, 'paghbtb:export') &&
            !actorHasPermission(actor, 'rekap:export'))
    ) {
        return NextResponse.json(
            { error: 'Akses cetak PDF PAGHBTB tidak aktif untuk akun ini.' },
            { status: 403 },
        );
    }

    const rate = await consumeRateLimit(`pdf:paghbtb:${actor.userId}`, 60, 15);
    if (!rate.allowed) {
        return NextResponse.json(
            { error: 'Terlalu banyak permintaan PDF. Coba sebentar lagi.' },
            {
                status: 429,
                headers: { 'Retry-After': String(rate.retryAfter ?? 60) },
            },
        );
    }

    const { id } = await context.params;
    if (!isValidUuid(id)) {
        return NextResponse.json(
            { error: 'ID laporan tidak valid.' },
            { status: 400 },
        );
    }

    const [detail, branding] = await Promise.all([
        getPaghbtbReportDetail(actor, id),
        getPortalBranding(),
    ]);
    if (!detail) {
        return NextResponse.json(
            { error: 'Laporan PAGHBTB tidak ditemukan.' },
            { status: 404 },
        );
    }

    const logoSrc = await resolveSafePdfLogoDataUrl(branding.logoUrl);

    const buffer = await renderToBuffer(
        React.createElement(PaghbtbFormPdfDocument, {
            data: {
                reportNumber: detail.reportNumber,
                medicalRecordNumber: detail.medicalRecordNumber,
                patientName: detail.patientName,
                patientNik: detail.patientNik,
                patientBirthPlace: detail.patientBirthPlace,
                patientBirthDate: detail.patientBirthDate,
                patientAge: detail.patientAge,
                patientGender: detail.patientGender,
                phonePrimary: detail.phonePrimary,
                phoneSecondary: detail.phoneSecondary,
                patientAddress: detail.patientAddress,
                kelurahan: detail.kelurahan,
                kecamatan: detail.kecamatan,
                kota: detail.kota,
                rt: detail.rt,
                rw: detail.rw,
                incidentAt: detail.incidentAt,
                incidentSameAsDomicile: detail.incidentSameAsDomicile,
                incidentAddress: detail.incidentAddress,
                incidentKelurahan: detail.incidentKelurahan,
                incidentKecamatan: detail.incidentKecamatan,
                incidentKota: detail.incidentKota,
                agentCategory: detail.agentCategory,
                agentType: detail.agentType,
                agentDetail: detail.agentDetail,
                chronology: detail.chronology,
                exposureMechanism: detail.exposureMechanism,
                biteCount: detail.biteCount,
                affectedBodyAreas: detail.affectedBodyAreas,
                affectedBodyDetail: detail.affectedBodyDetail,
                envenomationGrade: detail.envenomationGrade,
                symptomTags: detail.symptomTags,
                firstAidTags: detail.firstAidTags,
                igdInitialTreatment: detail.igdInitialTreatment,
                carePlan: detail.carePlan,
                dpjpName: detail.dpjpName,
                dpjpFollowUpTreatment: detail.dpjpFollowUpTreatment,
                antivenomGiven: detail.antivenomGiven,
                antivenomType: detail.antivenomType,
                antivenomVialCount: detail.antivenomVialCount,
                antivenomAdministeredAt: detail.antivenomAdministeredAt,
                antivenomBrand: detail.antivenomBrand,
                antivenomBatch: detail.antivenomBatch,
                antivenomRoute: detail.antivenomRoute,
                antivenomRepeatGiven: detail.antivenomRepeatGiven,
                antivenomTotalVials: detail.antivenomTotalVials,
                antivenomAdverseReaction: detail.antivenomAdverseReaction,
                antivenomAdverseNotes: detail.antivenomAdverseNotes,
                patientOutcome: detail.patientOutcome,
                dischargeDate: detail.dischargeDate,
                outcomeNotes: detail.outcomeNotes,
                sourceFacilityName: detail.sourceFacilityName,
                assignedPuskesmasName: detail.assignedPuskesmasName,
                dinasHeaderName: `${branding.institutionName} — Surveilans Zoonosis`,
                logoSrc,
                printedAt: new Date(),
            },
        }) as unknown as Parameters<typeof renderToBuffer>[0],
    );

    await audit({
        actor,
        action: 'READ_PII',
        entityType: 'PAGHBTB_REPORT',
        entityId: detail.id,
        changes: {
            exportPdf: { from: null, to: detail.reportNumber },
        },
    });

    const filename = `FORMULIR_PAGHBTB_${detail.reportNumber}.pdf`;
    return new NextResponse(new Uint8Array(buffer), {
        status: 200,
        headers: {
            'Content-Type': 'application/pdf',
            'Content-Disposition': `attachment; filename="${filename}"`,
            'Cache-Control': 'no-store',
        },
    });
}
