'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { AlertTriangle, Home, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';

export default function DashboardError({
    error,
    reset,
}: {
    error: Error & { digest?: string };
    reset: () => void;
}) {
    useEffect(() => {
        console.error('Dashboard route error:', error);
    }, [error]);

    return (
        <div className="flex min-h-[60vh] flex-col items-center justify-center p-4 text-center">
            <div className="mx-auto flex max-w-md flex-col items-center gap-4 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-6 shadow-sm sm:p-8">
                <div className="flex size-12 items-center justify-center rounded-full bg-[var(--pill-negative-bg)] text-[var(--negative)]">
                    <AlertTriangle className="size-6" aria-hidden />
                </div>
                <div className="space-y-1.5">
                    <h2 className="text-lg font-semibold tracking-tight text-foreground">
                        Halaman Gagal Dimuat
                    </h2>
                    <p className="text-[13px] text-muted-foreground">
                        Terjadi kendala saat memuat data pada halaman ini. Menu navigasi tetap dapat digunakan, atau coba muat ulang halaman.
                    </p>
                    {error.digest && (
                        <p className="font-mono text-[11px] text-muted-foreground/80">
                            Kode Kesalahan: {error.digest}
                        </p>
                    )}
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
                    <Button onClick={() => reset()} variant="default" size="sm">
                        <RefreshCw className="mr-1.5 size-3.5" data-icon="inline-start" />
                        Coba lagi
                    </Button>
                    <Button asChild variant="outline" size="sm">
                        <Link href="/dasbor">
                            <Home className="mr-1.5 size-3.5" data-icon="inline-start" />
                            Kembali ke Dasbor
                        </Link>
                    </Button>
                </div>
            </div>
        </div>
    );
}
