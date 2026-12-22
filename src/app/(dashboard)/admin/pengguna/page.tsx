import {
    Building2,
    CheckCircle2,
    ChevronDown,
    Clock,
    KeyRound,
    Plus,
    Search,
    Shield,
    ShieldCheck,
    UserCheck,
    UserMinus,
    Users,
} from 'lucide-react';
import Link from 'next/link';
import { AutoFilterForm } from '@/components/shell/auto-filter-form';
import { Dash, DataTable } from '@/components/shell/data-table';
import {
    PageBody,
    PageContent,
    PageHeader,
    Panel,
} from '@/components/shell/page';
import { Pager, readPage } from '@/components/shell/pager-view';
import { Stat } from '@/components/shell/stat';
import { StatusText } from '@/components/shell/status-text';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
    InputGroup,
    InputGroupAddon,
    InputGroupInput,
} from '@/components/ui/input-group';
import { accountStatusLabel, statusTone } from '@/lib/domain/account-labels';
import {
    type AccountListFilter,
    institutionOptions,
    listManagedAccounts,
} from '@/lib/domain/accounts';
import { getRolePermissionsMap } from '@/lib/domain/role-permissions';
import { formatDate, formatNumber } from '@/lib/format';
import {
    accountNeedsInstitutionSelection,
    inferRoleProfiles,
    isFacilityOnlyProfiles,
    isValidRoleProfile,
    ROLE_PROFILE_LABEL,
    ROLE_PROFILES,
    type RoleProfile,
} from '@/lib/permissions';
import { PROGRAM_SCOPE_SHORT_LABEL, type Role } from '@/lib/roles';
import { isValidUuid } from '@/lib/security';
import { actorHasPermission, requirePermission } from '@/lib/session';
import { cn } from '@/lib/utils';
import {
    AccountToggle,
    ApprovalRow,
    DeleteAccountButton,
    EditAccountButton,
} from './account-controls';
import { CreateAccountDialog } from './baru/create-account-form';

type AccountRow = Awaited<
    ReturnType<typeof listManagedAccounts>
>['rows'][number];

// Data pasien: rute ini harus dirender per permintaan, bukan dari shell statis.
export const instant = false;

const STATUS_FILTERS: { value: AccountListFilter; label: string }[] = [
    { value: 'ALL', label: 'Semua' },
    { value: 'ACTIVE', label: 'Aktif' },
    { value: 'INACTIVE', label: 'Nonaktif' },
    { value: 'PENDING', label: 'Menunggu' },
    { value: 'REJECTED', label: 'Ditolak' },
];

function initialsOf(name: string) {
    const parts = name.trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return '?';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function roleBadgeClass(role: string) {
    if (role === 'ADMIN') {
        return 'border-[var(--border)] bg-[var(--accent-soft)] text-[var(--accent)]';
    }
    if (role === 'DINKES') {
        return 'border-[var(--pill-info-border)] bg-[var(--pill-info-bg)] text-[var(--pill-info-ink)]';
    }
    return 'border-[var(--pill-neutral-border)] bg-[var(--pill-neutral-bg)] text-[var(--pill-neutral-ink)]';
}

function profileBadgeClass(profile: RoleProfile) {
    if (profile === 'SUPER_ADMIN') {
        return 'border-[var(--border)] bg-[var(--accent-soft)] text-[var(--accent)]';
    }
    if (profile === 'DINKES_LINSEK') {
        return 'border-slate-500/35 bg-slate-50 text-slate-700 dark:bg-slate-900/50 dark:text-slate-300';
    }
    if (profile === 'DKPPP') {
        return 'border-emerald-500/35 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300';
    }
    if (
        profile === 'DINKES' ||
        profile === 'ARBOVIROSIS' ||
        profile === 'ZOONOSIS' ||
        profile === 'PAGHBTB'
    ) {
        return 'border-[var(--pill-info-border)] bg-[var(--pill-info-bg)] text-[var(--pill-info-ink)]';
    }
    return 'border-[var(--pill-neutral-border)] bg-[var(--pill-neutral-bg)] text-[var(--pill-neutral-ink)]';
}

export default async function PenggunaPage({
    searchParams,
}: {
    searchParams: Promise<{
        page?: string;
        q?: string;
        status?: string;
        institusi?: string;
        peran?: string;
        tambah?: string;
    }>;
}) {
    const sp = await searchParams;
    const actor = await requirePermission('admin:view');
    const canCreate = actorHasPermission(actor, 'admin:create');
    const q = sp.q?.trim() ?? '';
    const rawInst = sp.institusi?.trim() ?? '';
    const missingInstFilter = rawInst === 'none';
    const institutionId =
        !missingInstFilter && isValidUuid(rawInst) ? rawInst : '';
    const instFilterValue = missingInstFilter ? 'none' : institutionId;
    const rawPeran = sp.peran?.trim().toUpperCase() ?? '';
    const roleFilter: RoleProfile | '' = isValidRoleProfile(rawPeran)
        ? rawPeran
        : '';
    const filter: AccountListFilter =
        sp.status === 'ACTIVE' ||
        sp.status === 'INACTIVE' ||
        sp.status === 'PENDING' ||
        sp.status === 'REJECTED'
            ? sp.status
            : 'ALL';

    const currentPage = readPage(sp.page);

    const [
        { rows, page, perPage, total, pending, summary, waiting },
        institutions,
        rolePermissionsMap,
    ] = await Promise.all([
        listManagedAccounts({
            page: currentPage,
            perPage: 25,
            q,
            filter,
            institutionId: institutionId || undefined,
            missingInstitution: missingInstFilter || undefined,
            roleProfile: roleFilter || undefined,
        }),
        institutionOptions(),
        getRolePermissionsMap(),
    ]);

    const buildHref = (overrides: {
        page?: number;
        q?: string;
        status?: AccountListFilter;
        institusi?: string;
        peran?: RoleProfile | '';
        tambah?: boolean;
    }) => {
        const nextQ = overrides.q !== undefined ? overrides.q : q;
        const nextStatus =
            overrides.status !== undefined ? overrides.status : filter;
        const nextInst =
            overrides.institusi !== undefined
                ? overrides.institusi
                : instFilterValue;
        const nextPeran =
            overrides.peran !== undefined ? overrides.peran : roleFilter;
        const nextPage =
            overrides.page !== undefined
                ? overrides.page
                : overrides.status !== undefined ||
                    overrides.q !== undefined ||
                    overrides.institusi !== undefined ||
                    overrides.peran !== undefined
                  ? 1
                  : currentPage;
        const params = new URLSearchParams();
        if (nextQ) params.set('q', nextQ);
        if (nextStatus !== 'ALL') params.set('status', nextStatus);
        if (nextInst) params.set('institusi', nextInst);
        if (nextPeran) params.set('peran', nextPeran);
        if (nextPage > 1) params.set('page', String(nextPage));
        if (overrides.tambah) params.set('tambah', '1');
        const qs = params.toString();
        return qs ? `/admin/pengguna?${qs}` : '/admin/pengguna';
    };

    const hasActiveFilters = Boolean(
        q || filter !== 'ALL' || instFilterValue || roleFilter,
    );

    return (
        <PageBody>
            <PageHeader
                title="Pengguna"
                context="Tinjau antrean pendaftar baru secara langsung, pantau verifikasi OTP email, dan kelola hak akses 8 profil role & multi-role."
                aside={
                    <div className="flex flex-wrap items-center gap-2">
                        <Button asChild variant="outline" size="sm">
                            <Link href="/admin/hak-akses">
                                <KeyRound className="size-3.5" aria-hidden />
                                Matriks Role &amp; Ceklis
                            </Link>
                        </Button>
                        {canCreate && (
                            <Button asChild size="sm">
                                <Link href={buildHref({ tambah: true })}>
                                    <Plus className="size-3.5" aria-hidden />
                                    Tambah akun
                                </Link>
                            </Button>
                        )}
                    </div>
                }
            >
                <div className="space-y-3">
                    <AutoFilterForm
                        action="/admin/pengguna"
                        className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:flex lg:flex-wrap lg:items-center"
                    >
                        {filter !== 'ALL' && (
                            <input type="hidden" name="status" value={filter} />
                        )}
                        <InputGroup className="h-9 w-full sm:col-span-2 lg:w-[270px]">
                            <InputGroupAddon>
                                <Search className="size-4" aria-hidden />
                            </InputGroupAddon>
                            <InputGroupInput
                                type="search"
                                name="q"
                                defaultValue={q}
                                placeholder="Cari nama, username, atau email…"
                                aria-label="Cari akun pengguna"
                            />
                        </InputGroup>

                        <div className="relative min-w-0">
                            <Shield
                                aria-hidden
                                className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
                            />
                            <select
                                name="peran"
                                defaultValue={roleFilter}
                                aria-label="Filter peran pengguna"
                                className="h-9 w-full appearance-none truncate rounded-[var(--radius-control)] border border-[var(--control)] bg-[var(--surface)] pr-8 pl-8 text-[12.5px] font-medium text-foreground transition-colors outline-none focus-visible:border-[var(--accent)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]/20 lg:w-[195px]"
                            >
                                <option value="">Semua Peran</option>
                                {ROLE_PROFILES.map((prof) => (
                                    <option key={prof} value={prof}>
                                        {ROLE_PROFILE_LABEL[prof]}
                                    </option>
                                ))}
                            </select>
                            <ChevronDown
                                aria-hidden
                                className="pointer-events-none absolute top-1/2 right-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
                            />
                        </div>

                        <div className="relative min-w-0">
                            <Building2
                                aria-hidden
                                className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
                            />
                            <select
                                name="institusi"
                                defaultValue={instFilterValue}
                                aria-label="Filter institusi"
                                className="h-9 w-full appearance-none truncate rounded-[var(--radius-control)] border border-[var(--control)] bg-[var(--surface)] pr-8 pl-8 text-[12.5px] font-medium text-foreground transition-colors outline-none focus-visible:border-[var(--accent)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]/20 lg:w-[240px]"
                            >
                                <option value="">Semua Institusi</option>
                                <option value="none">
                                    Belum pilih instansi
                                </option>
                                {(
                                    [
                                        {
                                            type: 'PUSKESMAS',
                                            label: 'Puskesmas',
                                        },
                                        {
                                            type: 'RUMAH_SAKIT',
                                            label: 'Rumah Sakit',
                                        },
                                        {
                                            type: 'DINAS_KESEHATAN',
                                            label: 'Dinas Kesehatan',
                                        },
                                    ] as const
                                ).map((g) => {
                                    const items = institutions.filter(
                                        (i) => i.type === g.type,
                                    );
                                    if (items.length === 0) return null;
                                    return (
                                        <optgroup key={g.type} label={g.label}>
                                            {items.map((inst) => (
                                                <option
                                                    key={inst.id}
                                                    value={inst.id}
                                                >
                                                    {inst.name}
                                                </option>
                                            ))}
                                        </optgroup>
                                    );
                                })}
                            </select>
                            <ChevronDown
                                aria-hidden
                                className="pointer-events-none absolute top-1/2 right-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
                            />
                        </div>

                        {hasActiveFilters && (
                            <Button
                                asChild
                                variant="ghost"
                                size="sm"
                                className="h-9 justify-self-start text-muted-foreground hover:text-foreground"
                            >
                                <Link href="/admin/pengguna">Reset filter</Link>
                            </Button>
                        )}
                    </AutoFilterForm>

                    <div
                        role="group"
                        aria-label="Filter status akun"
                        className="flex flex-wrap items-center gap-1.5 border-t border-[var(--rule)] pt-2.5"
                    >
                        {STATUS_FILTERS.map((opt) => {
                            const active = filter === opt.value;
                            const badgeCount =
                                opt.value === 'ALL'
                                    ? summary.total
                                    : opt.value === 'ACTIVE'
                                      ? summary.active
                                      : opt.value === 'INACTIVE'
                                        ? summary.inactive
                                        : opt.value === 'PENDING'
                                          ? summary.pending
                                          : null;
                            return (
                                <Link
                                    key={opt.value}
                                    href={buildHref({ status: opt.value })}
                                    className={cn(
                                        'inline-flex h-8 items-center gap-1.5 rounded-[var(--radius-pill)] border px-3 text-[12.5px] font-medium transition-colors',
                                        active
                                            ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                                            : 'border-[var(--border)] bg-[var(--surface)] text-muted-foreground hover:bg-[var(--raised)] hover:text-foreground',
                                    )}
                                >
                                    <span>{opt.label}</span>
                                    {badgeCount !== null && (
                                        <span
                                            className={cn(
                                                'text-[11px] tabular-nums',
                                                active
                                                    ? 'text-[var(--accent)]/85'
                                                    : 'text-muted-foreground/70',
                                            )}
                                        >
                                            {formatNumber(badgeCount)}
                                        </span>
                                    )}
                                </Link>
                            );
                        })}
                    </div>
                </div>
            </PageHeader>

            <PageContent className="space-y-5">
                <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    <Stat
                        label="Total akun"
                        value={summary.total}
                        icon={Users}
                    />
                    <Stat
                        label="Akun aktif"
                        value={summary.active}
                        signal="good"
                        icon={UserCheck}
                    />
                    <Stat
                        label="Menunggu persetujuan"
                        value={summary.pending}
                        signal={summary.pending > 0 ? 'warn' : 'good'}
                        hint={
                            summary.pending > 0
                                ? 'Siap disetujui atau ditolak'
                                : 'Tidak ada antrean pendaftaran'
                        }
                        icon={Clock}
                    />
                    <Stat
                        label="Akun nonaktif"
                        value={summary.inactive}
                        signal="neutral"
                        icon={UserMinus}
                    />
                </dl>

                {pending > 0 && (
                    <Panel
                        title={`${formatNumber(pending)} pendaftaran menunggu persetujuan`}
                        subtitle="Peran & faskes telah dipilih saat daftar. Klik Setujui atau Tolak langsung."
                        className="border-l-[3px] border-l-[var(--warning)]"
                        aside={
                            <span className="inline-flex items-center gap-1.5 rounded-[var(--radius-pill)] border border-[var(--pill-warning-border)] bg-[var(--pill-warning-bg)] px-2.5 py-0.5 text-[11.5px] font-medium text-[var(--pill-warning-ink)]">
                                <Clock className="size-3" aria-hidden />
                                Antrean peninjauan
                            </span>
                        }
                    >
                        <ul className="divide-y divide-[var(--rule)]">
                            {waiting.map((u) => (
                                <ApprovalRow
                                    key={u.id}
                                    userId={u.id}
                                    name={u.name}
                                    email={u.email}
                                    role={u.role as Role}
                                    roleProfile={u.roleProfile}
                                    roleProfiles={u.roleProfiles}
                                    programScope={u.programScope}
                                    emailVerified={u.emailVerified}
                                    institutionId={u.institutionId}
                                    institutionName={u.institutionName}
                                    createdAt={u.createdAt}
                                    institutions={institutions}
                                    rolePermissionsMap={rolePermissionsMap}
                                />
                            ))}
                        </ul>
                        {pending > waiting.length && (
                            <p className="border-t border-[var(--rule)] px-4 py-2.5 text-[12px] text-muted-foreground">
                                Menampilkan {waiting.length} dari {pending}{' '}
                                pendaftaran, terlama lebih dahulu.
                            </p>
                        )}
                    </Panel>
                )}

                <Panel
                    title={`${formatNumber(total)} akun${filter !== 'ALL' ? ` · ${STATUS_FILTERS.find((f) => f.value === filter)?.label}` : ''}${q ? ` · “${q}”` : ''}`}
                    subtitle="Daftar seluruh akun terkelola beserta status verifikasi OTP email dan hak akses."
                    aside={
                        <Link
                            href="/admin/audit-log"
                            className="inline-flex items-center gap-1 text-[12px] font-medium text-[var(--accent)] hover:underline"
                        >
                            <ShieldCheck className="size-3.5" aria-hidden />
                            Lihat audit log
                        </Link>
                    }
                >
                    <DataTable<AccountRow>
                        rows={rows}
                        empty="Tidak ada akun yang cocok dengan filter saat ini."
                        caption="Daftar akun"
                        className="rounded-none border-0 shadow-none"
                        columns={[
                            {
                                key: 'name',
                                header: 'Pengguna',
                                cell: (u) => (
                                    <div className="flex items-center gap-2.5">
                                        <span
                                            aria-hidden
                                            className="grid size-8 shrink-0 place-items-center rounded-lg border border-[var(--border)] bg-[var(--raised)] text-[11px] font-semibold text-muted-foreground"
                                        >
                                            {initialsOf(u.name)}
                                        </span>
                                        <div className="min-w-0">
                                            <p className="truncate font-medium text-foreground">
                                                {u.name}
                                                {u.username && (
                                                    <span className="ml-1.5 font-mono text-[11.5px] font-normal text-muted-foreground">
                                                        @{u.username}
                                                    </span>
                                                )}
                                            </p>
                                            <p
                                                className="truncate font-mono text-[11.5px] text-muted-foreground"
                                                title={u.email}
                                            >
                                                {u.email}
                                            </p>
                                        </div>
                                    </div>
                                ),
                            },
                            {
                                key: 'role',
                                header: 'Peran & Institusi',
                                cell: (u) => {
                                    const profiles = inferRoleProfiles(
                                        u.role as Role,
                                        u.roleProfiles,
                                        u.roleProfile,
                                    );
                                    const hasCustom = Array.isArray(
                                        u.customPermissions,
                                    );
                                    // The scope badge repeats program wording the
                                    // profile badges already carry ("Zoonosis" on a
                                    // Zoonosis officer). Hide it only when the label
                                    // genuinely duplicates one on screen; a Dinkes
                                    // account scoped to Arbovirosis still needs it.
                                    const visibleProfileLabels = new Set(
                                        profiles.map(
                                            (prof) => ROLE_PROFILE_LABEL[prof],
                                        ),
                                    );
                                    const scopeShortLabel = u.programScope
                                        ? PROGRAM_SCOPE_SHORT_LABEL[
                                              u.programScope
                                          ]
                                        : null;
                                    const showScopeBadge =
                                        scopeShortLabel !== null &&
                                        !visibleProfileLabels.has(
                                            scopeShortLabel,
                                        );
                                    return (
                                        <div className="space-y-1">
                                            <div className="flex flex-wrap items-center gap-1.5">
                                                {profiles.map((prof) => (
                                                    <Badge
                                                        key={prof}
                                                        variant="outline"
                                                        className={profileBadgeClass(
                                                            prof,
                                                        )}
                                                    >
                                                        {
                                                            ROLE_PROFILE_LABEL[
                                                                prof
                                                            ]
                                                        }
                                                    </Badge>
                                                ))}
                                                {isFacilityOnlyProfiles(
                                                    profiles,
                                                ) &&
                                                    u.programScope &&
                                                    u.programScope !==
                                                        'ALL' &&
                                                    showScopeBadge && (
                                                        <Badge
                                                            variant="outline"
                                                            className="border-[var(--pill-info-border)] bg-[var(--pill-info-bg)] text-[var(--pill-info-ink)]"
                                                        >
                                                            {scopeShortLabel}
                                                        </Badge>
                                                    )}
                                                {u.role === 'ADMIN' &&
                                                    u.actAsDinkes && (
                                                        <Badge
                                                            variant="outline"
                                                            className={roleBadgeClass(
                                                                'DINKES',
                                                            )}
                                                        >
                                                            + Dinkes
                                                        </Badge>
                                                    )}
                                                {hasCustom && (
                                                    <Badge
                                                        variant="outline"
                                                        className="border-amber-500/40 bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300"
                                                    >
                                                        Akses khusus
                                                    </Badge>
                                                )}
                                            </div>
                                            <div className="min-w-0">
                                                {u.institutionName ? (
                                                    <span className="inline-flex max-w-[220px] items-center gap-1 text-[12px] text-muted-foreground">
                                                        <Building2
                                                            className="size-3 shrink-0 opacity-70"
                                                            aria-hidden
                                                        />
                                                        <span className="truncate">
                                                            {u.institutionName}
                                                        </span>
                                                    </span>
                                                ) : accountNeedsInstitutionSelection(
                                                      {
                                                          role: u.role as Role,
                                                          roleProfiles:
                                                              profiles,
                                                          institutionId:
                                                              u.institutionId,
                                                      },
                                                  ) ? (
                                                    <span className="inline-flex items-center gap-1 rounded-md border border-amber-500/35 bg-amber-50 px-1.5 py-0.5 text-[11px] font-medium text-amber-700 dark:bg-amber-950/40 dark:text-amber-300">
                                                        <Building2
                                                            className="size-3 shrink-0"
                                                            aria-hidden
                                                        />
                                                        Belum pilih instansi
                                                    </span>
                                                ) : profiles.includes(
                                                      'DKPPP',
                                                  ) ? (
                                                    <span className="inline-flex max-w-[220px] items-center gap-1 text-[12px] text-muted-foreground">
                                                        <Building2
                                                            className="size-3 shrink-0 opacity-70"
                                                            aria-hidden
                                                        />
                                                        <span className="truncate">
                                                            DKPPP (Kesehatan
                                                            Hewan)
                                                        </span>
                                                    </span>
                                                ) : (
                                                    <span className="text-[12px] text-muted-foreground">
                                                        <Dash />
                                                    </span>
                                                )}
                                            </div>
                                        </div>
                                    );
                                },
                            },
                            {
                                key: 'emailVerified',
                                header: 'Verif Email',
                                cell: (u) =>
                                    u.emailVerified ? (
                                        <span className="inline-flex items-center gap-1 rounded-md border border-[var(--pill-positive-border)] bg-[var(--pill-positive-bg)] px-2 py-0.5 text-[11px] font-medium whitespace-nowrap text-[var(--pill-positive-ink)]">
                                            <CheckCircle2
                                                className="size-3 shrink-0"
                                                aria-hidden
                                            />
                                            Terverif OTP
                                        </span>
                                    ) : (
                                        <span className="inline-flex items-center gap-1 rounded-md border border-[var(--pill-warning-border)] bg-[var(--pill-warning-bg)] px-2 py-0.5 text-[11px] font-medium whitespace-nowrap text-[var(--pill-warning-ink)]">
                                            <Clock
                                                className="size-3 shrink-0"
                                                aria-hidden
                                            />
                                            Belum Verif
                                        </span>
                                    ),
                            },
                            {
                                key: 'status',
                                header: 'Status',
                                cell: (u) => (
                                    <StatusText tone={statusTone(u)}>
                                        {accountStatusLabel(u)}
                                    </StatusText>
                                ),
                            },
                            {
                                key: 'created',
                                header: 'Dibuat',
                                align: 'right',
                                cell: (u) => (
                                    <span className="text-[12.5px] whitespace-nowrap text-muted-foreground tabular-nums">
                                        {formatDate(u.createdAt)}
                                    </span>
                                ),
                            },
                            {
                                key: 'action',
                                header: 'Tindakan',
                                align: 'right',
                                cell: (u) => (
                                    <div className="inline-flex flex-nowrap items-center justify-end gap-1.5 whitespace-nowrap">
                                        <EditAccountButton
                                            account={{
                                                id: u.id,
                                                name: u.name,
                                                username: u.username,
                                                email: u.email,
                                                role: u.role as Role,
                                                roleProfile: u.roleProfile,
                                                roleProfiles: u.roleProfiles,
                                                customPermissions:
                                                    u.customPermissions,
                                                programScope: u.programScope,
                                                status: u.status,
                                                institutionId: u.institutionId,
                                                institutionName:
                                                    u.institutionName,
                                                actAsDinkes: u.actAsDinkes,
                                            }}
                                            institutions={institutions}
                                            rolePermissionsMap={
                                                rolePermissionsMap
                                            }
                                            self={u.id === actor.userId}
                                        />
                                        <AccountToggle
                                            userId={u.id}
                                            isActive={u.isActive}
                                            status={u.status}
                                            self={u.id === actor.userId}
                                        />
                                        <DeleteAccountButton
                                            userId={u.id}
                                            userName={u.name}
                                            userEmail={u.email}
                                            self={u.id === actor.userId}
                                        />
                                    </div>
                                ),
                            },
                        ]}
                    />
                    <Pager
                        info={{ page, perPage, total }}
                        label="akun"
                        buildHref={(n) => buildHref({ page: n })}
                    />
                </Panel>

                <p className="text-[12px] text-muted-foreground">
                    Akun yang dinonaktifkan langsung dicabut sesi aktifnya dan
                    tidak dapat masuk kembali. Akun tanpa riwayat laporan atau
                    aktivitas sistem dapat dihapus permanen.
                </p>
            </PageContent>

            <CreateAccountDialog
                open={sp.tambah === '1' && canCreate}
                closeHref={buildHref({ tambah: false })}
                institutions={institutions}
                rolePermissionsMap={rolePermissionsMap}
            />
        </PageBody>
    );
}
