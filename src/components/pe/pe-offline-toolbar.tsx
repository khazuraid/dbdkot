'use client';

import * as React from 'react';
import Link from 'next/link';
import {
    ChevronDown,
    FileDown,
    FileEdit,
    FileSpreadsheet,
    FileText,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

export interface PeOfflineToolbarProps {
    puskesmasId?: string | null;
}

export function PeOfflineToolbar({ puskesmasId }: PeOfflineToolbarProps) {
    const qs = puskesmasId
        ? `?puskesmasId=${encodeURIComponent(puskesmasId)}`
        : '';

    return (
        <div className="flex flex-wrap items-center gap-2">
            <Button asChild variant="outline" size="sm">
                <Link href={`/pe/surat${qs}`}>
                    <FileEdit className="size-3.5" aria-hidden />
                    Custom Surat &amp; Kop
                </Link>
            </Button>
            <DropdownMenu>
                <DropdownMenuTrigger asChild>
                    <Button type="button" variant="outline" size="sm">
                        <FileDown className="size-3.5" aria-hidden />
                        Download Format Offline
                        <ChevronDown className="size-3.5 opacity-70" aria-hidden />
                    </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-72">
                    <DropdownMenuItem asChild>
                        <a href={`/api/pdf/pe-blanko${qs}`} download>
                            <FileText className="size-4" aria-hidden />
                            Blanko PDF Siap Cetak (40 Rumah)
                        </a>
                    </DropdownMenuItem>
                    <DropdownMenuItem asChild>
                        <a href={`/api/export/pe/template/docx${qs}`} download>
                            <FileDown className="size-4 text-sky-600" aria-hidden />
                            Template SRIKANDI TTE (.docx)
                        </a>
                    </DropdownMenuItem>
                    <DropdownMenuItem asChild>
                        <a href={`/api/pdf/srikandi-template${qs}`} download>
                            <FileText className="size-4 text-sky-600" aria-hidden />
                            Template SRIKANDI TTE (.pdf)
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
