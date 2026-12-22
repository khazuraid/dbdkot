import { and, eq } from 'drizzle-orm';
import { getDb } from '@/db';
import { institutions } from '@/db/schema';
import { encryptPii } from '@/lib/crypto';
import { findPuskesmasByKelurahan } from './assignment';
import { isCityCrossBorder } from './report-create';
import {
    type CurrentDomicileSnapshot,
    formatRevisedDomicileChangeNote,
    type RevisedDomicileInput,
    type RevisedDomicileScope,
} from './revised-domicile-contracts';

function normText(v?: string | null): string {
    return (v ?? '').trim().toLowerCase();
}

export type RevisedDomicileResolution =
    | {
          ok: true;
          scope: RevisedDomicileScope;
          isCrossBorder: boolean;
          matchedPuskesmasId: string | null;
          matchedPuskesmasName: string | null;
          areaChanged: boolean;
          domicileColumns: {
              provinsi: string;
              kota: string;
              kecamatan: string;
              kelurahan: string;
              rt: string | null;
              rw: string | null;
              crossBorderTargetCity: string | null;
              patientAddressEncrypted?: string;
              latitude?: null;
              longitude?: null;
          };
          nextDomicile: {
              provinsi: string;
              kota: string;
              kecamatan: string;
              kelurahan: string;
              rt: string | null;
              rw: string | null;
              patientAddress: string;
          };
          summaryNote: string;
          auditChanges: Record<string, { from: unknown; to: unknown }>;
      }
    | { ok: false; error: string };

/**
 * Validates and builds the DB column update payload for a revised patient
 * domicile address (`DALAM_KOTA` or `LUAR_WILAYAH`).
 *
 * Ensures that:
 * - Local vs cross-border scope matches the configured `kelurahan` city table.
 * - Outdated `latitude`/`longitude` pins are reset when area fields change.
 * - Existing `patientAddress` is preserved if `revised.patientAddress` is omitted.
 */
export async function resolveRevisedDomicileMutation(
    revised: RevisedDomicileInput,
    current: CurrentDomicileSnapshot,
): Promise<RevisedDomicileResolution> {
    const crossBorder = await isCityCrossBorder(revised.kota);
    let matchedPuskesmasId: string | null = null;
    let matchedPuskesmasName: string | null = null;

    if (revised.scope === 'DALAM_KOTA') {
        if (crossBorder) {
            return {
                ok: false,
                error: 'Kota yang dipilih berada di luar wilayah kota lokal. Pilih mode Luar Wilayah.',
            };
        }

        if (revised.puskesmasId) {
            const [pkm] = await getDb()
                .select({ id: institutions.id, name: institutions.name })
                .from(institutions)
                .where(
                    and(
                        eq(institutions.id, revised.puskesmasId),
                        eq(institutions.type, 'PUSKESMAS'),
                        eq(institutions.isActive, true),
                    ),
                )
                .limit(1);
            if (!pkm) {
                return {
                    ok: false,
                    error: 'Puskesmas wilayah tujuan tidak ditemukan atau nonaktif.',
                };
            }
            matchedPuskesmasId = pkm.id;
            matchedPuskesmasName = pkm.name;
        } else {
            const found = await findPuskesmasByKelurahan(revised.kelurahan);
            if (found) {
                matchedPuskesmasId = found.id;
                matchedPuskesmasName = found.name;
            }
        }
    } else {
        if (!crossBorder) {
            return {
                ok: false,
                error: 'Kota yang dipilih merupakan wilayah dalam kota. Pilih mode Dalam Kota.',
            };
        }
    }

    const nextRt = revised.rt ?? null;
    const nextRw = revised.rw ?? null;
    const areaChanged =
        normText(revised.kelurahan) !== normText(current.kelurahan) ||
        normText(revised.kecamatan) !== normText(current.kecamatan) ||
        normText(revised.kota) !== normText(current.kota) ||
        normText(revised.provinsi) !== normText(current.provinsi);
    const addressChanged =
        revised.patientAddress !== undefined &&
        normText(revised.patientAddress) !== normText(current.patientAddress);

    const domicileColumns: {
        provinsi: string;
        kota: string;
        kecamatan: string;
        kelurahan: string;
        rt: string | null;
        rw: string | null;
        crossBorderTargetCity: string | null;
        patientAddressEncrypted?: string;
        latitude?: null;
        longitude?: null;
    } = {
        provinsi: revised.provinsi,
        kota: revised.kota,
        kecamatan: revised.kecamatan,
        kelurahan: revised.kelurahan,
        rt: nextRt,
        rw: nextRw,
        crossBorderTargetCity:
            revised.scope === 'LUAR_WILAYAH' ? revised.kota : null,
    };

    if (revised.patientAddress) {
        domicileColumns.patientAddressEncrypted = encryptPii(
            revised.patientAddress,
        );
    }

    if (areaChanged || addressChanged) {
        domicileColumns.latitude = null;
        domicileColumns.longitude = null;
    }

    const summaryNote = formatRevisedDomicileChangeNote(current, revised);

    const auditChanges: Record<string, { from: unknown; to: unknown }> = {
        domicileRevisionScope: { from: null, to: revised.scope },
    };
    if (normText(current.provinsi) !== normText(revised.provinsi)) {
        auditChanges.provinsi = {
            from: current.provinsi ?? null,
            to: revised.provinsi,
        };
    }
    if (normText(current.kota) !== normText(revised.kota)) {
        auditChanges.kota = {
            from: current.kota ?? null,
            to: revised.kota,
        };
    }
    if (normText(current.kecamatan) !== normText(revised.kecamatan)) {
        auditChanges.kecamatan = {
            from: current.kecamatan ?? null,
            to: revised.kecamatan,
        };
    }
    if (normText(current.kelurahan) !== normText(revised.kelurahan)) {
        auditChanges.kelurahan = {
            from: current.kelurahan ?? null,
            to: revised.kelurahan,
        };
    }
    if ((current.rt ?? null) !== nextRt) {
        auditChanges.rt = { from: current.rt ?? null, to: nextRt };
    }
    if ((current.rw ?? null) !== nextRw) {
        auditChanges.rw = { from: current.rw ?? null, to: nextRw };
    }
    if (revised.patientAddress) {
        auditChanges.patientAddressRevised = { from: false, to: true };
    }
    if (areaChanged || addressChanged) {
        auditChanges.coordinatesReset = { from: null, to: true };
    }

    return {
        ok: true,
        scope: revised.scope,
        isCrossBorder: revised.scope === 'LUAR_WILAYAH',
        matchedPuskesmasId,
        matchedPuskesmasName,
        areaChanged: areaChanged || addressChanged,
        domicileColumns,
        nextDomicile: {
            provinsi: revised.provinsi,
            kota: revised.kota,
            kecamatan: revised.kecamatan,
            kelurahan: revised.kelurahan,
            rt: nextRt,
            rw: nextRw,
            patientAddress:
                revised.patientAddress ?? current.patientAddress ?? '-',
        },
        summaryNote,
        auditChanges,
    };
}
