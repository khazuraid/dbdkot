'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { FileText, MapPin, Search } from 'lucide-react';
import {
    CommandDialog,
    CommandEmpty,
    CommandGroup,
    CommandInput,
    CommandItem,
    CommandList,
    CommandSeparator,
} from '@/components/ui/command';
import { getNavForActor } from '@/lib/nav';
import { NAV_ICON } from '@/lib/nav-icons';
import {
    STATUS_LABEL,
    type ReportStatus,
} from '@/lib/domain/report-labels';
import {
    hasPermission,
    type PermissionKey,
} from '@/lib/permissions';
import {
    canAccessDbd,
    canAccessGhpr,
    type ProgramScope,
    type Role,
} from '@/lib/roles';

type QuickReportHit = {
    id: string;
    reportNumber: string;
    kelurahan: string | null;
    kecamatan: string | null;
    status: string;
    caseType: string;
};

export function CommandPalette({
    role,
    programScope = 'ALL',
    permissions,
    brandTitle,
}: {
    role: Role;
    programScope?: ProgramScope;
    permissions?: PermissionKey[];
    brandTitle?: string;
}) {
    const [open, setOpen] = useState(false);
    const [query, setQuery] = useState('');
    const [hits, setHits] = useState<QuickReportHit[]>([]);
    const [searching, setSearching] = useState(false);
    const [searchError, setSearchError] = useState<string | null>(null);
    const router = useRouter();
    const allowDbd = canAccessDbd(role, programScope, permissions);
    const allowGhpr = canAccessGhpr(role, programScope, permissions);
    const canViewNotifications =
        !permissions || hasPermission(permissions, 'notif:view');
    const canCreatePe = permissions
        ? hasPermission(permissions, 'pe:create')
        : allowDbd && role !== 'RUMAH_SAKIT';
    const canCreateAbj = permissions
        ? hasPermission(permissions, 'abj:create')
        : allowDbd && role !== 'RUMAH_SAKIT';
    const canCreateGhpr = permissions
        ? hasPermission(permissions, 'ghpr:create')
        : allowGhpr && role !== 'DINKES';
    const groups = useMemo(
        () => getNavForActor(role, programScope, permissions),
        [role, programScope, permissions],
    );

    useEffect(() => {
        function onKeyDown(e: KeyboardEvent) {
            if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
                e.preventDefault();
                setOpen((prev) => !prev);
            }
        }
        function onTrigger() {
            setOpen(true);
        }
        window.addEventListener('keydown', onKeyDown);
        window.addEventListener('wali-epi:open-command', onTrigger);
        return () => {
            window.removeEventListener('keydown', onKeyDown);
            window.removeEventListener('wali-epi:open-command', onTrigger);
        };
    }, []);

    useEffect(() => {
        const q = query.trim();
        if (!open || !allowDbd || q.length < 2) {
            return;
        }

        const ctrl = new AbortController();
        const timer = setTimeout(async () => {
            setSearching(true);
            setSearchError(null);
            try {
                const res = await fetch(
                    `/api/reports/quick-search?q=${encodeURIComponent(q)}`,
                    { signal: ctrl.signal },
                );
                if (res.ok) {
                    const data = (await res.json()) as {
                        reports?: QuickReportHit[];
                    };
                    setHits(data.reports ?? []);
                } else {
                    setHits([]);
                    setSearchError('Gagal memuat hasil pencarian laporan.');
                }
            } catch (err) {
                if ((err as Error)?.name !== 'AbortError') {
                    setHits([]);
                    setSearchError('Koneksi terputus saat mencari laporan.');
                }
            } finally {
                setSearching(false);
            }
        }, 180);

        return () => {
            clearTimeout(timer);
            ctrl.abort();
        };
    }, [open, query, allowDbd]);

    const visibleHits = query.trim().length >= 2 ? hits : [];

    function handleQueryChange(next: string) {
        setQuery(next);
        if (next.trim().length < 2) {
            setHits([]);
            setSearching(false);
            setSearchError(null);
        }
    }

    function go(href: string) {
        setOpen(false);
        setQuery('');
        setHits([]);
        router.push(href);
    }

    return (
        <CommandDialog
            open={open}
            onOpenChange={(next) => {
                setOpen(next);
                if (!next) {
                    setQuery('');
                    setHits([]);
                    setSearching(false);
                    setSearchError(null);
                }
            }}
            title={`Pencarian cepat ${brandTitle || 'VEKTORIS'}`}
            description="Cari nomor KDRS, kelurahan, atau navigasi cepat antar modul."
        >
            <CommandInput
                value={query}
                onValueChange={handleQueryChange}
                placeholder="Ketik nomor KDRS, kelurahan, atau menu…"
            />
            <CommandList>
                {searchError && (
                    <div
                        role="alert"
                        className="mx-2 my-1.5 rounded-[var(--radius-control)] border border-[var(--pill-negative-border)] bg-[var(--pill-negative-bg)] px-2.5 py-1.5 text-[12px] text-[var(--pill-negative-ink)]"
                    >
                        {searchError}
                    </div>
                )}
                <CommandEmpty>
                    {searching
                        ? 'Mencari laporan KDRS…'
                        : query.trim()
                          ? `Tidak ada hasil untuk "${query.trim()}".`
                          : 'Tidak ada hasil yang cocok.'}
                </CommandEmpty>

                {visibleHits.length > 0 && (
                    <>
                        <CommandGroup heading="Laporan KDRS & Kelurahan">
                            {visibleHits.map((r) => (
                                <CommandItem
                                    key={r.id}
                                    value={`${r.reportNumber} ${r.kelurahan ?? ''} ${r.kecamatan ?? ''}`}
                                    onSelect={() => go(`/laporan/${r.id}`)}
                                >
                                    <FileText className="size-4 shrink-0" />
                                    <span className="font-mono font-medium">
                                        {r.reportNumber}
                                    </span>
                                    <span className="ml-2 flex items-center gap-1 text-[12px] text-muted-foreground">
                                        <MapPin className="size-3" />
                                        {r.kelurahan ?? '-'}
                                    </span>
                                    <span className="ml-auto text-[11px] text-muted-foreground">
                                        {STATUS_LABEL[
                                            r.status as ReportStatus
                                        ] ?? r.status}
                                    </span>
                                </CommandItem>
                            ))}
                        </CommandGroup>
                        <CommandSeparator />
                    </>
                )}

                {groups.map((group, idx) => (
                    <div key={group.label}>
                        {idx > 0 && <CommandSeparator />}
                        <CommandGroup heading={group.label}>
                            {group.items.map((item) => {
                                const Icon = NAV_ICON[item.href] ?? Search;
                                return (
                                    <CommandItem
                                        key={item.href}
                                        value={`${item.label} ${item.href}`}
                                        onSelect={() => go(item.href)}
                                    >
                                        <Icon aria-hidden />
                                        <span>{item.label}</span>
                                    </CommandItem>
                                );
                            })}
                        </CommandGroup>
                    </div>
                ))}

                <CommandSeparator />
                <CommandGroup heading="Utilitas Cepat">
                    {canViewNotifications && (
                        <CommandItem
                            value="Notifikasi /notifikasi"
                            onSelect={() => go('/notifikasi')}
                        >
                            {(() => {
                                const Icon = NAV_ICON['/notifikasi'] ?? Search;
                                return <Icon aria-hidden />;
                            })()}
                            <span>Notifikasi</span>
                        </CommandItem>
                    )}
                    <CommandItem
                        value="Pengaturan /pengaturan"
                        onSelect={() => go('/pengaturan')}
                    >
                        {(() => {
                            const Icon = NAV_ICON['/pengaturan'] ?? Search;
                            return <Icon aria-hidden />;
                        })()}
                        <span>Pengaturan</span>
                    </CommandItem>
                    {canCreatePe && (
                        <CommandItem
                            value="Formulir PE Baru /pe/baru"
                            onSelect={() => go('/pe/baru')}
                        >
                            <Search aria-hidden />
                            <span>Formulir PE Baru</span>
                        </CommandItem>
                    )}
                    {canCreateAbj && (
                        <CommandItem
                            value="Input Survei ABJ /abj/baru"
                            onSelect={() => go('/abj/baru')}
                        >
                            <Search aria-hidden />
                            <span>Input Survei ABJ</span>
                        </CommandItem>
                    )}
                    {canCreateGhpr && (
                        <CommandItem
                            value="Lapor Kasus GHPR /ghpr/baru"
                            onSelect={() => go('/ghpr/baru')}
                        >
                            <Search aria-hidden />
                            <span>Lapor Kasus GHPR</span>
                        </CommandItem>
                    )}
                </CommandGroup>
            </CommandList>
        </CommandDialog>
    );
}
