import { GhprModuleNav } from '@/components/ghpr/ghpr-module-nav';
import { PageBody, PageContent, PageHeader } from '@/components/shell/page';
import { listGhprSerumStocks } from '@/lib/domain/ghpr-serum';
import { institutionChoices } from '@/lib/domain/master';
import { requireProgram } from '@/lib/session';
import { SerumStockClient } from './serum-stock-client';

export const instant = false;

export default async function GhprStokPage() {
    const actor = await requireProgram('GHPR', 'ADMIN', 'DINKES');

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
                <GhprModuleNav active="stok" role={actor.role} />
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
