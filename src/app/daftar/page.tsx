import { Suspense } from 'react';
import { connection } from 'next/server';
import type { Metadata } from 'next';
import { eq } from 'drizzle-orm';
import { getDb } from '@/db';
import { institutions } from '@/db/schema';
import { getPortalBranding } from '@/lib/branding';
import { FadeIn } from '@/components/shell/fade-in';
import { AuthCardHeader } from '@/components/auth/auth-ui';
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
            <div className="overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-[0_18px_46px_-22px_rgba(15,23,42,0.22)]">
                <div className="h-1 w-full bg-gradient-to-r from-[#0E7467] via-teal-500 to-emerald-500" />
                <AuthCardHeader
                    icon="register"
                    eyebrow="Permohonan Akun"
                    title="Ajukan Akun Instansi"
                    description="Pilih satu atau beberapa profil peran petugas (Puskesmas, Rumah Sakit, Dinkes, Arbovirosis, Zoonosis, PAGHBTB, atau Linsek). Kode OTP akan dikirim ke email untuk verifikasi."
                />

                <div className="px-6 py-5">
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
