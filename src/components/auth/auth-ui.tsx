'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { motion, useReducedMotion } from 'motion/react';
import {
    AlertCircle,
    Check,
    KeyRound,
    LogIn,
    ShieldCheck,
    UserPlus,
} from 'lucide-react';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

const TABS = [
    { href: '/masuk', label: 'Masuk Akun', icon: LogIn },
    { href: '/daftar', label: 'Ajukan Akun', icon: UserPlus },
] as const;

export function AuthTabNav() {
    const pathname = usePathname();
    const shouldReduceMotion = useReducedMotion();
    const isRegister = pathname.startsWith('/daftar');
    const isRecovery = pathname.startsWith('/lupa-password');
    const isOnboarding =
        pathname.startsWith('/lengkapi-akun') ||
        pathname.startsWith('/pilih-instansi');

    if (isOnboarding) {
        return (
            <div className="mb-3 flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5 text-[12px] shadow-xs">
                <span className="flex items-center gap-2 font-semibold text-foreground">
                    <ShieldCheck className="size-3.5 text-[var(--accent)]" />
                    Lengkapi Data Akun
                </span>
                <span className="rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--accent)]">
                    Wajib sebelum akses
                </span>
            </div>
        );
    }

    if (isRecovery) {
        return (
            <div className="mb-3 flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5 text-[12px] shadow-xs">
                <span className="flex items-center gap-2 font-semibold text-foreground">
                    <KeyRound className="size-3.5 text-[var(--accent)]" />
                    Pemulihan Akses Akun
                </span>
                <Link
                    href="/masuk"
                    className="font-semibold text-[var(--accent)] hover:underline"
                >
                    Kembali ke Masuk
                </Link>
            </div>
        );
    }

    return (
        <nav
            aria-label="Navigasi autentikasi"
            className="mb-3.5 grid grid-cols-2 gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)]/85 p-1 shadow-xs"
        >
            {TABS.map((tab) => {
                const Icon = tab.icon;
                const active =
                    tab.href === '/daftar' ? isRegister : !isRegister;
                return (
                    <Link
                        key={tab.href}
                        href={tab.href}
                        aria-current={active ? 'page' : undefined}
                        className={cn(
                            'relative flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-[13px] font-semibold transition-colors',
                            active
                                ? 'text-foreground'
                                : 'text-muted-foreground hover:text-foreground',
                        )}
                    >
                        {active && (
                            <motion.span
                                layoutId="auth-tab-pill"
                                transition={
                                    shouldReduceMotion
                                        ? { duration: 0 }
                                        : {
                                              type: 'spring',
                                              stiffness: 420,
                                              damping: 34,
                                          }
                                }
                                className="absolute inset-0 rounded-lg border border-[var(--border)] bg-[var(--raised)] shadow-xs"
                            />
                        )}
                        <Icon
                            className={cn(
                                'relative z-10 size-3.5',
                                active ? 'text-[var(--accent)]' : '',
                            )}
                        />
                        <span className="relative z-10">{tab.label}</span>
                    </Link>
                );
            })}
        </nav>
    );
}

const CARD_ICONS = {
    login: ShieldCheck,
    register: UserPlus,
    recovery: KeyRound,
    reset: KeyRound,
} as const;

export function AuthCardHeader({
    icon,
    eyebrow,
    title,
    description,
}: {
    icon: keyof typeof CARD_ICONS;
    eyebrow: string;
    title: string;
    description: string;
}) {
    const Icon = CARD_ICONS[icon];
    return (
        <div className="relative overflow-hidden border-b border-[var(--rule)] bg-gradient-to-br from-[var(--surface)] via-[var(--surface)] to-[var(--accent-soft)]/55 px-6 pt-5 pb-4">
            <div className="flex items-start gap-3.5">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--accent)]/25 bg-[var(--accent-soft)] text-[var(--accent)] shadow-xs">
                    <Icon className="size-5" strokeWidth={1.85} />
                </div>
                <div className="min-w-0">
                    <div className="text-[10.5px] font-bold tracking-[0.1em] text-[var(--accent)] uppercase">
                        {eyebrow}
                    </div>
                    <h2 className="mt-0.5 text-[20px] font-bold tracking-[-0.015em] text-foreground">
                        {title}
                    </h2>
                </div>
            </div>
            <p className="mt-2.5 text-[12.5px] leading-relaxed text-muted-foreground">
                {description}
            </p>
        </div>
    );
}

export function AuthSteps({
    steps,
    currentIndex,
}: {
    steps: readonly string[];
    currentIndex: number;
}) {
    return (
        <ol
            aria-label="Tahapan proses"
            className="mb-4 flex items-center justify-between gap-2 rounded-xl border border-[var(--rule)] bg-[var(--ground)]/75 px-3 py-2"
        >
            {steps.map((label, idx) => {
                const done = idx < currentIndex;
                const active = idx === currentIndex;
                return (
                    <li
                        key={label}
                        className="flex min-w-0 flex-1 items-center gap-1.5"
                    >
                        <span
                            className={cn(
                                'flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10.5px] font-bold transition-colors',
                                done
                                    ? 'bg-emerald-600 text-white'
                                    : active
                                      ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
                                      : 'border border-[var(--border)] bg-[var(--surface)] text-muted-foreground',
                            )}
                        >
                            {done ? (
                                <Check className="size-3" strokeWidth={2.5} />
                            ) : (
                                idx + 1
                            )}
                        </span>
                        <span
                            className={cn(
                                'truncate text-[11px] font-medium',
                                active
                                    ? 'font-semibold text-foreground'
                                    : done
                                      ? 'text-emerald-700 dark:text-emerald-400'
                                      : 'text-muted-foreground',
                            )}
                        >
                            {label}
                        </span>
                        {idx < steps.length - 1 && (
                            <span
                                aria-hidden
                                className={cn(
                                    'ml-auto hidden h-px w-3 sm:block',
                                    done
                                        ? 'bg-emerald-500/60'
                                        : 'bg-[var(--border)]',
                                )}
                            />
                        )}
                    </li>
                );
            })}
        </ol>
    );
}

export function AuthErrorAlert({ message }: { message: string | null }) {
    if (!message) return null;
    return (
        <div
            role="alert"
            aria-live="assertive"
            className="flex items-start gap-2.5 rounded-xl border border-rose-300/80 bg-rose-50/95 px-3.5 py-2.5 text-[12.5px] leading-snug font-medium text-rose-800 dark:border-rose-800/60 dark:bg-rose-950/45 dark:text-rose-200"
        >
            <AlertCircle className="mt-0.5 size-4 shrink-0 text-rose-600 dark:text-rose-400" />
            <span>{message}</span>
        </div>
    );
}

export function PasswordRequirements({
    id,
    password,
}: {
    id?: string;
    password: string;
}) {
    const hasLength = password.length >= 8;
    const hasSymbol = /[^a-zA-Z0-9]/.test(password);
    const rules = [
        { label: 'Minimal 8 karakter', met: hasLength },
        { label: 'Minimal 1 simbol (@ # $ ! % &)', met: hasSymbol },
    ];

    return (
        <ul
            id={id}
            className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-[11px]"
        >
            {rules.map((r) => (
                <li
                    key={r.label}
                    className={cn(
                        'inline-flex items-center gap-1 transition-colors',
                        r.met
                            ? 'font-medium text-emerald-700 dark:text-emerald-400'
                            : 'text-muted-foreground',
                    )}
                >
                    <span
                        className={cn(
                            'flex h-3.5 w-3.5 items-center justify-center rounded-full',
                            r.met
                                ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                                : 'bg-muted text-muted-foreground',
                        )}
                    >
                        <Check className="size-2.5" strokeWidth={2.5} />
                    </span>
                    {r.label}
                </li>
            ))}
        </ul>
    );
}

export function OtpCodeInput({
    id,
    value,
    onChange,
    disabled,
    invalid,
}: {
    id: string;
    value: string;
    onChange: (next: string) => void;
    disabled?: boolean;
    invalid?: boolean;
}) {
    return (
        <Input
            id={id}
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]*"
            maxLength={6}
            value={value}
            onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, 6))}
            placeholder="000000"
            disabled={disabled}
            aria-invalid={invalid}
            data-large-input=""
            className="h-12 bg-[var(--ground)] text-center font-mono text-[22px] font-semibold tracking-[0.42em] tabular-nums placeholder:tracking-[0.42em] placeholder:text-muted-foreground/40"
            autoFocus
        />
    );
}

export function AuthCardFooter({ children }: { children: ReactNode }) {
    return (
        <div className="space-y-2.5 border-t border-[var(--rule)] bg-[var(--raised)]/55 px-6 py-4 text-[12.5px] text-muted-foreground">
            {children}
        </div>
    );
}
