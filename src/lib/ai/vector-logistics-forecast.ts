import type {
    StockRiskLevel,
    VectorLogisticsForecast,
    VectorLogisticsItem,
} from './types';

export type VectorAssetInput = {
    id: string;
    name: string;
    category: string;
    unit: string;
    currentStock: number;
    minimumStock: number;
    institutionId: string;
    institutionName: string;
    isActive: boolean;
};

export type FoggingCycleHistoryInput = {
    institutionId: string;
    status: string;
    executedAt: Date | null;
    abateUsedKg: number;
    insecticideUsedLiter: number;
    totalBudget: number;
    cycleNumber: number;
};

function classifyAssetCategory(
    name: string,
    rawCategory: string,
): VectorLogisticsItem['category'] {
    const combined = `${rawCategory} ${name}`.toLowerCase();
    if (
        combined.includes('abate') ||
        combined.includes('larvasida') ||
        combined.includes('temefos')
    ) {
        return 'ABATE';
    }
    if (
        combined.includes('insektisida') ||
        combined.includes('malathion') ||
        combined.includes('cypermethrin') ||
        combined.includes('deltamethrin') ||
        combined.includes('fogging') && !combined.includes('mesin') && !combined.includes('fogger')
    ) {
        return 'INSECTICIDE';
    }
    if (combined.includes('fogger') || combined.includes('mesin')) {
        return 'FOGGER';
    }
    return 'OTHER';
}

function classifyLogisticsRisk(
    category: VectorLogisticsItem['category'],
    currentStock: number,
    minimumStock: number,
    daysOfSupply: number | null,
): StockRiskLevel {
    if (currentStock <= 0) return 'CRITICAL';
    if (category === 'FOGGER') {
        return currentStock <= minimumStock ? 'HIGH' : 'NORMAL';
    }
    if (daysOfSupply !== null) {
        if (daysOfSupply <= 7) return 'CRITICAL';
        if (daysOfSupply <= 14) return 'HIGH';
        if (daysOfSupply <= 21) return 'MEDIUM';
    }
    return currentStock <= minimumStock ? 'HIGH' : 'NORMAL';
}

/**
 * Predicts Days-of-Supply for Abate/larvicide, fogging insecticide, and fogger
 * readiness, plus next-month 2-cycle fogging material & budget projection.
 */
export function analyzeVectorLogistics(
    assetsList: readonly VectorAssetInput[],
    foggingCycles90d: readonly FoggingCycleHistoryInput[],
    projectedDbdCases30d: number,
): VectorLogisticsForecast {
    const doneCycles = foggingCycles90d.filter((c) => c.status === 'DONE');
    const daysSpan = 90;

    let totalAbate90d = 0;
    let totalInsecticide90d = 0;
    let totalBudget90d = 0;
    const instUsage = new Map<
        string,
        { abateKg: number; insecticideL: number; count: number }
    >();

    for (const c of doneCycles) {
        const abate = Number.isFinite(c.abateUsedKg)
            ? Math.max(0, c.abateUsedKg)
            : 0;
        const ins = Number.isFinite(c.insecticideUsedLiter)
            ? Math.max(0, c.insecticideUsedLiter)
            : 0;
        const bud = Number.isFinite(c.totalBudget)
            ? Math.max(0, c.totalBudget)
            : 0;

        totalAbate90d += abate;
        totalInsecticide90d += ins;
        totalBudget90d += bud;

        const prev = instUsage.get(c.institutionId) ?? {
            abateKg: 0,
            insecticideL: 0,
            count: 0,
        };
        prev.abateKg += abate;
        prev.insecticideL += ins;
        prev.count += 1;
        instUsage.set(c.institutionId, prev);
    }

    const avgAbatePerCycle =
        doneCycles.length > 0 ? totalAbate90d / doneCycles.length : 1.0;
    const avgInsecticidePerCycle =
        doneCycles.length > 0 ? totalInsecticide90d / doneCycles.length : 2.5;
    const avgBudgetPerCycle =
        doneCycles.length > 0 ? totalBudget90d / doneCycles.length : 850_000;

    // Assume ~35% of projected DBD cases trigger 2-cycle focus fogging
    const estimatedFoci = Math.max(
        doneCycles.length > 0 ? Math.ceil(doneCycles.length / 6) : 0,
        Math.ceil(Math.max(0, projectedDbdCases30d) * 0.35),
    );
    const estimatedCyclesNextMonth = estimatedFoci * 2;
    const estimatedMonthlyAbateKg = Number(
        (estimatedCyclesNextMonth * avgAbatePerCycle).toFixed(2),
    );
    const estimatedMonthlyInsecticideLiter = Number(
        (estimatedCyclesNextMonth * avgInsecticidePerCycle).toFixed(2),
    );
    const estimatedNextMonthBudgetIdr = Math.round(
        estimatedCyclesNextMonth * avgBudgetPerCycle,
    );

    const items: VectorLogisticsItem[] = [];
    let foggerReadyCount = 0;

    for (const a of assetsList) {
        if (!a.isActive) continue;
        const category = classifyAssetCategory(a.name, a.category);
        if (category === 'OTHER') continue;

        const usage = instUsage.get(a.institutionId);
        let dailyBurnRate = 0;
        if (category === 'ABATE') {
            const instDaily = usage ? usage.abateKg / daysSpan : 0;
            const globalDaily = totalAbate90d / daysSpan;
            dailyBurnRate = instDaily > 0 ? instDaily : globalDaily * 0.1;
        } else if (category === 'INSECTICIDE') {
            const instDaily = usage ? usage.insecticideL / daysSpan : 0;
            const globalDaily = totalInsecticide90d / daysSpan;
            dailyBurnRate = instDaily > 0 ? instDaily : globalDaily * 0.1;
        } else if (category === 'FOGGER') {
            foggerReadyCount += Math.max(0, a.currentStock);
        }

        const daysOfSupply =
            category !== 'FOGGER' && dailyBurnRate > 0.001
                ? Math.round(a.currentStock / dailyBurnRate)
                : category !== 'FOGGER' && a.currentStock === 0
                  ? 0
                  : null;

        const riskLevel = classifyLogisticsRisk(
            category,
            a.currentStock,
            a.minimumStock,
            daysOfSupply,
        );

        items.push({
            assetId: a.id,
            name: a.name,
            category,
            unit: a.unit,
            institutionId: a.institutionId,
            institutionName: a.institutionName,
            currentStock: a.currentStock,
            minimumStock: a.minimumStock,
            dailyBurnRate: Number(dailyBurnRate.toFixed(3)),
            daysOfSupply,
            riskLevel,
        });
    }

    const lowItemsCount = items.filter(
        (i) => i.riskLevel === 'CRITICAL' || i.riskLevel === 'HIGH',
    ).length;

    const summary =
        lowItemsCount > 0
            ? `${lowItemsCount} item logistik vektor perlu pengadaan segera (DoS ≤ 14 hari / stok minimum). Estimasi kebutuhan 30 hari: ${estimatedMonthlyAbateKg} kg abate, ${estimatedMonthlyInsecticideLiter} L insektisida, anggaran ~Rp ${estimatedNextMonthBudgetIdr.toLocaleString('id-ID')}.`
            : `Kesiapan logistik vektor aman (${foggerReadyCount} mesin fogger siap). Estimasi kebutuhan 30 hari (${estimatedFoci} fokus × 2 siklus): ${estimatedMonthlyAbateKg} kg abate, ${estimatedMonthlyInsecticideLiter} L insektisida.`;

    return {
        items,
        lowItemsCount,
        foggerReadyCount,
        estimatedMonthlyAbateKg,
        estimatedMonthlyInsecticideLiter,
        estimatedNextMonthBudgetIdr,
        projectedDbdCases30d: Math.max(0, Math.round(projectedDbdCases30d)),
        summary,
    };
}
