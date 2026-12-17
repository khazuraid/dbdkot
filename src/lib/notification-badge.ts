export const NOTIFY_COUNT_EVENT = 'wali-epi:notifications-updated';

export function dispatchNotificationsUpdated(): void {
    if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event(NOTIFY_COUNT_EVENT));
    }
}

export function formatUnreadBadge(count: number): string | null {
    if (!Number.isFinite(count) || count <= 0) return null;
    if (count > 99) return '99+';
    return String(Math.trunc(count));
}
