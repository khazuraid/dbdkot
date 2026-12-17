import { Suspense } from 'react';
import { connection } from 'next/server';
import type { Metadata } from 'next';
import { eq } from 'drizzle-orm';
import { getDb } from '@/db';
import { institutions } from '@/db/schema';
import { getPortalBranding } from '@/lib/branding';
import { FadeIn } from '@/components/shell/fade-in';
import { Skeleton } from '@/components/ui/skeleton';
import { RegisterForm } from './register-form';

export const instant = false;

export const metadata: Metadata = {
    title: 'Ajukan akun',
};

async function RegisterFormContainer() {
    await connection();
    const db = getDb();
    const [instList, branding] = await Promise.all([
        db
            .select({
                id: institutions.id,
                name: institutions.name,
                type: institutions.type,
                city: institutions.city,
            })
            .from(institutions)
            .where(eq(institutions.isActive, true))
            .orderBy(institutions.name),
        getPortalBranding(),
    ]);

    return (
        <RegisterForm
            institutions={instList}
            institutionName={branding.institutionName}
        />
    );
}

export default function DaftarPage() {
    return (
        <FadeIn className="w-full">
            <div className="overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)]">
                <header className="border-b border-[var(--rule)] px-6 pt-6 pb-5">
                    <h1 className="text-[20px] md:text-[24px] leading-tight font-semibold tracking-[-0.02em] text-foreground">
                        Ajukan akun instansi
                    </h1>
                    <p className="mt-1.5 max-w-[52ch] text-[13.5px] leading-relaxed text-muted-foreground">
                        Pilih jenis instansi dan kategori petugas, lalu isi data
                        akun. Kode OTP dikirim ke email untuk verifikasi,
                        kemudian admin menyetujui akun Anda.
                    </p>
                </header>

                <div className="px-6 py-6">
                    <Suspense
                        fallback={
                            <div className="space-y-3 py-4">
                                <Skeleton className="h-24 w-full rounded-xl" />
                                <Skeleton className="h-10 w-full rounded-lg" />
                                <Skeleton className="h-10 w-full rounded-lg" />
                                <Skeleton className="h-10 w-full rounded-lg" />
                            </div>
                        }
                    >
                        <RegisterFormContainer />
                    </Suspense>
                </div>
            </div>
        </FadeIn>
    );
}
