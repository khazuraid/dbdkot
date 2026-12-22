'use client';

import { useState, type KeyboardEvent } from 'react';
import {
    AlertTriangle,
    ArrowRight,
    CheckCircle2,
    ChevronDown,
    PhoneCall,
    ShieldCheck,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import {
    PILLARS_BY_PROGRAM,
    PREVENTION_BY_PROGRAM,
    WARNING_SIGNS_BY_PROGRAM,
    sanitizeTelHref,
    type ProgramTab,
} from './landing-content';

const PROGRAM_TABS: readonly { id: ProgramTab; label: string }[] = [
    { id: 'DBD', label: 'DBD' },
    { id: 'GHPR', label: 'GHPR · Rabies' },
    { id: 'PAGHBTB', label: 'PAGHBTB' },
    { id: 'LEPTO', label: 'Leptospirosis' },
];

export function OperationsAndEducationSection({
    emergencyHotline,
}: {
    emergencyHotline: string;
}) {
    const [activeTab, setActiveTab] = useState<ProgramTab>('DBD');
    const [openPillar, setOpenPillar] = useState<string>('01');
    const [openEduId, setOpenEduId] = useState<string>(
        PREVENTION_BY_PROGRAM.DBD[0]?.id ?? 'menguras',
    );

    const hotline = emergencyHotline || '119';
    const hotlineHref = sanitizeTelHref(hotline);
    const activePillars = PILLARS_BY_PROGRAM[activeTab];
    const activePrevention = PREVENTION_BY_PROGRAM[activeTab];
    const activeWarnings = WARNING_SIGNS_BY_PROGRAM[activeTab];

    function handleSelectTab(next: ProgramTab) {
        setActiveTab(next);
        setOpenPillar('01');
        setOpenEduId(PREVENTION_BY_PROGRAM[next][0]?.id ?? '');
    }

    function handleTabKeyDown(
        e: KeyboardEvent<HTMLButtonElement>,
        idx: number,
    ) {
        let nextIdx = idx;
        if (e.key === 'ArrowRight') nextIdx = (idx + 1) % PROGRAM_TABS.length;
        else if (e.key === 'ArrowLeft')
            nextIdx = (idx - 1 + PROGRAM_TABS.length) % PROGRAM_TABS.length;
        else if (e.key === 'Home') nextIdx = 0;
        else if (e.key === 'End') nextIdx = PROGRAM_TABS.length - 1;
        else return;

        e.preventDefault();
        const nextTab = PROGRAM_TABS[nextIdx];
        if (nextTab) {
            handleSelectTab(nextTab.id);
        }
    }

    const preventionHeading =
        activeTab === 'DBD'
            ? 'Pencegahan DBD (PSN 3M Plus)'
            : activeTab === 'GHPR'
              ? 'Penanganan awal & pencegahan Rabies'
              : activeTab === 'LEPTO'
                ? 'Pencegahan Leptospirosis & pascabanjir'
                : 'Pertolongan pertama PAGHBTB';

    return (
        <section
            id="panduan-alur"
            className="scroll-mt-16 border-b border-[var(--border)] bg-[var(--surface)]"
        >
            <div className="mx-auto max-w-[1280px] px-4 py-12 sm:px-6 sm:py-14 lg:px-8 lg:py-16">
                <div className="flex flex-col justify-between gap-5 lg:flex-row lg:items-end">
                    <div className="max-w-2xl">
                        <h2 className="text-[22px] leading-tight font-semibold tracking-[-0.02em] text-foreground sm:text-[28px]">
                            Alur 3 pilar, pencegahan &amp; tanda bahaya klinis
                        </h2>
                        <p className="mt-2 text-[14px] leading-relaxed text-muted-foreground">
                            Pilih program untuk meninjau respons terintegrasi
                            RS–Puskesmas–Dinas Kesehatan beserta panduan
                            lapangan dan tanda kegawatan.
                        </p>
                    </div>

                    <div
                        role="tablist"
                        aria-label="Pilih program panduan dan alur"
                        className="inline-flex w-full shrink-0 overflow-x-auto rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--ground)] p-1 lg:w-auto"
                    >
                        {PROGRAM_TABS.map((tab, idx) => {
                            const selected = activeTab === tab.id;
                            return (
                                <button
                                    key={tab.id}
                                    type="button"
                                    role="tab"
                                    aria-selected={selected}
                                    onClick={() => handleSelectTab(tab.id)}
                                    onKeyDown={(e) => handleTabKeyDown(e, idx)}
                                    className={cn(
                                        'flex-1 shrink-0 cursor-pointer rounded-[6px] px-3 py-2 text-[12.5px] font-medium whitespace-nowrap transition-colors lg:flex-initial',
                                        selected
                                            ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
                                            : 'text-muted-foreground hover:text-foreground',
                                    )}
                                >
                                    {tab.label}
                                </button>
                            );
                        })}
                    </div>
                </div>

                <div className="mt-8 grid grid-cols-1 items-start gap-8 lg:grid-cols-12 lg:gap-10">
                    {/* Left: Interactive 3-Pillar Stepper Accordion + Prevention Accordion */}
                    <div className="min-w-0 space-y-8 lg:col-span-7">
                        <div>
                            <h3 className="text-[16px] font-semibold tracking-[-0.01em] text-foreground">
                                Alur koordinasi lintas faskes
                            </h3>
                            <ol className="mt-3 divide-y divide-[var(--border)] overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--ground)]/45">
                                {activePillars.map((pillar) => {
                                    const isOpen = openPillar === pillar.num;
                                    return (
                                        <li key={pillar.num}>
                                            <button
                                                type="button"
                                                aria-expanded={isOpen}
                                                onClick={() =>
                                                    setOpenPillar(
                                                        isOpen
                                                            ? ''
                                                            : pillar.num,
                                                    )
                                                }
                                                className="flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-3.5 text-left transition-colors hover:bg-[var(--raised)]/60 sm:px-5"
                                            >
                                                <div className="flex min-w-0 items-center gap-3">
                                                    <span
                                                        data-numeric
                                                        className="font-mono text-[12px] font-semibold text-[var(--accent)] tabular-nums"
                                                    >
                                                        {pillar.num}
                                                    </span>
                                                    <div className="min-w-0">
                                                        <p className="truncate text-[14px] font-semibold text-foreground">
                                                            {pillar.title}
                                                        </p>
                                                        <p className="truncate text-[12px] text-muted-foreground">
                                                            {pillar.role}
                                                        </p>
                                                    </div>
                                                </div>

                                                <div className="flex shrink-0 items-center gap-2">
                                                    <span className="hidden rounded-full border border-[var(--border)] bg-[var(--surface)] px-2.5 py-0.5 font-mono text-[11px] font-medium text-foreground sm:inline-flex">
                                                        {pillar.sla}
                                                    </span>
                                                    <ChevronDown
                                                        className={cn(
                                                            'size-4 text-muted-foreground transition-transform duration-150',
                                                            isOpen &&
                                                                'rotate-180',
                                                        )}
                                                        aria-hidden
                                                    />
                                                </div>
                                            </button>

                                            {isOpen ? (
                                                <div className="border-t border-[var(--rule)] bg-[var(--surface)] px-4 py-4 sm:px-5">
                                                    <p className="text-[13.5px] leading-relaxed text-muted-foreground">
                                                        {pillar.desc}
                                                    </p>
                                                    <ul className="mt-3.5 space-y-2">
                                                        {pillar.deliverables.map(
                                                            (item) => (
                                                                <li
                                                                    key={item}
                                                                    className="flex items-start gap-2 text-[13px] leading-snug text-foreground/90"
                                                                >
                                                                    <CheckCircle2
                                                                        className="mt-0.5 size-3.5 shrink-0 text-[var(--accent)]"
                                                                        aria-hidden
                                                                    />
                                                                    <span>
                                                                        {item}
                                                                    </span>
                                                                </li>
                                                            ),
                                                        )}
                                                    </ul>
                                                    <p className="mt-3.5 flex items-center gap-1.5 border-t border-[var(--rule)] pt-3 text-[12px] font-medium text-muted-foreground">
                                                        <ArrowRight
                                                            className="size-3.5 shrink-0 text-[var(--accent)]"
                                                            aria-hidden
                                                        />
                                                        <span>
                                                            {pillar.handoff}
                                                        </span>
                                                    </p>
                                                </div>
                                            ) : null}
                                        </li>
                                    );
                                })}
                            </ol>
                        </div>

                        <div>
                            <h3 className="text-[16px] font-semibold tracking-[-0.01em] text-foreground">
                                {preventionHeading}
                            </h3>
                            <div className="mt-3 divide-y divide-[var(--border)] overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--ground)]/45">
                                {activePrevention.map((step) => {
                                    const isOpen = openEduId === step.id;
                                    return (
                                        <div key={step.id}>
                                            <button
                                                type="button"
                                                aria-expanded={isOpen}
                                                onClick={() =>
                                                    setOpenEduId(
                                                        isOpen ? '' : step.id,
                                                    )
                                                }
                                                className="flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-3.5 text-left transition-colors hover:bg-[var(--raised)]/60 sm:px-5"
                                            >
                                                <div className="flex min-w-0 items-center gap-3">
                                                    <span
                                                        data-numeric
                                                        className="font-mono text-[12px] font-semibold text-[var(--accent)] tabular-nums"
                                                    >
                                                        {step.num}
                                                    </span>
                                                    <div className="min-w-0">
                                                        <p className="truncate text-[14px] font-semibold text-foreground">
                                                            {step.title}
                                                        </p>
                                                        <p className="truncate text-[12px] text-muted-foreground">
                                                            Fokus:{' '}
                                                            {step.focusArea}
                                                        </p>
                                                    </div>
                                                </div>

                                                <div className="flex shrink-0 items-center gap-2">
                                                    <span className="hidden font-mono text-[11px] text-muted-foreground sm:inline">
                                                        {step.cadence}
                                                    </span>
                                                    <ChevronDown
                                                        className={cn(
                                                            'size-4 text-muted-foreground transition-transform duration-150',
                                                            isOpen &&
                                                                'rotate-180',
                                                        )}
                                                        aria-hidden
                                                    />
                                                </div>
                                            </button>

                                            {isOpen ? (
                                                <div className="border-t border-[var(--rule)] bg-[var(--surface)] px-4 py-4 sm:px-5">
                                                    <ul className="space-y-2">
                                                        {step.points.map(
                                                            (pt) => (
                                                                <li
                                                                    key={pt}
                                                                    className="flex items-start gap-2 text-[13px] leading-relaxed text-foreground/90"
                                                                >
                                                                    <ShieldCheck
                                                                        className="mt-0.5 size-3.5 shrink-0 text-[var(--accent)]"
                                                                        aria-hidden
                                                                    />
                                                                    <span>
                                                                        {pt}
                                                                    </span>
                                                                </li>
                                                            ),
                                                        )}
                                                    </ul>
                                                </div>
                                            ) : null}
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    </div>

                    {/* Right: Sticky Clinical Warning Triage Panel */}
                    <aside className="rounded-[var(--radius-card)] border border-[var(--pill-negative-border)] bg-[var(--pill-negative-bg)]/35 p-5 sm:p-6 lg:sticky lg:top-20 lg:col-span-5">
                        <div className="flex items-start gap-3">
                            <span className="grid size-9 shrink-0 place-items-center rounded-[var(--radius-control)] border border-[var(--pill-negative-border)] bg-[var(--pill-negative-bg)] text-[var(--negative)]">
                                <AlertTriangle
                                    className="size-4.5"
                                    aria-hidden
                                />
                            </span>
                            <div className="min-w-0">
                                <span className="inline-flex items-center rounded-full border border-[var(--pill-negative-border)] bg-[var(--pill-negative-bg)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--pill-negative-ink)]">
                                    {activeWarnings.badge}
                                </span>
                                <h3 className="mt-1.5 text-[18px] leading-snug font-semibold text-foreground">
                                    {activeWarnings.title}
                                </h3>
                            </div>
                        </div>

                        <p className="mt-3 text-[13.5px] leading-relaxed text-muted-foreground">
                            {activeWarnings.lead}
                        </p>

                        <ul className="mt-4 space-y-2.5">
                            {activeWarnings.signs.map((sign) => (
                                <li
                                    key={sign}
                                    className="flex items-start gap-2.5 rounded-[var(--radius-control)] border border-[var(--pill-negative-border)]/75 bg-[var(--surface)]/85 px-3.5 py-2.5 text-[13px] font-medium text-[var(--pill-negative-ink)]"
                                >
                                    <span
                                        aria-hidden
                                        className="mt-1.5 size-1.5 shrink-0 rounded-full bg-[var(--negative)]"
                                    />
                                    <span>{sign}</span>
                                </li>
                            ))}
                        </ul>

                        <div className="mt-5 border-t border-[var(--pill-negative-border)]/60 pt-4">
                            <a
                                href={hotlineHref}
                                data-variant="solid"
                                className="cta-emergency inline-flex h-11 w-full items-center justify-center gap-2 rounded-[var(--radius-control)] bg-[var(--negative)] px-4 text-[13.5px] font-medium text-white"
                            >
                                <PhoneCall
                                    className="cta-phone size-4"
                                    aria-hidden
                                />
                                Hubungi Darurat {hotline}
                            </a>
                        </div>
                    </aside>
                </div>
            </div>
        </section>
    );
}
