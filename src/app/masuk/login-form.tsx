'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight, Eye, EyeOff, KeyRound, Loader2, UserRound } from 'lucide-react';
import { authClient } from '@/lib/auth-client';
import { loginSchema } from '@/lib/auth-schemas';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
    Field,
    FieldError,
    FieldGroup,
    FieldLabel,
} from '@/components/ui/field';
import { AuthCardFooter, AuthErrorAlert } from '@/components/auth/auth-ui';

export function LoginForm({
    initialError,
    institutionName = 'Dinas Kesehatan',
}: {
    initialError?: string;
    institutionName?: string;
}) {
    const router = useRouter();
    const [pending, setPending] = useState(false);
    const [showPassword, setShowPassword] = useState(false);
    const [error, setError] = useState<string | null>(() => {
        if (initialError === 'disabled') {
            return `Akun ini telah dinonaktifkan oleh Administrator. Hubungi ${institutionName}.`;
        }
        return null;
    });
    const [fieldErrors, setFieldErrors] = useState<{
        identifier?: string;
        password?: string;
    }>({});

    async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
        event.preventDefault();
        setError(null);
        setFieldErrors({});

        const data = new FormData(event.currentTarget);
        const identifier = String(data.get('identifier') || '').trim();
        const password = String(data.get('password') || '');

        const parsed = loginSchema.safeParse({ identifier, password });
        if (!parsed.success) {
            const nextErrors: { identifier?: string; password?: string } = {};
            for (const issue of parsed.error.issues) {
                const key = issue.path[0] as 'identifier' | 'password';
                if (!nextErrors[key]) nextErrors[key] = issue.message;
            }
            setFieldErrors(nextErrors);
            return;
        }

        setPending(true);
        try {
            const isEmail = parsed.data.identifier.includes('@');
            const res = isEmail
                ? await authClient.signIn.email({
                      email: parsed.data.identifier.toLowerCase(),
                      password: parsed.data.password,
                  })
                : await authClient.signIn.username({
                      username: parsed.data.identifier.toLowerCase(),
                      password: parsed.data.password,
                  });

            if (res.error) {
                const status = res.error.status;
                const code = (res.error as { code?: string }).code;
                const rawMsg = res.error.message ?? '';

                if (
                    code === 'INVALID_ORIGIN' ||
                    /invalid origin/i.test(rawMsg)
                ) {
                    setError(
                        'Domain akses tidak dikenali oleh server autentikasi. Muat ulang halaman atau hubungi administrator.',
                    );
                } else if (status === 403 || code === 'FORBIDDEN') {
                    setError(
                        `Akun belum dapat digunakan (menunggu verifikasi admin atau dinonaktifkan). Hubungi ${institutionName}.`,
                    );
                } else if (status === 429 || code === 'TOO_MANY_REQUESTS') {
                    setError(
                        rawMsg ||
                            'Terlalu banyak percobaan masuk yang gagal. Silakan tunggu 15 menit atau atur ulang kata sandi.',
                    );
                } else {
                    const isBadCreds =
                        status === 401 ||
                        code === 'INVALID_EMAIL_OR_PASSWORD' ||
                        code === 'INVALID_USERNAME_OR_PASSWORD' ||
                        /invalid email or password|invalid username or password/i.test(
                            rawMsg,
                        );
                    setError(
                        isBadCreds || !rawMsg
                            ? 'Kombinasi email/username atau kata sandi tidak cocok. Silakan periksa kembali.'
                            : rawMsg,
                    );
                }
                setPending(false);
                return;
            }

            router.push('/dasbor');
            router.refresh();
        } catch (err: unknown) {
            console.error('Sign-in unexpected exception:', err);
            setError('Terjadi kendala jaringan saat menghubungi server autentikasi.');
            setPending(false);
        }
    }

    return (
        <form onSubmit={onSubmit} className="space-y-4">
            <AuthErrorAlert message={error} />

            <FieldGroup className="space-y-3.5">
                <Field className="space-y-1.5">
                    <FieldLabel
                        htmlFor="identifier"
                        className="text-[13px] font-medium text-foreground"
                    >
                        Email atau Username
                    </FieldLabel>
                    <div className="relative">
                        <Input
                            id="identifier"
                            name="identifier"
                            type="text"
                            autoComplete="username"
                            autoCapitalize="none"
                            spellCheck={false}
                            autoFocus
                            placeholder="nama@instansi.go.id atau username"
                            disabled={pending}
                            aria-invalid={Boolean(fieldErrors.identifier)}
                            className="h-10 bg-[var(--ground)] pr-10 text-[13.5px]"
                        />
                        <UserRound className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground/60" />
                    </div>
                    {fieldErrors.identifier && (
                        <FieldError className="text-[12px]">
                            {fieldErrors.identifier}
                        </FieldError>
                    )}
                </Field>

                <Field className="space-y-1.5">
                    <div className="flex items-center justify-between">
                        <FieldLabel
                            htmlFor="password"
                            className="text-[13px] font-medium text-foreground"
                        >
                            Kata Sandi
                        </FieldLabel>
                        <Link
                            href="/lupa-password"
                            className="inline-flex items-center gap-1 text-[12px] font-medium text-[var(--accent)] hover:underline"
                        >
                            <KeyRound className="size-3" />
                            <span>Lupa sandi?</span>
                        </Link>
                    </div>
                    <div className="relative">
                        <Input
                            id="password"
                            name="password"
                            type={showPassword ? 'text' : 'password'}
                            autoComplete="current-password"
                            placeholder="••••••••"
                            disabled={pending}
                            aria-invalid={Boolean(fieldErrors.password)}
                            className="h-10 bg-[var(--ground)] pr-11 text-[13.5px]"
                        />
                        <button
                            type="button"
                            onClick={() => setShowPassword((prev) => !prev)}
                            disabled={pending}
                            aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
                            className="absolute top-1/2 right-1.5 inline-flex size-8 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground hover:bg-[var(--raised)] hover:text-foreground focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40 focus-visible:outline-none"
                        >
                            {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                        </button>
                    </div>
                    {fieldErrors.password && (
                        <FieldError className="text-[12px]">{fieldErrors.password}</FieldError>
                    )}
                </Field>
            </FieldGroup>

            <Button
                type="submit"
                disabled={pending}
                className="mt-2 h-10 w-full rounded-xl bg-[var(--accent)] text-[13.5px] font-semibold text-[var(--accent-ink)] transition-opacity hover:opacity-95"
            >
                {pending ? (
                    <span className="inline-flex items-center gap-2">
                        <Loader2 className="size-4 animate-spin" />
                        <span>Memverifikasi...</span>
                    </span>
                ) : (
                    <span className="inline-flex items-center gap-2">
                        <span>Masuk ke Ruang Kerja</span>
                        <ArrowRight className="size-4" />
                    </span>
                )}
            </Button>

            <AuthCardFooter>
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <span>Instansi belum terdaftar di VEKTORIS?</span>
                    <Link
                        href="/daftar"
                        className="font-semibold text-[var(--accent)] hover:underline"
                    >
                        Ajukan akun baru
                    </Link>
                </div>
            </AuthCardFooter>
        </form>
    );
}
