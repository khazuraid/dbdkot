import Link from 'next/link';
import { redirect } from 'next/navigation';
import {
    ArrowRight,
    Building2,
    FolderOpen,
    KeyRound,
    Lock,
    MapPin,
    Radio,
    Shield,
    ShieldAlert,
    Sliders,
    Users,
} from 'lucide-react';
import { defaultHomeForPermissions } from '@/lib/permissions';
import { actorHasPermission, requireActor } from '@/lib/session';
import { getDb } from '@/db';
import {
    institutions,
    kelurahan,
    users,
    auditLogs,
    attachments,
} from '@/db/schema';
import { count, sql } from 'drizzle-orm';
import { getReassignQueueStats } from '@/lib/domain/reports';
import {
    PageBody,
    PageContent,
    PageHeader,
    Panel,
} from '@/components/shell/page';
import { Stat, StatRow } from '@/components/shell/stat';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

export const instant = false;

export default async function AdminHubPage() {
    const actor = await requireActor();
    const canViewMaster = actorHasPermission(actor, 'master:view');
    const isAdmin = actorHasPermission(actor, 'admin:view');
    if (!canViewMaster && !isAdmin) {
        redirect(
            `${defaultHomeForPermissions(actor.role, actor.programScope, actor.permissions)}?error=unauthorized`,
        );
    }
    const db = getDb();

    const [
        [instStats],
        [kelCount],
        [userStats],
        [logCount],
        [fileCount],
        queueStats,
    ] = await Promise.all([
        db
            .select({
                total: count(),
                rsActive:
                    sql<number>`count(*) filter (where ${institutions.type} = 'RUMAH_SAKIT' and ${institutions.isActive} = true)`.mapWith(
                        Number,
                    ),
                pkmActive:
                    sql<number>`count(*) filter (where ${institutions.type} = 'PUSKESMAS' and ${institutions.isActive} = true)`.mapWith(
                        Number,
                    ),
            })
            .from(institutions),
        db.select({ value: count() }).from(kelurahan),
        isAdmin
            ? db
                  .select({
                      total: count(),
                      active: sql<number>`count(*) filter (where ${users.status} = 'APPROVED' and ${users.isActive} = true)`.mapWith(
                          Number,
                      ),
                      pending:
                          sql<number>`count(*) filter (where ${users.status} = 'PENDING')`.mapWith(
                              Number,
                          ),
                      inactive:
                          sql<number>`count(*) filter (where ${users.status} = 'APPROVED' and ${users.isActive} = false)`.mapWith(
                              Number,
                          ),
                  })
                  .from(users)
            : Promise.resolve([
                  { total: 0, active: 0, pending: 0, inactive: 0 },
              ]),
        isAdmin
            ? db.select({ value: count() }).from(auditLogs)
            : Promise.resolve([{ value: 0 }]),
        isAdmin
            ? db.select({ value: count() }).from(attachments)
            : Promise.resolve([{ value: 0 }]),
        getReassignQueueStats(),
    ]);

    const activeFaskes =
        Number(instStats?.rsActive ?? 0) + Number(instStats?.pkmActive ?? 0);
    const heldCount = queueStats.unmapped + queueStats.rejected;
    const queueSummaryText =
        queueStats.total > 0
            ? `${heldCount} tertahan · ${queueStats.crossBorder} lintas batas`
            : '0 tertahan · Bersih';

    const adminModules = [
        {
            title: 'Manajemen Pengguna',
            description:
                'Kelola akun operator Dinkes, surveilans Puskesmas, petugas RS, dan hak akses per akun.',
            href: '/admin/pengguna',
            icon: Users,
            stat: isAdmin ? `${userStats.total} Akun` : 'Terkunci',
            roles: ['ADMIN'],
            badge: 'Admin Only',
            tone: 'brand',
            allowed: isAdmin,
        },
        {
            title: 'Matriks Role & Hak Akses',
            description:
                'Atur ceklis Lihat, Tambah, Cetak, Ubah, dan Hapus untuk 8 profil role sistem & multi-role.',
            href: '/admin/hak-akses',
            icon: KeyRound,
            stat: isAdmin ? '8 Role' : 'Terkunci',
            roles: ['ADMIN'],
            badge: 'Admin Only',
            tone: 'brand',
            allowed: isAdmin,
        },
        {
            title: 'Master Fasilitas Kesehatan (Institusi)',
            description:
                'Database Rumah Sakit rujukan, Puskesmas pembina, dan jejaring fasilitas kesehatan.',
            href: '/admin/institusi',
            icon: Building2,
            stat: `${activeFaskes} Faskes Aktif`,
            roles: ['ADMIN', 'DINKES'],
            badge: 'Master Data',
            tone: 'good',
            allowed: canViewMaster,
        },
        {
            title: 'Master Kelurahan & Zonasi Wilayah',
            description:
                'Peta batas administratif, koordinat GeoJSON, dan perimeter endemisitas vektor.',
            href: '/admin/kelurahan',
            icon: MapPin,
            stat: `${kelCount.value} Kelurahan`,
            roles: ['ADMIN', 'DINKES'],
            badge: 'Master Data',
            tone: 'good',
            allowed: canViewMaster,
        },
        {
            title: 'Koreksi Wilayah & Pelaporan Silang',
            description:
                'Triage dan verifikasi kasus DBD yang terlapor di luar kelurahan atau lintas faskes.',
            href: '/admin/koreksi-wilayah',
            icon: Radio,
            stat: queueSummaryText,
            roles: ['ADMIN', 'DINKES'],
            badge: 'Admin & Dinkes',
            tone: queueStats.total > 0 ? 'bad' : 'good',
            allowed: true,
        },
        {
            title: 'Audit Log & Jejak Keamanan',
            description:
                'Rekam jejak forensik seluruh operasi pembuatan data, update, dan ekspor berkas.',
            href: '/admin/audit-log',
            icon: ShieldAlert,
            stat: isAdmin ? `${logCount.value} Entri` : 'Terkunci',
            roles: ['ADMIN'],
            badge: 'Admin Only',
            tone: 'bad',
            allowed: isAdmin,
        },
        {
            title: 'Berkas Unggahan',
            description:
                'Daftar lengkap seluruh lampiran PDF & gambar yang terunggah beserta pengunggah, laporan terkait, dan kontrol penghapusan.',
            href: '/admin/berkas',
            icon: FolderOpen,
            stat: isAdmin ? `${fileCount.value} Berkas` : 'Terkunci',
            roles: ['ADMIN'],
            badge: 'Admin Only',
            tone: 'brand',
            allowed: isAdmin,
        },
        {
            title: 'Konfigurasi API Wilayah & Integrasi',
            description:
                'Pengaturan endpoint API wilayah Kemendagri / SatuData dan integrasi data.',
            href: '/pengaturan',
            icon: Sliders,
            stat: isAdmin ? 'Integrasi' : 'Terkunci',
            roles: ['ADMIN'],
            badge: 'Admin Only',
            tone: 'neutral',
            allowed: isAdmin,
        },
    ];

    return (
        <PageBody>
            <PageHeader
                title="Pusat Administrasi & Master Data"
                context={`Panel kendali master data, hak akses sistem, dan parameter surveilans epidemiologi — ${actor.role === 'ADMIN' ? 'Administrator Sistem' : 'Dinas Kesehatan'}`}
            />

            <PageContent>
                <StatRow className="grid-cols-2 lg:grid-cols-4">
                    <Stat
                        label="Faskes Aktif"
                        value={activeFaskes}
                        signal="neutral"
                        hint={`RS ${instStats?.rsActive ?? 0} · Puskesmas ${instStats?.pkmActive ?? 0}`}
                        icon={Building2}
                    />
                    <Stat
                        label="Kelurahan Binaan"
                        value={kelCount.value}
                        signal="good"
                        hint="Wilayah administratif kota"
                        icon={MapPin}
                    />
                    <Stat
                        label="Pengguna Sistem"
                        value={isAdmin ? userStats.total : '—'}
                        signal={
                            isAdmin && userStats.pending > 0
                                ? 'warn'
                                : 'neutral'
                        }
                        hint={
                            isAdmin
                                ? `${userStats.active} aktif · ${userStats.pending} menunggu · ${userStats.inactive} nonaktif`
                                : 'Hak akses terbatas'
                        }
                        icon={Users}
                    />
                    <Stat
                        label="Antrean Koreksi Wilayah"
                        value={queueStats.total}
                        signal={queueStats.total > 0 ? 'bad' : 'good'}
                        hint={
                            queueStats.total > 0
                                ? `${heldCount} tertahan · ${queueStats.crossBorder} lintas batas`
                                : 'Seluruh laporan terpetakan'
                        }
                        icon={Shield}
                    />
                </StatRow>

                <Panel title="Modul Administrasi & Kontrol Akses">
                    <div className="grid grid-cols-1 gap-4 p-4 md:grid-cols-2 lg:grid-cols-3">
                        {adminModules.map((mod) => {
                            const Icon = mod.icon;
                            return (
                                <div
                                    key={mod.title}
                                    className={cn(
                                        'group relative flex flex-col justify-between rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-5 transition-colors',
                                        mod.allowed
                                            ? 'hover:border-[var(--accent)] hover:shadow-sm'
                                            : 'bg-[var(--muted)]/20 opacity-70',
                                    )}
                                >
                                    <div>
                                        <div className="mb-3 flex items-center justify-between gap-2">
                                            <div
                                                className={cn(
                                                    'flex size-10 items-center justify-center rounded-[var(--radius-control)] border border-[var(--border)]',
                                                    mod.tone === 'brand' &&
                                                        'bg-[var(--accent)]/10 text-[var(--accent)]',
                                                    mod.tone === 'good' &&
                                                        'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
                                                    mod.tone === 'warn' &&
                                                        'bg-amber-500/10 text-amber-600 dark:text-amber-400',
                                                    mod.tone === 'bad' &&
                                                        'bg-rose-500/10 text-rose-600 dark:text-rose-400',
                                                    mod.tone === 'neutral' &&
                                                        'bg-[var(--raised)] text-foreground',
                                                )}
                                            >
                                                <Icon className="size-5" />
                                            </div>
                                            <Badge
                                                variant="outline"
                                                className={cn(
                                                    'font-mono text-[11px]',
                                                    !mod.allowed &&
                                                        'border-amber-500/30 text-amber-600',
                                                )}
                                            >
                                                {mod.badge}
                                            </Badge>
                                        </div>

                                        <h3 className="text-base font-semibold text-foreground transition-colors group-hover:text-[var(--accent)]">
                                            {mod.title}
                                        </h3>
                                        <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                                            {mod.description}
                                        </p>
                                    </div>

                                    <div className="mt-5 flex items-center justify-between border-t border-[var(--border)] pt-3 text-xs">
                                        <span
                                            className={cn(
                                                'font-mono font-medium tabular-nums',
                                                mod.tone === 'bad' &&
                                                    mod.href ===
                                                        '/admin/koreksi-wilayah'
                                                    ? 'text-rose-600 dark:text-rose-400'
                                                    : 'text-muted-foreground',
                                            )}
                                        >
                                            {mod.stat}
                                        </span>
                                        {mod.allowed ? (
                                            <Link
                                                href={mod.href}
                                                className="inline-flex items-center gap-1 font-medium text-[var(--accent)] hover:underline"
                                            >
                                                Buka Modul
                                                <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" />
                                            </Link>
                                        ) : (
                                            <span className="inline-flex items-center gap-1 text-muted-foreground">
                                                <Lock className="size-3" />
                                                Khusus Admin
                                            </span>
                                        )}
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                </Panel>
            </PageContent>
        </PageBody>
    );
}
