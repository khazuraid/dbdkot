'use client';

import {
    Building2,
    CheckCircle2,
    ChevronDown,
    Loader2,
    Lock,
    MapPin,
    Save,
    Send,
    Stethoscope,
    User,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState, useTransition } from 'react';
import { toast } from 'sonner';
import { checkDuplicateNikAction } from '@/app/(dashboard)/laporan/baru/actions';
import type {
    HospitalOption,
    KelurahanOption,
} from '@/app/(dashboard)/laporan/baru/report-form';
import { InputErrorBanner } from '@/components/ai/input-error-banner';
import { SmartTriageBanner } from '@/components/ai/smart-triage-banner';
import { WilayahCascadingSelect } from '@/components/geo/wilayah-cascading-select';
import { Panel } from '@/components/shell/page';
import { Button } from '@/components/ui/button';
import { DateField } from '@/components/ui/date-field';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
    calculateAgeFromBirthDate,
    DISCHARGE_STATUS_LABEL,
    DISCHARGE_STATUSES,
    normalizeRtRw,
    toDateIsoJakarta,
} from '@/lib/domain/form-contracts';
import type { ReportDetail } from '@/lib/domain/report-detail';
import {
    CASE_TYPE_LABEL,
    formatEpisodeLabel,
    type ReportStatus,
    STATUS_LABEL,
} from '@/lib/domain/report-labels';
import { cn } from '@/lib/utils';
import { updateDraftReportAction } from '../actions';

const BIRTH_START_MONTH = new Date(1900, 0);

function toSafeIsoDate(d: Date | string | null | undefined): string {
    if (!d) return '';
    return toDateIsoJakarta(d);
}

export function EditReportForm({
    report,
    kelurahanOptions,
    hospitalOptions = [],
    actorRole,
}: {
    report: ReportDetail;
    kelurahanOptions: KelurahanOption[];
    hospitalOptions?: HospitalOption[];
    actorRole?: string;
}) {
    const router = useRouter();
    const [isSaving, startSave] = useTransition();
    const [formError, setFormError] = useState<string | null>(null);
    const [isDraftState, setIsDraftState] = useState(report.status === 'DRAFT');
    const [nikValue, setNikValue] = useState(
        report.patient.nik === '—' ||
            report.patient.nik === '[TIDAK DAPAT DIDEKRIPSI]'
            ? ''
            : report.patient.nik,
    );
    const [nikCheckState, setNikCheckState] = useState<{
        nik: string;
        admissionDate: string;
        message: string | null;
        reinfection?: boolean;
        nextEpisodeNumber?: number;
        previousEpisodes?: Array<{
            reportNumber: string;
            episodeNumber: number;
            admissionDate: string;
            caseType: string;
            status: ReportStatus;
            facilityName: string | null;
        }>;
    } | null>(null);
    const [checkingNikFor, setCheckingNikFor] = useState<string | null>(null);

    const isHospitalActor = actorRole === 'RUMAH_SAKIT';
    const [sourceType, setSourceType] = useState<'RS' | 'PUSKESMAS_POLI'>(
        report.sourceType === 'PUSKESMAS_POLI' ? 'PUSKESMAS_POLI' : 'RS',
    );
    const [hospitalSelect, setHospitalSelect] = useState<string>(() => {
        if (report.sourceInstitutionId) return report.sourceInstitutionId;
        if (report.sourceFacilityName) return 'MANUAL';
        return hospitalOptions.length === 0 ? 'MANUAL' : '';
    });
    const [manualFacilityName, setManualFacilityName] = useState(
        report.sourceFacilityName ?? '',
    );

    const [birthDate, setBirthDate] = useState<string>(() =>
        toSafeIsoDate(report.patient.birthDate),
    );
    const [symptomOnsetDate, setSymptomOnsetDate] = useState<string>(() =>
        toSafeIsoDate(report.symptomOnsetDate),
    );
    const [admissionDate, setAdmissionDate] = useState<string>(() =>
        toSafeIsoDate(report.admissionDate),
    );
    const [diagnosisDate, setDiagnosisDate] = useState<string>(() =>
        toSafeIsoDate(report.diagnosisDate),
    );
    const [dischargeDate, setDischargeDate] = useState<string>(() =>
        toSafeIsoDate(report.dischargeDate),
    );
    const [dischargeStatus, setDischargeStatus] = useState<string>(() => {
        const raw = (report.dischargeStatus ?? '').trim();
        if ((DISCHARGE_STATUSES as readonly string[]).includes(raw)) return raw;
        const lower = raw.toLowerCase();
        if (
            lower.includes('meninggal') ||
            lower.includes('wafat') ||
            lower.includes('dead')
        ) {
            return 'MENINGGAL';
        }
        if (lower.includes('rujuk')) return 'DIRUJUK';
        if (lower.includes('paksa') || lower.includes('aps'))
            return 'PULANG_PAKSA';
        if (lower.includes('dirawat')) return 'MASIH_DIRAWAT';
        if (lower.includes('sembuh') || lower.includes('pulang'))
            return 'PULANG_SEMBUH';
        return '';
    });

    const initialKelNorm = (report.kelurahan ?? '').trim().toLowerCase();
    const initialKelIdx = initialKelNorm
        ? kelurahanOptions.findIndex(
              (k) => k.name.trim().toLowerCase() === initialKelNorm,
          )
        : -1;
    const initialOutsideCity =
        Boolean(
            report.kota && report.kota.trim().toLowerCase() !== 'kota cirebon',
        ) ||
        (Boolean(report.kelurahan?.trim()) && initialKelIdx < 0);

    const [isOutsideCity, setIsOutsideCity] = useState(initialOutsideCity);
    const [selectedPreset, setSelectedPreset] = useState(() =>
        !initialOutsideCity && initialKelIdx >= 0 ? String(initialKelIdx) : '',
    );
    const [kelurahan, setKelurahan] = useState(report.kelurahan ?? '');
    const [kecamatan, setKecamatan] = useState(report.kecamatan ?? '');
    const [kota, setKota] = useState(report.kota ?? 'Kota Cirebon');
    const [provinsi, setProvinsi] = useState(report.provinsi ?? 'Jawa Barat');
    const [rw, setRw] = useState(normalizeRtRw(report.rw) ?? report.rw ?? '');
    const [rt, setRt] = useState(normalizeRtRw(report.rt) ?? report.rt ?? '');
    const [manualRtRw, setManualRtRw] = useState(() => {
        const kelNorm = (report.kelurahan ?? '').trim().toLowerCase();
        const matched = kelNorm
            ? kelurahanOptions.find(
                  (k) => k.name.trim().toLowerCase() === kelNorm,
              )
            : undefined;
        const counts = matched?.rtCountsByRw;
        if (!Array.isArray(counts) || counts.length === 0) return false;
        const rwRaw = (report.rw ?? '').trim();
        const rtRaw = (report.rt ?? '').trim();
        if (!rwRaw && !rtRaw) return false;
        if (rwRaw && !/^\d+$/.test(rwRaw)) return true;
        if (rtRaw && !/^\d+$/.test(rtRaw)) return true;
        const rwNum = rwRaw ? parseInt(rwRaw, 10) : 0;
        if (rwNum < 1 || rwNum > counts.length) return true;
        const maxRt = counts[rwNum - 1] ?? 0;
        const rtNum = rtRaw ? parseInt(rtRaw, 10) : 0;
        return rtRaw !== '' && (rtNum < 1 || rtNum > maxRt);
    });

    const birthEndMonth = useMemo(() => new Date(), []);

    const computedAge = useMemo(() => {
        if (!birthDate) return report.patient.age;
        return calculateAgeFromBirthDate(birthDate).years;
    }, [birthDate, report.patient.age]);

    const cleanedNikValue = nikValue.trim().replace(/[\s_-]/g, '');
    const isValid16Nik = /^\d{16}$/.test(cleanedNikValue);
    useEffect(() => {
        if (!isValid16Nik) return;
        let cancelled = false;
        const targetNik = cleanedNikValue;
        const targetAdm = admissionDate;
        const timer = window.setTimeout(async () => {
            setCheckingNikFor(targetNik);
            try {
                const res = await checkDuplicateNikAction(
                    targetNik,
                    report.id,
                    targetAdm || undefined,
                );
                if (!cancelled) {
                    if (res.duplicate) {
                        setNikCheckState({
                            nik: targetNik,
                            admissionDate: targetAdm,
                            message: res.message,
                        });
                    } else {
                        setNikCheckState({
                            nik: targetNik,
                            admissionDate: targetAdm,
                            message: null,
                            reinfection: res.reinfection,
                            nextEpisodeNumber: res.nextEpisodeNumber,
                            previousEpisodes: res.previousEpisodes,
                        });
                    }
                }
            } catch {
                if (!cancelled) {
                    setNikCheckState({
                        nik: targetNik,
                        admissionDate: targetAdm,
                        message: null,
                    });
                }
            } finally {
                if (!cancelled) setCheckingNikFor(null);
            }
        }, 300);
        return () => {
            cancelled = true;
            window.clearTimeout(timer);
        };
    }, [isValid16Nik, cleanedNikValue, admissionDate, report.id]);

    const duplicateNikMsg =
        isValid16Nik &&
        nikCheckState?.nik === cleanedNikValue &&
        nikCheckState?.admissionDate === admissionDate
            ? nikCheckState.message
            : null;
    const nikReinfectionInfo =
        isValid16Nik &&
        !duplicateNikMsg &&
        nikCheckState?.nik === cleanedNikValue &&
        nikCheckState?.admissionDate === admissionDate &&
        nikCheckState.reinfection &&
        nikCheckState.nextEpisodeNumber
            ? {
                  nextEpisodeNumber: nikCheckState.nextEpisodeNumber,
                  previousEpisodes: nikCheckState.previousEpisodes ?? [],
              }
            : null;
    const checkingNik = isValid16Nik && checkingNikFor === cleanedNikValue;

    const matchedKelurahan = useMemo(() => {
        const norm = kelurahan.trim().toLowerCase();
        if (!norm) return null;
        return (
            kelurahanOptions.find(
                (k) => k.name.trim().toLowerCase() === norm,
            ) ?? null
        );
    }, [kelurahan, kelurahanOptions]);

    const activeRtCounts = useMemo(() => {
        const arr = matchedKelurahan?.rtCountsByRw;
        return Array.isArray(arr) && arr.length > 0 ? arr : null;
    }, [matchedKelurahan]);

    const useStructuredRtRw = Boolean(activeRtCounts) && !manualRtRw;
    const maxRtForSelectedRw = useMemo(() => {
        if (!activeRtCounts || !/^\d+$/.test(rw.trim())) return 0;
        const idx = parseInt(rw.trim(), 10) - 1;
        return idx >= 0 && idx < activeRtCounts.length
            ? (activeRtCounts[idx] ?? 0)
            : 0;
    }, [activeRtCounts, rw]);

    const lockInCityDomicile = !isOutsideCity && kelurahanOptions.length > 0;

    const handleApplyPreset = (idxStr: string) => {
        setSelectedPreset(idxStr);
        setManualRtRw(false);
        if (!idxStr) {
            setKelurahan('');
            setKecamatan('');
            setKota('Kota Cirebon');
            setProvinsi('Jawa Barat');
            setRw('');
            setRt('');
            return;
        }
        const opt = kelurahanOptions[Number(idxStr)];
        if (!opt) return;
        setKelurahan(opt.name);
        setKecamatan(opt.kecamatan);
        setKota(opt.kota);
        setProvinsi(opt.provinsi);
        setRw('');
        setRt('');
    };

    const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        if (duplicateNikMsg) {
            setFormError(duplicateNikMsg);
            toast.error(duplicateNikMsg);
            return;
        }
        const formEl = e.currentTarget;
        const formData = new FormData(formEl);
        formData.set('isDraft', isDraftState ? 'true' : 'false');
        formData.set('patientBirthDate', birthDate);
        formData.set('patientAge', String(computedAge));
        formData.set('symptomOnsetDate', symptomOnsetDate);
        formData.set('admissionDate', admissionDate);
        formData.set('diagnosisDate', diagnosisDate);
        formData.set(
            'dischargeDate',
            dischargeStatus === 'MASIH_DIRAWAT' ? '' : dischargeDate,
        );
        formData.set('dischargeStatus', dischargeStatus);
        formData.set('kelurahan', kelurahan);
        formData.set('kecamatan', kecamatan);
        formData.set('kota', kota);
        formData.set('provinsi', provinsi);
        formData.set('rw', rw);
        formData.set('rt', rt);

        if (!isHospitalActor) {
            formData.set('sourceType', sourceType);
            if (sourceType === 'RS') {
                if (hospitalSelect && hospitalSelect !== 'MANUAL') {
                    formData.set('sourceInstitutionId', hospitalSelect);
                    const found = hospitalOptions.find(
                        (h) => h.id === hospitalSelect,
                    );
                    formData.set('sourceFacilityName', found?.name ?? '');
                } else {
                    formData.set('sourceInstitutionId', '');
                    formData.set(
                        'sourceFacilityName',
                        manualFacilityName.trim(),
                    );
                }
            } else {
                formData.set('sourceInstitutionId', '');
                formData.set('sourceFacilityName', '');
            }
        }

        setFormError(null);
        startSave(async () => {
            const res = await updateDraftReportAction(report.id, formData);
            if (res.ok) {
                toast.success(
                    isDraftState
                        ? 'Laporan berhasil diperbarui dan disimpan sebagai draf.'
                        : 'Laporan berhasil diperbarui dan dikirim ke surveilans.',
                );
                router.push(`/laporan/${report.id}`);
            } else {
                setFormError(res.error || 'Gagal menyimpan perubahan');
                toast.error(res.error || 'Gagal menyimpan perubahan');
            }
        });
    };

    return (
        <form onSubmit={handleSubmit} className="space-y-6">
            <InputErrorBanner
                module="DBD"
                entityId={report.id}
                kelurahanOptions={kelurahanOptions}
                values={{
                    patientNik: nikValue,
                    patientName: report.patient.name,
                    patientAge: computedAge,
                    patientGender: report.patient.gender,
                    patientBirthDate: birthDate,
                    symptomOnsetDate,
                    admissionDate,
                    diagnosisDate,
                    dischargeDate,
                    kelurahan,
                    kecamatan,
                    kota,
                    rt,
                    rw,
                }}
                onApplyFix={(fix) => {
                    if (fix.field === 'kecamatan') setKecamatan(String(fix.value));
                    if (fix.field === 'patientBirthDate') setBirthDate(String(fix.value));
                }}
            />
            <SmartTriageBanner
                module="DBD"
                excludeReportId={report.id}
                values={{
                    patientNik: nikValue,
                    patientName: report.patient.name,
                    kelurahan,
                    admissionDate,
                    caseType: report.caseType,
                    plateletCount: report.plateletCount,
                    hematocrit: report.hematocrit,
                }}
                onApplyRouting={(kel, kec) => {
                    setKelurahan(kel);
                    if (kec) setKecamatan(kec);
                }}
            />
            {formError && (
                <div className="rounded-[var(--radius-control)] border border-rose-500/30 bg-rose-500/10 p-3.5 text-xs text-rose-700 dark:text-rose-400">
                    {formError}
                </div>
            )}

            {/* Sumber Pelaporan Kasus */}
            <Panel
                padded
                title={
                    <span className="flex items-center gap-2">
                        <Building2 className="size-4 text-[var(--accent)]" />
                        <span>Sumber Pelaporan Kasus</span>
                    </span>
                }
            >
                {isHospitalActor ? (
                    <div className="flex items-center justify-between gap-3 rounded-xl border border-sky-500/40 bg-sky-500/8 p-3.5">
                        <div className="flex items-center gap-3">
                            <Building2 className="size-5 text-sky-600 dark:text-sky-400" />
                            <div>
                                <p className="text-[13.5px] font-semibold text-foreground">
                                    {report.sourceFacilityName ??
                                        report.institutionName ??
                                        'Rumah Sakit'}
                                </p>
                                <p className="text-[11.5px] text-muted-foreground">
                                    KDRS Rumah Sakit (terkunci sesuai akun RS)
                                </p>
                            </div>
                        </div>
                        <Lock className="size-4 text-muted-foreground" />
                    </div>
                ) : (
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <div className="space-y-1.5">
                            <Label htmlFor="sourceTypeSelect">
                                Jenis Sumber Pelaporan
                            </Label>
                            <div className="relative">
                                <select
                                    id="sourceTypeSelect"
                                    value={sourceType}
                                    onChange={(e) =>
                                        setSourceType(
                                            e.target.value as
                                                'RS' | 'PUSKESMAS_POLI',
                                        )
                                    }
                                    className="h-[var(--control-height)] w-full appearance-none rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-3 text-[13px] text-foreground outline-none focus-visible:border-[var(--accent)]"
                                >
                                    <option value="PUSKESMAS_POLI">
                                        Puskesmas (Poli / IGD)
                                    </option>
                                    <option value="RS">
                                        Sumber Rumah Sakit (RS)
                                    </option>
                                </select>
                                <ChevronDown className="pointer-events-none absolute top-1/2 right-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
                            </div>
                        </div>

                        {sourceType === 'RS' && (
                            <div className="space-y-2">
                                {hospitalOptions.length > 0 && (
                                    <div className="space-y-1.5">
                                        <Label htmlFor="hospitalSelect">
                                            Pilih Rumah Sakit Sumber
                                        </Label>
                                        <div className="relative">
                                            <select
                                                id="hospitalSelect"
                                                value={hospitalSelect}
                                                onChange={(e) =>
                                                    setHospitalSelect(
                                                        e.target.value,
                                                    )
                                                }
                                                className="h-[var(--control-height)] w-full appearance-none rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-3 text-[13px] text-foreground outline-none focus-visible:border-[var(--accent)]"
                                            >
                                                <option value="">
                                                    — Pilih Rumah Sakit —
                                                </option>
                                                {hospitalOptions.map((h) => (
                                                    <option
                                                        key={h.id}
                                                        value={h.id}
                                                    >
                                                        {h.name}
                                                    </option>
                                                ))}
                                                <option value="MANUAL">
                                                    Lainnya / Ketik manual
                                                </option>
                                            </select>
                                            <ChevronDown className="pointer-events-none absolute top-1/2 right-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
                                        </div>
                                    </div>
                                )}
                                {(hospitalSelect === 'MANUAL' ||
                                    hospitalOptions.length === 0) && (
                                    <div className="space-y-1.5">
                                        <Label htmlFor="manualFacilityName">
                                            Nama Rumah Sakit (Ketik Manual)
                                        </Label>
                                        <Input
                                            id="manualFacilityName"
                                            value={manualFacilityName}
                                            onChange={(e) =>
                                                setManualFacilityName(
                                                    e.target.value,
                                                )
                                            }
                                            placeholder="Contoh: RS Mitra Plumbon"
                                        />
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                )}
            </Panel>

            {/* Bagian 1: Identitas Pasien */}
            <Panel
                padded
                title={
                    <span className="flex items-center gap-2">
                        <User className="size-4 text-[var(--accent)]" />
                        <span>Identitas Pasien Terlindungi (PII)</span>
                    </span>
                }
            >
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    <div className="space-y-1.5 sm:col-span-2">
                        <Label htmlFor="patientName">
                            Nama Lengkap Pasien *
                        </Label>
                        <Input
                            id="patientName"
                            name="patientName"
                            defaultValue={report.patient.name}
                            required
                        />
                    </div>

                    <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                            <Label htmlFor="patientNik">
                                NIK Pasien (Opsional, 16 digit)
                            </Label>
                            {checkingNik ? (
                                <span className="text-[11px] text-muted-foreground">
                                    Memeriksa NIK…
                                </span>
                            ) : nikReinfectionInfo ? (
                                <span className="font-mono text-[11px] font-semibold text-violet-700 dark:text-violet-300">
                                    {formatEpisodeLabel(
                                        nikReinfectionInfo.nextEpisodeNumber,
                                    )}
                                </span>
                            ) : null}
                        </div>
                        <Input
                            id="patientNik"
                            name="patientNik"
                            value={nikValue}
                            onChange={(e) => setNikValue(e.target.value)}
                            maxLength={20}
                            placeholder="Kosongkan bila belum ada"
                            aria-invalid={Boolean(duplicateNikMsg)}
                            className={cn(
                                duplicateNikMsg &&
                                    'border-[var(--negative)] ring-2 ring-[var(--negative)]/20',
                            )}
                        />
                        {duplicateNikMsg && (
                            <p
                                role="alert"
                                className="text-[12px] text-[var(--negative)]"
                            >
                                {duplicateNikMsg}
                            </p>
                        )}
                        {nikReinfectionInfo && (
                            <div
                                role="status"
                                className="space-y-1 rounded-[var(--radius-control)] border border-violet-500/35 bg-violet-50/70 p-2 text-[11px] text-violet-950 dark:bg-violet-950/35 dark:text-violet-100"
                            >
                                <p className="font-semibold">
                                    Riwayat episode DBD sebelumnya (
                                    {formatEpisodeLabel(
                                        nikReinfectionInfo.nextEpisodeNumber,
                                    )}
                                    ):
                                </p>
                                {nikReinfectionInfo.previousEpisodes.map(
                                    (ep) => (
                                        <p key={ep.reportNumber}>
                                            • Ke-{ep.episodeNumber}:{' '}
                                            <span className="font-mono">
                                                {ep.reportNumber}
                                            </span>{' '}
                                            ({ep.admissionDate} ·{' '}
                                            {CASE_TYPE_LABEL[ep.caseType] ??
                                                ep.caseType}{' '}
                                            ·{' '}
                                            {STATUS_LABEL[ep.status] ??
                                                ep.status}
                                            )
                                        </p>
                                    ),
                                )}
                            </div>
                        )}
                    </div>

                    <div className="space-y-1.5">
                        <Label htmlFor="patientGender">Jenis Kelamin *</Label>
                        <div className="relative">
                            <select
                                id="patientGender"
                                name="patientGender"
                                defaultValue={report.patient.gender}
                                className="h-[var(--control-height)] w-full appearance-none rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-3 text-[13px] text-foreground outline-none focus-visible:border-[var(--accent)]"
                            >
                                <option value="L">Laki-laki (L)</option>
                                <option value="P">Perempuan (P)</option>
                            </select>
                            <ChevronDown className="pointer-events-none absolute top-1/2 right-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
                        </div>
                    </div>

                    <div className="space-y-1.5">
                        <Label htmlFor="patientBirthDate">Tanggal Lahir</Label>
                        <DateField
                            id="patientBirthDate"
                            value={birthDate}
                            onChange={setBirthDate}
                            captionLayout="dropdown"
                            startMonth={BIRTH_START_MONTH}
                            endMonth={birthEndMonth}
                            placeholder="Pilih tanggal lahir"
                        />
                    </div>

                    <div className="space-y-1.5">
                        <Label htmlFor="patientAge">
                            Umur (Otomatis Tahun)
                        </Label>
                        <Input
                            id="patientAge"
                            readOnly
                            tabIndex={-1}
                            value={String(computedAge)}
                            className="cursor-not-allowed bg-[var(--raised)]/65 font-mono tabular-nums"
                        />
                    </div>

                    <div className="space-y-1.5 sm:col-span-2">
                        <Label htmlFor="patientAddress">
                            Alamat Lengkap Domisili *
                        </Label>
                        <Input
                            id="patientAddress"
                            name="patientAddress"
                            defaultValue={report.patient.address}
                            required
                        />
                    </div>

                    <div className="space-y-1.5">
                        <Label htmlFor="phoneNumber">
                            Nomor Telepon / WhatsApp
                        </Label>
                        <Input
                            id="phoneNumber"
                            name="phoneNumber"
                            defaultValue={
                                report.patient.phone === '—'
                                    ? ''
                                    : report.patient.phone
                            }
                            placeholder="Contoh: 08123456789"
                        />
                    </div>
                </div>
            </Panel>

            {/* Bagian 2: Wilayah & Lokasi */}
            <Panel
                padded
                title={
                    <span className="flex items-center gap-2">
                        <MapPin className="size-4 text-[var(--accent)]" />
                        <span>Domisili & Wilayah Penugasan PE</span>
                    </span>
                }
            >
                <div className="space-y-4">
                    <div className="space-y-1.5">
                        <Label className="text-[12.5px] font-semibold">
                            Cakupan Wilayah Domisili
                        </Label>
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                            <button
                                type="button"
                                onClick={() => {
                                    if (!isOutsideCity) return;
                                    setIsOutsideCity(false);
                                    setManualRtRw(false);
                                    setSelectedPreset('');
                                    setKelurahan('');
                                    setKecamatan('');
                                    setKota('Kota Cirebon');
                                    setProvinsi('Jawa Barat');
                                    setRw('');
                                    setRt('');
                                }}
                                className={cn(
                                    'h-9 cursor-pointer rounded-[var(--radius-control)] border px-3 text-[12.5px] font-medium transition-colors',
                                    !isOutsideCity
                                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                                        : 'border-[var(--border)] bg-[var(--surface)] text-muted-foreground hover:text-foreground',
                                )}
                            >
                                Dalam Wilayah (Kota Cirebon)
                            </button>
                            <button
                                type="button"
                                onClick={() => {
                                    if (isOutsideCity) return;
                                    setIsOutsideCity(true);
                                    setManualRtRw(true);
                                    setSelectedPreset('');
                                    setKelurahan('');
                                    setKecamatan('');
                                    setKota('');
                                    setProvinsi('');
                                    setRw('');
                                    setRt('');
                                }}
                                className={cn(
                                    'h-9 cursor-pointer rounded-[var(--radius-control)] border px-3 text-[12.5px] font-medium transition-colors',
                                    isOutsideCity
                                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                                        : 'border-[var(--border)] bg-[var(--surface)] text-muted-foreground hover:text-foreground',
                                )}
                            >
                                Luar Wilayah / Lintas Kota
                            </button>
                        </div>
                    </div>

                    {isOutsideCity ? (
                        <div className="space-y-2 rounded-xl border border-[var(--border)] bg-[var(--raised)]/45 p-3.5">
                            <Label className="text-[12.5px] font-semibold">
                                Pilih Wilayah Administratif Indonesia (Luar
                                Wilayah)
                            </Label>
                            <WilayahCascadingSelect
                                maxLevel="kota"
                                initialSelection={{
                                    provinsi,
                                    kota,
                                }}
                                onSelect={(sel) => {
                                    setProvinsi(sel.provinsi ?? '');
                                    setKota(sel.kota ?? '');
                                }}
                            />
                        </div>
                    ) : (
                        kelurahanOptions.length > 0 && (
                            <div className="space-y-1.5 rounded-xl border border-[var(--border)] bg-[var(--raised)]/45 p-3.5">
                                <Label
                                    htmlFor="kelurahanPreset"
                                    className="text-[12.5px] font-semibold"
                                >
                                    Pilih Kelurahan Domisili (Kota Cirebon){' '}
                                    <span
                                        className="text-[var(--negative)]"
                                        aria-hidden
                                    >
                                        *
                                    </span>
                                </Label>
                                <div className="relative">
                                    <select
                                        id="kelurahanPreset"
                                        value={selectedPreset}
                                        onChange={(e) =>
                                            handleApplyPreset(e.target.value)
                                        }
                                        className="h-[var(--control-height)] w-full appearance-none rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] pr-9 pl-3 text-[13px] text-foreground outline-none focus-visible:border-[var(--accent)]"
                                    >
                                        <option value="">
                                            — Pilih kelurahan terdaftar (Kota
                                            Cirebon) —
                                        </option>
                                        {kelurahanOptions.map((k, idx) => (
                                            <option
                                                key={`${k.name}-${k.kecamatan}`}
                                                value={idx}
                                            >
                                                {k.name} · Kec. {k.kecamatan} (
                                                {k.kota})
                                            </option>
                                        ))}
                                    </select>
                                    <ChevronDown className="pointer-events-none absolute top-1/2 right-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
                                </div>
                                <p className="text-[11.5px] text-muted-foreground">
                                    Kelurahan, Kecamatan, Kota, dan Provinsi
                                    terisi otomatis sesuai kelurahan yang
                                    dipilih.
                                </p>
                            </div>
                        )
                    )}

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                        <div className="space-y-1.5">
                            <Label htmlFor="kelurahan">Kelurahan *</Label>
                            <Input
                                id="kelurahan"
                                name="kelurahan"
                                value={kelurahan}
                                readOnly={lockInCityDomicile}
                                tabIndex={lockInCityDomicile ? -1 : undefined}
                                aria-readonly={lockInCityDomicile || undefined}
                                placeholder={
                                    lockInCityDomicile
                                        ? 'Otomatis dari pilihan kelurahan'
                                        : undefined
                                }
                                onChange={(e) => setKelurahan(e.target.value)}
                                className={
                                    lockInCityDomicile
                                        ? 'pointer-events-none cursor-not-allowed bg-[var(--raised)] text-muted-foreground opacity-75'
                                        : undefined
                                }
                                required
                            />
                        </div>

                        <div className="space-y-1.5">
                            <Label htmlFor="kecamatan">Kecamatan *</Label>
                            <Input
                                id="kecamatan"
                                name="kecamatan"
                                value={kecamatan}
                                readOnly={lockInCityDomicile}
                                tabIndex={lockInCityDomicile ? -1 : undefined}
                                aria-readonly={lockInCityDomicile || undefined}
                                placeholder={
                                    lockInCityDomicile
                                        ? 'Otomatis dari pilihan kelurahan'
                                        : undefined
                                }
                                onChange={(e) => setKecamatan(e.target.value)}
                                className={
                                    lockInCityDomicile
                                        ? 'pointer-events-none cursor-not-allowed bg-[var(--raised)] text-muted-foreground opacity-75'
                                        : undefined
                                }
                                required
                            />
                        </div>

                        <div className="space-y-1.5">
                            <Label htmlFor="kota">Kota / Kabupaten *</Label>
                            <Input
                                id="kota"
                                name="kota"
                                value={kota}
                                readOnly={lockInCityDomicile}
                                tabIndex={lockInCityDomicile ? -1 : undefined}
                                aria-readonly={lockInCityDomicile || undefined}
                                onChange={(e) => setKota(e.target.value)}
                                className={
                                    lockInCityDomicile
                                        ? 'pointer-events-none cursor-not-allowed bg-[var(--raised)] text-muted-foreground opacity-75'
                                        : undefined
                                }
                                required
                            />
                        </div>

                        <div className="space-y-1.5">
                            <Label htmlFor="provinsi">Provinsi *</Label>
                            <Input
                                id="provinsi"
                                name="provinsi"
                                value={provinsi}
                                readOnly={lockInCityDomicile}
                                tabIndex={lockInCityDomicile ? -1 : undefined}
                                aria-readonly={lockInCityDomicile || undefined}
                                onChange={(e) => setProvinsi(e.target.value)}
                                className={
                                    lockInCityDomicile
                                        ? 'pointer-events-none cursor-not-allowed bg-[var(--raised)] text-muted-foreground opacity-75'
                                        : undefined
                                }
                                required
                            />
                        </div>

                        {useStructuredRtRw && activeRtCounts ? (
                            <>
                                <div className="space-y-1.5">
                                    <div className="flex items-center justify-between">
                                        <Label htmlFor="rwSelect">RW</Label>
                                        <button
                                            type="button"
                                            onClick={() => setManualRtRw(true)}
                                            className="text-[11px] text-[var(--accent)] hover:underline"
                                        >
                                            Manual
                                        </button>
                                    </div>
                                    <div className="relative">
                                        <select
                                            id="rwSelect"
                                            value={rw}
                                            onChange={(e) => {
                                                setRw(e.target.value);
                                                setRt('');
                                            }}
                                            className="h-[var(--control-height)] w-full appearance-none rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-3 font-mono text-[13px] text-foreground tabular-nums outline-none focus-visible:border-[var(--accent)]"
                                        >
                                            <option value="">
                                                — Pilih RW —
                                            </option>
                                            {activeRtCounts.map((rtMax, i) => {
                                                const code = String(
                                                    i + 1,
                                                ).padStart(3, '0');
                                                return (
                                                    <option
                                                        key={code}
                                                        value={code}
                                                    >
                                                        RW {code} ({rtMax} RT)
                                                    </option>
                                                );
                                            })}
                                        </select>
                                        <ChevronDown className="pointer-events-none absolute top-1/2 right-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
                                    </div>
                                </div>

                                <div className="space-y-1.5">
                                    <Label htmlFor="rtSelect">RT</Label>
                                    <div className="relative">
                                        <select
                                            id="rtSelect"
                                            value={rt}
                                            disabled={maxRtForSelectedRw <= 0}
                                            onChange={(e) =>
                                                setRt(e.target.value)
                                            }
                                            className="h-[var(--control-height)] w-full appearance-none rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-3 font-mono text-[13px] text-foreground tabular-nums outline-none focus-visible:border-[var(--accent)] disabled:bg-[var(--raised)]/60"
                                        >
                                            <option value="">
                                                {maxRtForSelectedRw > 0
                                                    ? '— Pilih RT —'
                                                    : '— Pilih RW dahulu —'}
                                            </option>
                                            {Array.from(
                                                { length: maxRtForSelectedRw },
                                                (_, i) => {
                                                    const code = String(
                                                        i + 1,
                                                    ).padStart(3, '0');
                                                    return (
                                                        <option
                                                            key={code}
                                                            value={code}
                                                        >
                                                            RT {code}
                                                        </option>
                                                    );
                                                },
                                            )}
                                        </select>
                                        <ChevronDown className="pointer-events-none absolute top-1/2 right-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
                                    </div>
                                </div>
                            </>
                        ) : (
                            <>
                                <div className="space-y-1.5">
                                    <div className="flex items-center justify-between">
                                        <Label htmlFor="rw">RW</Label>
                                        {activeRtCounts && manualRtRw && (
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setManualRtRw(false);
                                                    setRw('');
                                                    setRt('');
                                                }}
                                                className="text-[11px] text-[var(--accent)] hover:underline"
                                            >
                                                Dropdown
                                            </button>
                                        )}
                                    </div>
                                    <Input
                                        id="rw"
                                        value={rw}
                                        onChange={(e) => setRw(e.target.value)}
                                        placeholder="Contoh: 005"
                                    />
                                </div>

                                <div className="space-y-1.5">
                                    <Label htmlFor="rt">RT</Label>
                                    <Input
                                        id="rt"
                                        value={rt}
                                        onChange={(e) => setRt(e.target.value)}
                                        placeholder="Contoh: 003"
                                    />
                                </div>
                            </>
                        )}

                        <div className="space-y-1.5">
                            <Label htmlFor="latitude">
                                Latitude (Opsional)
                            </Label>
                            <Input
                                id="latitude"
                                name="latitude"
                                defaultValue={report.latitude ?? ''}
                                placeholder="-6.72145"
                            />
                        </div>

                        <div className="space-y-1.5">
                            <Label htmlFor="longitude">
                                Longitude (Opsional)
                            </Label>
                            <Input
                                id="longitude"
                                name="longitude"
                                defaultValue={report.longitude ?? ''}
                                placeholder="108.556"
                            />
                        </div>
                    </div>
                </div>
            </Panel>

            {/* Bagian 3: Klinis & Laboratorium */}
            <Panel
                padded
                title={
                    <span className="flex items-center gap-2">
                        <Stethoscope className="size-4 text-[var(--accent)]" />
                        <span>Diagnosis Klinis & Hasil Lab</span>
                    </span>
                }
            >
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    <div className="space-y-1.5 sm:col-span-2 lg:col-span-4">
                        <Label htmlFor="caseType">
                            Klasifikasi Kasus Dengue *
                        </Label>
                        <div className="relative max-w-md">
                            <select
                                id="caseType"
                                name="caseType"
                                defaultValue={
                                    report.caseType === 'DHF'
                                        ? 'DENGUE'
                                        : report.caseType
                                }
                                className="h-[var(--control-height)] w-full appearance-none rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-3 text-[13px] font-medium text-foreground outline-none focus-visible:border-[var(--accent)]"
                            >
                                <option value="DENGUE">
                                    DBD (DHF / Demam Berdarah Dengue) —
                                    Terkonfirmasi
                                </option>
                                <option value="SUSPECTED_DENGUE">
                                    DD (Demam Dengue / Suspek) — Observasi
                                </option>
                                <option value="DSS">
                                    DSS (Dengue Shock Syndrome) — Kritis
                                </option>
                            </select>
                            <ChevronDown className="pointer-events-none absolute top-1/2 right-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
                        </div>
                    </div>

                    <div className="space-y-1.5">
                        <Label htmlFor="symptomOnsetDate">
                            Tanggal Mulai Sakit
                        </Label>
                        <DateField
                            id="symptomOnsetDate"
                            value={symptomOnsetDate}
                            onChange={setSymptomOnsetDate}
                            placeholder="Pilih tanggal mulai"
                        />
                    </div>

                    <div className="space-y-1.5">
                        <Label htmlFor="admissionDate">
                            Tanggal Masuk RS *
                        </Label>
                        <DateField
                            id="admissionDate"
                            value={admissionDate}
                            onChange={setAdmissionDate}
                            placeholder="Pilih tanggal masuk"
                        />
                    </div>

                    <div className="space-y-1.5">
                        <Label htmlFor="diagnosisDate">
                            Tanggal Tegak Diagnosa
                        </Label>
                        <DateField
                            id="diagnosisDate"
                            value={diagnosisDate}
                            onChange={setDiagnosisDate}
                            placeholder="Pilih tanggal diagnosa"
                        />
                    </div>

                    <div className="space-y-1.5">
                        <Label htmlFor="dischargeDate">Tanggal Keluar RS</Label>
                        <DateField
                            id="dischargeDate"
                            value={
                                dischargeStatus === 'MASIH_DIRAWAT'
                                    ? ''
                                    : dischargeDate
                            }
                            onChange={setDischargeDate}
                            disabled={dischargeStatus === 'MASIH_DIRAWAT'}
                            placeholder="Kosongkan bila dirawat"
                        />
                    </div>

                    <div className="space-y-1.5 sm:col-span-2 lg:col-span-2">
                        <Label htmlFor="dischargeStatus">
                            Status Keluar RS (Kepulangan)
                        </Label>
                        <div className="relative">
                            <select
                                id="dischargeStatus"
                                value={dischargeStatus}
                                onChange={(e) => {
                                    const next = e.target.value;
                                    setDischargeStatus(next);
                                    if (next === 'MASIH_DIRAWAT') {
                                        setDischargeDate('');
                                    }
                                }}
                                className="h-[var(--control-height)] w-full appearance-none rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-3 text-[13px] text-foreground outline-none focus-visible:border-[var(--accent)]"
                            >
                                <option value="">
                                    — Belum ditentukan / Tidak diketahui —
                                </option>
                                {DISCHARGE_STATUSES.map((st) => (
                                    <option key={st} value={st}>
                                        {DISCHARGE_STATUS_LABEL[st]}
                                    </option>
                                ))}
                            </select>
                            <ChevronDown className="pointer-events-none absolute top-1/2 right-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
                        </div>
                        {dischargeStatus &&
                            dischargeStatus !== 'MASIH_DIRAWAT' &&
                            !dischargeDate && (
                                <p className="text-[11.5px] text-[var(--warning)]">
                                    Disarankan mengisi Tanggal Keluar RS agar
                                    terekap pada Laporan Harian Kepulangan.
                                </p>
                            )}
                    </div>

                    <div className="space-y-1.5">
                        <Label htmlFor="plateletCount">
                            Trombosit Terakhir (sel/µL)
                        </Label>
                        <Input
                            id="plateletCount"
                            name="plateletCount"
                            type="number"
                            min={0}
                            max={2000000}
                            defaultValue={report.plateletCount ?? ''}
                            placeholder="Contoh: 85000"
                        />
                    </div>

                    <div className="space-y-1.5">
                        <Label htmlFor="hematocrit">Hematokrit (%)</Label>
                        <Input
                            id="hematocrit"
                            name="hematocrit"
                            type="number"
                            step="0.1"
                            min={0}
                            max={100}
                            defaultValue={report.hematocrit ?? ''}
                            placeholder="Contoh: 42.5"
                        />
                    </div>

                    <div className="space-y-1.5">
                        <Label htmlFor="ns1Result">NS1 Rapid Test</Label>
                        <div className="relative">
                            <select
                                id="ns1Result"
                                name="ns1Result"
                                defaultValue={
                                    report.dengueBlot ?? 'TIDAK_DIPERIKSA'
                                }
                                className="h-[var(--control-height)] w-full appearance-none rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-3 text-[13px] text-foreground outline-none focus-visible:border-[var(--accent)]"
                            >
                                <option value="TIDAK_DIPERIKSA">
                                    Tidak Diperiksa
                                </option>
                                <option value="POSITIF">Positif (+)</option>
                                <option value="NEGATIF">Negatif (-)</option>
                            </select>
                            <ChevronDown className="pointer-events-none absolute top-1/2 right-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
                        </div>
                    </div>

                    <div className="space-y-1.5">
                        <Label htmlFor="igmResult">Serologi IgM</Label>
                        <div className="relative">
                            <select
                                id="igmResult"
                                name="igmResult"
                                defaultValue={report.igm ?? 'TIDAK_DIPERIKSA'}
                                className="h-[var(--control-height)] w-full appearance-none rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-3 text-[13px] text-foreground outline-none focus-visible:border-[var(--accent)]"
                            >
                                <option value="TIDAK_DIPERIKSA">
                                    Tidak Diperiksa
                                </option>
                                <option value="POSITIF">Positif (+)</option>
                                <option value="NEGATIF">Negatif (-)</option>
                            </select>
                            <ChevronDown className="pointer-events-none absolute top-1/2 right-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
                        </div>
                    </div>

                    <div className="space-y-1.5">
                        <Label htmlFor="iggResult">Serologi IgG</Label>
                        <div className="relative">
                            <select
                                id="iggResult"
                                name="iggResult"
                                defaultValue={report.igg ?? 'TIDAK_DIPERIKSA'}
                                className="h-[var(--control-height)] w-full appearance-none rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-3 text-[13px] text-foreground outline-none focus-visible:border-[var(--accent)]"
                            >
                                <option value="TIDAK_DIPERIKSA">
                                    Tidak Diperiksa
                                </option>
                                <option value="POSITIF">Positif (+)</option>
                                <option value="NEGATIF">Negatif (-)</option>
                            </select>
                            <ChevronDown className="pointer-events-none absolute top-1/2 right-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
                        </div>
                    </div>

                    <div className="space-y-1.5 sm:col-span-2 lg:col-span-3">
                        <Label htmlFor="diagnosis">
                            Catatan Diagnosis / Komplikasi
                        </Label>
                        <Textarea
                            id="diagnosis"
                            name="diagnosis"
                            rows={2}
                            defaultValue={report.diagnosis ?? ''}
                            placeholder="Catatan klinis tambahan, tanda bahaya (warning signs), atau komorbid..."
                        />
                    </div>
                </div>
            </Panel>

            {/* Bagian 4: Status Alur Laporan */}
            <Panel
                padded
                title={
                    <span className="flex items-center gap-2">
                        <CheckCircle2
                            className="size-4 text-[var(--accent)]"
                            aria-hidden
                        />
                        <span>Bagian 4: Status Alur Laporan</span>
                    </span>
                }
            >
                <div className="space-y-3">
                    <p className="text-xs text-muted-foreground">
                        Pilih apakah laporan ini langsung diserahkan ke tim
                        surveilans (Puskesmas / Dinkes) atau disimpan sementara
                        sebagai Draf internal faskes Anda.
                    </p>

                    <div className="grid gap-3 sm:grid-cols-2">
                        <div
                            role="button"
                            tabIndex={0}
                            onClick={() => setIsDraftState(false)}
                            onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                    e.preventDefault();
                                    setIsDraftState(false);
                                }
                            }}
                            className={cn(
                                'flex cursor-pointer items-start gap-3 rounded-[var(--radius-control)] border p-3.5 transition-colors',
                                !isDraftState
                                    ? 'border-emerald-500 bg-emerald-500/10 text-emerald-950 ring-1 ring-emerald-500/30 dark:text-emerald-100'
                                    : 'border-border bg-card/50 text-foreground hover:bg-muted/50',
                            )}
                        >
                            <input
                                type="radio"
                                name="statusChoice"
                                checked={!isDraftState}
                                onChange={() => setIsDraftState(false)}
                                className="mt-0.5 size-4 accent-emerald-600"
                            />
                            <div className="space-y-1">
                                <div className="flex items-center gap-1.5 text-xs font-semibold">
                                    <Send className="size-3.5 text-emerald-600 dark:text-emerald-400" />
                                    <span>Terkirim ke Surveilans (Aktif)</span>
                                </div>
                                <p className="text-[11px] leading-relaxed text-muted-foreground">
                                    Laporan terkirim ke sistem surveilans
                                    terpadu. Setelah terkirim, notifikasi
                                    WhatsApp otomatis dikirim sesuai wilayah
                                    laporan ke Puskesmas terkait dan Dinkes
                                    untuk verifikasi serta penugasan PE.
                                </p>
                            </div>
                        </div>

                        <div
                            role="button"
                            tabIndex={0}
                            onClick={() => setIsDraftState(true)}
                            onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                    e.preventDefault();
                                    setIsDraftState(true);
                                }
                            }}
                            className={cn(
                                'flex cursor-pointer items-start gap-3 rounded-[var(--radius-control)] border p-3.5 transition-colors',
                                isDraftState
                                    ? 'border-amber-500 bg-amber-500/10 text-amber-950 ring-1 ring-amber-500/30 dark:text-amber-100'
                                    : 'border-border bg-card/50 text-foreground hover:bg-muted/50',
                            )}
                        >
                            <input
                                type="radio"
                                name="statusChoice"
                                checked={isDraftState}
                                onChange={() => setIsDraftState(true)}
                                className="mt-0.5 size-4 accent-amber-600"
                            />
                            <div className="space-y-1">
                                <div className="flex items-center gap-1.5 text-xs font-semibold">
                                    <Save className="size-3.5 text-amber-600 dark:text-amber-400" />
                                    <span>Simpan sebagai Draf</span>
                                </div>
                                <p className="text-[11px] leading-relaxed text-muted-foreground">
                                    Hanya disimpan di faskes Anda. Belum
                                    diteruskan ke puskesmas wilayah atau dinas
                                    kesehatan hingga Anda mengirimkannya.
                                </p>
                            </div>
                        </div>
                    </div>
                </div>
            </Panel>

            {/* Bottom Actions Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <Button asChild variant="ghost" size="sm">
                    <Link href={`/laporan/${report.id}`}>Batal</Link>
                </Button>

                <div className="flex flex-wrap items-center gap-2">
                    <Button
                        type="submit"
                        disabled={isSaving}
                        className={cn(
                            'gap-1.5 text-xs font-semibold shadow-xs',
                            isDraftState
                                ? 'bg-amber-600 text-white hover:bg-amber-700'
                                : 'bg-[var(--accent)] text-[var(--accent-ink)] hover:opacity-90',
                        )}
                    >
                        {isSaving ? (
                            <>
                                <Loader2 className="size-3.5 animate-spin" />
                                <span>Menyimpan Perubahan…</span>
                            </>
                        ) : isDraftState ? (
                            <>
                                <Save className="size-3.5" />
                                <span>Simpan sebagai Draf</span>
                            </>
                        ) : (
                            <>
                                <Send className="size-3.5" />
                                <span>Simpan & Kirim ke Surveilans</span>
                            </>
                        )}
                    </Button>
                </div>
            </div>
        </form>
    );
}
