'use client';

import { Loader2, Save, Send } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useMemo, useState, useTransition } from 'react';
import { toast } from 'sonner';
import {
    WilayahCascadingSelect,
    type WilayahSelection,
} from '@/components/geo/wilayah-cascading-select';
import { Button } from '@/components/ui/button';
import { DateField } from '@/components/ui/date-field';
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
import { createLeptoReportSchema } from '@/lib/domain/lepto-contracts';
import {
    LEPTO_CASE_CLASS_LABEL,
    LEPTO_CASE_CLASSES,
    LEPTO_OCCUPATION_LABEL,
    LEPTO_OCCUPATIONS,
    LEPTO_OUTCOME_LABEL,
    LEPTO_OUTCOMES,
} from '@/lib/domain/lepto-labels';
import type { Role } from '@/lib/roles';
import { cn } from '@/lib/utils';
import { createLeptoReportAction, updateLeptoReportAction } from '../actions';

export type KelurahanOptionLite = {
    id: string;
    name: string;
    kecamatan: string;
    kota: string;
    provinsi: string;
};

export type HospitalOptionLite = {
    id: string;
    name: string;
    city: string | null;
};

/**
 * Prefill for edit mode. Every value is already a display string (dates as
 * `YYYY-MM-DD`), so the form never has to know how the record was stored.
 */
export type LeptoFormInitial = {
    sourceType: 'RS' | 'PUSKESMAS' | 'MANUAL';
    sourceInstitutionId: string;
    sourceFacilityName: string;
    medicalRecordNumber?: string;
    patientName: string;
    patientNik: string;
    patientAge: string;
    patientAgeMonths: string;
    patientGender: 'L' | 'P' | '';
    parentOrKKName: string;
    phone: string;
    patientAddress: string;
    rt?: string;
    rw?: string;
    occupation: string;
    occupationOther: string;
    workAddress: string;
    relativeName: string;
    relativeAddress: string;
    relativePhone: string;
    provinsi?: string;
    kota?: string;
    kecamatan?: string;
    kelurahan?: string;
    onsetDate: string;
    admissionDate: string;
    wardName: string;
    hospitalHistory: Array<{
        name: string;
        address: string;
        admissionDate: string;
    }>;
    outcome: string;
    outcomeDate: string;
    medicationDate: string;
    symptoms: Record<string, boolean>;
    labLeukocyte: string;
    labPlateletMin: string;
    labBilirubin: string;
    labSgotSgptMax: string;
    labChestXray: string;
    labCreatinine: string;
    caseClass: string;
    isKlbAlert: boolean;
    clinicalNotes: string;
};

const SYMPTOM_CHECKS: Array<{ key: string; label: string }> = [
    { key: 'symFever', label: 'Demam Akut' },
    { key: 'symHeadache', label: 'Nyeri Kepala' },
    { key: 'symMyalgia', label: 'Myalgia (Nyeri Otot)' },
    { key: 'symMalaise', label: 'Malaise / Lemah' },
    { key: 'symConjunctivalSuffusion', label: 'Conjunctival Suffusion' },
    { key: 'symCalfPain', label: 'Nyeri Betis' },
    { key: 'symJaundice', label: 'Jaundice / Ikterik' },
    { key: 'symCoughBlood', label: 'Batuk dengan/tanpa Darah' },
    { key: 'symHemorrhage', label: 'Manifestasi Pendarahan' },
    { key: 'symAnuriaAlogoria', label: 'Anuria-Alogoria' },
    { key: 'symArrhythmia', label: 'Aritmia Jantung' },
    { key: 'symRenalFailure', label: 'Gagal Ginjal' },
];

const SECTION_CLS = 'surface p-4 md:p-5 space-y-4';
const SECTION_TITLE_CLS =
    'text-[13.5px] font-semibold text-foreground flex items-center gap-2';

export function LeptoForm({
    kelurahanOptions,
    hospitalOptions,
    puskesmasOptions,
    actorRole,
    actorInstitutionName,
    actorInstitutionCity,
    reportId,
    initial,
}: {
    kelurahanOptions: KelurahanOptionLite[];
    hospitalOptions: HospitalOptionLite[];
    puskesmasOptions: Array<{ id: string; name: string }>;
    actorRole: Role;
    actorInstitutionName: string | null;
    actorInstitutionCity: string | null;
    /** Present in edit mode: switches the form from create to update. */
    reportId?: string;
    initial?: LeptoFormInitial | null;
}) {
    const router = useRouter();
    const [pending, startTransition] = useTransition();
    const [error, setError] = useState<string | null>(null);
    const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

    const isCity = actorRole === 'DINKES' || actorRole === 'ADMIN';
    const isPuskesmas = actorRole === 'PUSKESMAS';
    const isRs = actorRole === 'RUMAH_SAKIT';

    const [sourceType, setSourceType] = useState<'RS' | 'PUSKESMAS' | 'MANUAL'>(
        initial?.sourceType ?? (isRs ? 'RS' : isPuskesmas ? 'PUSKESMAS' : 'RS'),
    );
    const [sourceInstitutionId, setSourceInstitutionId] = useState(
        initial?.sourceInstitutionId ?? '',
    );
    const [sourceFacilityName, setSourceFacilityName] = useState(
        initial?.sourceFacilityName ?? '',
    );

    const [medicalRecordNumber, setMedicalRecordNumber] = useState(
        initial?.medicalRecordNumber ?? '',
    );
    const [rt, setRt] = useState(initial?.rt ?? '');
    const [rw, setRw] = useState(initial?.rw ?? '');
    const [patientName, setPatientName] = useState(initial?.patientName ?? '');
    const [patientNik, setPatientNik] = useState(initial?.patientNik ?? '');
    const [patientAge, setPatientAge] = useState(initial?.patientAge ?? '');
    const [patientAgeMonths, setPatientAgeMonths] = useState(
        initial?.patientAgeMonths ?? '',
    );
    const [patientGender, setPatientGender] = useState<'L' | 'P' | ''>(
        initial?.patientGender ?? '',
    );
    const [parentOrKKName, setParentOrKKName] = useState(
        initial?.parentOrKKName ?? '',
    );
    const [phone, setPhone] = useState(initial?.phone ?? '');
    const [patientAddress, setPatientAddress] = useState(
        initial?.patientAddress ?? '',
    );
    const [occupation, setOccupation] = useState<string>(
        initial?.occupation ?? 'PETANI',
    );
    const [occupationOther, setOccupationOther] = useState(
        initial?.occupationOther ?? '',
    );
    const [workAddress, setWorkAddress] = useState(initial?.workAddress ?? '');
    const [relativeName, setRelativeName] = useState(
        initial?.relativeName ?? '',
    );
    const [relativeAddress, setRelativeAddress] = useState(
        initial?.relativeAddress ?? '',
    );
    const [relativePhone, setRelativePhone] = useState(
        initial?.relativePhone ?? '',
    );

    const [wilayah, setWilayah] = useState<WilayahSelection>(() => {
        if (
            initial?.provinsi ||
            initial?.kota ||
            initial?.kecamatan ||
            initial?.kelurahan
        ) {
            return {
                provinsi: initial?.provinsi,
                kota: initial?.kota,
                kecamatan: initial?.kecamatan,
                kelurahan: initial?.kelurahan,
            };
        }
        const kel = kelurahanOptions.find(
            (k) => k.kota === actorInstitutionCity,
        );
        return {
            provinsi: kel?.provinsi,
            kota: kel?.kota ?? actorInstitutionCity ?? undefined,
            kecamatan: kel?.kecamatan,
            kelurahan: kel?.name,
        };
    });

    const [onsetDate, setOnsetDate] = useState(initial?.onsetDate ?? '');
    const [admissionDate, setAdmissionDate] = useState(
        initial?.admissionDate ?? '',
    );
    const [wardName, setWardName] = useState(initial?.wardName ?? '');
    const [hospitalHistory, setHospitalHistory] = useState<
        Array<{ name: string; address: string; admissionDate: string }>
    >(initial?.hospitalHistory ?? []);
    const [outcome, setOutcome] = useState(initial?.outcome ?? 'MASIH_DIRAWAT');
    const [outcomeDate, setOutcomeDate] = useState(initial?.outcomeDate ?? '');
    const [medicationDate, setMedicationDate] = useState(
        initial?.medicationDate ?? '',
    );

    const [symptoms, setSymptoms] = useState<Record<string, boolean>>(
        initial?.symptoms ?? {},
    );
    const [labLeukocyte, setLabLeukocyte] = useState(
        initial?.labLeukocyte ?? '',
    );
    const [labPlateletMin, setLabPlateletMin] = useState(
        initial?.labPlateletMin ?? '',
    );
    const [labBilirubin, setLabBilirubin] = useState(
        initial?.labBilirubin ?? '',
    );
    const [labSgotSgptMax, setLabSgotSgptMax] = useState(
        initial?.labSgotSgptMax ?? '',
    );
    const [labChestXray, setLabChestXray] = useState(
        initial?.labChestXray ?? '',
    );
    const [labCreatinine, setLabCreatinine] = useState(
        initial?.labCreatinine ?? '',
    );

    const [caseClass, setCaseClass] = useState(initial?.caseClass ?? 'SUSPEK');
    const [isKlbAlert, setIsKlbAlert] = useState(initial?.isKlbAlert ?? false);
    const [clinicalNotes, setClinicalNotes] = useState(
        initial?.clinicalNotes ?? '',
    );

    const activeKelurahan = useMemo(
        () => kelurahanOptions.find((k) => k.name === wilayah.kelurahan),
        [kelurahanOptions, wilayah.kelurahan],
    );

    function toggleSymptom(key: string) {
        setSymptoms((prev) => ({ ...prev, [key]: !prev[key] }));
    }

    function submit(mode: 'DRAFT' | 'SUBMIT') {
        setError(null);
        setFieldErrors({});

        const normalizedSourceInstId =
            sourceInstitutionId && sourceInstitutionId !== 'none'
                ? sourceInstitutionId
                : undefined;
        const payload = {
            submitMode: mode,
            medicalRecordNumber: medicalRecordNumber.trim() || undefined,
            patientName,
            patientNik: patientNik || undefined,
            patientAge: patientAge === '' ? undefined : Number(patientAge),
            patientAgeMonths:
                patientAgeMonths === '' ? undefined : Number(patientAgeMonths),
            patientGender: patientGender || undefined,
            parentOrKKName: parentOrKKName || undefined,
            phone: phone || undefined,
            patientAddress,
            rt: rt.trim() || undefined,
            rw: rw.trim() || undefined,
            occupation: occupation || undefined,
            occupationOther: occupationOther || undefined,
            workAddress: workAddress || undefined,
            relativeName: relativeName || undefined,
            relativeAddress: relativeAddress || undefined,
            relativePhone: relativePhone || undefined,
            provinsi: wilayah.provinsi,
            kota: wilayah.kota,
            kecamatan: wilayah.kecamatan,
            kelurahan: wilayah.kelurahan,
            onsetDate,
            admissionDate: admissionDate || undefined,
            wardName: wardName || undefined,
            hospitalHistory: hospitalHistory.filter((h) => h.name.trim()),
            outcome,
            outcomeDate: outcomeDate || undefined,
            medicationDate: medicationDate || undefined,
            symFever: Boolean(symptoms.symFever),
            symHeadache: Boolean(symptoms.symHeadache),
            symMyalgia: Boolean(symptoms.symMyalgia),
            symMalaise: Boolean(symptoms.symMalaise),
            symConjunctivalSuffusion: Boolean(
                symptoms.symConjunctivalSuffusion,
            ),
            symCalfPain: Boolean(symptoms.symCalfPain),
            symJaundice: Boolean(symptoms.symJaundice),
            symCoughBlood: Boolean(symptoms.symCoughBlood),
            symHemorrhage: Boolean(symptoms.symHemorrhage),
            symAnuriaAlogoria: Boolean(symptoms.symAnuriaAlogoria),
            symArrhythmia: Boolean(symptoms.symArrhythmia),
            symRenalFailure: Boolean(symptoms.symRenalFailure),
            labLeukocyte: labLeukocyte || undefined,
            labPlateletMin: labPlateletMin || undefined,
            labBilirubin: labBilirubin || undefined,
            labSgotSgptMax: labSgotSgptMax || undefined,
            labChestXray: labChestXray || undefined,
            labCreatinine: labCreatinine || undefined,
            caseClass,
            isKlbAlert,
            clinicalNotes: clinicalNotes || undefined,
            sourceType,
            sourceInstitutionId: normalizedSourceInstId,
            sourceFacilityName:
                sourceFacilityName.trim() || undefined,
        };

        const parsed = createLeptoReportSchema.safeParse(payload);
        if (!parsed.success) {
            const errs: Record<string, string> = {};
            for (const issue of parsed.error.issues) {
                const key = String(issue.path[0] ?? 'form');
                errs[key] ??= issue.message;
            }
            setFieldErrors(errs);
            setError(
                parsed.error.issues[0]?.message ?? 'Periksa isian formulir.',
            );
            return;
        }

        startTransition(async () => {
            const res = reportId
                ? await updateLeptoReportAction(reportId, parsed.data)
                : await createLeptoReportAction(parsed.data);
            if (res.ok) {
                // The WA fan-out is best-effort: it can be skipped for lack of
                // an opted-in officer, a disabled gateway, or anti-ban limits.
                // Promising "sudah dikirim" here was a lie the user could not
                // verify, so the copy stays truthful.
                toast.success(
                    reportId
                        ? 'Perubahan data kasus tersimpan.'
                        : mode === 'DRAFT'
                          ? 'Draf kasus Leptospirosis tersimpan.'
                          : `Laporan ${res.reportNumber} terkirim. Notifikasi sedang diproses.`,
                );
                router.push(`/lepto/${res.id}`);
            } else {
                setError(res.error);
                toast.error(res.error);
            }
        });
    }

    return (
        <div className="space-y-4">
            {error && (
                <div
                    role="alert"
                    className="rounded-[var(--radius-control)] border border-[var(--pill-negative-border)] bg-[var(--pill-negative-bg)] px-4 py-3 text-[13px] text-[var(--pill-negative-ink)]"
                >
                    {error}
                </div>
            )}

            {/* Sumber laporan */}
            <section className={SECTION_CLS}>
                <h2 className={SECTION_TITLE_CLS}>1. Sumber Laporan</h2>
                <div className="grid gap-3 md:grid-cols-2">
                    <div>
                        <Label>Sumber Kasus</Label>
                        <Select
                            value={sourceType}
                            onValueChange={(v) =>
                                setSourceType(
                                    v as 'RS' | 'PUSKESMAS' | 'MANUAL',
                                )
                            }
                        >
                            <SelectTrigger className="mt-1 w-full">
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="RS">
                                    Rujukan / Laporan Rumah Sakit
                                </SelectItem>
                                <SelectItem value="PUSKESMAS">
                                    Temuan Poli Puskesmas
                                </SelectItem>
                                <SelectItem value="MANUAL">
                                    Laporan Warga / Manual
                                </SelectItem>
                            </SelectContent>
                        </Select>
                    </div>
                    {sourceType === 'RS' && (
                        <div>
                            <Label>Rumah Sakit Sumber</Label>
                            <Select
                                value={sourceInstitutionId}
                                onValueChange={setSourceInstitutionId}
                            >
                                <SelectTrigger className="mt-1 w-full">
                                    <SelectValue placeholder="Pilih RS (opsional)" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="none">
                                        Ketik manual
                                    </SelectItem>
                                    {hospitalOptions.map((h) => (
                                        <SelectItem key={h.id} value={h.id}>
                                            {h.name}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                            {sourceInstitutionId === 'none' ||
                            sourceInstitutionId === '' ? (
                                <Input
                                    className="mt-1.5"
                                    placeholder="Nama RS sumber (jika tidak ada di daftar)"
                                    value={sourceFacilityName}
                                    onChange={(e) =>
                                        setSourceFacilityName(e.target.value)
                                    }
                                />
                            ) : null}
                        </div>
                    )}
                    {sourceType !== 'RS' && (
                        <div>
                            <Label>Instansi Pelapor</Label>
                            <Input
                                className="mt-1"
                                value={
                                    isCity
                                        ? sourceFacilityName ||
                                          actorInstitutionName ||
                                          'Dinas Kesehatan'
                                        : (actorInstitutionName ?? '')
                                }
                                disabled
                            />
                        </div>
                    )}
                    {isCity && sourceType !== 'RS' && (
                        <div>
                            <Label>Atas Nama Faskes (opsional)</Label>
                            <Select
                                value={sourceInstitutionId}
                                onValueChange={setSourceInstitutionId}
                            >
                                <SelectTrigger className="mt-1 w-full">
                                    <SelectValue placeholder="Pilih Puskesmas" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="none">
                                        Dinas Kesehatan
                                    </SelectItem>
                                    {puskesmasOptions.map((p) => (
                                        <SelectItem key={p.id} value={p.id}>
                                            {p.name}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                    )}
                </div>
            </section>

            {/* Identitas penderita */}
            <section className={SECTION_CLS}>
                <h2 className={SECTION_TITLE_CLS}>2. Identitas Penderita</h2>
                <div className="grid gap-3 md:grid-cols-3">
                    <div className="md:col-span-2">
                        <Label htmlFor="patientName">Nama Pasien *</Label>
                        <Input
                            id="patientName"
                            className="mt-1"
                            value={patientName}
                            onChange={(e) => setPatientName(e.target.value)}
                            aria-describedby={
                                fieldErrors.patientName
                                    ? 'patientNameError'
                                    : undefined
                            }
                            aria-invalid={Boolean(fieldErrors.patientName)}
                        />
                        {fieldErrors.patientName && (
                            <p
                                id="patientNameError"
                                className="mt-1 text-[12px] text-[var(--negative)]"
                            >
                                {fieldErrors.patientName}
                            </p>
                        )}
                    </div>
                    <div>
                        <Label htmlFor="patientNik">NIK</Label>
                        <Input
                            id="patientNik"
                            className="mt-1"
                            inputMode="numeric"
                            maxLength={16}
                            value={patientNik}
                            onChange={(e) =>
                                setPatientNik(e.target.value.replace(/\D/g, ''))
                            }
                            aria-describedby={
                                fieldErrors.patientNik
                                    ? 'patientNikError'
                                    : undefined
                            }
                            aria-invalid={Boolean(fieldErrors.patientNik)}
                        />
                        {fieldErrors.patientNik && (
                            <p
                                id="patientNikError"
                                className="mt-1 text-[12px] text-[var(--negative)]"
                            >
                                {fieldErrors.patientNik}
                            </p>
                        )}
                    </div>
                    <div>
                        <Label htmlFor="patientAge">Umur (tahun) *</Label>
                        <Input
                            id="patientAge"
                            className="mt-1"
                            inputMode="numeric"
                            value={patientAge}
                            onChange={(e) =>
                                setPatientAge(e.target.value.replace(/\D/g, ''))
                            }
                            aria-describedby={
                                fieldErrors.patientAge
                                    ? 'patientAgeError'
                                    : undefined
                            }
                            aria-invalid={Boolean(fieldErrors.patientAge)}
                        />
                        {fieldErrors.patientAge && (
                            <p
                                id="patientAgeError"
                                className="mt-1 text-[12px] text-[var(--negative)]"
                            >
                                {fieldErrors.patientAge}
                            </p>
                        )}
                    </div>
                    <div>
                        <Label htmlFor="patientAgeMonths">Umur (bulan)</Label>
                        <Input
                            id="patientAgeMonths"
                            className="mt-1"
                            inputMode="numeric"
                            value={patientAgeMonths}
                            onChange={(e) =>
                                setPatientAgeMonths(
                                    e.target.value.replace(/\D/g, ''),
                                )
                            }
                        />
                    </div>
                    <div>
                        <Label>Jenis Kelamin *</Label>
                        <Select
                            value={patientGender}
                            onValueChange={(v) =>
                                setPatientGender(v as 'L' | 'P')
                            }
                        >
                            <SelectTrigger className="mt-1 w-full">
                                <SelectValue placeholder="Pilih" />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="L">Laki-laki</SelectItem>
                                <SelectItem value="P">Perempuan</SelectItem>
                            </SelectContent>
                        </Select>
                        {fieldErrors.patientGender && (
                            <p
                                id="patientGenderError"
                                className="mt-1 text-[12px] text-[var(--negative)]"
                            >
                                {fieldErrors.patientGender}
                            </p>
                        )}
                    </div>
                    <div>
                        <Label htmlFor="parentOrKKName">
                            Nama Orang Tua / KK
                        </Label>
                        <Input
                            id="parentOrKKName"
                            className="mt-1"
                            value={parentOrKKName}
                            onChange={(e) => setParentOrKKName(e.target.value)}
                        />
                    </div>
                    <div>
                        <Label htmlFor="phone">Telp/HP</Label>
                        <Input
                            id="phone"
                            className="mt-1"
                            inputMode="tel"
                            value={phone}
                            onChange={(e) => setPhone(e.target.value)}
                        />
                    </div>
                    <div>
                        <Label>Pekerjaan</Label>
                        <Select
                            value={occupation}
                            onValueChange={setOccupation}
                        >
                            <SelectTrigger className="mt-1 w-full">
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                                {LEPTO_OCCUPATIONS.map((o) => (
                                    <SelectItem key={o} value={o}>
                                        {LEPTO_OCCUPATION_LABEL[o]}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>
                    {occupation === 'LAINNYA' && (
                        <div>
                            <Label htmlFor="occupationOther">Sebutkan</Label>
                            <Input
                                id="occupationOther"
                                className="mt-1"
                                value={occupationOther}
                                onChange={(e) =>
                                    setOccupationOther(e.target.value)
                                }
                                aria-invalid={Boolean(
                                    fieldErrors.occupationOther,
                                )}
                            />
                        </div>
                    )}
                    <div className="md:col-span-2">
                        <Label htmlFor="workAddress">Alamat Tempat Kerja</Label>
                        <Input
                            id="workAddress"
                            className="mt-1"
                            value={workAddress}
                            onChange={(e) => setWorkAddress(e.target.value)}
                        />
                    </div>
                    <div>
                        <Label htmlFor="medicalRecordNumber">
                            No. Rekam Medis (RM)
                        </Label>
                        <Input
                            id="medicalRecordNumber"
                            className="mt-1"
                            value={medicalRecordNumber}
                            onChange={(e) =>
                                setMedicalRecordNumber(e.target.value)
                            }
                            placeholder="Opsional"
                        />
                    </div>
                    <div className="md:col-span-3 grid gap-3 sm:grid-cols-[1fr_110px_110px]">
                        <div>
                            <Label htmlFor="patientAddress">
                                Alamat (Jalan, Blok, Pemukiman) *
                            </Label>
                            <Textarea
                                id="patientAddress"
                                className="mt-1 min-h-[64px]"
                                value={patientAddress}
                                onChange={(e) =>
                                    setPatientAddress(e.target.value)
                                }
                                aria-describedby={
                                    fieldErrors.patientAddress
                                        ? 'patientAddressError'
                                        : undefined
                                }
                                aria-invalid={Boolean(
                                    fieldErrors.patientAddress,
                                )}
                            />
                            {fieldErrors.patientAddress && (
                                <p
                                    id="patientAddressError"
                                    className="mt-1 text-[12px] text-[var(--negative)]"
                                >
                                    {fieldErrors.patientAddress}
                                </p>
                            )}
                        </div>
                        <div>
                            <Label htmlFor="rt">RT</Label>
                            <Input
                                id="rt"
                                className="mt-1"
                                inputMode="numeric"
                                maxLength={8}
                                placeholder="001"
                                value={rt}
                                onChange={(e) => setRt(e.target.value)}
                            />
                        </div>
                        <div>
                            <Label htmlFor="rw">RW</Label>
                            <Input
                                id="rw"
                                className="mt-1"
                                inputMode="numeric"
                                maxLength={8}
                                placeholder="002"
                                value={rw}
                                onChange={(e) => setRw(e.target.value)}
                            />
                        </div>
                    </div>
                    <div className="md:col-span-3">
                        <Label>Wilayah Domisili (Provinsi → Kelurahan) *</Label>
                        <div className="mt-1">
                            <WilayahCascadingSelect
                                initialSelection={wilayah}
                                onSelect={setWilayah}
                                maxLevel="kelurahan"
                                required
                                kelurahanError={fieldErrors.kelurahan}
                                kotaError={fieldErrors.kota}
                            />
                        </div>
                    </div>
                    {activeKelurahan && (
                        <p className="text-[12px] text-muted-foreground md:col-span-3">
                            Terpilih: Kel. {activeKelurahan.name}, Kec.{' '}
                            {activeKelurahan.kecamatan}, {activeKelurahan.kota}
                        </p>
                    )}
                    <div>
                        <Label htmlFor="relativeName">
                            Saudara Dekat yang Dapat Dihubungi
                        </Label>
                        <Input
                            id="relativeName"
                            className="mt-1"
                            value={relativeName}
                            onChange={(e) => setRelativeName(e.target.value)}
                        />
                    </div>
                    <div className="md:col-span-2">
                        <Label htmlFor="relativeAddress">
                            Alamat Saudara (Desa/Kel, Kecamatan)
                        </Label>
                        <Input
                            id="relativeAddress"
                            className="mt-1"
                            value={relativeAddress}
                            onChange={(e) => setRelativeAddress(e.target.value)}
                        />
                    </div>
                    <div>
                        <Label htmlFor="relativePhone">No. HP Saudara</Label>
                        <Input
                            id="relativePhone"
                            className="mt-1"
                            inputMode="tel"
                            placeholder="08xx"
                            value={relativePhone}
                            onChange={(e) => setRelativePhone(e.target.value)}
                        />
                    </div>
                </div>
            </section>

            {/* Riwayat sakit */}
            <section className={SECTION_CLS}>
                <h2 className={SECTION_TITLE_CLS}>3. Riwayat Sakit</h2>
                <div className="grid gap-3 md:grid-cols-3">
                    <div>
                        <Label>Tanggal Mulai Sakit (Demam) *</Label>
                        <DateField
                            id="onsetDate"
                            value={onsetDate}
                            onChange={setOnsetDate}
                            aria-invalid={
                                Boolean(fieldErrors.onsetDate) || undefined
                            }
                        />
                        {fieldErrors.onsetDate && (
                            <p
                                id="onsetDateError"
                                className="mt-1 text-[12px] text-[var(--negative)]"
                            >
                                {fieldErrors.onsetDate}
                            </p>
                        )}
                    </div>
                    <div>
                        <Label>Tanggal Masuk RS / Klinik</Label>
                        <DateField
                            id="admissionDate"
                            value={admissionDate}
                            onChange={setAdmissionDate}
                        />
                    </div>
                    <div>
                        <Label htmlFor="wardName">Ruang Rawat Inap</Label>
                        <Input
                            id="wardName"
                            className="mt-1"
                            value={wardName}
                            onChange={(e) => setWardName(e.target.value)}
                        />
                    </div>
                    <div>
                        <Label>Keadaan Penderita Saat Ini</Label>
                        <Select value={outcome} onValueChange={setOutcome}>
                            <SelectTrigger className="mt-1 w-full">
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                                {LEPTO_OUTCOMES.map((o) => (
                                    <SelectItem key={o} value={o}>
                                        {LEPTO_OUTCOME_LABEL[o]}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>
                    {outcome !== 'MASIH_DIRAWAT' && (
                        <div>
                            <Label>Tanggal Keadaan *</Label>
                            <DateField
                                id="outcomeDate"
                                value={outcomeDate}
                                onChange={setOutcomeDate}
                                aria-invalid={
                                    Boolean(fieldErrors.outcomeDate) ||
                                    undefined
                                }
                            />
                        </div>
                    )}
                    <div>
                        <Label>Tanggal Pemberian Obat</Label>
                        <DateField
                            id="medicationDate"
                            value={medicationDate}
                            onChange={setMedicationDate}
                        />
                    </div>
                </div>

                <div className="space-y-2">
                    <Label>
                        Klinik / RS yang Pernah Memeriksa atau Merawat
                    </Label>
                    {hospitalHistory.map((h, i) => (
                        <div
                            key={i}
                            className="grid gap-2 rounded-[var(--radius-control)] border border-[var(--border)] p-2 md:grid-cols-[1fr_1fr_auto]"
                        >
                            <Input
                                placeholder="Nama Klinis/RS"
                                value={h.name}
                                onChange={(e) => {
                                    const next = [...hospitalHistory];
                                    next[i] = { ...h, name: e.target.value };
                                    setHospitalHistory(next);
                                }}
                            />
                            <Input
                                placeholder="Alamat"
                                value={h.address}
                                onChange={(e) => {
                                    const next = [...hospitalHistory];
                                    next[i] = { ...h, address: e.target.value };
                                    setHospitalHistory(next);
                                }}
                            />
                            <Button
                                type="button"
                                variant="outline"
                                size="xs"
                                onClick={() =>
                                    setHospitalHistory(
                                        hospitalHistory.filter(
                                            (_, j) => j !== i,
                                        ),
                                    )
                                }
                            >
                                Hapus
                            </Button>
                        </div>
                    ))}
                    <Button
                        type="button"
                        variant="outline"
                        size="xs"
                        onClick={() =>
                            setHospitalHistory([
                                ...hospitalHistory,
                                { name: '', address: '', admissionDate: '' },
                            ])
                        }
                    >
                        + Tambah Klinik/RS
                    </Button>
                </div>
            </section>

            {/* Gejala & penunjang */}
            <section className={SECTION_CLS}>
                <h2 className={SECTION_TITLE_CLS}>
                    4. Gejala dan Hasil Pemeriksaan Penunjang
                </h2>
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {SYMPTOM_CHECKS.map((s) => (
                        <label
                            key={s.key}
                            className={cn(
                                'flex cursor-pointer items-center gap-2 rounded-[var(--radius-control)] border px-3 py-2 text-[12.5px] transition-colors',
                                symptoms[s.key]
                                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-foreground'
                                    : 'border-[var(--border)] text-muted-foreground',
                            )}
                        >
                            <input
                                type="checkbox"
                                className="size-3.5 accent-[var(--accent)]"
                                checked={Boolean(symptoms[s.key])}
                                onChange={() => toggleSymptom(s.key)}
                            />
                            {s.label}
                        </label>
                    ))}
                </div>
                <div className="grid gap-3 md:grid-cols-3">
                    <div>
                        <Label htmlFor="labLeukocyte">Leukosit</Label>
                        <Input
                            id="labLeukocyte"
                            className="mt-1"
                            value={labLeukocyte}
                            onChange={(e) => setLabLeukocyte(e.target.value)}
                        />
                    </div>
                    <div>
                        <Label htmlFor="labPlateletMin">
                            Trombosit Terendah
                        </Label>
                        <Input
                            id="labPlateletMin"
                            className="mt-1"
                            value={labPlateletMin}
                            onChange={(e) => setLabPlateletMin(e.target.value)}
                        />
                    </div>
                    <div>
                        <Label htmlFor="labBilirubin">Bilirubin</Label>
                        <Input
                            id="labBilirubin"
                            className="mt-1"
                            value={labBilirubin}
                            onChange={(e) => setLabBilirubin(e.target.value)}
                        />
                    </div>
                    <div>
                        <Label htmlFor="labSgotSgptMax">
                            SGOT/SGPT Tertinggi
                        </Label>
                        <Input
                            id="labSgotSgptMax"
                            className="mt-1"
                            value={labSgotSgptMax}
                            onChange={(e) => setLabSgotSgptMax(e.target.value)}
                        />
                    </div>
                    <div>
                        <Label htmlFor="labChestXray">Foto Paru</Label>
                        <Input
                            id="labChestXray"
                            className="mt-1"
                            value={labChestXray}
                            onChange={(e) => setLabChestXray(e.target.value)}
                        />
                    </div>
                    <div>
                        <Label htmlFor="labCreatinine">Creatinin</Label>
                        <Input
                            id="labCreatinine"
                            className="mt-1"
                            value={labCreatinine}
                            onChange={(e) => setLabCreatinine(e.target.value)}
                        />
                    </div>
                </div>
            </section>

            {/* Klasifikasi */}
            <section className={SECTION_CLS}>
                <h2 className={SECTION_TITLE_CLS}>5. Klasifikasi & Catatan</h2>
                <div className="grid gap-3 md:grid-cols-3">
                    <div>
                        <Label>Klasifikasi Kasus</Label>
                        <Select value={caseClass} onValueChange={setCaseClass}>
                            <SelectTrigger className="mt-1 w-full">
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                                {LEPTO_CASE_CLASSES.map((c) => (
                                    <SelectItem key={c} value={c}>
                                        {LEPTO_CASE_CLASS_LABEL[c]}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>
                    <label className="flex items-center gap-2 self-end rounded-[var(--radius-control)] border border-[var(--border)] px-3 py-2.5 text-[12.5px]">
                        <input
                            type="checkbox"
                            className="size-3.5 accent-[var(--accent)]"
                            checked={isKlbAlert}
                            onChange={(e) => setIsKlbAlert(e.target.checked)}
                        />
                        Tandai KLB / Bencana (Alert WA 24 jam)
                    </label>
                    <div className="md:col-span-3">
                        <Label htmlFor="clinicalNotes">
                            Catatan Klinis / Konfirmasi Diagnosis
                        </Label>
                        <Textarea
                            id="clinicalNotes"
                            className="mt-1 min-h-[72px]"
                            value={clinicalNotes}
                            onChange={(e) => setClinicalNotes(e.target.value)}
                        />
                    </div>
                </div>
            </section>

            <div className="flex flex-wrap items-center justify-end gap-2 pb-4">
                {reportId ? (
                    <Button
                        type="button"
                        disabled={pending}
                        onClick={() =>
                            submit(
                                initial?.sourceType ? 'SUBMIT' : 'DRAFT',
                            )
                        }
                    >
                        {pending ? (
                            <Loader2
                                className="size-4 animate-spin"
                                aria-hidden
                            />
                        ) : (
                            <Save className="size-4" aria-hidden />
                        )}
                        Simpan Perubahan
                    </Button>
                ) : (
                    <>
                        <Button
                            type="button"
                            variant="outline"
                            disabled={pending}
                            onClick={() => submit('DRAFT')}
                        >
                            {pending ? (
                                <Loader2
                                    className="size-4 animate-spin"
                                    aria-hidden
                                />
                            ) : (
                                <Save className="size-4" aria-hidden />
                            )}
                            Simpan Draf
                        </Button>
                        <Button
                            type="button"
                            disabled={pending}
                            onClick={() => submit('SUBMIT')}
                        >
                            {pending ? (
                                <Loader2
                                    className="size-4 animate-spin"
                                    aria-hidden
                                />
                            ) : (
                                <Send className="size-4" aria-hidden />
                            )}
                            Kirim Laporan
                        </Button>
                    </>
                )}
            </div>
        </div>
    );
}
