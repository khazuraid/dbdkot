'use client';

import { CheckCheck, Mail, MailOpen, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { toast } from 'sonner';
import {
    deleteNotificationAction,
    markAllReadAction,
    toggleNotificationAction,
} from '@/app/(dashboard)/actions';
import { dispatchNotificationsUpdated } from '@/components/shell/notification-bell';
import { StatusText } from '@/components/shell/status-text';
import { Button } from '@/components/ui/button';

export type NotificationRow = {
    id: string;
    title: string;
    message: string;
    type: string;
    isRead: boolean;
    createdAt: Date;
};

const TYPE_LABEL: Record<string, string> = {
    NEW_REPORT: 'Laporan Baru',
    CROSS_BORDER: 'Luar Wilayah',
    ASSIGNMENT: 'Penugasan',
    VERIFICATION: 'Verifikasi',
    REJECTION: 'Penolakan',
    REJECTED: 'Ditolak',
    PE_COMPLETED: 'PE Selesai',
    PE_VERIFIED: 'PE Terverifikasi',
    PE_REJECTED: 'PE Ditolak',
    PE_MANUAL: 'Pengingat PE',
    PE_SLA_BREACH: 'SLA PE',
    FOGGING_REQUIRED: 'Wajib Fogging',
    FOGGING_SCHEDULED: 'Jadwal Fogging',
    FOGGING_COMPLETED: 'Fogging Selesai',
    FOGGING_REMINDER: 'Pengingat Fogging',
    FOGGING_MANUAL: 'Pengingat Fogging',
    SLA: 'SLA',
    SLA_WARNING: 'Peringatan SLA',
    SLA_BREACH: 'Pelanggaran SLA',
    CLUSTER_ALERT: 'Klaster Kasus',
    MANUAL_ALERT: 'Notifikasi Manual',
    ANNOUNCEMENT: 'Pengumuman',
    SYSTEM: 'Sistem',
    // GHPR (Rabies)
    GHPR_ASSIGNMENT: 'Penugasan GHPR',
    GHPR_CROSS_BORDER: 'GHPR Luar Wilayah',
    GHPR_REJECTED: 'GHPR Ditolak',
    GHPR_UNMAPPED: 'GHPR Belum Terpetakan',
    GHPR_SLA_BREACH: 'SLA GHPR',
    GHPR_OBS_14D: 'Observasi HPR H-14',
    GHPR_LYSSA_KLB_ALERT: 'Alert KLB Rabies',
    GHPR_ANIMAL_MONITORING_COMPLETED: 'Pemantauan HPR Selesai',
    GHPR_RC_REFERRAL: 'Rujukan VAR Lanjutan',
    GHPR_VERIFIED: 'GHPR Terverifikasi',
    GHPR_VAR_REMINDER_H1: 'Pengingat VAR H-1',
    GHPR_VAR_DAY0: 'Jadwal VAR Hari Ini',
    GHPR_MANUAL: 'GHPR Manual',
    // PAGHBTB
    PAGHBTB_ASSIGNED: 'Penugasan PAGHBTB',
    PAGHBTB_ACCEPTED: 'PAGHBTB Diterima',
    PAGHBTB_REJECTED: 'PAGHBTB Ditolak',
    PAGHBTB_REASSIGNED: 'Disposisi Ulang PAGHBTB',
    PAGHBTB_CROSS_BORDER: 'PAGHBTB Luar Wilayah',
    PAGHBTB_VERIFIED: 'PAGHBTB Terverifikasi',
    PAGHBTB_CLOSED: 'PAGHBTB Tuntas',
    PAGHBTB_SEVERE_ALERT: 'Alert Envenomasi Berat',
    PAGHBTB_MANUAL: 'PAGHBTB Manual',
    // Leptospirosis
    LEPTO_NEW_REPORT: 'Lepto Baru',
    LEPTO_ASSIGNMENT: 'Penugasan Lepto',
    LEPTO_CROSS_BORDER: 'Lepto Luar Wilayah',
    LEPTO_REJECTED: 'Lepto Ditolak',
    LEPTO_PE_COMPLETED: 'PE Lepto Selesai',
    LEPTO_PE_VERIFIED: 'PE Lepto Terverifikasi',
    LEPTO_PE_REJECTED: 'PE Lepto Dikembalikan',
    LEPTO_KLB_ALERT: 'Alert KLB Lepto',
    LEPTO_WEEKLY_REMINDER: 'Pengingat Laporan Mingguan',
};

/**
 * The notification list, with the three writes it needs: mark one read (or back
 * to unread), mark every one read, and dismiss. Each row is a real record, so
 * the operations are per-row and the list refreshes from the server afterwards
 * rather than being mutated in local state.
 */
export function NotificationList({
    rows,
    unreadTotal,
}: {
    rows: NotificationRow[];
    unreadTotal: number;
}) {
    const router = useRouter();
    const [pending, startTransition] = useTransition();
    const [busy, setBusy] = useState<string | null>(null);

    function run(
        key: string,
        work: () => Promise<{ ok: boolean; error?: string }>,
        success: string,
    ) {
        setBusy(key);
        startTransition(async () => {
            const result = await work();
            setBusy(null);
            if (!result.ok) {
                toast.error(result.error ?? 'Gagal menyimpan.');
                return;
            }
            toast.success(success);
            dispatchNotificationsUpdated();
            router.refresh();
        });
    }

    if (rows.length === 0) {
        return (
            <div className="px-4 py-14 text-center">
                <p className="mx-auto max-w-[46ch] text-[13px] text-muted-foreground">
                    Belum ada notifikasi. Pemberitahuan muncul di sini saat
                    laporan ditugaskan atau diverifikasi.
                </p>
            </div>
        );
    }

    const disabled = pending || busy !== null;

    return (
        <>
            <div className="flex items-center justify-between gap-3 border-b border-[var(--border)] bg-[var(--raised)] px-4 py-2">
                <p className="text-[12px] text-muted-foreground">
                    {unreadTotal > 0
                        ? `${unreadTotal} belum dibaca`
                        : 'Semua sudah dibaca'}
                </p>
                {unreadTotal > 0 && (
                    <Button
                        variant="outline"
                        size="sm"
                        disabled={disabled}
                        onClick={() =>
                            run(
                                'all',
                                markAllReadAction,
                                'Semua ditandai sudah dibaca.',
                            )
                        }
                    >
                        <CheckCheck /> Tandai semua dibaca
                    </Button>
                )}
            </div>

            <ul className="divide-y divide-[var(--rule)]">
                {rows.map((n) => (
                    <li
                        key={n.id}
                        className="group flex items-start gap-3 px-4 py-3 transition-colors hover:bg-[var(--raised)]"
                    >
                        <span
                            aria-hidden
                            className={`mt-[9px] size-2 shrink-0 rounded-full ${
                                n.isRead
                                    ? 'bg-[var(--control)]'
                                    : 'bg-[var(--accent)]'
                            }`}
                        />

                        <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                                <p
                                    className={
                                        n.isRead
                                            ? 'text-[13.5px] text-muted-foreground'
                                            : 'text-[13.5px] font-semibold'
                                    }
                                >
                                    {n.title}
                                </p>
                                <StatusText
                                    tone={n.isRead ? 'neutral' : 'good'}
                                >
                                    {TYPE_LABEL[n.type] ?? n.type}
                                </StatusText>
                            </div>
                            <p className="mt-0.5 text-[12.5px] text-muted-foreground">
                                {n.message}
                            </p>
                        </div>

                        <div className="flex shrink-0 items-center gap-1">
                            <Button
                                variant="ghost"
                                size="icon-sm"
                                aria-label={
                                    n.isRead
                                        ? 'Tandai belum dibaca'
                                        : 'Tandai sudah dibaca'
                                }
                                disabled={disabled}
                                onClick={() =>
                                    run(
                                        n.id,
                                        () =>
                                            toggleNotificationAction(
                                                n.id,
                                                !n.isRead,
                                            ),
                                        n.isRead
                                            ? 'Ditandai belum dibaca.'
                                            : 'Ditandai sudah dibaca.',
                                    )
                                }
                            >
                                {n.isRead ? <Mail /> : <MailOpen />}
                            </Button>
                            <Button
                                variant="ghost"
                                size="icon-sm"
                                aria-label="Hapus notifikasi"
                                disabled={disabled}
                                className="text-muted-foreground hover:text-[var(--negative)]"
                                onClick={() =>
                                    run(
                                        `del-${n.id}`,
                                        () => deleteNotificationAction(n.id),
                                        'Notifikasi dihapus.',
                                    )
                                }
                            >
                                <Trash2 />
                            </Button>
                        </div>
                    </li>
                ))}
            </ul>
        </>
    );
}
