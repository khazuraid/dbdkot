'use client';

import { Building2, Globe, ShieldCheck, Stethoscope } from 'lucide-react';
import {
    hasConflictingFacilityRoles,
    hasConflictingProgramProfiles,
    isPuskesmasProgramProfile,
    ROLE_PROFILE_LABEL,
    ROLE_PROFILES,
    type RoleProfile,
} from '@/lib/permissions';
import { cn } from '@/lib/utils';

function scopeMeta(profile: RoleProfile) {
    if (profile === 'SUPER_ADMIN') {
        return { label: 'Sistem', Icon: ShieldCheck };
    }
    if (profile === 'SURVEILANS_PUSKESMAS') {
        return { label: 'Puskesmas', Icon: Building2 };
    }
    if (isPuskesmasProgramProfile(profile)) {
        return { label: 'Puskesmas', Icon: Stethoscope };
    }
    if (profile === 'SURVEILANS_RS') {
        return { label: 'Rumah Sakit', Icon: Building2 };
    }
    return { label: 'Kota', Icon: Globe };
}

function isDisabledConflict(
    profile: RoleProfile,
    selected: readonly RoleProfile[],
): boolean {
    if (selected.includes(profile)) return false;
    const next = [...selected, profile];
    return (
        hasConflictingFacilityRoles(next) ||
        hasConflictingProgramProfiles(next)
    );
}

export function RoleProfileMultiSelect({
    value,
    onChange,
    allowedProfiles = ROLE_PROFILES,
    disabled = false,
}: {
    value: readonly RoleProfile[];
    onChange: (next: RoleProfile[]) => void;
    allowedProfiles?: readonly RoleProfile[];
    disabled?: boolean;
}) {
    function toggle(profile: RoleProfile) {
        if (disabled) return;
        const alreadySelected = value.includes(profile);
        if (alreadySelected) {
            if (value.length <= 1) return;
            onChange(value.filter((p) => p !== profile));
            return;
        }
        if (isDisabledConflict(profile, value)) return;
        const nextSet = new Set<RoleProfile>([...value, profile]);
        onChange(allowedProfiles.filter((p) => nextSet.has(p)));
    }

    return (
        <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[12px] font-medium text-muted-foreground">
                    Pilih satu atau beberapa role ({value.length} dipilih):{' '}
                    <strong className="font-semibold text-foreground">
                        {value.map((p) => ROLE_PROFILE_LABEL[p]).join(', ')}
                    </strong>
                </span>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {allowedProfiles.map((profile) => {
                    const checked = value.includes(profile);
                    const conflict = isDisabledConflict(profile, value);
                    const lockedLast = checked && value.length <= 1;
                    const { label: scopeLabel, Icon } = scopeMeta(profile);

                    return (
                        <label
                            key={profile}
                            className={cn(
                                'flex cursor-pointer items-start gap-2.5 rounded-[var(--radius-control)] border px-3 py-2.5 text-left transition-colors',
                                checked
                                    ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                                    : 'border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--raised)]/50',
                                (disabled || conflict) &&
                                    'cursor-not-allowed opacity-55',
                            )}
                        >
                            <input
                                type="checkbox"
                                checked={checked}
                                disabled={disabled || conflict || lockedLast}
                                onChange={() => toggle(profile)}
                                className="mt-0.5 size-4 shrink-0 cursor-pointer rounded border-[var(--border)] accent-[var(--accent)] disabled:cursor-not-allowed"
                            />
                            <div className="min-w-0 flex-1">
                                <div className="flex items-center justify-between gap-1.5">
                                    <span
                                        className={cn(
                                            'text-[12.5px] leading-snug font-semibold',
                                            checked
                                                ? 'text-[var(--accent)]'
                                                : 'text-foreground',
                                        )}
                                    >
                                        {ROLE_PROFILE_LABEL[profile]}
                                    </span>
                                    <span className="inline-flex shrink-0 items-center gap-1 rounded border border-[var(--border)] bg-[var(--ground)] px-1.5 py-0.5 text-[10.5px] text-muted-foreground">
                                        <Icon
                                            className="size-2.5"
                                            aria-hidden
                                        />
                                        {scopeLabel}
                                    </span>
                                </div>
                                {conflict && (
                                    <p className="mt-0.5 text-[11px] text-amber-700 dark:text-amber-300">
                                        {isPuskesmasProgramProfile(profile) ||
                                        profile === 'SURVEILANS_PUSKESMAS'
                                            ? 'Tidak dapat digabung dengan Surveilans RS'
                                            : 'Tidak dapat digabung dengan role Puskesmas'}
                                    </p>
                                )}
                            </div>
                        </label>
                    );
                })}
            </div>
        </div>
    );
}
