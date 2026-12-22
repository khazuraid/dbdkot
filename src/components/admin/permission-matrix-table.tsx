'use client';

import { useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import {
    countActiveMenus,
    NOTIFICATION_MODULE_CHANNELS,
    PERMISSION_ACTION_LABEL,
    PERMISSION_ACTIONS,
    PERMISSION_MENUS,
    type PermissionAction,
    type PermissionKey,
} from '@/lib/permissions';
import { cn } from '@/lib/utils';

type PermissionMenuItem = (typeof PERMISSION_MENUS)[number];

function menuSupportsAction(
    menu: PermissionMenuItem,
    action: PermissionAction,
): boolean {
    return (menu.actions as readonly string[]).includes(action);
}

function toggleCellPermission(
    current: readonly PermissionKey[],
    menu: PermissionMenuItem,
    action: PermissionAction,
    checked: boolean,
): PermissionKey[] {
    const next = new Set<PermissionKey>(current);
    const key = `${menu.id}:${action}` as PermissionKey;

    if (checked) {
        next.add(key);
        if (action !== 'view' && menuSupportsAction(menu, 'view')) {
            next.add(`${menu.id}:view` as PermissionKey);
        }
    } else {
        next.delete(key);
        if (action === 'view') {
            for (const a of menu.actions) {
                next.delete(`${menu.id}:${a}` as PermissionKey);
            }
            if (menu.id === 'notif') {
                for (const m of NOTIFICATION_MODULE_CHANNELS) {
                    next.delete(m.notifKey);
                }
            }
            if (menu.id === 'wa') {
                for (const m of NOTIFICATION_MODULE_CHANNELS) {
                    next.delete(m.waKey);
                }
            }
        }
    }

    return Array.from(next);
}

function setColumnPermissions(
    current: readonly PermissionKey[],
    action: PermissionAction,
    checkAll: boolean,
): PermissionKey[] {
    const next = new Set<PermissionKey>(current);

    for (const menu of PERMISSION_MENUS) {
        if (!menuSupportsAction(menu, action)) continue;
        const key = `${menu.id}:${action}` as PermissionKey;
        if (checkAll) {
            next.add(key);
            if (action !== 'view' && menuSupportsAction(menu, 'view')) {
                next.add(`${menu.id}:view` as PermissionKey);
            }
        } else {
            next.delete(key);
            if (action === 'view') {
                for (const a of menu.actions) {
                    next.delete(`${menu.id}:${a}` as PermissionKey);
                }
            }
        }
    }

    if (action === 'view') {
        for (const m of NOTIFICATION_MODULE_CHANNELS) {
            if (checkAll) {
                next.add(m.notifKey);
                next.add(m.waKey);
            } else {
                next.delete(m.notifKey);
                next.delete(m.waKey);
            }
        }
    }

    return Array.from(next);
}

function toggleModuleChannel(
    current: readonly PermissionKey[],
    channel: 'notif' | 'wa',
    moduleKey: PermissionKey,
    checked: boolean,
): PermissionKey[] {
    const next = new Set<PermissionKey>(current);
    if (checked) {
        next.add(moduleKey);
        next.add(channel === 'notif' ? 'notif:view' : 'wa:view');
    } else {
        next.delete(moduleKey);
    }
    return Array.from(next);
}

function setAllModuleChannels(
    current: readonly PermissionKey[],
    channel: 'notif' | 'wa',
    checkAll: boolean,
): PermissionKey[] {
    const next = new Set<PermissionKey>(current);
    if (checkAll) {
        next.add(channel === 'notif' ? 'notif:view' : 'wa:view');
    }
    for (const m of NOTIFICATION_MODULE_CHANNELS) {
        const key = channel === 'notif' ? m.notifKey : m.waKey;
        if (checkAll) next.add(key);
        else next.delete(key);
    }
    return Array.from(next);
}

export function PermissionMatrixTable({
    value,
    onChange,
    disabled = false,
    title = 'Menu',
    defaultCollapsed = false,
    className,
}: {
    value: readonly PermissionKey[];
    onChange: (next: PermissionKey[]) => void;
    disabled?: boolean;
    title?: string;
    defaultCollapsed?: boolean;
    className?: string;
}) {
    const [collapsed, setCollapsed] = useState(defaultCollapsed);
    const activeCount = countActiveMenus(value);
    const activeSet = new Set<string>(value);

    return (
        <div
            className={cn(
                'overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)]',
                className,
            )}
        >
            <div className="flex items-center justify-between gap-3 border-b border-[var(--border)] bg-[var(--raised)]/45 px-4 py-2.5">
                <button
                    type="button"
                    onClick={() => setCollapsed((v) => !v)}
                    aria-expanded={!collapsed}
                    className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-foreground hover:text-[var(--accent)]"
                >
                    {collapsed ? (
                        <ChevronRight
                            className="size-4 text-muted-foreground"
                            aria-hidden
                        />
                    ) : (
                        <ChevronDown
                            className="size-4 text-muted-foreground"
                            aria-hidden
                        />
                    )}
                    <span>{title}</span>
                </button>

                <span className="inline-flex items-center rounded-[var(--radius-pill)] border border-[var(--accent)]/25 bg-[var(--accent-soft)] px-2.5 py-0.5 text-[11.5px] font-semibold text-[var(--accent)] tabular-nums">
                    {activeCount} menu
                </span>
            </div>

            {!collapsed && (
                <div className="overflow-x-auto">
                    <table className="w-full min-w-[680px] border-collapse text-left">
                        <thead>
                            <tr className="border-b border-[var(--border)] bg-[var(--raised)]/25">
                                <th
                                    scope="col"
                                    className="px-4 py-2.5 text-[12px] font-semibold text-foreground"
                                >
                                    Menu
                                </th>
                                {PERMISSION_ACTIONS.map((action) => (
                                    <th
                                        key={action}
                                        scope="col"
                                        className="w-[96px] px-2 py-2 text-center"
                                    >
                                        <div className="text-[12px] font-semibold text-foreground">
                                            {PERMISSION_ACTION_LABEL[action]}
                                        </div>
                                        <div className="mt-0.5 flex items-center justify-center gap-1 text-[11px]">
                                            <button
                                                type="button"
                                                disabled={disabled}
                                                onClick={() =>
                                                    onChange(
                                                        setColumnPermissions(
                                                            value,
                                                            action,
                                                            true,
                                                        ),
                                                    )
                                                }
                                                className="font-medium text-amber-600 hover:underline disabled:pointer-events-none disabled:opacity-40 dark:text-amber-400"
                                            >
                                                Semua
                                            </button>
                                            <span
                                                aria-hidden
                                                className="text-muted-foreground/50"
                                            >
                                                ·
                                            </span>
                                            <button
                                                type="button"
                                                disabled={disabled}
                                                onClick={() =>
                                                    onChange(
                                                        setColumnPermissions(
                                                            value,
                                                            action,
                                                            false,
                                                        ),
                                                    )
                                                }
                                                className="font-medium text-amber-600 hover:underline disabled:pointer-events-none disabled:opacity-40 dark:text-amber-400"
                                            >
                                                Kosong
                                            </button>
                                        </div>
                                    </th>
                                ))}
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-[var(--rule)]">
                            {PERMISSION_MENUS.map((menu) => (
                                <tr
                                    key={menu.id}
                                    className="transition-colors hover:bg-[var(--raised)]/30"
                                >
                                    <td className="px-4 py-2.5 text-[13px]">
                                        <span className="font-medium text-foreground">
                                            {menu.label}
                                        </span>{' '}
                                        <span className="text-[12px] text-muted-foreground">
                                            ({menu.subtitle})
                                        </span>
                                    </td>
                                    {PERMISSION_ACTIONS.map((action) => {
                                        const supported = menuSupportsAction(
                                            menu,
                                            action,
                                        );
                                        const key =
                                            `${menu.id}:${action}` as PermissionKey;
                                        const checked = activeSet.has(key);
                                        return (
                                            <td
                                                key={action}
                                                className="px-2 py-2.5 text-center"
                                            >
                                                {supported ? (
                                                    <input
                                                        type="checkbox"
                                                        checked={checked}
                                                        disabled={disabled}
                                                        onChange={(e) =>
                                                            onChange(
                                                                toggleCellPermission(
                                                                    value,
                                                                    menu,
                                                                    action,
                                                                    e.target
                                                                        .checked,
                                                                ),
                                                            )
                                                        }
                                                        aria-label={`${PERMISSION_ACTION_LABEL[action]} ${menu.label}`}
                                                        className="size-4 cursor-pointer rounded border-[var(--border)] align-middle accent-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-50"
                                                    />
                                                ) : (
                                                    <span
                                                        aria-hidden
                                                        className="text-[13px] text-muted-foreground/45 select-none"
                                                    >
                                                        –
                                                    </span>
                                                )}
                                            </td>
                                        );
                                    })}
                                </tr>
                            ))}
                        </tbody>
                    </table>

                    <div className="border-t border-[var(--border)]">
                        <div className="border-b border-[var(--rule)] bg-[var(--raised)]/35 px-4 py-2.5">
                            <h3 className="text-[13px] font-semibold text-foreground">
                                Penerimaan Notifikasi &amp; WA Otomatis per
                                Modul
                            </h3>
                            <p className="mt-0.5 text-[11.5px] text-muted-foreground">
                                Pilih modul mana saja yang mengirim notifikasi
                                dalam aplikasi dan pesan WhatsApp otomatis ke
                                role ini.
                            </p>
                        </div>
                        <table className="w-full min-w-[540px] border-collapse text-left">
                            <thead>
                                <tr className="border-b border-[var(--border)] bg-[var(--raised)]/25">
                                    <th
                                        scope="col"
                                        className="px-4 py-2.5 text-[12px] font-semibold text-foreground"
                                    >
                                        Modul
                                    </th>
                                    {(
                                        [
                                            {
                                                key: 'notif',
                                                label: 'Notifikasi In-App',
                                            },
                                            {
                                                key: 'wa',
                                                label: 'WhatsApp Otomatis',
                                            },
                                        ] as const
                                    ).map((col) => (
                                        <th
                                            key={col.key}
                                            scope="col"
                                            className="w-[152px] px-2 py-2 text-center"
                                        >
                                            <div className="text-[12px] font-semibold text-foreground">
                                                {col.label}
                                            </div>
                                            <div className="mt-0.5 flex items-center justify-center gap-1 text-[11px]">
                                                <button
                                                    type="button"
                                                    disabled={disabled}
                                                    onClick={() =>
                                                        onChange(
                                                            setAllModuleChannels(
                                                                value,
                                                                col.key,
                                                                true,
                                                            ),
                                                        )
                                                    }
                                                    className="font-medium text-amber-600 hover:underline disabled:pointer-events-none disabled:opacity-40 dark:text-amber-400"
                                                >
                                                    Semua
                                                </button>
                                                <span
                                                    aria-hidden
                                                    className="text-muted-foreground/50"
                                                >
                                                    ·
                                                </span>
                                                <button
                                                    type="button"
                                                    disabled={disabled}
                                                    onClick={() =>
                                                        onChange(
                                                            setAllModuleChannels(
                                                                value,
                                                                col.key,
                                                                false,
                                                            ),
                                                        )
                                                    }
                                                    className="font-medium text-amber-600 hover:underline disabled:pointer-events-none disabled:opacity-40 dark:text-amber-400"
                                                >
                                                    Kosong
                                                </button>
                                            </div>
                                        </th>
                                    ))}
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-[var(--rule)]">
                                {NOTIFICATION_MODULE_CHANNELS.map((mod) => (
                                    <tr
                                        key={mod.id}
                                        className="transition-colors hover:bg-[var(--raised)]/30"
                                    >
                                        <td className="px-4 py-2.5 text-[13px]">
                                            <span className="font-medium text-foreground">
                                                {mod.label}
                                            </span>{' '}
                                            <span className="text-[12px] text-muted-foreground">
                                                ({mod.subtitle})
                                            </span>
                                        </td>
                                        <td className="px-2 py-2.5 text-center">
                                            <input
                                                type="checkbox"
                                                checked={activeSet.has(
                                                    mod.notifKey,
                                                )}
                                                disabled={disabled}
                                                onChange={(e) =>
                                                    onChange(
                                                        toggleModuleChannel(
                                                            value,
                                                            'notif',
                                                            mod.notifKey,
                                                            e.target.checked,
                                                        ),
                                                    )
                                                }
                                                aria-label={`Notifikasi In-App ${mod.label}`}
                                                className="size-4 cursor-pointer rounded border-[var(--border)] align-middle accent-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-50"
                                            />
                                        </td>
                                        <td className="px-2 py-2.5 text-center">
                                            <input
                                                type="checkbox"
                                                checked={activeSet.has(
                                                    mod.waKey,
                                                )}
                                                disabled={disabled}
                                                onChange={(e) =>
                                                    onChange(
                                                        toggleModuleChannel(
                                                            value,
                                                            'wa',
                                                            mod.waKey,
                                                            e.target.checked,
                                                        ),
                                                    )
                                                }
                                                aria-label={`WhatsApp Otomatis ${mod.label}`}
                                                className="size-4 cursor-pointer rounded border-[var(--border)] align-middle accent-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-50"
                                            />
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}
        </div>
    );
}
