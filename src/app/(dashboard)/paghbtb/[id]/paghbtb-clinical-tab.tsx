'use client';

import { Activity, AlertTriangle, Loader2, Save } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { toast } from 'sonner';
import { updatePaghbtbClinicalAction } from '@/app/(dashboard)/paghbtb/actions';
import { Panel } from '@/components/shell/page';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import type { PaghbtbReportDetail } from '@/lib/domain/paghbtb';
import { updatePaghbtbClinicalSchema } from '@/lib/domain/paghbtb-contracts';
import {
    PAGHBTB_ANTIVENOM_LABEL,
    PAGHBTB_ANTIVENOM_TYPES,
    PAGHBTB_CARE_PLAN_LABEL,
    PAGHBTB_CARE_PLANS,
    PAGHBTB_ENVENOMATION_GRADES,
    PAGHBTB_ENVENOMATION_LABEL,
    PAGHBTB_OUTCOME_LABEL,
    PAGHBTB_OUTCOMES,
    PAGHBTB_SYMPTOM_TAGS,
    type PaghbtbAntivenomType,
    type PaghbtbCarePlan,
    type PaghbtbEnvenomationGrade,
    type PaghbtbOutcome,
} from '@/lib/domain/paghbtb-labels';
import { PaghbtbTogglePill } from '../baru/paghbtb-form-fields';

function toLocalDatetime(d?: Date | null): string {
    if (!d) return '';
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function PaghbtbClinicalTab({
    detail,
}: {
    detail: PaghbtbReportDetail;
}) {
    const router = useRouter();
    const [isPending, startTransition] = useTransition();

    const [envenomationGrade, setEnvenomationGrade] =
        useState<PaghbtbEnvenomationGrade>(detail.envenomationGrade);
    const [symptomTags, setSymptomTags] = useState<string[]>(
        detail.symptomTags,
    );
    const [igdInitialTreatment, setIgdInitialTreatment] = useState(
        detail.igdInitialTreatment ?? '',
    );
    const [carePlan, setCarePlan] = useState<PaghbtbCarePlan>(detail.carePlan);
    const [dpjpName, setDpjpName] = useState(detail.dpjpName ?? '');
    const [dpjpFollowUpTreatment, setDpjpFollowUpTreatment] = useState(
        detail.dpjpFollowUpTreatment ?? '',
    );
    const [antivenomGiven, setAntivenomGiven] = useState(detail.antivenomGiven);
    const [antivenomType, setAntivenomType] = useState<PaghbtbAntivenomType>(
        detail.antivenomType ?? 'SABU_POLIVALEN',
    );
    const [antivenomVialCount, setAntivenomVialCount] = useState(
        detail.antivenomVialCount ? String(detail.antivenomVialCount) : '2',
    );
    const [antivenomTotalVials, setAntivenomTotalVials] = useState(
        detail.antivenomTotalVials ? String(detail.antivenomTotalVials) : '',
    );
    const [antivenomAdministeredAt, setAntivenomAdministeredAt] = useState(
        toLocalDatetime(detail.antivenomAdministeredAt),
    );
    const [antivenomBrand, setAntivenomBrand] = useState(
        detail.antivenomBrand ?? 'Biosave / Bio Farma',
    );
    const [antivenomBatch, setAntivenomBatch] = useState(
        detail.antivenomBatch ?? '',
    );
    const [antivenomRoute, setAntivenomRoute] = useState<
        'IV_DRIP' | 'IV_BOLUS' | 'IM'
    >(detail.antivenomRoute ?? 'IV_DRIP');
    const [antivenomRepeatGiven, setAntivenomRepeatGiven] = useState(
        detail.antivenomRepeatGiven,
    );
    const [antivenomAdverseReaction, setAntivenomAdverseReaction] = useState(
        detail.antivenomAdverseReaction,
    );
    const [antivenomAdverseNotes, setAntivenomAdverseNotes] = useState(
        detail.antivenomAdverseNotes ?? '',
    );
    const [patientOutcome, setPatientOutcome] = useState<PaghbtbOutcome>(
        detail.patientOutcome,
    );
    const [dischargeDate, setDischargeDate] = useState(
        detail.dischargeDate
            ? detail.dischargeDate.toISOString().slice(0, 10)
            : '',
    );
    const [outcomeNotes, setOutcomeNotes] = useState(detail.outcomeNotes ?? '');
    const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

    const handleSave = (e: React.FormEvent) => {
        e.preventDefault();
        const payload = {
            reportId: detail.id,
            envenomationGrade,
            symptomTags,
            igdInitialTreatment: igdInitialTreatment || undefined,
            carePlan,
            dpjpName: dpjpName || undefined,
            dpjpFollowUpTreatment: dpjpFollowUpTreatment || undefined,
            antivenomGiven,
            antivenomType: antivenomGiven ? antivenomType : undefined,
            antivenomVialCount:
                antivenomGiven && antivenomVialCount
                    ? Number(antivenomVialCount)
                    : undefined,
            antivenomTotalVials:
                antivenomGiven && antivenomTotalVials
                    ? Number(antivenomTotalVials)
                    : antivenomGiven && antivenomVialCount
                      ? Number(antivenomVialCount)
                      : undefined,
            antivenomAdministeredAt:
                antivenomGiven && antivenomAdministeredAt
                    ? antivenomAdministeredAt
                    : undefined,
            antivenomBrand:
                antivenomGiven && antivenomBrand ? antivenomBrand : undefined,
            antivenomBatch:
                antivenomGiven && antivenomBatch ? antivenomBatch : undefined,
            antivenomRoute: antivenomGiven ? antivenomRoute : undefined,
            antivenomRepeatGiven: antivenomGiven ? antivenomRepeatGiven : false,
            antivenomAdverseReaction: antivenomGiven
                ? antivenomAdverseReaction
                : false,
            antivenomAdverseNotes:
                antivenomGiven && antivenomAdverseReaction
                    ? antivenomAdverseNotes || undefined
                    : undefined,
            patientOutcome,
            dischargeDate: dischargeDate || undefined,
            outcomeNotes: outcomeNotes || undefined,
        };

        const check = updatePaghbtbClinicalSchema.safeParse(payload);
        if (!check.success) {
            const errs: Record<string, string> = {};
            for (const issue of check.error.issues) {
                const k = String(issue.path[0] ?? 'form');
                if (!errs[k]) errs[k] = issue.message;
            }
            setFieldErrors(errs);
            toast.error(
                check.error.issues[0]?.message ??
                    'Periksa kembali kolom klinis/SABU.',
            );
            return;
        }
        setFieldErrors({});

        startTransition(async () => {
            const res = await updatePaghbtbClinicalAction(payload);
            if (!res.ok) {
                toast.error(res.error);
                return;
            }
            toast.success(
                'Pembaruan tatalaksana DPJP, SABU & outcome tersimpan',
            );
            router.refresh();
        });
    };

    const errorEntries = Object.entries(fieldErrors);

    return (
        <Panel
            padded
            title={
                <span className="flex items-center gap-2">
                    <Activity
                        className="size-4 text-muted-foreground"
                        aria-hidden
                    />
                    <span>
                        Tatalaksana DPJP, Pemberian SABU &amp; Kondisi Akhir
                    </span>
                </span>
            }
            subtitle={
                detail.permissions.canManage
                    ? 'Perbarui derajat envenomasi, rincian vial Anti Venom (SABU), serta outcome pasien.'
                    : 'Mode baca-saja sesuai cakupan hak akses akun Anda.'
            }
        >
            <form onSubmit={handleSave} className="space-y-5">
                {errorEntries.length > 0 && (
                    <div
                        role="alert"
                        className="rounded-[var(--radius-control)] border border-[var(--pill-negative-border)] bg-[var(--pill-negative-bg)] px-3.5 py-2.5 text-[12px] text-[var(--pill-negative-ink)]"
                    >
                    <p className="flex items-center gap-1.5 font-semibold">
                        <AlertTriangle
                            className="size-3.5 shrink-0"
                            aria-hidden
                        />
                        Periksa kembali isian berikut:
                    </p>
                    <ul className="mt-1 list-disc pl-5">
                        {errorEntries.map(([k, msg]) => (
                            <li key={k}>{msg}</li>
                        ))}
                    </ul>
                </div>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="min-w-0 space-y-1.5">
                    <Label>Derajat Envenomasi</Label>
                    <Select
                        value={envenomationGrade}
                        onValueChange={(v) =>
                            setEnvenomationGrade(v as PaghbtbEnvenomationGrade)
                        }
                        disabled={!detail.permissions.canManage}
                    >
                        <SelectTrigger className="w-full min-w-0">
                            <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                            {PAGHBTB_ENVENOMATION_GRADES.map((g) => (
                                <SelectItem key={g} value={g}>
                                    {PAGHBTB_ENVENOMATION_LABEL[g]}
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                </div>

                <div className="min-w-0 space-y-1.5">
                    <Label>Rencana Perawatan</Label>
                    <Select
                        value={carePlan}
                        onValueChange={(v) => setCarePlan(v as PaghbtbCarePlan)}
                        disabled={!detail.permissions.canManage}
                    >
                        <SelectTrigger className="w-full min-w-0">
                            <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                            {PAGHBTB_CARE_PLANS.map((c) => (
                                <SelectItem key={c} value={c}>
                                    {PAGHBTB_CARE_PLAN_LABEL[c]}
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                </div>
            </div>

            <div className="space-y-1.5">
                <Label>Gejala Klinis</Label>
                <div className="flex flex-wrap gap-2">
                    {PAGHBTB_SYMPTOM_TAGS.map((t) => (
                        <PaghbtbTogglePill
                            key={t.key}
                            label={t.label}
                            danger={t.severe}
                            checked={symptomTags.includes(t.key)}
                            onToggle={() => {
                                if (!detail.permissions.canManage) return;
                                setSymptomTags((prev) =>
                                    prev.includes(t.key)
                                        ? prev.filter((x) => x !== t.key)
                                        : [...prev, t.key],
                                );
                            }}
                        />
                    ))}
                </div>
            </div>

            <div className="space-y-1.5">
                <Label>Tatalaksana Awal IGD</Label>
                <Textarea
                    rows={2}
                    value={igdInitialTreatment}
                    onChange={(e) => setIgdInitialTreatment(e.target.value)}
                    disabled={!detail.permissions.canManage}
                />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                    <Label>Nama DPJP</Label>
                    <Input
                        value={dpjpName}
                        onChange={(e) => setDpjpName(e.target.value)}
                        disabled={!detail.permissions.canManage}
                    />
                </div>
                <div className="space-y-1.5">
                    <Label>Tanggal Pulang / Keluar</Label>
                    <Input
                        type="date"
                        value={dischargeDate}
                        onChange={(e) => setDischargeDate(e.target.value)}
                        disabled={!detail.permissions.canManage}
                    />
                </div>
            </div>

            <div className="space-y-1.5">
                <Label>Tatalaksana Lanjutan sesuai DPJP</Label>
                <Textarea
                    rows={2}
                    value={dpjpFollowUpTreatment}
                    onChange={(e) => setDpjpFollowUpTreatment(e.target.value)}
                    disabled={!detail.permissions.canManage}
                />
            </div>

            <div className="space-y-3 border-t border-[var(--rule)] pt-4">
                <label className="inline-flex cursor-pointer items-center gap-2 text-[12.5px] font-medium text-foreground">
                    <input
                        type="checkbox"
                        checked={antivenomGiven}
                        disabled={!detail.permissions.canManage}
                        onChange={(e) => setAntivenomGiven(e.target.checked)}
                        className="size-4 accent-[var(--accent)]"
                    />
                    Pasien Mendapatkan Anti Venom (SABU)
                </label>

                {antivenomGiven && (
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div className="min-w-0 space-y-1">
                            <Label className="text-[11.5px]">Jenis</Label>
                            <Select
                                value={antivenomType}
                                onValueChange={(v) =>
                                    setAntivenomType(v as PaghbtbAntivenomType)
                                }
                                disabled={!detail.permissions.canManage}
                            >
                                <SelectTrigger className="w-full min-w-0">
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    {PAGHBTB_ANTIVENOM_TYPES.map((t) => (
                                        <SelectItem key={t} value={t}>
                                            {PAGHBTB_ANTIVENOM_LABEL[t]}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                            {fieldErrors.antivenomType && (
                                <p className="text-[11px] font-medium text-[var(--negative)]">
                                    {fieldErrors.antivenomType}
                                </p>
                            )}
                        </div>
                        <div className="min-w-0 space-y-1">
                            <Label className="text-[11.5px]">Rute</Label>
                            <Select
                                value={antivenomRoute}
                                onValueChange={(v) =>
                                    setAntivenomRoute(
                                        v as 'IV_DRIP' | 'IV_BOLUS' | 'IM',
                                    )
                                }
                                disabled={!detail.permissions.canManage}
                            >
                                <SelectTrigger className="w-full min-w-0">
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="IV_DRIP">
                                        IV Drip
                                    </SelectItem>
                                    <SelectItem value="IV_BOLUS">
                                        IV Bolus
                                    </SelectItem>
                                    <SelectItem value="IM">IM</SelectItem>
                                </SelectContent>
                            </Select>
                        </div>
                        <div className="min-w-0 space-y-1">
                            <Label className="text-[11.5px]">Vial Awal</Label>
                            <Input
                                type="number"
                                min={1}
                                value={antivenomVialCount}
                                onChange={(e) =>
                                    setAntivenomVialCount(e.target.value)
                                }
                                disabled={!detail.permissions.canManage}
                            />
                            {fieldErrors.antivenomVialCount && (
                                <p className="text-[11px] font-medium text-[var(--negative)]">
                                    {fieldErrors.antivenomVialCount}
                                </p>
                            )}
                        </div>
                        <div className="min-w-0 space-y-1">
                            <Label className="text-[11.5px]">Total Vial</Label>
                            <Input
                                type="number"
                                min={1}
                                value={antivenomTotalVials}
                                onChange={(e) =>
                                    setAntivenomTotalVials(e.target.value)
                                }
                                disabled={!detail.permissions.canManage}
                            />
                            {fieldErrors.antivenomTotalVials && (
                                <p className="text-[11px] font-medium text-[var(--negative)]">
                                    {fieldErrors.antivenomTotalVials}
                                </p>
                            )}
                        </div>
                        <div className="min-w-0 space-y-1">
                            <Label className="text-[11.5px]">
                                Waktu Pemberian
                            </Label>
                            <Input
                                type="datetime-local"
                                value={antivenomAdministeredAt}
                                onChange={(e) =>
                                    setAntivenomAdministeredAt(e.target.value)
                                }
                                disabled={!detail.permissions.canManage}
                            />
                        </div>
                        <div className="min-w-0 space-y-1">
                            <Label className="text-[11.5px]">
                                Merek / Batch
                            </Label>
                            <Input
                                value={antivenomBatch || antivenomBrand}
                                onChange={(e) => {
                                    setAntivenomBatch(e.target.value);
                                    setAntivenomBrand(e.target.value);
                                }}
                                disabled={!detail.permissions.canManage}
                            />
                        </div>
                        <div className="flex flex-wrap gap-4 sm:col-span-2">
                            <label className="inline-flex cursor-pointer items-center gap-2 text-[12px]">
                                <input
                                    type="checkbox"
                                    checked={antivenomRepeatGiven}
                                    disabled={!detail.permissions.canManage}
                                    onChange={(e) =>
                                        setAntivenomRepeatGiven(
                                            e.target.checked,
                                        )
                                    }
                                />
                                Dosis ulang
                            </label>
                            <label className="inline-flex cursor-pointer items-center gap-2 text-[12px]">
                                <input
                                    type="checkbox"
                                    checked={antivenomAdverseReaction}
                                    disabled={!detail.permissions.canManage}
                                    onChange={(e) =>
                                        setAntivenomAdverseReaction(
                                            e.target.checked,
                                        )
                                    }
                                />
                                Reaksi alergi/KIPI
                            </label>
                        </div>
                        {antivenomAdverseReaction && (
                            <div className="space-y-1 sm:col-span-2">
                                <Input
                                    value={antivenomAdverseNotes}
                                    onChange={(e) =>
                                        setAntivenomAdverseNotes(e.target.value)
                                    }
                                    placeholder="Keterangan reaksi KIPI SABU"
                                    disabled={!detail.permissions.canManage}
                                />
                                {fieldErrors.antivenomAdverseNotes && (
                                    <p className="text-[11px] font-medium text-[var(--negative)]">
                                        {fieldErrors.antivenomAdverseNotes}
                                    </p>
                                )}
                            </div>
                        )}
                    </div>
                )}
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="min-w-0 space-y-1.5">
                    <Label>Kondisi Akhir / Outcome</Label>
                    <Select
                        value={patientOutcome}
                        onValueChange={(v) =>
                            setPatientOutcome(v as PaghbtbOutcome)
                        }
                        disabled={!detail.permissions.canManage}
                    >
                        <SelectTrigger className="w-full min-w-0">
                            <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                            {PAGHBTB_OUTCOMES.map((o) => (
                                <SelectItem key={o} value={o}>
                                    {PAGHBTB_OUTCOME_LABEL[o]}
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                </div>
                <div className="space-y-1.5">
                    <Label>Catatan Outcome</Label>
                    <Input
                        value={outcomeNotes}
                        onChange={(e) => setOutcomeNotes(e.target.value)}
                        disabled={!detail.permissions.canManage}
                    />
                </div>
            </div>

            {detail.permissions.canManage && (
                <div className="flex justify-end border-t border-[var(--rule)] pt-4">
                    <Button
                        type="submit"
                        disabled={isPending}
                        className="active:scale-[0.97]"
                    >
                        {isPending ? (
                            <Loader2
                                className="size-3.5 animate-spin"
                                aria-hidden
                            />
                        ) : (
                            <Save className="size-3.5" aria-hidden />
                        )}
                        Simpan Pembaruan Klinis
                    </Button>
                </div>
            )}
            </form>
        </Panel>
    );
}
