'use client';

import type { PaghbtbReportDetail } from '@/lib/domain/paghbtb';
import {
    getPaghbtbAgentLabel,
    PAGHBTB_AGENT_CATEGORY_LABEL,
    PAGHBTB_ANTIVENOM_LABEL,
    PAGHBTB_BODY_AREA_TAGS,
    PAGHBTB_CARE_PLAN_LABEL,
    PAGHBTB_ENVENOMATION_LABEL,
    PAGHBTB_FIRST_AID_TAGS,
    PAGHBTB_MECHANISM_LABEL,
    PAGHBTB_OUTCOME_LABEL,
    PAGHBTB_SYMPTOM_TAGS,
} from '@/lib/domain/paghbtb-labels';

const BODY_MAP = new Map<string, string>(
    PAGHBTB_BODY_AREA_TAGS.map((t) => [t.key, t.label]),
);
const SYMPTOM_MAP = new Map<string, string>(
    PAGHBTB_SYMPTOM_TAGS.map((t) => [t.key, t.label]),
);
const FIRST_AID_MAP = new Map<string, string>(
    PAGHBTB_FIRST_AID_TAGS.map((t) => [t.key, t.label]),
);

function fmtDate(v?: Date | string | null, withTime = false): string {
    if (!v) return '-';
    const d = v instanceof Date ? v : new Date(v);
    if (Number.isNaN(d.getTime())) return '-';
    return new Intl.DateTimeFormat('id-ID', {
        timeZone: 'Asia/Jakarta',
        day: '2-digit',
        month: 'long',
        year: 'numeric',
        ...(withTime
            ? { hour: '2-digit', minute: '2-digit', hour12: false }
            : {}),
    }).format(d);
}

export function PaghbtbSummaryTab({ detail }: { detail: PaghbtbReportDetail }) {
    const ttl = [
        detail.patientBirthPlace || null,
        detail.patientBirthDate ? fmtDate(detail.patientBirthDate) : null,
    ]
        .filter(Boolean)
        .join(', ');

    const domicile = [
        detail.patientAddress,
        detail.rt || detail.rw
            ? `RT ${detail.rt || '-'}/RW ${detail.rw || '-'}`
            : null,
        detail.kelurahan ? `Kel. ${detail.kelurahan}` : null,
        detail.kecamatan ? `Kec. ${detail.kecamatan}` : null,
        detail.kota,
    ]
        .filter(Boolean)
        .join(', ');

    const incidentLoc = detail.incidentSameAsDomicile
        ? `Sama dengan alamat domisili (${detail.kelurahan ? `Kel. ${detail.kelurahan}` : '-'})`
        : [
              detail.incidentAddress,
              detail.incidentKelurahan
                  ? `Kel. ${detail.incidentKelurahan}`
                  : null,
              detail.incidentKecamatan
                  ? `Kec. ${detail.incidentKecamatan}`
                  : null,
              detail.incidentKota,
          ]
              .filter(Boolean)
              .join(', ') || '-';

    const bodyText =
        detail.affectedBodyAreas.length > 0
            ? detail.affectedBodyAreas
                  .map((k) => BODY_MAP.get(k) ?? k)
                  .join(', ') +
              (detail.affectedBodyDetail
                  ? ` (${detail.affectedBodyDetail})`
                  : '')
            : detail.affectedBodyDetail || '-';

    const initialTx = [
        detail.firstAidTags.length > 0
            ? detail.firstAidTags
                  .map((k) => FIRST_AID_MAP.get(k) ?? k)
                  .join(', ')
            : null,
        detail.igdInitialTreatment,
    ]
        .filter(Boolean)
        .join(' — ');

    const rows: Array<{ label: string; value: string }> = [
        { label: '1. Nama Pasien', value: detail.patientName },
        { label: '2. NIK', value: detail.patientNik || '-' },
        {
            label: '3. TTL / Umur & JK',
            value: `${ttl || '-'} (${detail.patientAge} th · ${detail.patientGender === 'L' ? 'Laki-laki' : 'Perempuan'})`,
        },
        {
            label: '4. No Handphone (min. 2 nomor)',
            value:
                [detail.phonePrimary, detail.phoneSecondary]
                    .filter(Boolean)
                    .join(' / ') || '-',
        },
        { label: '5. Alamat Domisili', value: domicile || '-' },
        {
            label: 'Tanggal Berobat',
            value: detail.treatmentDate
                ? fmtDate(detail.treatmentDate)
                : `${fmtDate(detail.incidentAt)} (dari tgl kejadian)`,
        },
        {
            label: '6. Tanggal dan jam kejadian',
            value: fmtDate(detail.incidentAt, true),
        },
        { label: '7. Alamat Kejadian', value: incidentLoc },
        {
            label: '8. Jenis Hewan / Tumbuhan',
            value: `${PAGHBTB_AGENT_CATEGORY_LABEL[detail.agentCategory]} — ${getPaghbtbAgentLabel(detail.agentType)}${detail.agentDetail ? ` (${detail.agentDetail})` : ''}`,
        },
        {
            label: '9. Kronologi / Mekanisme Kejadian',
            value: `${PAGHBTB_MECHANISM_LABEL[detail.exposureMechanism]}${detail.chronology ? ` — ${detail.chronology}` : ''}`,
        },
        {
            label: '10. Jumlah gigitan / sengatan',
            value: `${detail.biteCount} kali`,
        },
        { label: '11. Bagian tubuh yang terkena', value: bodyText },
        { label: '12. Tatalaksana awal IGD', value: initialTx || '-' },
        {
            label: '13. Rencana Rawat Jalan / Inap / APS',
            value: PAGHBTB_CARE_PLAN_LABEL[detail.carePlan],
        },
        {
            label: '14. Tatalaksana Lanjutan sesuai DPJP',
            value:
                [
                    detail.dpjpName ? `DPJP: ${detail.dpjpName}` : null,
                    detail.dpjpFollowUpTreatment,
                ]
                    .filter(Boolean)
                    .join(' — ') || '-',
        },
        {
            label: '15. Apakah mendapatkan Anti Venom?',
            value: detail.antivenomGiven
                ? `Ya — ${detail.antivenomType ? PAGHBTB_ANTIVENOM_LABEL[detail.antivenomType] : 'SABU'} (${detail.antivenomTotalVials ?? detail.antivenomVialCount ?? '?'} vial${detail.antivenomRoute ? `, ${detail.antivenomRoute}` : ''}${detail.antivenomBatch ? `, Batch ${detail.antivenomBatch}` : ''}${detail.antivenomAdverseReaction ? `, KIPI: ${detail.antivenomAdverseNotes ?? 'Ya'}` : ''})`
                : 'Tidak diberikan',
        },
        {
            label: 'Derajat Envenomasi & Gejala (Kemenkes)',
            value: `${PAGHBTB_ENVENOMATION_LABEL[detail.envenomationGrade]}${detail.symptomTags.length > 0 ? ` · Gejala: ${detail.symptomTags.map((k) => SYMPTOM_MAP.get(k) ?? k).join(', ')}` : ''}`,
        },
        {
            label: 'Kondisi Akhir / Outcome Pasien',
            value: `${PAGHBTB_OUTCOME_LABEL[detail.patientOutcome]}${detail.dischargeDate ? ` (Tgl Pulang: ${fmtDate(detail.dischargeDate)})` : ''}${detail.outcomeNotes ? ` — ${detail.outcomeNotes}` : ''}`,
        },
    ];

    return (
        <div className="overflow-hidden rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)]">
            <div className="border-b border-[var(--border)] bg-[var(--raised)]/60 px-4 py-3">
                <h2 className="text-[13.5px] font-semibold text-[var(--ink)]">
                    Ringkasan Formulir PAGHBTB (Kemenkes RI)
                </h2>
            </div>
            <div className="divide-y divide-[var(--border)]">
                {rows.map((r) => (
                    <div
                        key={r.label}
                        className="grid grid-cols-1 gap-1 px-4 py-2.5 text-[12.5px] sm:grid-cols-3 sm:gap-4"
                    >
                        <dt className="font-medium text-[var(--ink-2)]">
                            {r.label}
                        </dt>
                        <dd className="whitespace-pre-line text-[var(--ink)] sm:col-span-2">
                            {r.value}
                        </dd>
                    </div>
                ))}
            </div>
        </div>
    );
}
