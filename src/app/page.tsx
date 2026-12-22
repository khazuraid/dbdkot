import { connection } from 'next/server';
import {
    getLandingBreakFixture,
    parseLandingBreakMode,
} from '@/components/landing/landing-break-fixtures';
import { LandingBreakToggle } from '@/components/landing/landing-break-toggle';
import { PublicSurveillanceHero } from '@/components/landing/public-surveillance-hero';
import { getPortalBranding } from '@/lib/branding';
import { getCachedPublicLandingData } from '@/lib/domain/public-landing';

export default async function LandingPage({
    searchParams,
}: {
    searchParams: Promise<{ data?: string }>;
}) {
    await connection();
    const isDev = process.env.NODE_ENV !== 'production';
    const sp = isDev ? await searchParams : {};
    const breakMode = isDev ? parseLandingBreakMode(sp.data) : 'live';

    const [
        {
            liveCases,
            liveGhprCases,
            livePaghbtbCases,
            liveLeptoCases,
            liveRabiesCenterPins,
            liveZones,
            liveSummary,
            liveAbjSummary,
            liveGhprSummary,
            livePaghbtbSummary,
            liveLeptoSummary,
        },
        liveBranding,
    ] = await Promise.all([getCachedPublicLandingData(), getPortalBranding()]);

    const baseBranding = {
        title: liveBranding.title,
        tagline: liveBranding.tagline,
        logoUrl: liveBranding.logoUrl,
        institutionName: liveBranding.institutionName,
        emergencyHotline: liveBranding.emergencyHotline,
        supportEmail: liveBranding.supportEmail,
    };

    const resolved =
        isDev && breakMode !== 'live'
            ? getLandingBreakFixture(breakMode, baseBranding)
            : {
                  cases: liveCases,
                  ghprCases: liveGhprCases,
                  paghbtbCases: livePaghbtbCases,
                  leptoCases: liveLeptoCases,
                  rabiesCenterPins: liveRabiesCenterPins,
                  summary: {
                      ...liveSummary,
                      abjSummary: liveAbjSummary,
                      ghprSummary: liveGhprSummary,
                      paghbtbSummary: livePaghbtbSummary,
                      leptoSummary: liveLeptoSummary,
                  },
                  branding: baseBranding,
              };

    return (
        <div className="min-h-dvh bg-[var(--ground)] text-foreground">
            <PublicSurveillanceHero
                cases={resolved.cases}
                ghprCases={resolved.ghprCases}
                paghbtbCases={resolved.paghbtbCases}
                leptoCases={resolved.leptoCases}
                rabiesCenterPins={resolved.rabiesCenterPins}
                zones={liveZones}
                summary={resolved.summary}
                branding={resolved.branding}
            />
            {isDev ? <LandingBreakToggle mode={breakMode} /> : null}
        </div>
    );
}
