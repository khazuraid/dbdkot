'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2, Save } from 'lucide-react';
import { toast } from 'sonner';
import { updatePaghbtbClinicalAction } from '@/app/(dashboard)/paghbtb/actions';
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
import {
    PAGHBTB_ANTIVENOM_LABEL,
    PAGHBTB_ANTIVENOM_TYPES,
    PAGHBTB_CARE_PLANS,
    PAGHBTB_CARE_PLAN_LABEL,
    PAGHBTB_ENVENOMATION_GRADES,
    PAGHBTB_ENVENOMATION_LABEL,
    PAGHBTB_OUTCOMES,
    PAGHBTB_OUTCOME_LABEL,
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

    const handleSave = (e: React.FormEvent) => {
        e.preventDefault();
        startTransition(async () => {
            const res = await updatePaghbtbClinicalAction({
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
                    antivenomGiven && antivenomBrand
                        ? antivenomBrand
                        : undefined,
                antivenomBatch:
                    antivenomGiven && antivenomBatch
                        ? antivenomBatch
                        : undefined,
                antivenomRoute: antivenomGiven ? antivenomRoute : undefined,
                antivenomRepeatGiven: antivenomGiven
                    ? antivenomRepeatGiven
                    : false,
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
            });
            if (!res.ok) {
                toast.error(res.error);
                return;
            }
            toast.success('Pembaruan tatalaksana DPJP, SABU & outcome tersimpan');
            router.refresh();
        });
    };

    return (
        <form
            onSubmit={handleSave}
            className="space-y-4 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] p-5"
        >
            <h2 className="text-[14px] font-semibold text-[var(--ink)]">
                Pembaruan Tatalaksana DPJP, Pemberian SABU &amp; Kondisi Akhir
            </h2>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                    <Label>Derajat Envenomasi</Label>
                    <Select
                        value={envenomationGrade}
                        onValueChange={(v) =>
                            setEnvenomationGrade(v as PaghbtbEnvenomationGrade)
                        }
                        disabled={!detail.permissions.canManage}
                    >
                        <SelectTrigger>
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

                <div className="space-y-1.5">
                    <Label>Rencana Perawatan</Label>
                    <Select
                        value={carePlan}
                        onValueChange={(v) => setCarePlan(v as PaghbtbCarePlan)}
                        disabled={!detail.permissions.canManage}
                    >
                        <SelectTrigger>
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

            <div className="space-y-3 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--raised)]/50 p-4">
                <label className="inline-flex cursor-pointer items-center gap-2 text-[12.5px] font-medium">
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
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                        <div className="space-y-1">
                            <Label className="text-[11.5px]">Jenis</Label>
                            <Select
                                value={antivenomType}
                                onValueChange={(v) =>
                                    setAntivenomType(v as PaghbtbAntivenomType)
                                }
                                disabled={!detail.permissions.canManage}
                            >
                                <SelectTrigger>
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
                        </div>
                        <div className="space-y-1">
                            <Label className="text-[11.5px]">
                                Vial Awal
                            </Label>
                            <Input
                                type="number"
                                min={1}
                                value={antivenomVialCount}
                                onChange={(e) =>
                                    setAntivenomVialCount(e.target.value)
                                }
                                disabled={!detail.permissions.canManage}
                            />
                        </div>
                        <div className="space-y-1">
                            <Label className="text-[11.5px]">
                                Total Vial
                            </Label>
                            <Input
                                type="number"
                                min={1}
                                value={antivenomTotalVials}
                                onChange={(e) =>
                                    setAntivenomTotalVials(e.target.value)
                                }
                                disabled={!detail.permissions.canManage}
                            />
                        </div>
                        <div className="space-y-1">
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
                                <SelectTrigger>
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
                        <div className="space-y-1">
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
                        <div className="space-y-1">
                            <Label className="text-[11.5px]">Merek / Batch</Label>
                            <Input
                                value={antivenomBatch || antivenomBrand}
                                onChange={(e) => {
                                    setAntivenomBatch(e.target.value);
                                    setAntivenomBrand(e.target.value);
                                }}
                                disabled={!detail.permissions.canManage}
                            />
                        </div>
                        <div className="flex flex-wrap gap-4 sm:col-span-3">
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
                            <div className="sm:col-span-3">
                                <Input
                                    value={antivenomAdverseNotes}
                                    onChange={(e) =>
                                        setAntivenomAdverseNotes(e.target.value)
                                    }
                                    placeholder="Keterangan reaksi KIPI SABU"
                                    disabled={!detail.permissions.canManage}
                                />
                            </div>
                        )}
                    </div>
                )}
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                    <Label>Kondisi Akhir / Outcome</Label>
                    <Select
                        value={patientOutcome}
                        onValueChange={(v) =>
                            setPatientOutcome(v as PaghbtbOutcome)
                        }
                        disabled={!detail.permissions.canManage}
                    >
                        <SelectTrigger>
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
                <div className="flex justify-end pt-2">
                    <Button
                        type="submit"
                        disabled={isPending}
                        className="bg-[var(--accent)] text-white hover:bg-[var(--accent)]/90"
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
    );
}
