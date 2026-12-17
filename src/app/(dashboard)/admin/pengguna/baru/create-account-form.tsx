'use client';

import Link from 'next/link';
import { useActionState, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
    Building2,
    ChevronDown,
    Eye,
    EyeOff,
    RefreshCw,
    UserPlus,
} from 'lucide-react';
import { toast } from 'sonner';
import {
    countActiveMenus,
    deriveBaseRoleFromProfiles,
    isFacilityOnlyProfiles,
    resolveUnionTemplatePermissions,
    roleProfilesInstitutionFilter,
    type InstitutionFilterMode,
    type PermissionKey,
    type RoleProfile,
} from '@/lib/permissions';
import type { ProgramScope } from '@/lib/roles';
import { ProgramScopeSelect } from '@/components/admin/program-scope-select';
import { PermissionMatrixTable } from '@/components/admin/permission-matrix-table';
import { RoleProfileMultiSelect } from '@/components/admin/role-profile-multi-select';
import { Panel } from '@/components/shell/page';
import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { createAccountAction, type ActionState } from '../actions';

const initial: ActionState = { ok: false };

const SELECT_CONTROL =
    'h-[var(--control-height)] w-full appearance-none truncate rounded-[var(--radius-control)] border border-[var(--control)] bg-[var(--surface)] px-3 pr-9 pl-9 text-[13.5px] text-foreground outline-none transition-colors focus-visible:border-[var(--accent)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]/25';

type Institution = { id: string; name: string; type: string };

function filterInstitutionsForMode(
    institutions: Institution[],
    mode: InstitutionFilterMode,
): Institution[] {
    if (!mode) return [];
    if (mode === 'ANY') return institutions;
    return institutions.filter((i) => i.type === mode);
}

function generatePassword(length = 12) {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
    const bytes = new Uint8Array(length);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => chars[b % chars.length]).join('');
}

function useCreateAccountForm(
    onSuccess: () => void,
    institutions: Institution[],
    rolePermissionsMap?: Record<RoleProfile, PermissionKey[]>,
) {
    const [name, setName] = useState('');
    const [username, setUsername] = useState('');
    const [email, setEmail] = useState('');
    const [roleProfiles, setRoleProfiles] = useState<RoleProfile[]>([
        'SURVEILANS_PUSKESMAS',
    ]);
    const [useCustomPermissions, setUseCustomPermissions] = useState(false);
    const [customPermissions, setCustomPermissions] = useState<PermissionKey[]>(
        () =>
            resolveUnionTemplatePermissions(
                ['SURVEILANS_PUSKESMAS'],
                rolePermissionsMap,
            ),
    );
    const [institutionId, setInstitutionId] = useState('');
    const [programScope, setProgramScope] = useState<ProgramScope>('ALL');
    const [actAsDinkes, setActAsDinkes] = useState(false);
    const [password, setPassword] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    const [state, action, pending] = useActionState(
        createAccountAction,
        initial,
    );

    const roleProfile = roleProfiles[0] ?? 'SURVEILANS_PUSKESMAS';
    const role = deriveBaseRoleFromProfiles(roleProfiles);
    const templatePreview = resolveUnionTemplatePermissions(
        roleProfiles,
        rolePermissionsMap,
    );

    useEffect(() => {
        if (state.ok) {
            toast.success(state.message ?? 'Akun dibuat.');
            onSuccess();
        }
    }, [state, onSuccess]);

    return {
        name,
        setName,
        username,
        setUsername,
        email,
        setEmail,
        role,
        roleProfile,
        roleProfiles,
        templatePreview,
        setRoleProfiles: (next: RoleProfile[]) => {
            if (next.length === 0) return;
            const nextRole = deriveBaseRoleFromProfiles(next);
            const nextFilter = roleProfilesInstitutionFilter(next);
            setRoleProfiles(next);
            if (nextFilter === null) {
                setInstitutionId('');
            } else if (nextFilter !== 'ANY') {
                const current = institutions.find(
                    (i) => i.id === institutionId,
                );
                if (current && current.type !== nextFilter) {
                    setInstitutionId('');
                }
            }
            if (!useCustomPermissions) {
                setCustomPermissions(
                    resolveUnionTemplatePermissions(next, rolePermissionsMap),
                );
            }
            if (nextRole !== 'ADMIN') {
                setActAsDinkes(false);
            }
        },
        useCustomPermissions,
        setUseCustomPermissions: (checked: boolean) => {
            setUseCustomPermissions(checked);
            if (checked) {
                setCustomPermissions(
                    resolveUnionTemplatePermissions(
                        roleProfiles,
                        rolePermissionsMap,
                    ),
                );
            }
        },
        customPermissions,
        setCustomPermissions,
        institutionId,
        setInstitutionId,
        programScope,
        setProgramScope,
        actAsDinkes,
        setActAsDinkes,
        password,
        setPassword,
        showPassword,
        setShowPassword,
        state,
        action,
        pending,
    };
}

function CreateAccountFields({
    institutions,
    form,
    idPrefix = '',
}: {
    institutions: Institution[];
    form: ReturnType<typeof useCreateAccountForm>;
    idPrefix?: string;
}) {
    const instFilter = roleProfilesInstitutionFilter(form.roleProfiles);
    const institutionRequired =
        form.role === 'PUSKESMAS' || form.role === 'RUMAH_SAKIT';
    const options = filterInstitutionsForMode(institutions, instFilter);
    const fieldId = (field: string) => `${idPrefix}${field}`;

    return (
        <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
                <Field
                    id={fieldId('name')}
                    name="name"
                    label="Nama lengkap"
                    placeholder="dr. Siti Rahayu"
                    value={form.name}
                    onChange={(e) => form.setName(e.target.value)}
                    autoComplete="off"
                    required
                    minLength={3}
                />
                <Field
                    id={fieldId('email')}
                    name="email"
                    label="Email"
                    type="email"
                    placeholder="nama@instansi.go.id"
                    value={form.email}
                    onChange={(e) => form.setEmail(e.target.value)}
                    autoComplete="off"
                    required
                    hint="Dipakai untuk masuk & verifikasi; harus unik."
                />
            </div>

            <Field
                id={fieldId('username')}
                name="username"
                label="Username (opsional)"
                placeholder="petugas.pkm01"
                value={form.username}
                onChange={(e) => form.setUsername(e.target.value)}
                autoComplete="off"
                hint="Boleh dipakai masuk selain email (3–30 karakter: huruf kecil, angka, titik, _, -)."
            />

            <input type="hidden" name="role" value={form.role} />
            <input type="hidden" name="roleProfile" value={form.roleProfile} />
            <input
                type="hidden"
                name="roleProfiles"
                value={JSON.stringify(form.roleProfiles)}
            />
            <input
                type="hidden"
                name="programScope"
                value={
                    isFacilityOnlyProfiles(form.roleProfiles)
                        ? form.programScope
                        : 'ALL'
                }
            />
            <input
                type="hidden"
                name="useCustomPermissions"
                value={form.useCustomPermissions ? 'true' : 'false'}
            />
            {form.useCustomPermissions && (
                <input
                    type="hidden"
                    name="customPermissions"
                    value={JSON.stringify(form.customPermissions)}
                />
            )}

            <div className="space-y-3">
                <div className="space-y-1.5">
                    <Label className="text-[13px] font-medium">
                        Peran / Multi-Role Akun
                    </Label>
                    <RoleProfileMultiSelect
                        value={form.roleProfiles}
                        onChange={form.setRoleProfiles}
                    />
                </div>

                <ProgramScopeSelect
                    id={fieldId('programScope')}
                    profiles={form.roleProfiles}
                    value={form.programScope}
                    onChange={form.setProgramScope}
                    disabled={form.pending}
                />

                {instFilter !== null && (
                    <div className="space-y-1.5">
                        <Label
                            htmlFor={fieldId('institutionId')}
                            className="text-[13px] font-medium"
                        >
                            {institutionRequired
                                ? 'Institusi'
                                : 'Institusi / Faskes (Opsional)'}
                        </Label>
                        <div className="relative">
                            <Building2
                                aria-hidden
                                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                            />
                            <select
                                id={fieldId('institutionId')}
                                name="institutionId"
                                required={institutionRequired}
                                value={form.institutionId}
                                onChange={(e) =>
                                    form.setInstitutionId(e.target.value)
                                }
                                className={SELECT_CONTROL}
                            >
                                <option
                                    value=""
                                    disabled={institutionRequired}
                                >
                                    {institutionRequired
                                        ? `Pilih ${instFilter === 'PUSKESMAS' ? 'puskesmas' : 'rumah sakit'}`
                                        : '-- Tanpa instansi (Tingkat Kota) --'}
                                </option>
                                {instFilter === 'ANY' ? (
                                    <>
                                        {(
                                            [
                                                {
                                                    type: 'PUSKESMAS',
                                                    label: 'Puskesmas',
                                                },
                                                {
                                                    type: 'RUMAH_SAKIT',
                                                    label: 'Rumah Sakit',
                                                },
                                                {
                                                    type: 'DINAS_KESEHATAN',
                                                    label: 'Dinas Kesehatan',
                                                },
                                            ] as const
                                        ).map((g) => {
                                            const items = options.filter(
                                                (i) => i.type === g.type,
                                            );
                                            if (items.length === 0) return null;
                                            return (
                                                <optgroup
                                                    key={g.type}
                                                    label={g.label}
                                                >
                                                    {items.map((i) => (
                                                        <option
                                                            key={i.id}
                                                            value={i.id}
                                                        >
                                                            {i.name}
                                                        </option>
                                                    ))}
                                                </optgroup>
                                            );
                                        })}
                                    </>
                                ) : (
                                    options.map((i) => (
                                        <option key={i.id} value={i.id}>
                                            {i.name}
                                        </option>
                                    ))
                                )}
                            </select>
                            <ChevronDown
                                aria-hidden
                                className="pointer-events-none absolute top-1/2 right-2.5 size-4 -translate-y-1/2 text-muted-foreground"
                            />
                        </div>
                        {!institutionRequired && (
                            <p className="text-[11.5px] text-muted-foreground">
                                Pilih Puskesmas/RS bila petugas faskes, atau
                                Dinas Kesehatan untuk petugas tingkat kota.
                            </p>
                        )}
                        {options.length === 0 && (
                            <p className="text-[12px] text-[var(--warning)]">
                                Belum ada institusi jenis ini. Tambahkan lebih
                                dulu di menu Institusi.
                            </p>
                        )}
                    </div>
                )}
            </div>

            <div className="space-y-3 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--raised)]/30 p-3.5">
                <div className="flex items-center justify-between gap-3">
                    <div className="space-y-0.5">
                        <Label
                            htmlFor={fieldId('customPermsSwitch')}
                            className="cursor-pointer text-[13px] font-medium text-foreground"
                        >
                            Sesuaikan ceklis hak akses khusus akun ini
                        </Label>
                        <p className="text-[11.5px] text-muted-foreground">
                            {form.useCustomPermissions
                                ? 'Akun memakai ceklis khusus di bawah ini (mengesampingkan gabungan templat role).'
                                : `Mengikuti gabungan ${form.roleProfiles.length} role (${countActiveMenus(form.templatePreview)} menu aktif).`}
                        </p>
                    </div>
                    <Switch
                        id={fieldId('customPermsSwitch')}
                        checked={form.useCustomPermissions}
                        onCheckedChange={form.setUseCustomPermissions}
                    />
                </div>
                {form.useCustomPermissions && (
                    <PermissionMatrixTable
                        value={form.customPermissions}
                        onChange={form.setCustomPermissions}
                        title="Ceklis Menu Akun"
                    />
                )}
            </div>

            {form.role === 'ADMIN' && (
                <div className="flex items-center justify-between gap-3 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--raised)]/40 px-3.5 py-3">
                    <input
                        type="hidden"
                        name="actAsDinkes"
                        value={form.actAsDinkes ? 'true' : 'false'}
                    />
                    <div className="space-y-0.5">
                        <Label
                            htmlFor={fieldId('actAsDinkes')}
                            className="cursor-pointer text-[13px] font-medium text-foreground"
                        >
                            Rangkap Peran Dinas Kesehatan (Dinkes)
                        </Label>
                        <p className="text-[11.5px] text-muted-foreground">
                            Akun Admin juga menerima notifikasi aplikasi &amp;
                            alert WhatsApp yang ditujukan ke Dinkes.
                        </p>
                    </div>
                    <Switch
                        id={fieldId('actAsDinkes')}
                        checked={form.actAsDinkes}
                        onCheckedChange={form.setActAsDinkes}
                    />
                </div>
            )}

            <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                    <Label
                        htmlFor={fieldId('password')}
                        className="text-[13px] font-medium"
                    >
                        Password awal
                    </Label>
                    <button
                        type="button"
                        onClick={() => {
                            form.setPassword(generatePassword());
                            form.setShowPassword(true);
                        }}
                        className="inline-flex items-center gap-1 text-[12px] font-medium text-[var(--accent)] hover:underline"
                    >
                        <RefreshCw className="size-3" aria-hidden /> Acak
                        password
                    </button>
                </div>
                <div className="relative">
                    <Input
                        id={fieldId('password')}
                        name="password"
                        type={form.showPassword ? 'text' : 'password'}
                        value={form.password}
                        onChange={(e) => form.setPassword(e.target.value)}
                        autoComplete="new-password"
                        minLength={10}
                        required
                        className="pr-10 font-mono"
                    />
                    <button
                        type="button"
                        onClick={() => form.setShowPassword((v) => !v)}
                        aria-label={
                            form.showPassword
                                ? 'Sembunyikan password'
                                : 'Tampilkan password'
                        }
                        className="absolute inset-y-0 right-0 flex w-9 items-center justify-center text-muted-foreground hover:text-foreground"
                    >
                        {form.showPassword ? (
                            <EyeOff className="size-4" aria-hidden />
                        ) : (
                            <Eye className="size-4" aria-hidden />
                        )}
                    </button>
                </div>
                <p className="text-[12px] text-faint">
                    Minimal 10 karakter. Sampaikan ke pengguna lewat saluran
                    aman.
                </p>
            </div>

            {form.state.error && (
                <p
                    role="alert"
                    className="rounded-[var(--radius-control)] border border-[var(--pill-negative-border)] bg-[var(--pill-negative-bg)] px-3 py-2 text-[12.5px] text-[var(--pill-negative-ink)]"
                >
                    {form.state.error}
                </p>
            )}
        </div>
    );
}

/**
 * Full-width page variant at /admin/pengguna/baru.
 */
export function CreateAccountForm({
    institutions,
    rolePermissionsMap,
}: {
    institutions: Institution[];
    rolePermissionsMap?: Record<RoleProfile, PermissionKey[]>;
}) {
    const router = useRouter();
    const form = useCreateAccountForm(
        () => router.push('/admin/pengguna'),
        institutions,
        rolePermissionsMap,
    );

    return (
        <Panel
            title="Informasi akun"
            subtitle="Akun dibuat langsung aktif dengan akses sesuai peran yang dipilih."
            padded
        >
            <form action={form.action} className="space-y-5">
                <CreateAccountFields institutions={institutions} form={form} />

                <div className="flex flex-wrap items-center gap-2 border-t border-[var(--rule)] pt-4">
                    <Button type="submit" disabled={form.pending}>
                        {form.pending ? 'Membuat…' : 'Buat akun'}
                    </Button>
                    <Button asChild variant="ghost">
                        <Link href="/admin/pengguna">Batal</Link>
                    </Button>
                </div>
            </form>
        </Panel>
    );
}

/**
 * Pop-up dialog variant rendered directly on /admin/pengguna?tambah=1.
 */
export function CreateAccountDialog({
    open,
    closeHref,
    institutions,
    rolePermissionsMap,
}: {
    open: boolean;
    closeHref: string;
    institutions: Institution[];
    rolePermissionsMap?: Record<RoleProfile, PermissionKey[]>;
}) {
    const router = useRouter();
    const close = () => router.push(closeHref, { scroll: false });

    return (
        <Dialog open={open} onOpenChange={(next) => !next && close()}>
            {open && (
                <CreateAccountDialogBody
                    close={close}
                    onCreated={() => {
                        router.push(closeHref, { scroll: false });
                        router.refresh();
                    }}
                    institutions={institutions}
                    rolePermissionsMap={rolePermissionsMap}
                />
            )}
        </Dialog>
    );
}

function CreateAccountDialogBody({
    close,
    onCreated,
    institutions,
    rolePermissionsMap,
}: {
    close: () => void;
    onCreated: () => void;
    institutions: Institution[];
    rolePermissionsMap?: Record<RoleProfile, PermissionKey[]>;
}) {
    const form = useCreateAccountForm(
        onCreated,
        institutions,
        rolePermissionsMap,
    );

    return (
        <DialogContent
            className={
                form.useCustomPermissions
                    ? 'gap-0 overflow-hidden p-0 sm:max-w-[780px]'
                    : 'gap-0 overflow-hidden p-0 sm:max-w-[600px]'
            }
        >
            <DialogHeader className="border-b border-[var(--rule)] bg-[var(--raised)]/45 px-5 py-4 pr-12">
                <div className="flex items-center gap-2">
                    <span className="inline-flex items-center gap-1 rounded-[var(--radius-pill)] border border-[var(--border)] bg-[var(--accent-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--accent)]">
                        <UserPlus className="size-3" aria-hidden /> Akun baru
                    </span>
                </div>
                <DialogTitle className="mt-1 text-[17px]">
                    Tambah akun pengguna
                </DialogTitle>
                <DialogDescription className="text-[12.5px]">
                    Akun dibuat langsung aktif dengan akses sesuai peran yang
                    dipilih.
                </DialogDescription>
            </DialogHeader>

            <form action={form.action}>
                <div className="max-h-[min(66dvh,540px)] overflow-y-auto px-5 py-4">
                    <CreateAccountFields
                        institutions={institutions}
                        form={form}
                        idPrefix="dlg-"
                    />
                </div>

                <DialogFooter className="mx-0 mb-0 rounded-b-[var(--radius-card)] border-t border-[var(--rule)] bg-[var(--raised)]/65 px-5 py-3.5">
                    <Button
                        type="button"
                        variant="outline"
                        onClick={close}
                        disabled={form.pending}
                    >
                        Batal
                    </Button>
                    <Button type="submit" disabled={form.pending}>
                        {form.pending ? 'Membuat…' : 'Buat akun'}
                    </Button>
                </DialogFooter>
            </form>
        </DialogContent>
    );
}

function Field({
    id,
    name,
    label,
    hint,
    ...props
}: {
    id: string;
    name: string;
    label: string;
    hint?: string;
} & React.InputHTMLAttributes<HTMLInputElement>) {
    return (
        <div className="space-y-1.5">
            <Label htmlFor={id} className="text-[13px] font-medium">
                {label}
            </Label>
            <Input id={id} name={name} {...props} />
            {hint && <p className="text-[12px] text-faint">{hint}</p>}
        </div>
    );
}
