'use client';

import { useState } from 'react';
import type {
    PublicCaseGeoPoint,
    PublicGhprGeoPoint,
    PublicKelurahanZone,
    PublicLeptoGeoPoint,
    PublicPaghbtbGeoPoint,
    PublicRabiesCenterPin,
} from '@/lib/domain/map-data';
import type { PublicMapProgramLayer } from '@/components/landing/public-case-map';
import { CommandHero } from './command-hero';
import { EmergencyAndFooter } from './emergency-and-footer';
import type {
    MetricKey,
    PublicPortalBranding,
    PublicSurveillanceSummary,
} from './landing-content';
import { LandingHeader } from './landing-header';
import { OperationsAndEducationSection } from './operations-and-education-section';
import { ProgramOverviewSection } from './program-overview-section';

export type { PublicPortalBranding, PublicSurveillanceSummary };

export function PublicSurveillanceHero({
    cases,
    ghprCases = [],
    paghbtbCases = [],
    leptoCases = [],
    rabiesCenterPins = [],
    zones = [],
    summary,
    branding,
}: {
    cases: PublicCaseGeoPoint[];
    ghprCases?: PublicGhprGeoPoint[];
    paghbtbCases?: PublicPaghbtbGeoPoint[];
    leptoCases?: PublicLeptoGeoPoint[];
    rabiesCenterPins?: PublicRabiesCenterPin[];
    zones?: PublicKelurahanZone[];
    summary: PublicSurveillanceSummary;
    branding: PublicPortalBranding;
}) {
    const [selectedMetric, setSelectedMetric] = useState<MetricKey | null>(
        null,
    );
    const [mapLayer, setMapLayer] = useState<PublicMapProgramLayer>('all');

    return (
        <div className="flex min-h-dvh flex-col overflow-x-clip bg-[var(--ground)] text-foreground">
            <a
                href="#main-content"
                className="skip-link"
            >
                Lompat ke konten utama
            </a>

            <LandingHeader branding={branding} />

            <main id="main-content" tabIndex={-1} className="flex-1 outline-none">
                <CommandHero
                    cases={cases}
                    ghprCases={ghprCases}
                    paghbtbCases={paghbtbCases}
                    leptoCases={leptoCases}
                    rabiesCenterPins={rabiesCenterPins}
                    zones={zones}
                    summary={summary}
                    branding={branding}
                    selectedMetric={selectedMetric}
                    onSelectMetric={setSelectedMetric}
                    mapLayer={mapLayer}
                    onMapLayerChange={setMapLayer}
                />

                <ProgramOverviewSection summary={summary} />

                <OperationsAndEducationSection
                    emergencyHotline={branding.emergencyHotline}
                />

                <EmergencyAndFooter branding={branding} />
            </main>
        </div>
    );
}
