'use client';

import React, { Component, type ReactNode } from 'react';
import dynamic from 'next/dynamic';
import { AlertCircle, MapPin, RefreshCw } from 'lucide-react';
import type {
    PublicCaseGeoPoint,
    PublicGhprGeoPoint,
    PublicKelurahanZone,
    PublicLeptoGeoPoint,
    PublicPaghbtbGeoPoint,
    PublicRabiesCenterPin,
} from '@/lib/domain/map-data';
import { Button } from '@/components/ui/button';
import type {
    PublicMapFocusMode,
    PublicMapProgramLayer,
} from './public-case-map-inner';

export type { PublicMapFocusMode, PublicMapProgramLayer };

class PublicMapErrorBoundary extends Component<
    { children: ReactNode; height?: number; fill?: boolean },
    { hasError: boolean }
> {
    constructor(props: {
        children: ReactNode;
        height?: number;
        fill?: boolean;
    }) {
        super(props);
        this.state = { hasError: false };
    }

    static getDerivedStateFromError() {
        return { hasError: true };
    }

    componentDidCatch(error: unknown) {
        console.warn('PublicCaseMap error caught:', error);
    }

    render() {
        if (this.state.hasError) {
            return (
                <div
                    style={
                        this.props.fill
                            ? undefined
                            : { height: this.props.height ?? 440 }
                    }
                    className={
                        this.props.fill
                            ? 'flex h-full min-h-[340px] w-full flex-col items-center justify-center gap-2.5 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-6 text-center text-[13px] text-muted-foreground'
                            : 'flex w-full flex-col items-center justify-center gap-2.5 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-6 text-center text-[13px] text-muted-foreground'
                    }
                >
                    <AlertCircle
                        className="size-4 text-[var(--negative)]"
                        strokeWidth={1.5}
                    />
                    <p className="font-medium text-foreground">
                        Peta sebaran belum dapat ditampilkan
                    </p>
                    <p className="text-[12px] text-muted-foreground">
                        Periksa koneksi lalu coba muat ulang peta
                    </p>
                    <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => this.setState({ hasError: false })}
                    >
                        <RefreshCw className="size-3.5" aria-hidden />
                        Coba lagi
                    </Button>
                </div>
            );
        }
        return this.props.children;
    }
}

const PublicCaseMapInner = dynamic(() => import('./public-case-map-inner'), {
    ssr: false,
    loading: () => (
        <div
            className="flex h-full min-h-[340px] w-full flex-col overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] shadow-[var(--elev-soft)]"
            role="status"
            aria-label="Memuat peta sebaran kasus"
        >
            <div className="flex shrink-0 items-center justify-between border-b border-[var(--border)] px-4 py-3">
                <div>
                    <p className="text-[13px] font-medium text-foreground">
                        Peta sebaran DBD, GHPR, PAGHBTB &amp; Leptospirosis
                    </p>
                    <p className="text-[12px] text-muted-foreground">
                        Titik GPS anonim (~330 m) · Tanpa GPS tampil di zona
                    </p>
                </div>
            </div>
            <div className="flex min-h-0 w-full flex-1 flex-col items-center justify-center gap-2 bg-[var(--surface)] text-[12px] text-muted-foreground">
                <MapPin
                    className="size-4 text-[var(--accent)]"
                    strokeWidth={1.5}
                />
                <p>Menyiapkan peta sebaran</p>
            </div>
            <div className="shrink-0 border-t border-[var(--border)] bg-[var(--ground)] px-4 py-2 text-[12px] text-muted-foreground">
                Identitas pasien dianonimkan
            </div>
        </div>
    ),
});

export function PublicCaseMap({
    cases,
    ghprCases = [],
    paghbtbCases = [],
    leptoCases = [],
    rabiesCenterPins = [],
    zones = [],
    height = 440,
    fill = false,
    focusMode = 'all',
    focusLabel,
    onResetFocus,
    programLayer,
    onProgramLayerChange,
    hideLayerToggle = false,
}: {
    cases: PublicCaseGeoPoint[];
    ghprCases?: PublicGhprGeoPoint[];
    paghbtbCases?: PublicPaghbtbGeoPoint[];
    leptoCases?: PublicLeptoGeoPoint[];
    rabiesCenterPins?: PublicRabiesCenterPin[];
    zones?: PublicKelurahanZone[];
    height?: number;
    fill?: boolean;
    focusMode?: PublicMapFocusMode;
    focusLabel?: string;
    onResetFocus?: () => void;
    programLayer?: PublicMapProgramLayer;
    onProgramLayerChange?: (layer: PublicMapProgramLayer) => void;
    hideLayerToggle?: boolean;
}) {
    return (
        <div
            style={fill ? undefined : { minHeight: height + 96 }}
            className={
                fill
                    ? 'relative flex h-full min-h-[340px] w-full flex-col'
                    : 'relative mx-auto flex w-full flex-col'
            }
        >
            <PublicMapErrorBoundary height={height} fill={fill}>
                <PublicCaseMapInner
                    cases={cases}
                    ghprCases={ghprCases}
                    paghbtbCases={paghbtbCases}
                    leptoCases={leptoCases}
                    rabiesCenterPins={rabiesCenterPins}
                    zones={zones}
                    height={height}
                    fill={fill}
                    focusMode={focusMode}
                    focusLabel={focusLabel}
                    onResetFocus={onResetFocus}
                    programLayer={programLayer}
                    onProgramLayerChange={onProgramLayerChange}
                    hideLayerToggle={hideLayerToggle}
                />
            </PublicMapErrorBoundary>
        </div>
    );
}
