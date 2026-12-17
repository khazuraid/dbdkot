'use client';

import {
    Building2,
    Check,
    Hospital,
    Landmark,
    ShieldCheck,
    Stethoscope,
} from 'lucide-react';
import type { ComponentType } from 'react';
import {
    ROLE_PROFILE_DESC,
    ROLE_PROFILE_LABEL,
    type RoleProfile,
} from '@/lib/permissions';
import { cn } from '@/lib/utils';

type InstansiGroup = 'PUSKESMAS' | 'RS' | 'DINKES' | 'SISTEM';

const GROUPS: {
    key: InstansiGroup;
    title: string;
    hint: string;
    Icon: ComponentType<{ className?: string }>;
}[] = [
    {
        key: 'PUSKESMAS',
        title: 'Puskesmas',
        hint: 'Petugas surveilans wilayah',
        Icon: Stethoscope,
    },
    {
        key: 'RS',
        title: 'Rumah Sakit',
        hint: 'Petugas pelaporan kasus',
        Icon: Hospital,
    },
    {
        key: 'DINKES',
        title: 'Dinkes',
        hint: 'Pengelola program kota',
        Icon: Landmark,
    },
    {
        key: 'SISTEM',
        title: 'Super Admin',
        hint: 'Akses penuh sistem',
        Icon: ShieldCheck,
    },
];

const DINKES_SUB_ROLES: readonly RoleProfile[] = [
    'DINKES',
    'ARBOVIROSIS',
    'ZOONOSIS',
    'PAGHBTB',
    'DINKES_LINSEK',
];

function groupOf(value: readonly RoleProfile[]): InstansiGroup {
    if (value.includes('SUPER_ADMIN')) return 'SISTEM';
    if (value.includes('SURVEILANS_PUSKESMAS')) return 'PUSKESMAS';
    if (value.includes('SURVEILANS_RS')) return 'RS';
    return 'DINKES';
}

export function RoleProfileGroupedSelect({
    value,
    onChange,
    disabled = false,
    allowSuperAdmin = false,
}: {
    value: readonly RoleProfile[];
    onChange: (next: RoleProfile[]) => void;
    disabled?: boolean;
    allowSuperAdmin?: boolean;
}) {
    const groups = allowSuperAdmin
        ? GROUPS
        : GROUPS.filter((g) => g.key !== 'SISTEM');
    const group = groupOf(value);

    function pickGroup(next: InstansiGroup) {
        if (disabled || next === group) return;
        if (next === 'PUSKESMAS') onChange(['SURVEILANS_PUSKESMAS']);
        else if (next === 'RS') onChange(['SURVEILANS_RS']);
        else if (next === 'SISTEM') onChange(['SUPER_ADMIN']);
        else onChange(['DINKES']);
    }

    function toggleSub(profile: RoleProfile) {
        if (disabled) return;
        if (value.includes(profile)) {
            if (value.length <= 1) return;
            onChange(value.filter((p) => p !== profile));
            return;
        }
        const set = new Set<RoleProfile>([...value, profile]);
        onChange(DINKES_SUB_ROLES.filter((p) => set.has(p)));
    }

    return (
        <div className="space-y-4">
            <div>
                <p className="mb-2 text-[12px] font-medium text-muted-foreground">
                    1. Pilih jenis instansi
                </p>
                <div
                    role="radiogroup"
                    aria-label="Jenis instansi"
                    className={cn(
                        'grid gap-2',
                        groups.length === 4 ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-3',
                    )}
                >
                    {groups.map(({ key, title, hint, Icon }) => {
                        const active = group === key;
                        return (
                            <button
                                key={key}
                                type="button"
                                role="radio"
                                aria-checked={active}
                                disabled={disabled}
                                onClick={() => pickGroup(key)}
                                className={cn(
                                    'relative flex flex-col items-center gap-1.5 rounded-[var(--radius-control)] border px-2 py-3 text-center transition-all',
                                    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]',
                                    active
                                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] shadow-sm'
                                        : 'border-[var(--border)] bg-[var(--surface)] hover:border-[var(--accent)]/50 hover:bg-[var(--raised)]/50',
                                    disabled && 'cursor-not-allowed opacity-60',
                                )}
                            >
                                {active && (
                                    <span className="absolute right-1.5 top-1.5 grid size-4 place-items-center rounded-full bg-[var(--accent)] text-white">
                                        <Check className="size-2.5" aria-hidden />
                                    </span>
                                )}
                                <span
                                    className={cn(
                                        'grid size-9 place-items-center rounded-full',
                                        active
                                            ? 'bg-[var(--accent)] text-white'
                                            : 'bg-[var(--raised)] text-muted-foreground',
                                    )}
                                >
                                    <Icon className="size-[18px]" />
                                </span>
                                <span
                                    className={cn(
                                        'text-[13px] font-semibold leading-tight',
                                        active
                                            ? 'text-[var(--accent)]'
                                            : 'text-foreground',
                                    )}
                                >
                                    {title}
                                </span>
                                <span className="hidden text-[10.5px] leading-tight text-muted-foreground sm:block">
                                    {hint}
                                </span>
                            </button>
                        );
                    })}
                </div>
            </div>

            <div>
                <p className="mb-2 text-[12px] font-medium text-muted-foreground">
                    2. Peran{' '}
                    {group === 'DINKES'
                        ? '(boleh pilih lebih dari satu)'
                        : 'otomatis'}
                </p>

                {group !== 'DINKES' ? (
                    <div className="flex items-start gap-3 rounded-[var(--radius-control)] border border-[var(--accent)]/40 bg-[var(--accent-soft)] px-3 py-2.5">
                        <Building2
                            className="mt-0.5 size-4 shrink-0 text-[var(--accent)]"
                            aria-hidden
                        />
                        <div className="min-w-0">
                            <p className="text-[13px] font-semibold text-[var(--accent)]">
                                {ROLE_PROFILE_LABEL[value[0]]}
                            </p>
                            <p className="text-[11.5px] leading-snug text-muted-foreground">
                                {ROLE_PROFILE_DESC[value[0]]}
                            </p>
                        </div>
                    </div>
                ) : (
                    <div className="grid grid-cols-1 gap-2">
                        {DINKES_SUB_ROLES.map((profile) => {
                            const checked = value.includes(profile);
                            const locked = checked && value.length <= 1;
                            return (
                                <button
                                    key={profile}
                                    type="button"
                                    role="checkbox"
                                    aria-checked={checked}
                                    disabled={disabled || locked}
                                    onClick={() => toggleSub(profile)}
                                    className={cn(
                                        'flex items-start gap-3 rounded-[var(--radius-control)] border px-3 py-2.5 text-left transition-colors',
                                        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]',
                                        checked
                                            ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                                            : 'border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--raised)]/50',
                                        locked && 'cursor-default',
                                        disabled && 'cursor-not-allowed opacity-60',
                                    )}
                                >
                                    <span
                                        className={cn(
                                            'mt-0.5 grid size-4 shrink-0 place-items-center rounded border',
                                            checked
                                                ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                                                : 'border-[var(--border)] bg-[var(--surface)]',
                                        )}
                                    >
                                        {checked && (
                                            <Check
                                                className="size-3"
                                                aria-hidden
                                            />
                                        )}
                                    </span>
                                    <span className="min-w-0">
                                        <span
                                            className={cn(
                                                'block text-[13px] font-semibold leading-snug',
                                                checked
                                                    ? 'text-[var(--accent)]'
                                                    : 'text-foreground',
                                            )}
                                        >
                                            {ROLE_PROFILE_LABEL[profile]}
                                        </span>
                                        <span className="block text-[11.5px] leading-snug text-muted-foreground">
                                            {ROLE_PROFILE_DESC[profile]}
                                        </span>
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                )}
            </div>
        </div>
    );
}
