import type { AbjZoneOrEmpty } from '../abj-calculator';

/**
 * Semantic choropleth palette for ABJ zoning maps (SILANTOR Kemenkes standard).
 * Aligned with WALI-EPI DESIGN.md semantic tokens (light & dark mode parity).
 */
export type AbjChoroplethTier = {
    zone: AbjZoneOrEmpty;
    label: string;
    rangeLabel: string;
    description: string;
    fillLight: string;
    fillDark: string;
    strokeLight: string;
    strokeDark: string;
};

export const ABJ_CHOROPLETH_TIERS: readonly AbjChoroplethTier[] = [
    {
        zone: 'AMAN',
        label: 'Aman (Baku Mutu)',
        rangeLabel: '≥ 95%',
        description: 'Memenuhi standar baku mutu nasional Kemenkes RI',
        fillLight: '#059669',
        fillDark: '#10b981',
        strokeLight: '#065f46',
        strokeDark: '#34d399',
    },
    {
        zone: 'WASPADA',
        label: 'Waspada',
        rangeLabel: '85% – 94,9%',
        description: 'Di bawah baku mutu, tingkatkan PSN 3M Plus berkala',
        fillLight: '#d97706',
        fillDark: '#f59e0b',
        strokeLight: '#92400e',
        strokeDark: '#fbbf24',
    },
    {
        zone: 'RAWAN',
        label: 'Rawan Penularan',
        rangeLabel: '< 85%',
        description: 'Risiko tinggi penularan DBD, perlu intervensi vektor segera',
        fillLight: '#e11d48',
        fillDark: '#f43f5e',
        strokeLight: '#9f1239',
        strokeDark: '#fb7185',
    },
    {
        zone: 'NO_DATA',
        label: 'Belum Lapor',
        rangeLabel: 'Belum ada data',
        description: 'Belum ada survei ABJ tercatat pada periode ini',
        fillLight: '#e2e8f0',
        fillDark: '#1e293b',
        strokeLight: '#94a3b8',
        strokeDark: '#475569',
    },
] as const;

const TIER_MAP = new Map<AbjZoneOrEmpty, AbjChoroplethTier>(
    ABJ_CHOROPLETH_TIERS.map((t) => [t.zone, t]),
);

export function getAbjZoneStyle(
    zone: AbjZoneOrEmpty,
    dark = false,
): {
    fillColor: string;
    strokeColor: string;
    fillOpacity: number;
    label: string;
    rangeLabel: string;
} {
    const tier = TIER_MAP.get(zone) ?? ABJ_CHOROPLETH_TIERS[3];
    return {
        fillColor: dark ? tier.fillDark : tier.fillLight,
        strokeColor: dark ? tier.strokeDark : tier.strokeLight,
        fillOpacity: zone === 'NO_DATA' ? (dark ? 0.5 : 0.65) : 0.78,
        label: tier.label,
        rangeLabel: tier.rangeLabel,
    };
}
