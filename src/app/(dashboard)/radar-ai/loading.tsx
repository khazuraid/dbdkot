import { PageBody, PageContent, PageHeader } from '@/components/shell/page';

export default function RadarAiLoading() {
    return (
        <PageBody>
            <PageHeader
                title="Radar AI & EWS"
                context="Memuat snapshot deteksi dini lokal VEKTORIS…"
            />
            <PageContent>
                <div className="space-y-4">
                    <div className="h-32 animate-pulse rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--raised)]" />
                    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                        <div className="h-64 animate-pulse rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--raised)]" />
                        <div className="h-64 animate-pulse rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--raised)]" />
                    </div>
                </div>
            </PageContent>
        </PageBody>
    );
}
