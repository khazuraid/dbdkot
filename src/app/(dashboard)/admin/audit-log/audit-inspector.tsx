'use client';

import { Eye, Globe, User } from 'lucide-react';
import { useState } from 'react';
import { TanStackDataTable } from '@/components/shell/tanstack-table-client';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { formatDate, formatTime } from '@/lib/format';
import { ROLE_LABEL } from '@/lib/nav';
import type { Role } from '@/lib/roles';

export type AuditLogEntry = {
    id: string;
    action: string;
    entityType: string;
    entityId: string;
    changes: Record<string, { from: unknown; to: unknown }> | null;
    ipAddress: string | null;
    userAgent: string | null;
    createdAt: Date;
    userName: string | null;
    userEmail: string | null;
    userRole?: Role | null;
};

export function AuditInspectorModal({
    log,
    open,
    onOpenChange,
}: {
    log: AuditLogEntry | null;
    open: boolean;
    onOpenChange: (open: boolean) => void;
}) {
    if (!log) return null;

    const changesEntries = log.changes ? Object.entries(log.changes) : [];

    const isSensitive = log.action === 'READ_PII';
    const isDestructive = log.action === 'DELETE';

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
                <DialogHeader className="min-w-0 border-b border-[var(--border)] pr-10 pb-3">
                    <div className="flex flex-wrap items-center gap-2">
                        <Badge
                            variant={
                                isDestructive
                                    ? 'destructive'
                                    : isSensitive
                                      ? 'outline'
                                      : 'secondary'
                            }
                            className={`font-mono text-xs uppercase ${
                                isSensitive
                                    ? 'border-amber-500/50 bg-amber-500/10 text-amber-700 dark:text-amber-400'
                                    : ''
                            }`}
                        >
                            {log.action}
                        </Badge>
                        <span className="font-mono text-xs break-all text-muted-foreground">
                            ID: {log.id}
                        </span>
                    </div>
                    <DialogTitle className="pt-1 text-base font-semibold">
                        Inspeksi Keamanan & Forensik Audit
                    </DialogTitle>
                    <DialogDescription className="text-xs text-muted-foreground">
                        Direkam secara otomatis pada {formatDate(log.createdAt)}{' '}
                        pukul {formatTime(log.createdAt)} WIB
                    </DialogDescription>
                </DialogHeader>

                <div className="min-w-0 space-y-4 py-2">
                    {/* Metadata Grid */}
                    <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
                        <div className="min-w-0 space-y-1.5 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--raised)]/40 p-3">
                            <div className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
                                <User className="size-3.5 shrink-0 text-[var(--accent)]" />
                                Aktor / Operator
                            </div>
                            <div className="font-semibold break-words text-foreground">
                                {log.userName ?? 'Sistem / Anonim'}
                            </div>
                            <div className="font-mono text-[11px] break-all text-muted-foreground">
                                {log.userEmail ?? '-'}
                            </div>
                            {log.userRole && (
                                <Badge
                                    variant="outline"
                                    className="mt-1 text-[10px]"
                                >
                                    {ROLE_LABEL[log.userRole] ?? log.userRole}
                                </Badge>
                            )}
                        </div>

                        <div className="min-w-0 space-y-1.5 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--raised)]/40 p-3">
                            <div className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
                                <Globe className="size-3.5 shrink-0 text-[var(--accent)]" />
                                Jaringan & Klien
                            </div>
                            <div className="font-mono font-semibold break-all text-foreground">
                                {log.ipAddress ?? '127.0.0.1 (Internal Proxy)'}
                            </div>
                            <div className="line-clamp-2 text-[11px] break-words text-muted-foreground">
                                {log.userAgent ??
                                    'Koneksi Internal / Server Session'}
                            </div>
                        </div>
                    </div>

                    <div className="min-w-0 space-y-1 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] p-3 text-xs">
                        <span className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
                            Entitas Sasaran:
                        </span>
                        <div className="flex flex-wrap items-center gap-2 pt-0.5">
                            <Badge
                                variant="outline"
                                className="font-mono text-xs"
                            >
                                {log.entityType}
                            </Badge>
                            <span className="font-mono text-[12px] font-medium break-all text-foreground">
                                {log.entityId}
                            </span>
                        </div>
                    </div>

                    {/* Changes & Payload View */}
                    <Tabs defaultValue="diff" className="w-full min-w-0">
                        <TabsList className="h-8">
                            <TabsTrigger value="diff" className="text-xs">
                                Perubahan Nilai ({changesEntries.length})
                            </TabsTrigger>
                            <TabsTrigger value="raw" className="text-xs">
                                Raw JSON Payload
                            </TabsTrigger>
                        </TabsList>

                        <TabsContent value="diff" className="min-w-0 pt-2">
                            {changesEntries.length === 0 ? (
                                <div className="rounded-[var(--radius-control)] border border-dashed border-[var(--border)] p-6 text-center text-xs text-muted-foreground">
                                    Aksi ini tidak menyertakan mutasi field
                                    bertahap (operasi baca atau penandaan status
                                    langsung).
                                </div>
                            ) : (
                                <TanStackDataTable
                                    rows={changesEntries.map(
                                        ([field, delta]) => {
                                            const fmt = (val: unknown) => {
                                                if (
                                                    val === undefined ||
                                                    val === null
                                                )
                                                    return '<kosong>';
                                                if (typeof val === 'object') {
                                                    try {
                                                        return JSON.stringify(
                                                            val,
                                                        );
                                                    } catch {
                                                        return String(val);
                                                    }
                                                }
                                                return String(val);
                                            };
                                            return {
                                                field,
                                                from: fmt(delta?.from),
                                                to: fmt(delta?.to),
                                            };
                                        },
                                    )}
                                    getRowId={(r) => r.field}
                                    compact
                                    minWidth={420}
                                    empty="Tidak ada perubahan field."
                                    columns={[
                                        {
                                            key: 'field',
                                            header: 'Kolom / Field',
                                            className:
                                                'font-mono font-semibold text-foreground',
                                            sortBy: (r) => r.field,
                                            cell: (r) => r.field,
                                        },
                                        {
                                            key: 'from',
                                            header: 'Nilai Sebelum (From)',
                                            className:
                                                'break-words whitespace-pre-wrap font-mono text-rose-600 dark:text-rose-400 bg-rose-500/5',
                                            sortBy: (r) => r.from,
                                            cell: (r) => r.from,
                                        },
                                        {
                                            key: 'to',
                                            header: 'Nilai Sesudah (To)',
                                            className:
                                                'break-words whitespace-pre-wrap font-mono text-emerald-600 dark:text-emerald-400 bg-emerald-500/5 font-medium',
                                            sortBy: (r) => r.to,
                                            cell: (r) => r.to,
                                        },
                                    ]}
                                />
                            )}
                        </TabsContent>

                        <TabsContent value="raw" className="min-w-0 pt-2">
                            <pre className="max-h-60 overflow-x-auto rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--raised)] p-3 font-mono text-[11px] text-foreground">
                                {JSON.stringify(
                                    {
                                        id: log.id,
                                        action: log.action,
                                        entityType: log.entityType,
                                        entityId: log.entityId,
                                        changes: log.changes,
                                        ipAddress: log.ipAddress,
                                        userAgent: log.userAgent,
                                        createdAt: log.createdAt,
                                    },
                                    null,
                                    2,
                                )}
                            </pre>
                        </TabsContent>
                    </Tabs>
                </div>
            </DialogContent>
        </Dialog>
    );
}

export function AuditLogRowAction({ log }: { log: AuditLogEntry }) {
    const [open, setOpen] = useState(false);

    return (
        <>
            <Button
                variant="ghost"
                size="sm"
                onClick={() => setOpen(true)}
                className="h-7 gap-1 px-2 text-[11.5px] font-medium text-[var(--accent)] hover:bg-[var(--accent)]/10"
            >
                <Eye className="size-3" />
                <span>Detail</span>
            </Button>
            <AuditInspectorModal log={log} open={open} onOpenChange={setOpen} />
        </>
    );
}
