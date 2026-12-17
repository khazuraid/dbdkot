import { redirect } from 'next/navigation';
import { headers } from 'next/headers';
import type { Metadata } from 'next';
import { auth } from '@/lib/auth';
import { getPortalBranding } from '@/lib/branding';
import { FadeIn } from '@/components/shell/fade-in';
import { AuthCardHeader } from '@/components/auth/auth-ui';
import { LoginForm } from './login-form';

export const metadata: Metadata = {
    title: 'Masuk',
};

export default async function MasukPage({
    searchParams,
}: {
    searchParams: Promise<{ error?: string }>;
}) {
    const [session, branding] = await Promise.all([
        auth.api.getSession({ headers: await headers() }),
        getPortalBranding(),
    ]);
    if (session?.user) redirect('/dasbor');

    const { error } = await searchParams;

    return (
        <FadeIn className="w-full">
            <div className="overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-[0_18px_46px_-22px_rgba(15,23,42,0.22)]">
                <div className="h-1 w-full bg-gradient-to-r from-[#0E7467] via-teal-500 to-emerald-500" />
                <AuthCardHeader
                    icon="login"
                    eyebrow="Akses Terverifikasi"
                    title="Masuk Ruang Kerja"
                    description="Gunakan email atau username instansi kesehatan terdaftar untuk mengakses pelaporan kasus DBD, GHPR, PAGHBTB, serta penyelidikan epidemiologi."
                />
                <div className="px-6 py-5">
                    <LoginForm
                        initialError={error}
                        institutionName={branding.institutionName}
                    />
                </div>
            </div>
        </FadeIn>
    );
}
