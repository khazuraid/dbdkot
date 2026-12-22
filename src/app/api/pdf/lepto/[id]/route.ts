import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { renderToBuffer } from '@react-pdf/renderer';
import { eq } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import React from 'react';
import { getDb } from '@/db';
import { institutions } from '@/db/schema';
import { getPortalBranding } from '@/lib/branding';
import { getLeptoReportDetail } from '@/lib/domain/lepto';
import {
    LeptoPeDocument,
    LeptoSuratNotifikasiDocument,
} from '@/lib/pdf/lepto-templates';
import { consumeRateLimit } from '@/lib/rate-limit';
import { canAccessLepto } from '@/lib/roles';
import { isValidUuid } from '@/lib/security';
import { actorHasPermission, requireActor, type Actor } from '@/lib/session';

async function getPuskesmasLeptoDefaults(
    institutionId?: string | null,
): Promise<{
    unitCode: string | null;
    dinasTarget: string | null;
    headOfPuskesmasName: string | null;
    headOfPuskesmasNip: string | null;
} | null> {
    const { getPuskesmasPeDefaults } = await import('@/lib/domain/pe');
    const defaults = await getPuskesmasPeDefaults(institutionId);
    if (!defaults) return null;
    return {
        unitCode: null,
        dinasTarget: defaults.kopLine1 ?? null,
        headOfPuskesmasName: defaults.headOfPuskesmasName ?? null,
        headOfPuskesmasNip: defaults.headOfPuskesmasNip ?? null,
    };
}

/**
 * Turns a stored logo URL into a data URL React-PDF can embed. Only local
 * `public/` files and already-encoded data URLs are accepted, so branding can
 * never make the PDF renderer fetch an arbitrary remote origin.
 */
async function resolveSafePdfLogoDataUrl(
    logoUrl: string | null | undefined,
): Promise<string | null> {
    if (!logoUrl) return null;
    if (logoUrl.startsWith('data:image/')) return logoUrl;
    if (logoUrl.startsWith('/') && !logoUrl.startsWith('//')) {
        try {
            const rel = logoUrl.replace(/^\/+/, '');
            const abs = join(process.cwd(), 'public', rel);
            const buf = await readFile(abs);
            const ext =
                rel.toLowerCase().endsWith('.jpg') ||
                rel.toLowerCase().endsWith('.jpeg')
                    ? 'jpeg'
                    : 'png';
            return `data:image/${ext};base64,${buf.toString('base64')}`;
        } catch {
            return null;
        }
    }
    return null;
}

export async function GET(
    req: Request,
    context: { params: Promise<{ id: string }> },
) {
    let actor: Actor;
    try {
        actor = await requireActor();
    } catch {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    if (
        !canAccessLepto(actor.role, actor.programScope, actor.permissions) ||
        (!actorHasPermission(actor, 'lepto:export') &&
            !actorHasPermission(actor, 'rekap:export'))
    ) {
        return NextResponse.json(
            {
                error: 'Akses cetak PDF Leptospirosis tidak aktif untuk akun ini.',
            },
            { status: 403 },
        );
    }

    const rate = await consumeRateLimit(
        `export:pdf-lepto:${actor.userId}`,
        60,
        20,
    );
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

    const kind = new URL(req.url).searchParams.get('kind') ?? 'surat';
    const [detail, branding] = await Promise.all([
        getLeptoReportDetail(actor, id),
        getPortalBranding(),
    ]);
    if (!detail) {
        return NextResponse.json(
            { error: 'Laporan Leptospirosis tidak ditemukan.' },
            { status: 404 },
        );
    }

    const targetInstitutionId =
        detail.assignedPuskesmasId ?? detail.institutionId;
    const [instRow, leptoDefaults] = await Promise.all([
        targetInstitutionId
            ? getDb()
                  .select({
                      name: institutions.name,
                      city: institutions.city,
                      address: institutions.address,
                  })
                  .from(institutions)
                  .where(eq(institutions.id, targetInstitutionId))
                  .limit(1)
                  .then((r) => r[0] ?? null)
            : Promise.resolve(null),
        getPuskesmasLeptoDefaults(targetInstitutionId),
    ]);

    const logoSrc = await resolveSafePdfLogoDataUrl(branding.logoUrl);

    const unitName =
        instRow?.name ?? detail.assignedPuskesmasName ?? 'Puskesmas';
    const kabKota = instRow?.city ?? detail.kota ?? '';
    const provinsi = detail.provinsi ?? '';

    const filenameStamp = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Jakarta',
    }).format(new Date());

    try {
        if (kind === 'pe') {
            if (!detail.pe) {
                return NextResponse.json(
                    {
                        error: 'Form PE belum diisi. Isi terlebih dahulu sebelum mencetak.',
                    },
                    { status: 409 },
                );
            }
            const buffer = await renderToBuffer(
                React.createElement(LeptoPeDocument, {
                    data: {
                        reportNumber: detail.reportNumber,
                        patientName: detail.patientName,
                        patientAge: detail.patientAge,
                        patientGender: detail.patientGender,
                        patientAddress: detail.patientAddress,
                        kelurahan: detail.kelurahan,
                        kecamatan: detail.kecamatan,
                        kota: detail.kota,
                        unitPelayananName: unitName,
                        kabKotaName: kabKota,
                        portalInstitutionName: branding.institutionName,
                        logoSrc,
                        pe: {
                            peDate: detail.pe.peDate,
                            investigationDate: detail.pe.investigationDate,
                            investigatorName: detail.pe.investigatorName,
                            officerName: detail.pe.officerName,
                            officerNip: detail.pe.officerNip,
                            repName: detail.parentOrKKName,
                            repOfficeJabatan: detail.pe.repOfficeJabatan,
                            repKabKota: detail.pe.repKabKota,
                            repProvinsi: detail.pe.repProvinsi,
                            noEpid: detail.pe.noEpid,
                            peKelurahan: detail.pe.peKelurahan,
                            peKecamatan: detail.pe.peKecamatan,
                            peKabKota: detail.pe.peKabKota,
                            peProvinsi: detail.pe.peProvinsi,
                            symptomValues: detail.pe.symptomValues,
                            diseaseTimeline: detail.pe.diseaseTimeline,
                            peOutcome: detail.pe.peOutcome,
                            peOutcomeDate: detail.pe.peOutcomeDate,
                            peMedicationDate: detail.pe.peMedicationDate,
                            treatedAt: detail.pe.treatedAt,
                            neighborsSimilarIllness:
                                detail.pe.neighborsSimilarIllness,
                            neighborsIllnessWhen:
                                detail.pe.neighborsIllnessWhen,
                            floodTwoWeeks: detail.pe.floodTwoWeeks,
                            floodDurationText: detail.pe.floodDurationText,
                            drainCondition: detail.pe.drainCondition,
                            ratsAtHome: detail.pe.ratsAtHome,
                            livestockAtHome: detail.pe.livestockAtHome,
                            visitedForestField: detail.pe.visitedForestField,
                            floodContactCommute: detail.pe.floodContactCommute,
                            ratsAtWork: detail.pe.ratsAtWork,
                            animalsAtWork: detail.pe.animalsAtWork,
                            actCleanDrainApd: detail.pe.actCleanDrainApd,
                            actIrrigationApd: detail.pe.actIrrigationApd,
                            actFloodContactApd: detail.pe.actFloodContactApd,
                            actWashRiver: detail.pe.actWashRiver,
                            actBatheRiver: detail.pe.actBatheRiver,
                            actMineFishRiver: detail.pe.actMineFishRiver,
                            contactRatApd: detail.pe.contactRatApd,
                            contactLivestockApd: detail.pe.contactLivestockApd,
                            hygieneWashFrequency:
                                detail.pe.hygieneWashFrequency,
                            hygieneSoapDisinfectant:
                                detail.pe.hygieneSoapDisinfectant,
                            hasSkinWound: detail.pe.hasSkinWound,
                            woundCare: detail.pe.woundCare,
                            rawFoodStock: detail.pe.rawFoodStock,
                            rawFoodStorage: detail.pe.rawFoodStorage,
                            readyFoodStorage: detail.pe.readyFoodStorage,
                            ratControlDone: detail.pe.ratControlDone,
                            ratControlAction: detail.pe.ratControlAction,
                            similarCases: detail.pe.similarCases,
                            specimens: detail.pe.specimens,
                            contactOfficers: detail.pe.contactOfficers,
                            investigationTeam: detail.pe.investigationTeam,
                            klbPopulationAtRisk: detail.pe.klbPopulationAtRisk,
                            klbRodentContacts: detail.pe.klbRodentContacts,
                            klbFloodMonitored: detail.pe.klbFloodMonitored,
                            klbFloodFever: detail.pe.klbFloodFever,
                            klbFloodBloodRoutine:
                                detail.pe.klbFloodBloodRoutine,
                            klbFloodLeukocytosis:
                                detail.pe.klbFloodLeukocytosis,
                            klbFloodSerumTaken: detail.pe.klbFloodSerumTaken,
                            klbFloodRdtPositive: detail.pe.klbFloodRdtPositive,
                            klbFloodRdtNegative: detail.pe.klbFloodRdtNegative,
                            conclusion: detail.pe.conclusion,
                            recommendation: detail.pe.recommendation,
                        },
                        printedAt: new Date(),
                    },
                }) as unknown as Parameters<typeof renderToBuffer>[0],
            );
            return new NextResponse(new Uint8Array(buffer), {
                headers: {
                    'Content-Type': 'application/pdf',
                    'Content-Disposition': `attachment; filename="pe-leptospirosis-${detail.reportNumber}-${filenameStamp}.pdf"`,
                },
            });
        }

        // default: surat notifikasi (Lampiran 7)
        const buffer = await renderToBuffer(
            React.createElement(LeptoSuratNotifikasiDocument, {
                data: {
                    portalInstitutionName: branding.institutionName,
                    logoSrc,
                    reportNumber: detail.reportNumber,
                    patientName: detail.patientName,
                    patientAge: detail.patientAge,
                    patientAgeMonths: detail.patientAgeMonths,
                    patientGender: detail.patientGender,
                    parentOrKKName: detail.parentOrKKName,
                    patientAddress: detail.patientAddress,
                    kelurahan: detail.kelurahan,
                    kecamatan: detail.kecamatan,
                    kota: detail.kota,
                    provinsi,
                    onsetDate: detail.onsetDate,
                    admissionDate: detail.admissionDate,
                    wardName: detail.wardName,
                    symFever: detail.symFever,
                    symMyalgia: detail.symMyalgia,
                    symMalaise: detail.symMalaise,
                    symConjunctivalSuffusion: detail.symConjunctivalSuffusion,
                    symCalfPain: detail.symCalfPain,
                    symJaundice: detail.symJaundice,
                    outcome: detail.outcome,
                    outcomeDate: detail.outcomeDate,
                    caseClass: detail.caseClass,
                    unitPelayananName: unitName,
                    unitPelayananCode: leptoDefaults?.unitCode ?? null,
                    kabKotaName: kabKota,
                    provinsiName: provinsi,
                    dinasTarget:
                        leptoDefaults?.dinasTarget ??
                        'Kepala Dinas Kesehatan Kab/Kota / Prov / Posko KLB',
                    kepalaName: leptoDefaults?.headOfPuskesmasName ?? null,
                    kepalaNip: leptoDefaults?.headOfPuskesmasNip ?? null,
                    kepalaTitle: 'Kepala',
                    printedAt: new Date(),
                },
            }) as unknown as Parameters<typeof renderToBuffer>[0],
        );
        return new NextResponse(new Uint8Array(buffer), {
            headers: {
                'Content-Type': 'application/pdf',
                'Content-Disposition': `attachment; filename="surat-notifikasi-leptospirosis-${detail.reportNumber}-${filenameStamp}.pdf"`,
            },
        });
    } catch (err) {
        console.error('[export] lepto pdf error:', err);
        return NextResponse.json(
            { error: 'Gagal membuat berkas PDF.' },
            { status: 500 },
        );
    }
}
