import type {
    StockForecastItem,
    StockReallocationSuggestion,
    StockRiskLevel,
} from './types';

export type SerumStockInput = {
    id: string;
    institutionId: string;
    institutionName: string;
    productType: 'SAR' | 'VAR' | 'SABU';
    currentStock: number;
    minimumStock: number;
    expiryDate: Date;
    isActive: boolean;
};

export type SerumMovementInput = {
    stockId: string;
    movementType: 'IN' | 'OUT' | 'ADJUSTMENT';
    quantity: number;
    createdAt: Date;
};

/**
 * Computes weighted 30-day EMA daily consumption rate (more weight on recent days).
 */
export function computeWeightedDailyBurnRate(
    outEvents: ReadonlyArray<{ quantity: number; createdAt: Date }>,
    now: Date = new Date(),
    windowDays = 30,
): number {
    if (outEvents.length === 0) return 0;
    const dailyTotals = new Array<number>(windowDays).fill(0);
    const nowMs = now.getTime();

    for (const ev of outEvents) {
        if (ev.quantity <= 0) continue;
        const daysAgo = Math.floor((nowMs - ev.createdAt.getTime()) / 86_400_000);
        if (daysAgo < 0 || daysAgo >= windowDays) continue;
        const idx = windowDays - 1 - daysAgo; // oldest=0 .. today=windowDays-1
        dailyTotals[idx] += ev.quantity;
    }

    // EMA with alpha = 2 / (10 + 1) ≈ 0.18 emphasizing recent ~10 days
    const alpha = 0.18;
    let ema = dailyTotals[0];
    for (let i = 1; i < dailyTotals.length; i++) {
        ema = alpha * dailyTotals[i] + (1 - alpha) * ema;
    }
    const simpleAvg = dailyTotals.reduce((a, b) => a + b, 0) / windowDays;
    // Blend EMA and simple 30d avg so sparse clinics stay stable
    return Number((ema * 0.65 + simpleAvg * 0.35).toFixed(3));
}

function classifyDosRisk(
    daysOfSupply: number | null,
    currentStock: number,
    minimumStock: number,
): StockRiskLevel {
    if (currentStock <= 0) return 'CRITICAL';
    if (daysOfSupply !== null) {
        if (daysOfSupply <= 7) return 'CRITICAL';
        if (daysOfSupply <= 14) return 'HIGH';
        if (daysOfSupply <= 21) return 'MEDIUM';
    }
    if (currentStock <= minimumStock) return 'HIGH';
    return 'NORMAL';
}

export function analyzeSerumStockForecasts(
    stocks: readonly SerumStockInput[],
    movements: readonly SerumMovementInput[],
    now: Date = new Date(),
): {
    forecasts: StockForecastItem[];
    reallocations: StockReallocationSuggestion[];
} {
    const expiryCutoffMs = now.getTime() + 30 * 86_400_000;
    const movementsByStock = new Map<string, SerumMovementInput[]>();
    for (const m of movements) {
        if (m.movementType !== 'OUT') continue;
        const list = movementsByStock.get(m.stockId) ?? [];
        list.push(m);
        movementsByStock.set(m.stockId, list);
    }

    // Group active batches by (institutionId, productType)
    type Group = {
        institutionId: string;
        institutionName: string;
        productType: 'SAR' | 'VAR' | 'SABU';
        currentStock: number;
        minimumStock: number;
        expiringSoonCount: number;
        expiringSoonQty: number;
        nearestExpiry: Date | null;
        outEvents: Array<{ quantity: number; createdAt: Date }>;
    };

    const groups = new Map<string, Group>();
    for (const s of stocks) {
        if (!s.isActive) continue;
        const key = `${s.institutionId}:${s.productType}`;
        const existing: Group = groups.get(key) ?? {
            institutionId: s.institutionId,
            institutionName: s.institutionName,
            productType: s.productType,
            currentStock: 0,
            minimumStock: 0,
            expiringSoonCount: 0,
            expiringSoonQty: 0,
            nearestExpiry: null,
            outEvents: [],
        };

        const isExpired = s.expiryDate.getTime() < now.getTime();
        if (!isExpired) {
            existing.currentStock += Math.max(0, s.currentStock);
        }
        existing.minimumStock += Math.max(0, s.minimumStock);

        if (
            s.currentStock > 0 &&
            s.expiryDate.getTime() <= expiryCutoffMs
        ) {
            existing.expiringSoonCount += 1;
            existing.expiringSoonQty += s.currentStock;
        }
        if (
            s.currentStock > 0 &&
            (!existing.nearestExpiry ||
                s.expiryDate.getTime() < existing.nearestExpiry.getTime())
        ) {
            existing.nearestExpiry = s.expiryDate;
        }

        const stockOuts = movementsByStock.get(s.id) ?? [];
        for (const ev of stockOuts) {
            existing.outEvents.push({
                quantity: ev.quantity,
                createdAt: ev.createdAt,
            });
        }

        groups.set(key, existing);
    }

    const forecasts: StockForecastItem[] = [];
    for (const g of groups.values()) {
        const burnRate = computeWeightedDailyBurnRate(g.outEvents, now, 30);
        const daysOfSupply =
            burnRate > 0.001
                ? Math.round(g.currentStock / burnRate)
                : g.currentStock === 0
                  ? 0
                  : null;
        const riskLevel = classifyDosRisk(
            daysOfSupply,
            g.currentStock,
            g.minimumStock,
        );

        forecasts.push({
            institutionId: g.institutionId,
            institutionName: g.institutionName,
            productType: g.productType,
            currentStock: g.currentStock,
            minimumStock: g.minimumStock,
            dailyBurnRate: burnRate,
            daysOfSupply,
            riskLevel,
            expiringSoonCount: g.expiringSoonCount,
            expiringSoonQty: g.expiringSoonQty,
            nearestExpiryDate: g.nearestExpiry
                ? g.nearestExpiry.toISOString()
                : null,
        });
    }

    const severityOrder: Record<StockRiskLevel, number> = {
        CRITICAL: 4,
        HIGH: 3,
        MEDIUM: 2,
        NORMAL: 1,
    };
    forecasts.sort((a, b) => {
        const diff = severityOrder[b.riskLevel] - severityOrder[a.riskLevel];
        if (diff !== 0) return diff;
        return (a.daysOfSupply ?? 9999) - (b.daysOfSupply ?? 9999);
    });

    // Automatic reallocation pairing: critical/high recipients with surplus donors (>= 30d DoS)
    const reallocations: StockReallocationSuggestion[] = [];
    const recipients = forecasts.filter(
        (f) => f.riskLevel === 'CRITICAL' || f.riskLevel === 'HIGH',
    );
    const donorAvailable = new Map<string, number>();

    for (const r of recipients) {
        const donors = forecasts.filter((d) => {
            if (d.productType !== r.productType) return false;
            if (d.institutionId === r.institutionId) return false;
            if (d.currentStock <= Math.max(d.minimumStock, 5)) return false;
            const dos = d.daysOfSupply ?? 999;
            return dos >= 30;
        });

        donors.sort((a, b) => (b.daysOfSupply ?? 999) - (a.daysOfSupply ?? 999));

        for (const donor of donors) {
            const key = `${donor.institutionId}:${donor.productType}`;
            const reserve = Math.max(
                donor.minimumStock,
                Math.ceil(donor.dailyBurnRate * 30),
                2,
            );
            const initialSurplus = Math.max(0, donor.currentStock - reserve);
            const available = donorAvailable.has(key)
                ? donorAvailable.get(key)!
                : initialSurplus;
            if (available < 1) continue;

            const targetNeeded = Math.max(
                1,
                Math.ceil(Math.max(r.dailyBurnRate * 14, r.minimumStock) - r.currentStock),
            );
            const suggestedQty = Math.min(available, targetNeeded);
            if (suggestedQty < 1) continue;

            donorAvailable.set(key, available - suggestedQty);
            const remainingDonorStock = donor.currentStock - (initialSurplus - (available - suggestedQty));
            const donorRemainingDos =
                donor.dailyBurnRate > 0.001
                    ? Math.round(remainingDonorStock / donor.dailyBurnRate)
                    : 90;

            reallocations.push({
                productType: r.productType,
                fromInstitutionId: donor.institutionId,
                fromInstitutionName: donor.institutionName,
                toInstitutionId: r.institutionId,
                toInstitutionName: r.institutionName,
                suggestedQty,
                donorRemainingDos,
                recipientCurrentDos: r.daysOfSupply ?? 0,
                reason: `Realokasi ${suggestedQty} unit ${r.productType} dari ${donor.institutionName} (sisa aman ~${donorRemainingDos} hari) ke ${r.institutionName} (DoS ${r.daysOfSupply ?? 0} hari).`,
            });
            break;
        }
    }

    return { forecasts, reallocations };
}
