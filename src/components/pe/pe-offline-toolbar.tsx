'use client';

import * as React from 'react';
import { ChevronDown, FileDown, FileSpreadsheet, FileText } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
    PeDocumentMetaDialog,
    type PeDocumentMetaValues,
} from './pe-document-meta-dialog';

export interface PeOfflineToolbarProps {
    puskesmasId?: string | null;
    puskesmasName?: string | null;
    initialValues: PeDocumentMetaValues;
    placeholders: {
        kopLine1: string;
        kopLine2: string;
        kopLine3: string;
        kopSub: string;
        signatureCity?: string;
        headTitle?: string;
        officerTitle?: string;
    };
}

export function PeOfflineToolbar({
    puskesmasId,
    puskesmasName,
    initialValues,
    placeholders,
}: PeOfflineToolbarProps) {
    const qs = puskesmasId
        ? `?puskesmasId=${encodeURIComponent(puskesmasId)}`
        : '';

    return (
        <div className="flex flex-wrap items-center gap-2">
            <PeDocumentMetaDialog
                mode="defaults"
                institutionId={puskesmasId}
                puskesmasName={puskesmasName}
                initialValues={initialValues}
                placeholders={placeholders}
                triggerLabel="Atur Kop & TTD"
                triggerVariant="outline"
                triggerSize="sm"
            />
            <DropdownMenu>
                <DropdownMenuTrigger asChild>
                    <Button type="button" variant="outline" size="sm">
                        <FileDown className="size-3.5" aria-hidden />
                        Download Format Offline
                        <ChevronDown className="size-3.5 opacity-70" aria-hidden />
                    </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-64">
                    <DropdownMenuItem asChild>
                        <a href={`/api/pdf/pe-blanko${qs}`} download>
                            <FileText className="size-4" aria-hidden />
                            Blanko PDF Siap Cetak (40 Rumah)
                        </a>
                    </DropdownMenuItem>
                    <DropdownMenuItem asChild>
                        <a
                            href={`/api/export/pe/template/excel${qs}`}
                            download
                        >
                            <FileSpreadsheet
                                className="size-4 text-emerald-600"
                                aria-hidden
                            />
                            Template Excel Offline (.xlsx)
                        </a>
                    </DropdownMenuItem>
                </DropdownMenuContent>
            </DropdownMenu>
        </div>
    );
}
