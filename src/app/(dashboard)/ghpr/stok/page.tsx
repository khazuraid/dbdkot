import { GhprModuleNav } from '@/components/ghpr/ghpr-module-nav';
import { PaghbtbModuleNav } from '@/components/paghbtb/paghbtb-module-nav';
import { PageBody, PageContent, PageHeader } from '@/components/shell/page';
import { listGhprSerumStocks } from '@/lib/domain/ghpr-serum';
import { institutionChoices } from '@/lib/domain/master';
import { actorHasPermission, requirePermission } from '@/lib/session';
import { SerumStockClient } from './serum-stock-client';

export const instant = false;

export default async function GhprStokPage() {
    const actor = await requirePermission('stok:view');

    const [stockData, institutions] = await Promise.all([
        listGhprSerumStocks(actor),
        institutionChoices(),
    ]);

    const defaultInstitutionId =
        actor.institutionId &&
        institutions.some((i) => i.id === actor.institutionId)
            ? actor.institutionId
            : (institutions[0]?.id ?? '');

    return (
        <PageBody>
            <PageHeader
                title="Stok Serum (SAR, VAR & SABU)"
                context="Kelola persediaan SAR/VAR (GHPR) & SABU Anti Bisa Ular (PAGHBTB), mutasi, dan kedaluwarsa per gudang."
            >
                {actorHasPermission(actor, 'ghpr:view') ? (
                    <GhprModuleNav
                        active="stok"
                        role={actor.role}
                        canViewStock
                        canViewPemantauan={actorHasPermission(
                            actor,
                            'ghpr_hewan:view',
                        )}
                    />
                ) : actorHasPermission(actor, 'paghbtb:view') ? (
                    <PaghbtbModuleNav
                        active="stok"
                        role={actor.role}
                        canViewStock
                    />
                ) : null}
            </PageHeader>

            <PageContent>
                <SerumStockClient
                    initialData={stockData}
                    institutions={institutions}
                    defaultInstitutionId={defaultInstitutionId}
                />
            </PageContent>
        </PageBody>
    );
}
