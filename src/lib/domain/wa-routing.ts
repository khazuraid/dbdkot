import type { Role } from '@/lib/roles';

export type NewCaseWaTargets = {
    notifyPuskesmasWa: boolean;
    notifyDinkesWa: boolean;
};

/**
 * Menentukan penerima notifikasi WhatsApp otomatis saat kasus baru dikirim:
 * - Input RS -> WA ke Puskesmas wilayah & Dinkes (bila lintas wilayah/belum terpetakan, hanya Dinkes).
 * - Input Puskesmas -> WA ke Dinkes.
 * - Input Dinkes / Super Admin -> WA ke Puskesmas wilayah (bila belum terpetakan/lintas wilayah, fallback ke Dinkes).
 */
export function resolveNewCaseWaTargets(
    reporterRole: Role,
    opts: {
        hasAssignedPuskesmas: boolean;
        isCrossBorder: boolean;
    },
): NewCaseWaTargets {
    const canReachPuskesmas =
        !opts.isCrossBorder && opts.hasAssignedPuskesmas;

    if (reporterRole === 'PUSKESMAS') {
        return {
            notifyPuskesmasWa: false,
            notifyDinkesWa: true,
        };
    }

    if (reporterRole === 'RUMAH_SAKIT') {
        return {
            notifyPuskesmasWa: canReachPuskesmas,
            notifyDinkesWa: true,
        };
    }

    // DINKES or ADMIN
    return {
        notifyPuskesmasWa: canReachPuskesmas,
        notifyDinkesWa: !canReachPuskesmas,
    };
}
