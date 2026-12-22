'use client';

import {
    ArrowRight,
    Eye,
    EyeOff,
    KeyRound,
    Loader2,
    UserRound,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { AuthCardFooter, AuthErrorAlert } from '@/components/auth/auth-ui';
import { Button } from '@/components/ui/button';
import {
    Field,
    FieldError,
    FieldGroup,
    FieldLabel,
} from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { authClient } from '@/lib/auth-client';
import { loginSchema } from '@/lib/auth-schemas';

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
            setError(
                'Terjadi kendala jaringan saat menghubungi server autentikasi.',
            );
            setPending(false);
        }
    }

    return (
        <form onSubmit={onSubmit} noValidate className="space-y-4">
            <AuthErrorAlert message={error} />

            <FieldGroup className="gap-4">
                <Field data-invalid={!!fieldErrors.identifier || undefined}>
                    <FieldLabel htmlFor="identifier">
                        Email atau Username
                    </FieldLabel>
                    <div className="relative">
                        <UserRound className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" />
                        <Input
                            id="identifier"
                            name="identifier"
                            type="text"
                            autoComplete="username"
                            placeholder="nama@dinkes.go.id atau username"
                            disabled={pending}
                            aria-invalid={!!fieldErrors.identifier || undefined}
                            aria-describedby={
                                fieldErrors.identifier
                                    ? 'identifier-error'
                                    : undefined
                            }
                            onChange={() => {
                                if (fieldErrors.identifier || error) {
                                    setFieldErrors((prev) => ({
                                        ...prev,
                                        identifier: undefined,
                                    }));
                                }
                            }}
                            className="h-11 bg-[var(--ground)] pl-10"
                        />
                    </div>
                    {fieldErrors.identifier && (
                        <FieldError id="identifier-error">
                            {fieldErrors.identifier}
                        </FieldError>
                    )}
                </Field>

                <Field data-invalid={!!fieldErrors.password || undefined}>
                    <div className="flex items-center justify-between gap-2">
                        <FieldLabel htmlFor="password">Kata Sandi</FieldLabel>
                        <Link
                            href="/lupa-password"
                            className="inline-flex items-center gap-1 text-[11.5px] font-medium text-[var(--accent)] hover:underline"
                        >
                            <KeyRound className="size-3" />
                            Lupa sandi?
                        </Link>
                    </div>
                    <div className="relative">
                        <Input
                            id="password"
                            name="password"
                            type={showPassword ? 'text' : 'password'}
                            autoComplete="current-password"
                            placeholder="Masukkan kata sandi"
                            disabled={pending}
                            aria-invalid={!!fieldErrors.password || undefined}
                            aria-describedby={
                                fieldErrors.password
                                    ? 'password-error'
                                    : undefined
                            }
                            onChange={() => {
                                if (fieldErrors.password || error) {
                                    setFieldErrors((prev) => ({
                                        ...prev,
                                        password: undefined,
                                    }));
                                }
                            }}
                            className="h-11 bg-[var(--ground)] pr-11"
                        />
                        <button
                            type="button"
                            onClick={() => setShowPassword((prev) => !prev)}
                            aria-label={
                                showPassword
                                    ? 'Sembunyikan kata sandi'
                                    : 'Tampilkan kata sandi'
                            }
                            className="absolute top-1/2 right-2.5 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-[var(--raised)] hover:text-foreground"
                        >
                            {showPassword ? (
                                <EyeOff className="size-4" />
                            ) : (
                                <Eye className="size-4" />
                            )}
                        </button>
                    </div>
                    {fieldErrors.password && (
                        <FieldError id="password-error">
                            {fieldErrors.password}
                        </FieldError>
                    )}
                </Field>
            </FieldGroup>

            <Button
                type="submit"
                disabled={pending}
                className="h-11 w-full bg-[var(--accent)] text-[14px] font-semibold text-[var(--accent-ink)] shadow-xs transition-all hover:opacity-95"
            >
                {pending ? (
                    <>
                        <Loader2 className="mr-2 size-4 animate-spin" />
                        Memeriksa kredensial...
                    </>
                ) : (
                    <>
                        Masuk ke Ruang Kerja
                        <ArrowRight className="ml-1.5 size-4" />
                    </>
                )}
            </Button>

            <div className="-mx-6 -mb-5 pt-1">
                <AuthCardFooter>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <span>Instansi belum terdaftar di portal?</span>
                        <Link
                            href="/daftar"
                            className="font-semibold text-[var(--accent)] hover:underline"
                        >
                            Ajukan akun baru
                        </Link>
                    </div>
                </AuthCardFooter>
            </div>
        </form>
    );
}
