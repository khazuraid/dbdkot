'use client';

import { ChevronDown } from 'lucide-react';
import { isFacilityOnlyProfiles, type RoleProfile } from '@/lib/permissions';
import {
    PROGRAM_SCOPE_LABEL,
    PROGRAM_SCOPES,
    type ProgramScope,
} from '@/lib/roles';
import { cn } from '@/lib/utils';

/**
 * Dropdown "Kategori Petugas" (Semua / Arbovirosis / Zoonosis) untuk akun
 * Puskesmas dan RS. Tidak dirender untuk peran lain.
 */
export function ProgramScopeSelect({
    id,
    profiles,
    value,
    onChange,
    disabled = false,
}: {
    id: string;
    profiles: readonly RoleProfile[];
    value: ProgramScope;
    onChange: (next: ProgramScope) => void;
    disabled?: boolean;
}) {
    if (!isFacilityOnlyProfiles(profiles)) return null;

    return (
        <div className="space-y-1.5">
            <label
                htmlFor={id}
                className="text-[12.5px] font-medium text-foreground"
            >
                Kategori Petugas
            </label>
            <div className="relative">
                <select
                    id={id}
                    value={value}
                    disabled={disabled}
                    onChange={(e) => onChange(e.target.value as ProgramScope)}
                    className={cn(
                        'h-[var(--control-height)] w-full appearance-none truncate rounded-[var(--radius-control)] border border-[var(--control)] bg-[var(--surface)] pr-9 pl-3 text-[13.5px] text-foreground',
                        'focus-visible:border-[var(--accent)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]/25 focus-visible:outline-none',
                        'disabled:cursor-not-allowed disabled:opacity-60',
                    )}
                >
                    {PROGRAM_SCOPES.map((scope) => (
                        <option key={scope} value={scope}>
                            {PROGRAM_SCOPE_LABEL[scope]}
                        </option>
                    ))}
                </select>
                <ChevronDown
                    aria-hidden
                    className="pointer-events-none absolute top-1/2 right-2.5 size-4 -translate-y-1/2 text-muted-foreground"
                />
            </div>
        </div>
    );
}
