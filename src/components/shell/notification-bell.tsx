'use client';

import { Bell } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
    dispatchNotificationsUpdated,
    formatUnreadBadge,
    NOTIFY_COUNT_EVENT,
} from '@/lib/notification-badge';

export { dispatchNotificationsUpdated, formatUnreadBadge, NOTIFY_COUNT_EVENT };

export function useUnreadNotificationCount(
    initialCount: number,
    enabled = true,
): number {
    const pathname = usePathname();
    const [override, setOverride] = useState<{
        baseInitial: number;
        count: number;
    } | null>(null);

    const unread =
        override && override.baseInitial === initialCount
            ? override.count
            : initialCount;

    useEffect(() => {
        if (!enabled) return;
        let active = true;

        async function refresh() {
            try {
                const res = await fetch('/api/notifications/unread-count', {
                    cache: 'no-store',
                });
                if (!res.ok) return;
                const data = (await res.json()) as { unread?: unknown };
                if (
                    active &&
                    typeof data.unread === 'number' &&
                    Number.isFinite(data.unread)
                ) {
                    setOverride({
                        baseInitial: initialCount,
                        count: data.unread,
                    });
                }
            } catch {
                // ignore transient network failure
            }
        }

        const onUpdate = () => {
            void refresh();
        };
        const onFocus = () => {
            void refresh();
        };

        void refresh();
        window.addEventListener(NOTIFY_COUNT_EVENT, onUpdate);
        window.addEventListener('focus', onFocus);

        const interval = window.setInterval(() => {
            if (document.visibilityState === 'visible') {
                void refresh();
            }
        }, 30_000);

        return () => {
            active = false;
            window.removeEventListener(NOTIFY_COUNT_EVENT, onUpdate);
            window.removeEventListener('focus', onFocus);
            window.clearInterval(interval);
        };
    }, [enabled, initialCount, pathname]);

    return enabled ? unread : 0;
}

export function NotificationBellButton({
    initialCount = 0,
}: {
    initialCount?: number;
}) {
    const unread = useUnreadNotificationCount(initialCount);
    const badge = formatUnreadBadge(unread);

    return (
        <Button
            asChild
            variant="ghost"
            size="icon-sm"
            className="relative text-muted-foreground hover:text-foreground"
        >
            <Link
                href="/notifikasi"
                aria-label={
                    unread > 0
                        ? `Lihat notifikasi (${unread} belum dibaca)`
                        : 'Lihat notifikasi'
                }
            >
                <Bell className="size-4" strokeWidth={1.5} aria-hidden />
                {badge ? (
                    <span
                        data-numeric
                        aria-hidden
                        className="pointer-events-none absolute -top-0.5 -right-0.5 flex h-[17px] min-w-[17px] items-center justify-center rounded-full bg-[var(--negative)] px-1 font-mono text-[10px] leading-none font-semibold text-white tabular-nums ring-2 ring-[var(--surface)]"
                    >
                        {badge}
                    </span>
                ) : null}
            </Link>
        </Button>
    );
}
