'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import {
    Building2,
    Check,
    Globe,
    Lock,
    RotateCcw,
    Save,
    Users,
} from 'lucide-react';
import { toast } from 'sonner';
import { PermissionMatrixTable } from '@/components/admin/permission-matrix-table';
import { Button } from '@/components/ui/button';
import {
    countActiveMenus,
    DEFAULT_ROLE_PERMISSIONS,
    ROLE_PROFILE_DESC,
    ROLE_PROFILE_LABEL,
    roleProfileNeedsInstitution,
    ROLE_PROFILES,
    type PermissionKey,
    type RoleProfile,
} from '@/lib/permissions';
import { formatNumber } from '@/lib/format';
import { cn } from '@/lib/utils';
import {
    resetRolePermissionsAction,
    saveRolePermissionsAction,
} from './actions';

export function RoleMatrixEditor({
    initialMatrix,
    userCounts,
    canEdit,
}: {
    initialMatrix: Record<RoleProfile, PermissionKey[]>;
    userCounts: Record<RoleProfile, number>;
    canEdit: boolean;
}) {
    const router = useRouter();
    const [selectedRole, setSelectedRole] =
        useState<RoleProfile>('DINKES_ADMIN');
    const [savedMatrix, setSavedMatrix] = useState<
        Record<RoleProfile, PermissionKey[]>
    >(() => initialMatrix);
    const [draftMatrix, setDraftMatrix] = useState<
        Record<RoleProfile, PermissionKey[]>
    >(() => initialMatrix);
    const [pending, startTransition] = useTransition();

    const currentPermissions = draftMatrix[selectedRole] ?? [];
    const savedPermissions = savedMatrix[selectedRole] ?? [];

    const isDirty =
        currentPermissions.length !== savedPermissions.length ||
        [...currentPermissions].sort().join('|') !==
            [...savedPermissions].sort().join('|');

    const isDefault = (() => {
        const def = DEFAULT_ROLE_PERMISSIONS[selectedRole];
        if (currentPermissions.length !== def.length) return false;
        return (
            [...currentPermissions].sort().join('|') ===
            [...def].sort().join('|')
        );
    })();

    function handleMatrixChange(next: PermissionKey[]) {
        setDraftMatrix((prev) => ({
            ...prev,
            [selectedRole]: next,
        }));
    }

    function handleSave() {
        startTransition(async () => {
            const res = await saveRolePermissionsAction(
                selectedRole,
                currentPermissions,
            );
            if (!res.ok) {
                toast.error(res.error);
                return;
            }
            setSavedMatrix((prev) => ({
                ...prev,
                [selectedRole]: [...currentPermissions],
            }));
            toast.success(
                `Hak akses role ${ROLE_PROFILE_LABEL[selectedRole]} berhasil disimpan.`,
            );
            router.refresh();
        });
    }

    function handleResetDefault() {
        startTransition(async () => {
            const res = await resetRolePermissionsAction(selectedRole);
            if (!res.ok) {
                toast.error(res.error);
                return;
            }
            const defaults = [...DEFAULT_ROLE_PERMISSIONS[selectedRole]];
            setSavedMatrix((prev) => ({
                ...prev,
                [selectedRole]: defaults,
            }));
            setDraftMatrix((prev) => ({
                ...prev,
                [selectedRole]: defaults,
            }));
            toast.success(
                `Hak akses role ${ROLE_PROFILE_LABEL[selectedRole]} dikembalikan ke setelan bawaan.`,
            );
            router.refresh();
        });
    }

    const isReadOnlyProfile = selectedRole === 'DINKES_LINSEK';
    const needsInst = roleProfileNeedsInstitution(selectedRole);

    return (
        <div className="space-y-4">
            {/* Role Selector Strip */}
            <div
                role="tablist"
                aria-label="Pilih role pengguna"
                className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7"
            >
                {ROLE_PROFILES.map((profile) => {
                    const active = profile === selectedRole;
                    const menuCount = countActiveMenus(
                        draftMatrix[profile] ?? [],
                    );
                    const accountCount = userCounts[profile] ?? 0;
                    const isInst = roleProfileNeedsInstitution(profile);
                    return (
                        <button
                            key={profile}
                            type="button"
                            role="tab"
                            aria-selected={active}
                            onClick={() => setSelectedRole(profile)}
                            className={cn(
                                'flex flex-col justify-between rounded-[var(--radius-card)] border p-3 text-left transition-all',
                                active
                                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] shadow-xs'
                                    : 'border-[var(--border)] bg-[var(--surface)] hover:border-[var(--accent)]/50 hover:bg-[var(--raised)]/40',
                            )}
                        >
                            <div className="flex items-start justify-between gap-2">
                                <span
                                    className={cn(
                                        'text-[13px] font-semibold leading-snug',
                                        active
                                            ? 'text-[var(--accent)]'
                                            : 'text-foreground',
                                    )}
                                >
                                    {ROLE_PROFILE_LABEL[profile]}
                                </span>
                                {active && (
                                    <Check
                                        className="mt-0.5 size-3.5 shrink-0 text-[var(--accent)]"
                                        aria-hidden
                                    />
                                )}
                            </div>

                            <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                                <span className="inline-flex items-center gap-1 rounded border border-[var(--border)] bg-[var(--ground)] px-1.5 py-0.5 tabular-nums">
                                    {menuCount} menu
                                </span>
                                <span className="inline-flex items-center gap-1 tabular-nums">
                                    {isInst ? (
                                        <Building2
                                            className="size-3"
                                            aria-hidden
                                        />
                                    ) : (
                                        <Globe className="size-3" aria-hidden />
                                    )}
                                    {formatNumber(accountCount)} akun
                                </span>
                            </div>
                        </button>
                    );
                })}
            </div>

            {/* Active Role Header & Actions */}
            <div className="flex flex-col gap-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-[15px] font-semibold text-foreground">
                            {ROLE_PROFILE_LABEL[selectedRole]}
                        </h2>
                        <span className="inline-flex items-center gap-1 rounded-[var(--radius-pill)] border border-[var(--border)] bg-[var(--raised)] px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                            {needsInst ? (
                                <>
                                    <Building2 className="size-3" aria-hidden />
                                    Terikat Institusi Faskes
                                </>
                            ) : (
                                <>
                                    <Globe className="size-3" aria-hidden />
                                    Cakupan Kota / Dinkes
                                </>
                            )}
                        </span>
                        {isReadOnlyProfile && (
                            <span className="inline-flex items-center gap-1 rounded-[var(--radius-pill)] border border-amber-500/35 bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-300">
                                <Lock className="size-3" aria-hidden />
                                Bawaan Read-only (Lihat &amp; Cetak)
                            </span>
                        )}
                        <span className="inline-flex items-center gap-1 text-[11.5px] text-muted-foreground tabular-nums">
                            <Users className="size-3" aria-hidden />
                            {formatNumber(userCounts[selectedRole] ?? 0)} akun
                            aktif/terdaftar
                        </span>
                    </div>
                    <p className="text-[12.5px] text-muted-foreground">
                        {ROLE_PROFILE_DESC[selectedRole]}
                    </p>
                </div>

                {canEdit && (
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={pending || isDefault}
                            onClick={handleResetDefault}
                            className="gap-1.5"
                        >
                            <RotateCcw className="size-3.5" aria-hidden />
                            Reset Bawaan
                        </Button>
                        <Button
                            type="button"
                            size="sm"
                            disabled={pending || !isDirty}
                            onClick={handleSave}
                            className="gap-1.5"
                        >
                            <Save className="size-3.5" aria-hidden />
                            {pending ? 'Menyimpan…' : 'Simpan Perubahan'}
                        </Button>
                    </div>
                )}
            </div>

            {isDirty && (
                <div
                    role="status"
                    className="flex items-center justify-between gap-2 rounded-[var(--radius-control)] border border-[var(--pill-warning-border)] bg-[var(--pill-warning-bg)] px-3.5 py-2 text-[12px] text-[var(--pill-warning-ink)]"
                >
                    <span>
                        Ada perubahan ceklis yang belum disimpan untuk role{' '}
                        <strong>{ROLE_PROFILE_LABEL[selectedRole]}</strong>.
                    </span>
                    <button
                        type="button"
                        onClick={() =>
                            setDraftMatrix((prev) => ({
                                ...prev,
                                [selectedRole]: [...savedPermissions],
                            }))
                        }
                        className="font-semibold underline hover:opacity-80"
                    >
                        Batalkan
                    </button>
                </div>
            )}

            <PermissionMatrixTable
                value={currentPermissions}
                onChange={handleMatrixChange}
                disabled={!canEdit || pending}
                title="Menu"
            />

            <p className="text-[12px] text-muted-foreground">
                Catatan: Perubahan pada matriks ini menjadi templat standar
                untuk semua akun dengan role{' '}
                <strong>{ROLE_PROFILE_LABEL[selectedRole]}</strong>, kecuali
                akun yang diberi penyesuaian ceklis khusus di menu{' '}
                <strong>Pengguna</strong>.
            </p>
        </div>
    );
}
