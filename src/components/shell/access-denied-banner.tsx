import { ShieldAlert } from 'lucide-react';

/**
 * Explains a `?error=<code>` redirect.
 *
 * Eleven routes bounce an unauthorized visitor back to a list page with a code
 * in the URL (`?error=unauthorized`, `?error=locked`, `?error=pe-locked`,
 * `?error=pending`, `?error=disabled`). Before this component no list page read
 * the parameter, so the visitor was silently returned to the index and simply
 * clicked the same forbidden menu again. Reading the code and naming the reason
 * makes a permission misconfiguration visible instead of looking like a bug.
 */
const MESSAGES: Record<string, string> = {
    unauthorized:
        'Akun Anda tidak memiliki hak akses untuk membuka halaman tersebut. Hubungi admin bila ini keliru.',
    locked: 'Data kasus tidak dapat diubah pada status ini. Hubungi Dinas Kesehatan bila ada kekeliruan data.',
    'pe-locked':
        'Form PE hanya dapat diisi oleh petugas Puskesmas yang ditugaskan. Akun Anda hanya dapat melihat data.',
    pending: 'Akun Anda masih menunggu persetujuan admin.',
    disabled: 'Akun Anda dinonaktifkan.',
};

export function AccessDeniedBanner({ code }: { code?: string | null }) {
    const message = code ? MESSAGES[code] : undefined;
    if (!message) return null;

    return (
        <div
            role="status"
            className="rounded-[var(--radius-control)] border border-[var(--pill-warning-border)] bg-[var(--pill-warning-bg)] px-4 py-3 text-[12.5px] text-[var(--pill-warning-ink)]"
        >
            <div className="flex items-start gap-2">
                <ShieldAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
                <p>{message}</p>
            </div>
        </div>
    );
}
