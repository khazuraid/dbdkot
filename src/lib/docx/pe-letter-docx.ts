import type { ReportDetail } from '../domain/report-detail';
import {
    interpolatePeLetterTemplate,
    isValidPeBannerDataUrl,
    isValidPeImageDataUrl,
    type PeKopBorderStyle,
    type ResolvedPeDocumentMeta,
} from '../domain/form-contracts';
import { buildZipBuffer, type ZipEntry } from './ooxml-zip';

const CONTENT_WIDTH_TWIPS = 9638; // A4 (11906) - left (1134) - right (1134)
const EMU_PER_TWIP = 635;

interface ParsedImage {
    ext: 'png' | 'jpeg';
    buffer: Buffer;
    widthPx: number;
    heightPx: number;
}

interface MediaItem {
    rId: string;
    docPrId: number;
    filename: string;
    ext: 'png' | 'jpeg';
    buffer: Buffer;
}

class MediaRegistry {
    private items: MediaItem[] = [];

    register(parsed: ParsedImage): MediaItem {
        const idx = this.items.length + 1;
        const item: MediaItem = {
            rId: `rIdImg${idx}`,
            docPrId: idx,
            filename: `image${idx}.${parsed.ext}`,
            ext: parsed.ext,
            buffer: parsed.buffer,
        };
        this.items.push(item);
        return item;
    }

    getAll(): MediaItem[] {
        return this.items;
    }
}

function xmlEscape(str: string): string {
    return str
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;');
}

function fmtDateId(val: Date | string | null | undefined): string {
    if (!val) return '-';
    const d = val instanceof Date ? val : new Date(val);
    if (Number.isNaN(d.getTime())) return '-';
    return d.toLocaleDateString('id-ID', {
        day: '2-digit',
        month: 'long',
        year: 'numeric',
    });
}

function fmtShortDateId(val: Date | string | null | undefined): string {
    if (!val) return '-';
    const d = val instanceof Date ? val : new Date(val);
    if (Number.isNaN(d.getTime())) return '-';
    return d.toLocaleDateString('id-ID', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
    });
}

function parseImageDimensions(
    buf: Buffer,
    ext: 'png' | 'jpeg',
): { widthPx: number; heightPx: number } {
    if (ext === 'png' && buf.length >= 24) {
        if (
            buf[0] === 0x89 &&
            buf[1] === 0x50 &&
            buf[2] === 0x4e &&
            buf[3] === 0x47
        ) {
            const w = buf.readUInt32BE(16);
            const h = buf.readUInt32BE(20);
            if (w > 0 && h > 0) return { widthPx: w, heightPx: h };
        }
    }
    if (ext === 'jpeg' && buf.length >= 4) {
        let i = 2;
        while (i + 9 < buf.length) {
            if (buf[i] !== 0xff) {
                i += 1;
                continue;
            }
            const marker = buf[i + 1]!;
            if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
                const h = buf.readUInt16BE(i + 5);
                const w = buf.readUInt16BE(i + 7);
                if (w > 0 && h > 0) return { widthPx: w, heightPx: h };
                break;
            }
            if (marker === 0xd8 || marker === 0xd9 || marker === 0x00) {
                i += 2;
                continue;
            }
            const len = buf.readUInt16BE(i + 2);
            if (len < 2) break;
            i += 2 + len;
        }
    }
    return { widthPx: 120, heightPx: 120 };
}

function parseDataUrlImage(dataUrl: string | null | undefined): ParsedImage | null {
    if (!dataUrl) return null;
    const match = /^data:image\/(png|jpeg);base64,([A-Za-z0-9+/=]+)$/.exec(
        dataUrl,
    );
    if (!match) return null;
    const ext = match[1] as 'png' | 'jpeg';
    const buffer = Buffer.from(match[2]!, 'base64');
    if (buffer.length === 0) return null;
    const { widthPx, heightPx } = parseImageDimensions(buffer, ext);
    return { ext, buffer, widthPx, heightPx };
}

function fitImageEmu(
    widthPx: number,
    heightPx: number,
    maxWidthEmu: number,
    maxHeightEmu: number,
): { cxEmu: number; cyEmu: number } {
    const ratio = widthPx / Math.max(1, heightPx);
    let cx = maxWidthEmu;
    let cy = Math.round(cx / ratio);
    if (cy > maxHeightEmu) {
        cy = maxHeightEmu;
        cx = Math.round(cy * ratio);
    }
    return { cxEmu: Math.max(1, cx), cyEmu: Math.max(1, cy) };
}

function wRun(
    text: string,
    opts?: {
        font?: string;
        sizeHalfPt?: number;
        bold?: boolean;
        italic?: boolean;
        underline?: boolean;
        color?: string;
    },
): string {
    const font = opts?.font ?? 'Arial';
    const rPrParts: string[] = [
        `<w:rFonts w:ascii="${xmlEscape(font)}" w:hAnsi="${xmlEscape(font)}" w:cs="${xmlEscape(font)}"/>`,
    ];
    if (opts?.bold) rPrParts.push('<w:b/>');
    if (opts?.italic) rPrParts.push('<w:i/>');
    if (opts?.underline) rPrParts.push('<w:u w:val="single"/>');
    if (opts?.color) rPrParts.push(`<w:color w:val="${opts.color}"/>`);
    if (opts?.sizeHalfPt) {
        rPrParts.push(
            `<w:sz w:val="${opts.sizeHalfPt}"/><w:szCs w:val="${opts.sizeHalfPt}"/>`,
        );
    }
    return `<w:r><w:rPr>${rPrParts.join('')}</w:rPr><w:t xml:space="preserve">${xmlEscape(text)}</w:t></w:r>`;
}

function wDrawingInline(params: {
    rId: string;
    docPrId: number;
    name: string;
    cxEmu: number;
    cyEmu: number;
}): string {
    const { rId, docPrId, name, cxEmu, cyEmu } = params;
    const safeName = xmlEscape(name);
    return (
        `<w:r><w:drawing>` +
        `<wp:inline distT="0" distB="0" distL="0" distR="0">` +
        `<wp:extent cx="${cxEmu}" cy="${cyEmu}"/>` +
        `<wp:effectExtent l="0" t="0" r="0" b="0"/>` +
        `<wp:docPr id="${docPrId}" name="${safeName}"/>` +
        `<wp:cNvGraphicFramePr><a:graphicFrameLocks xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" noChangeAspect="1"/></wp:cNvGraphicFramePr>` +
        `<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">` +
        `<a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">` +
        `<pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">` +
        `<pic:nvPicPr><pic:cNvPr id="${docPrId}" name="${safeName}"/><pic:cNvPicPr/></pic:nvPicPr>` +
        `<pic:blipFill><a:blip r:embed="${rId}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>` +
        `<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cxEmu}" cy="${cyEmu}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>` +
        `</pic:pic></a:graphicData></a:graphic>` +
        `</wp:inline></w:drawing></w:r>`
    );
}

function wPara(
    runsXml: string,
    opts?: {
        align?: 'left' | 'center' | 'right' | 'both';
        firstLineIndent?: number;
        leftIndent?: number;
        spaceBefore?: number;
        spaceAfter?: number;
        lineSpacing?: number;
        borderBottom?: string;
        borderTop?: string;
        keepNext?: boolean;
    },
): string {
    const pPr: string[] = [];
    if (opts?.keepNext) pPr.push('<w:keepNext/>');
    if (opts?.borderTop || opts?.borderBottom) {
        pPr.push(
            `<w:pBdr>${opts.borderTop ?? ''}${opts.borderBottom ?? ''}</w:pBdr>`,
        );
    }
    const before = opts?.spaceBefore ?? 0;
    const after = opts?.spaceAfter ?? 60;
    const line = opts?.lineSpacing ?? 276;
    pPr.push(
        `<w:spacing w:before="${before}" w:after="${after}" w:line="${line}" w:lineRule="auto"/>`,
    );
    if (opts?.firstLineIndent || opts?.leftIndent) {
        const attrs: string[] = [];
        if (opts.leftIndent) attrs.push(`w:left="${opts.leftIndent}"`);
        if (opts.firstLineIndent) {
            attrs.push(`w:firstLine="${opts.firstLineIndent}"`);
        }
        pPr.push(`<w:ind ${attrs.join(' ')}/>`);
    }
    if (opts?.align) {
        pPr.push(`<w:jc w:val="${opts.align}"/>`);
    }
    return `<w:p><w:pPr>${pPr.join('')}</w:pPr>${runsXml}</w:p>`;
}

function resolveDocxFontName(meta: ResolvedPeDocumentMeta): string {
    return meta.docFontFamily === 'Times-Roman' ? 'Times New Roman' : 'Arial';
}

function resolveBodyHalfPt(meta: ResolvedPeDocumentMeta): number {
    if (meta.bodyFontSize === 'sm') return 19; // 9.5pt
    if (meta.bodyFontSize === 'lg') return 23; // 11.5pt
    return 21; // 10.5pt
}

function kopBorderXml(
    borderStyle: PeKopBorderStyle,
    edge: 'bottom' | 'top' = 'bottom',
): string {
    if (borderStyle === 'none') return '';
    if (borderStyle === 'single') {
        return `<w:${edge} w:val="single" w:sz="8" w:space="4" w:color="111827"/>`;
    }
    if (borderStyle === 'thick') {
        return `<w:${edge} w:val="single" w:sz="18" w:space="4" w:color="111827"/>`;
    }
    return `<w:${edge} w:val="thickThinSmallGap" w:sz="18" w:space="4" w:color="111827"/>`;
}

function buildKopSuratXml(
    meta: ResolvedPeDocumentMeta,
    media: MediaRegistry,
    fontName: string,
): string {
    const borderXml = kopBorderXml(meta.kopBorderStyle, 'bottom');

    if (
        meta.kopMode === 'banner' &&
        isValidPeBannerDataUrl(meta.kopBannerDataUrl)
    ) {
        const parsed = parseDataUrlImage(meta.kopBannerDataUrl);
        if (parsed) {
            const registered = media.register(parsed);
            const { cxEmu, cyEmu } = fitImageEmu(
                parsed.widthPx,
                parsed.heightPx,
                CONTENT_WIDTH_TWIPS * EMU_PER_TWIP,
                1840 * EMU_PER_TWIP,
            );
            return (
                wPara(
                    wDrawingInline({
                        rId: registered.rId,
                        docPrId: registered.docPrId,
                        name: registered.filename,
                        cxEmu,
                        cyEmu,
                    }),
                    {
                        align: 'center',
                        spaceAfter: 120,
                        lineSpacing: 240,
                        borderBottom: borderXml,
                    },
                ) + wPara('', { spaceAfter: 80, lineSpacing: 240 })
            );
        }
    }

    const scaleOffset =
        meta.kopFontScale === 'sm' ? -2 : meta.kopFontScale === 'lg' ? 2 : 0;
    const sizeL1 = 22 + scaleOffset;
    const sizeL2 = 24 + scaleOffset;
    const sizeL3 = 23 + scaleOffset;
    const sizeSub = 17 + (scaleOffset > 0 ? 1 : scaleOffset < 0 ? -1 : 0);
    const l12Bold = meta.kopLine12Weight !== 'normal';

    const leftLogo = isValidPeImageDataUrl(meta.kopLogoDataUrl)
        ? parseDataUrlImage(meta.kopLogoDataUrl)
        : null;
    const rightLogo = isValidPeImageDataUrl(meta.kopLogoRightDataUrl)
        ? parseDataUrlImage(meta.kopLogoRightDataUrl)
        : null;

    const logoMaxTwips =
        meta.kopLogoSize === 'sm'
            ? 840
            : meta.kopLogoSize === 'lg'
              ? 1380
              : 1100;
    const logoMaxEmu = logoMaxTwips * EMU_PER_TWIP;
    const logoColWidth = logoMaxTwips + 140;

    const isLeftAlign = meta.kopAlign === 'left';
    const textAlign: 'left' | 'center' = isLeftAlign ? 'left' : 'center';

    const showLeftCol = Boolean(leftLogo) || (!isLeftAlign && Boolean(rightLogo));
    const showRightCol =
        Boolean(rightLogo) || (!isLeftAlign && Boolean(leftLogo));

    const textColWidth =
        CONTENT_WIDTH_TWIPS -
        (showLeftCol ? logoColWidth : 0) -
        (showRightCol ? logoColWidth : 0);

    const kopSubLines = meta.kopSub
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean);

    const textParas = [
        wPara(
            wRun(meta.kopLine1, {
                font: fontName,
                sizeHalfPt: sizeL1,
                bold: l12Bold,
            }),
            { align: textAlign, spaceAfter: 10, lineSpacing: 240 },
        ),
        wPara(
            wRun(meta.kopLine2, {
                font: fontName,
                sizeHalfPt: sizeL2,
                bold: l12Bold,
            }),
            { align: textAlign, spaceAfter: 10, lineSpacing: 240 },
        ),
        wPara(
            wRun(meta.kopLine3, {
                font: fontName,
                sizeHalfPt: sizeL3,
                bold: true,
            }),
            { align: textAlign, spaceAfter: 20, lineSpacing: 240 },
        ),
        ...kopSubLines.map((line, i) =>
            wPara(
                wRun(line, {
                    font: fontName,
                    sizeHalfPt: sizeSub,
                    color: '374151',
                }),
                {
                    align: textAlign,
                    spaceAfter: i === kopSubLines.length - 1 ? 60 : 10,
                    lineSpacing: 230,
                },
            ),
        ),
    ].join('');

    const buildLogoCell = (
        img: ParsedImage | null,
        width: number,
        align: 'left' | 'right',
    ): string => {
        let cellContent = wPara('', { spaceAfter: 0, lineSpacing: 240 });
        if (img) {
            const registered = media.register(img);
            const { cxEmu, cyEmu } = fitImageEmu(
                img.widthPx,
                img.heightPx,
                logoMaxEmu,
                logoMaxEmu,
            );
            cellContent = wPara(
                wDrawingInline({
                    rId: registered.rId,
                    docPrId: registered.docPrId,
                    name: registered.filename,
                    cxEmu,
                    cyEmu,
                }),
                { align, spaceAfter: 0, lineSpacing: 240 },
            );
        }
        return (
            `<w:tc><w:tcPr>` +
            `<w:tcW w:w="${width}" w:type="dxa"/>` +
            `<w:vAlign w:val="center"/>` +
            `<w:tcBorders><w:top w:val="none"/><w:left w:val="none"/><w:right w:val="none"/>${borderXml}</w:tcBorders>` +
            `</w:tcPr>${cellContent}</w:tc>`
        );
    };

    const textCell =
        `<w:tc><w:tcPr>` +
        `<w:tcW w:w="${textColWidth}" w:type="dxa"/>` +
        `<w:vAlign w:val="center"/>` +
        `<w:tcBorders><w:top w:val="none"/><w:left w:val="none"/><w:right w:val="none"/>${borderXml}</w:tcBorders>` +
        `</w:tcPr>${textParas}</w:tc>`;

    const gridCols: number[] = [];
    const rowCells: string[] = [];
    if (showLeftCol) {
        gridCols.push(logoColWidth);
        rowCells.push(buildLogoCell(leftLogo, logoColWidth, 'left'));
    }
    gridCols.push(textColWidth);
    rowCells.push(textCell);
    if (showRightCol) {
        gridCols.push(logoColWidth);
        rowCells.push(buildLogoCell(rightLogo, logoColWidth, 'right'));
    }

    return (
        `<w:tbl>` +
        `<w:tblPr><w:tblW w:w="${CONTENT_WIDTH_TWIPS}" w:type="dxa"/>` +
        `<w:tblBorders><w:top w:val="none"/><w:left w:val="none"/><w:bottom w:val="none"/><w:right w:val="none"/><w:insideH w:val="none"/><w:insideV w:val="none"/></w:tblBorders>` +
        `<w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="0" w:type="dxa"/><w:bottom w:w="80" w:type="dxa"/><w:right w:w="0" w:type="dxa"/></w:tblCellMar>` +
        `</w:tblPr>` +
        `<w:tblGrid>${gridCols.map((w) => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>` +
        `<w:tr>${rowCells.join('')}</w:tr>` +
        `</w:tbl>` +
        wPara('', { spaceAfter: 80, lineSpacing: 220 })
    );
}

function buildVarsFromContext(params: {
    report?: ReportDetail | null;
    meta: ResolvedPeDocumentMeta;
    peDateStr: string;
    puskesmasName?: string | null;
    kota?: string | null;
}): Record<string, string | number | null | undefined> {
    const { report, meta, peDateStr, puskesmasName, kota } = params;
    if (!report) {
        return {
            puskesmas: puskesmasName ?? meta.kopLine3,
            kota: kota ?? meta.signatureCity,
            tanggal_pe: peDateStr,
            petugas_pe: meta.officerName,
            kepala_puskesmas: meta.headOfPuskesmasName || '-',
        };
    }
    const isPositif = report.pe?.transmissionRisk === 'POSITIF_PENULARAN';
    const fd = (report.pe?.formData ?? {}) as Record<string, unknown>;
    const fdRt = typeof fd.rt === 'string' ? fd.rt : null;
    const fdRw = typeof fd.rw === 'string' ? fd.rw : null;
    const rtVal = fdRt ?? report.rt;
    const rwVal = fdRw ?? report.rw;
    const rtRw =
        rtVal || rwVal ? `RT ${rtVal ?? '-'} / RW ${rwVal ?? '-'}` : '-';

    return {
        nomor_laporan: report.reportNumber,
        faskes:
            report.sourceFacilityName ??
            report.institutionName ??
            'fasilitas kesehatan',
        nama_pasien: report.patient.name,
        umur: report.patient.age,
        nik: report.patient.nik,
        jenis_kelamin:
            report.patient.gender === 'L' ? 'Laki-laki' : 'Perempuan',
        alamat: report.patient.address,
        rt_rw: rtRw,
        kelurahan: report.kelurahan ?? '-',
        kecamatan: report.kecamatan ?? '-',
        kota: report.kota ?? kota ?? 'Kabupaten/Kota',
        puskesmas:
            report.assignedPuskesmasName ?? puskesmasName ?? 'Puskesmas',
        tanggal_pe: peDateStr,
        abj: report.pe?.abj ?? '-',
        hi: report.pe?.houseIndex ?? '-',
        ci: report.pe?.containerIndex ?? '-',
        bi: report.pe?.breteauIndex ?? '-',
        rumah_diperiksa: report.pe?.housesInspected ?? 0,
        rumah_positif: report.pe?.housesPositive ?? 0,
        status_risiko: isPositif ? 'POSITIF PENULARAN' : 'NEGATIF PENULARAN',
        petugas_pe: meta.officerName,
        kepala_puskesmas: meta.headOfPuskesmasName || '-',
    };
}

function buildBorderlessMetaTable(
    rows: Array<{ label: string; value: string; boldValue?: boolean; rightText?: string }>,
    fontName: string,
    halfPt: number,
): string {
    const hasRight = rows.some((r) => Boolean(r.rightText));
    const colLabel = 1260;
    const colColon = 220;
    const colRight = hasRight ? 3000 : 0;
    const colValue = CONTENT_WIDTH_TWIPS - colLabel - colColon - colRight;
    const grid = hasRight
        ? [colLabel, colColon, colValue, colRight]
        : [colLabel, colColon, colValue];

    const trXml = rows
        .map((r) => {
            const cells = [
                `<w:tc><w:tcPr><w:tcW w:w="${colLabel}" w:type="dxa"/></w:tcPr>${wPara(
                    wRun(r.label, { font: fontName, sizeHalfPt: halfPt }),
                    { spaceAfter: 30, lineSpacing: 250 },
                )}</w:tc>`,
                `<w:tc><w:tcPr><w:tcW w:w="${colColon}" w:type="dxa"/></w:tcPr>${wPara(
                    wRun(':', { font: fontName, sizeHalfPt: halfPt }),
                    { spaceAfter: 30, lineSpacing: 250 },
                )}</w:tc>`,
                `<w:tc><w:tcPr><w:tcW w:w="${colValue}" w:type="dxa"/></w:tcPr>${wPara(
                    wRun(r.value, {
                        font: fontName,
                        sizeHalfPt: halfPt,
                        bold: Boolean(r.boldValue),
                    }),
                    { spaceAfter: 30, lineSpacing: 250 },
                )}</w:tc>`,
            ];
            if (hasRight) {
                cells.push(
                    `<w:tc><w:tcPr><w:tcW w:w="${colRight}" w:type="dxa"/></w:tcPr>${wPara(
                        wRun(r.rightText ?? '', {
                            font: fontName,
                            sizeHalfPt: halfPt,
                        }),
                        { align: 'right', spaceAfter: 30, lineSpacing: 250 },
                    )}</w:tc>`,
                );
            }
            return `<w:tr>${cells.join('')}</w:tr>`;
        })
        .join('');

    return (
        `<w:tbl>` +
        `<w:tblPr><w:tblW w:w="${CONTENT_WIDTH_TWIPS}" w:type="dxa"/>` +
        `<w:tblBorders><w:top w:val="none"/><w:left w:val="none"/><w:bottom w:val="none"/><w:right w:val="none"/><w:insideH w:val="none"/><w:insideV w:val="none"/></w:tblBorders>` +
        `<w:tblCellMar><w:top w:w="10" w:type="dxa"/><w:left w:w="0" w:type="dxa"/><w:bottom w:w="10" w:type="dxa"/><w:right w:w="40" w:type="dxa"/></w:tblCellMar>` +
        `</w:tblPr>` +
        `<w:tblGrid>${grid.map((w) => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>` +
        trXml +
        `</w:tbl>`
    );
}

function buildEntomologyTableXml(
    report: ReportDetail,
    fontName: string,
    halfPt: number,
): string {
    const isPositif = report.pe?.transmissionRisk === 'POSITIF_PENULARAN';
    const smallPt = Math.max(17, halfPt - 2);
    const cols = [3600, 2300, 3738];
    const tableRows: Array<
        Array<{ text: string; align?: 'left' | 'right'; bold?: boolean }>
    > = [
        [
            { text: 'Indikator Entomologi & Kasus', bold: true },
            { text: 'Hasil Survei', align: 'right', bold: true },
            { text: 'Keterangan', bold: true },
        ],
        [
            { text: 'Angka Bebas Jentik (ABJ)' },
            { text: `${report.pe?.abj ?? '-'}%`, align: 'right', bold: true },
            { text: 'Target Kemenkes >= 95%' },
        ],
        [
            { text: 'House Index (HI)' },
            {
                text: `${report.pe?.houseIndex ?? '-'}%`,
                align: 'right',
                bold: true,
            },
            {
                text: `${report.pe?.housesPositive ?? 0} dari ${report.pe?.housesInspected ?? 0} rumah positif`,
            },
        ],
        [
            { text: 'Container Index (CI) / BI' },
            {
                text: `${report.pe?.containerIndex ?? '-'}% / ${report.pe?.breteauIndex ?? '-'}%`,
                align: 'right',
                bold: true,
            },
            {
                text: `${report.pe?.containersPositive ?? 0} dari ${report.pe?.containersInspected ?? 0} TPA positif`,
            },
        ],
        [
            { text: 'Status Risiko Penularan' },
            {
                text: isPositif ? 'POSITIF PENULARAN' : 'NEGATIF PENULARAN',
                align: 'right',
                bold: true,
            },
            {
                text: report.pe?.foggingRecommended
                    ? 'Direkomendasikan Fogging'
                    : 'PSN 3M Plus',
            },
        ],
    ];

    const trXml = tableRows
        .map((row, rIdx) => {
            const fill =
                rIdx === 0 ? '<w:shd w:val="clear" w:color="auto" w:fill="E5E7EB"/>' : '';
            const cells = row
                .map(
                    (cell, cIdx) =>
                        `<w:tc><w:tcPr><w:tcW w:w="${cols[cIdx]}" w:type="dxa"/>${fill}</w:tcPr>${wPara(
                            wRun(cell.text, {
                                font: fontName,
                                sizeHalfPt: smallPt,
                                bold: cell.bold,
                            }),
                            {
                                align: cell.align ?? 'left',
                                spaceAfter: 20,
                                lineSpacing: 240,
                            },
                        )}</w:tc>`,
                )
                .join('');
            return `<w:tr>${cells}</w:tr>`;
        })
        .join('');

    return (
        `<w:tbl>` +
        `<w:tblPr><w:tblW w:w="${CONTENT_WIDTH_TWIPS}" w:type="dxa"/>` +
        `<w:tblBorders><w:top w:val="single" w:sz="6" w:space="0" w:color="111827"/><w:left w:val="single" w:sz="6" w:space="0" w:color="111827"/><w:bottom w:val="single" w:sz="6" w:space="0" w:color="111827"/><w:right w:val="single" w:sz="6" w:space="0" w:color="111827"/><w:insideH w:val="single" w:sz="4" w:space="0" w:color="6B7280"/><w:insideV w:val="single" w:sz="4" w:space="0" w:color="6B7280"/></w:tblBorders>` +
        `<w:tblCellMar><w:top w:w="50" w:type="dxa"/><w:left w:w="80" w:type="dxa"/><w:bottom w:w="50" w:type="dxa"/><w:right w:w="80" w:type="dxa"/></w:tblCellMar>` +
        `</w:tblPr>` +
        `<w:tblGrid>${cols.map((w) => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>` +
        trXml +
        `</w:tbl>` +
        wPara('', { spaceAfter: 80, lineSpacing: 220 })
    );
}

function buildCamatTableXml(
    report: ReportDetail,
    fontName: string,
    halfPt: number,
): string {
    const isPositif = report.pe?.transmissionRisk === 'POSITIF_PENULARAN';
    const smallPt = Math.max(17, halfPt - 2);
    const cols = [3200, CONTENT_WIDTH_TWIPS - 3200];
    const foggingText =
        report.foggingCycles.length > 0
            ? report.foggingCycles
                  .map(
                      (c) =>
                          `Siklus ${c.cycleNumber}: ${fmtShortDateId(c.scheduledDate)} (${c.status})`,
                  )
                  .join(' | ')
            : isPositif
              ? 'Menunggu penjadwalan Siklus 1 (H+0) dan Siklus 2 (H+7)'
              : 'Tidak dilakukan fogging; fokus pada PSN 3M Plus & abatisasi';

    const rows: Array<{ label: string; value: string; bold?: boolean }> = [
        {
            label: 'Status Risiko Penularan',
            value: isPositif
                ? 'POSITIF PENULARAN (Wajib Penanggulangan Fokus)'
                : 'NEGATIF PENULARAN (Pemantauan & PSN 3M Plus)',
            bold: true,
        },
        {
            label: 'ABJ / House Index (HI)',
            value: `ABJ ${report.pe?.abj ?? '-'}% | HI ${report.pe?.houseIndex ?? '-'}% (${report.pe?.housesPositive ?? 0} dari ${report.pe?.housesInspected ?? 0} rumah positif jentik)`,
        },
        { label: 'Jadwal Pengasapan (Fogging)', value: foggingText },
    ];

    const headerRow =
        `<w:tr>` +
        `<w:tc><w:tcPr><w:tcW w:w="${cols[0]}" w:type="dxa"/><w:shd w:val="clear" w:color="auto" w:fill="E5E7EB"/></w:tcPr>${wPara(
            wRun('Parameter Lapangan', {
                font: fontName,
                sizeHalfPt: smallPt,
                bold: true,
            }),
            { spaceAfter: 20, lineSpacing: 240 },
        )}</w:tc>` +
        `<w:tc><w:tcPr><w:tcW w:w="${cols[1]}" w:type="dxa"/><w:shd w:val="clear" w:color="auto" w:fill="E5E7EB"/></w:tcPr>${wPara(
            wRun('Keterangan', {
                font: fontName,
                sizeHalfPt: smallPt,
                bold: true,
            }),
            { spaceAfter: 20, lineSpacing: 240 },
        )}</w:tc></w:tr>`;

    const bodyRows = rows
        .map(
            (r) =>
                `<w:tr>` +
                `<w:tc><w:tcPr><w:tcW w:w="${cols[0]}" w:type="dxa"/></w:tcPr>${wPara(
                    wRun(r.label, { font: fontName, sizeHalfPt: smallPt }),
                    { spaceAfter: 20, lineSpacing: 240 },
                )}</w:tc>` +
                `<w:tc><w:tcPr><w:tcW w:w="${cols[1]}" w:type="dxa"/></w:tcPr>${wPara(
                    wRun(r.value, {
                        font: fontName,
                        sizeHalfPt: smallPt,
                        bold: r.bold,
                    }),
                    { spaceAfter: 20, lineSpacing: 240 },
                )}</w:tc></w:tr>`,
        )
        .join('');

    return (
        `<w:tbl>` +
        `<w:tblPr><w:tblW w:w="${CONTENT_WIDTH_TWIPS}" w:type="dxa"/>` +
        `<w:tblBorders><w:top w:val="single" w:sz="6" w:space="0" w:color="111827"/><w:left w:val="single" w:sz="6" w:space="0" w:color="111827"/><w:bottom w:val="single" w:sz="6" w:space="0" w:color="111827"/><w:right w:val="single" w:sz="6" w:space="0" w:color="111827"/><w:insideH w:val="single" w:sz="4" w:space="0" w:color="6B7280"/><w:insideV w:val="single" w:sz="4" w:space="0" w:color="6B7280"/></w:tblBorders>` +
        `<w:tblCellMar><w:top w:w="50" w:type="dxa"/><w:left w:w="80" w:type="dxa"/><w:bottom w:w="50" w:type="dxa"/><w:right w:w="80" w:type="dxa"/></w:tblCellMar>` +
        `</w:tblPr>` +
        `<w:tblGrid>${cols.map((w) => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>` +
        headerRow +
        bodyRows +
        `</w:tbl>` +
        wPara('', { spaceAfter: 80, lineSpacing: 220 })
    );
}

function buildBoxXml(
    title: string,
    bodyText: string,
    fontName: string,
    halfPt: number,
): string {
    const lines = bodyText
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean);
    const inner = [
        wPara(wRun(title, { font: fontName, sizeHalfPt: halfPt, bold: true }), {
            spaceAfter: 40,
            lineSpacing: 250,
        }),
        ...lines.map((line, i) =>
            wPara(wRun(line, { font: fontName, sizeHalfPt: halfPt }), {
                spaceAfter: i === lines.length - 1 ? 0 : 30,
                lineSpacing: 250,
            }),
        ),
    ].join('');

    return (
        `<w:tbl>` +
        `<w:tblPr><w:tblW w:w="${CONTENT_WIDTH_TWIPS}" w:type="dxa"/>` +
        `<w:tblBorders><w:top w:val="single" w:sz="8" w:space="0" w:color="111827"/><w:left w:val="single" w:sz="8" w:space="0" w:color="111827"/><w:bottom w:val="single" w:sz="8" w:space="0" w:color="111827"/><w:right w:val="single" w:sz="8" w:space="0" w:color="111827"/></w:tblBorders>` +
        `<w:tblCellMar><w:top w:w="100" w:type="dxa"/><w:left w:w="140" w:type="dxa"/><w:bottom w:w="100" w:type="dxa"/><w:right w:w="140" w:type="dxa"/></w:tblCellMar>` +
        `</w:tblPr>` +
        `<w:tblGrid><w:gridCol w:w="${CONTENT_WIDTH_TWIPS}"/></w:tblGrid>` +
        `<w:tr><w:tc><w:tcPr><w:tcW w:w="${CONTENT_WIDTH_TWIPS}" w:type="dxa"/></w:tcPr>${inner}</w:tc></w:tr>` +
        `</w:tbl>` +
        wPara('', { spaceAfter: 80, lineSpacing: 220 })
    );
}

function buildManualSignatureTableXml(params: {
    mode: 'head_only' | 'both';
    meta: ResolvedPeDocumentMeta;
    letterDate: string;
    media: MediaRegistry;
    fontName: string;
    halfPt: number;
}): string {
    const { mode, meta, letterDate, media, fontName, halfPt } = params;
    const colW = Math.floor(CONTENT_WIDTH_TWIPS / 2);

    const buildSignerCell = (sig: {
        top1?: string;
        top2: string;
        name: string;
        nip: string;
        dataUrl: string | null;
    }) => {
        const cleanName =
            sig.name && sig.name !== '—' ? sig.name.trim() : '';
        const cleanNip = sig.nip?.trim() ?? '';
        const img = isValidPeImageDataUrl(sig.dataUrl)
            ? parseDataUrlImage(sig.dataUrl)
            : null;

        const parts: string[] = [];
        if (sig.top1) {
            parts.push(
                wPara(wRun(sig.top1, { font: fontName, sizeHalfPt: halfPt }), {
                    align: 'center',
                    spaceAfter: 20,
                    lineSpacing: 240,
                }),
            );
        }
        parts.push(
            wPara(wRun(sig.top2, { font: fontName, sizeHalfPt: halfPt }), {
                align: 'center',
                spaceAfter: 60,
                lineSpacing: 240,
            }),
        );
        if (img) {
            const registered = media.register(img);
            const { cxEmu, cyEmu } = fitImageEmu(
                img.widthPx,
                img.heightPx,
                1600 * EMU_PER_TWIP,
                680 * EMU_PER_TWIP,
            );
            parts.push(
                wPara(
                    wDrawingInline({
                        rId: registered.rId,
                        docPrId: registered.docPrId,
                        name: registered.filename,
                        cxEmu,
                        cyEmu,
                    }),
                    { align: 'center', spaceAfter: 60, lineSpacing: 240 },
                ),
            );
        } else {
            parts.push(
                wPara('', { spaceAfter: 400, lineSpacing: 240 }),
            );
        }
        parts.push(
            wPara(
                wRun(cleanName || '( _________________________ )', {
                    font: fontName,
                    sizeHalfPt: halfPt,
                    bold: true,
                    underline: true,
                }),
                { align: 'center', spaceAfter: 20, lineSpacing: 240 },
            ),
            wPara(
                wRun(`NIP. ${cleanNip || '..............................'}`, {
                    font: fontName,
                    sizeHalfPt: Math.max(17, halfPt - 2),
                }),
                { align: 'center', spaceAfter: 20, lineSpacing: 240 },
            ),
        );
        return `<w:tc><w:tcPr><w:tcW w:w="${colW}" w:type="dxa"/></w:tcPr>${parts.join('')}</w:tc>`;
    };

    const headCell = buildSignerCell({
        top1: meta.headPrefix,
        top2: meta.headTitle,
        name: meta.headOfPuskesmasName,
        nip: meta.headOfPuskesmasNip,
        dataUrl: meta.headSignatureDataUrl,
    });
    const officerCell = buildSignerCell({
        top1: `${meta.signatureCity}, ${letterDate}`,
        top2: meta.officerTitle,
        name: meta.officerName,
        nip: meta.officerNip,
        dataUrl: meta.officerSignatureDataUrl,
    });
    const emptyCell = `<w:tc><w:tcPr><w:tcW w:w="${colW}" w:type="dxa"/></w:tcPr>${wPara('', { spaceAfter: 0 })}</w:tc>`;

    const rowCells =
        mode === 'both' ? `${headCell}${officerCell}` : `${emptyCell}${headCell}`;

    return (
        wPara('', { spaceAfter: 120, lineSpacing: 220 }) +
        `<w:tbl>` +
        `<w:tblPr><w:tblW w:w="${CONTENT_WIDTH_TWIPS}" w:type="dxa"/>` +
        `<w:tblBorders><w:top w:val="none"/><w:left w:val="none"/><w:bottom w:val="none"/><w:right w:val="none"/><w:insideH w:val="none"/><w:insideV w:val="none"/></w:tblBorders>` +
        `</w:tblPr>` +
        `<w:tblGrid><w:gridCol w:w="${colW}"/><w:gridCol w:w="${colW}"/></w:tblGrid>` +
        `<w:tr>${rowCells}</w:tr>` +
        `</w:tbl>`
    );
}

function finalizeDocxPackage(
    bodyXml: string,
    media: MediaRegistry,
    fontName: string,
    halfPt: number,
): Buffer {
    const mediaItems = media.getAll();
    const hasPng = mediaItems.some((m) => m.ext === 'png');
    const hasJpeg = mediaItems.some((m) => m.ext === 'jpeg');

    const contentTypesXml =
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
        `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
        `<Default Extension="xml" ContentType="application/xml"/>` +
        (hasPng ? `<Default Extension="png" ContentType="image/png"/>` : '') +
        (hasJpeg
            ? `<Default Extension="jpeg" ContentType="image/jpeg"/>`
            : '') +
        `<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>` +
        `<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>` +
        `</Types>`;

    const rootRelsXml =
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
        `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>` +
        `</Relationships>`;

    const docRelsXml =
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
        `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
        mediaItems
            .map(
                (m) =>
                    `<Relationship Id="${m.rId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${m.filename}"/>`,
            )
            .join('') +
        `</Relationships>`;

    const stylesXml =
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">` +
        `<w:docDefaults><w:rPrDefault><w:rPr>` +
        `<w:rFonts w:ascii="${xmlEscape(fontName)}" w:hAnsi="${xmlEscape(fontName)}" w:cs="${xmlEscape(fontName)}"/>` +
        `<w:sz w:val="${halfPt}"/><w:szCs w:val="${halfPt}"/>` +
        `</w:rPr></w:rPrDefault></w:docDefaults>` +
        `<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>` +
        `</w:styles>`;

    const documentXml =
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" ` +
        `xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ` +
        `xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" ` +
        `xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" ` +
        `xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">` +
        `<w:body>${bodyXml}` +
        `<w:sectPr><w:pgSz w:w="11906" w:h="16838"/>` +
        `<w:pgMar w:top="850" w:right="1134" w:bottom="960" w:left="1134" w:header="450" w:footer="450" w:gutter="0"/>` +
        `</w:sectPr></w:body></w:document>`;

    const entries: ZipEntry[] = [
        { name: '[Content_Types].xml', data: contentTypesXml },
        { name: '_rels/.rels', data: rootRelsXml },
        { name: 'word/_rels/document.xml.rels', data: docRelsXml },
        { name: 'word/styles.xml', data: stylesXml },
        { name: 'word/document.xml', data: documentXml },
        ...mediaItems.map((m) => ({
            name: `word/media/${m.filename}`,
            data: m.buffer,
            store: true,
        })),
    ];

    return buildZipBuffer(entries);
}

/**
 * Generates a SRIKANDI TTE compatible `.docx` document where every `${...}`
 * variable remains intact inside a single unbroken XML `<w:t>` run.
 */
export function buildSuratSrikandiDocx(params: {
    report?: ReportDetail | null;
    meta: ResolvedPeDocumentMeta;
    puskesmasName?: string | null;
    kota?: string | null;
}): Buffer {
    const { report, meta, puskesmasName, kota } = params;
    const media = new MediaRegistry();
    const fontName = resolveDocxFontName(meta);
    const halfPt = resolveBodyHalfPt(meta);
    const peDateStr = report
        ? fmtDateId(report.pe?.peDate ?? new Date())
        : fmtDateId(new Date());
    const vars = buildVarsFromContext({
        report,
        meta,
        peDateStr,
        puskesmasName,
        kota,
    });
    const t = (tpl: string) => interpolatePeLetterTemplate(tpl, vars);
    const isPositif = report?.pe?.transmissionRisk === 'POSITIF_PENULARAN';

    const parts: string[] = [];
    parts.push(buildKopSuratXml(meta, media, fontName));

    // Right-aligned date line directly under Kop Surat: "Cirebon, ${tanggal_naskah}"
    parts.push(
        wPara(
            wRun(`${meta.signatureCity}, ${t(meta.srikandiTanggalText)}`, {
                font: fontName,
                sizeHalfPt: halfPt,
            }),
            { align: 'right', spaceAfter: 80, lineSpacing: 240 },
        ),
    );

    // Header metadata lines (Nomor, Sifat, Lampiran, Hal)
    const metaRows: Array<{ label: string; value: string; boldValue?: boolean }> =
        [{ label: 'Nomor', value: t(meta.srikandiNomor) }];
    if (meta.srikandiSifat.trim()) {
        metaRows.push({ label: 'Sifat', value: t(meta.srikandiSifat) });
    }
    if (meta.srikandiLampiran.trim()) {
        metaRows.push({ label: 'Lampiran', value: t(meta.srikandiLampiran) });
    }
    metaRows.push({ label: 'Hal', value: t(meta.srikandiHal) });
    parts.push(buildBorderlessMetaTable(metaRows, fontName, halfPt));
    parts.push(wPara('', { spaceAfter: 100, lineSpacing: 220 }));

    // Recipient block: "Yth. ${jabatan_tujuan}" + indented "di" + indented "<kota>"
    const kepadaPrefix = t(meta.srikandiKepadaPrefix).trim();
    const tujuanLines = t(meta.srikandiTujuan)
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean);
    if (tujuanLines.length === 0) {
        tujuanLines.push('${jabatan_tujuan}');
    }
    tujuanLines.forEach((line, idx) => {
        const displayLine =
            idx === 0 && kepadaPrefix ? `${kepadaPrefix} ${line}` : line;
        parts.push(
            wPara(wRun(displayLine, { font: fontName, sizeHalfPt: halfPt }), {
                spaceAfter: 20,
                lineSpacing: 240,
            }),
        );
    });
    const tujuanKota = t(meta.srikandiTujuanKota).trim() || meta.signatureCity;
    parts.push(
        wPara(wRun('di', { font: fontName, sizeHalfPt: halfPt }), {
            leftIndent: 420,
            spaceAfter: 20,
            lineSpacing: 240,
        }),
        wPara(wRun(tujuanKota, { font: fontName, sizeHalfPt: halfPt }), {
            leftIndent: 420,
            spaceAfter: 160,
            lineSpacing: 240,
        }),
    );

    // Optional opening salutation
    if (meta.srikandiSalam.trim()) {
        parts.push(
            wPara(
                wRun(t(meta.srikandiSalam), {
                    font: fontName,
                    sizeHalfPt: halfPt,
                }),
                { spaceAfter: 100, lineSpacing: 276 },
            ),
        );
    }

    // Main opening paragraphs (first-line indented ~1cm per SRIKANDI official layout)
    for (const para of t(meta.srikandiPembuka)
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean)) {
        parts.push(
            wPara(wRun(para, { font: fontName, sizeHalfPt: halfPt }), {
                align: 'both',
                firstLineIndent: 567,
                spaceAfter: 100,
                lineSpacing: 276,
            }),
        );
    }

    // Optional PE Entomology table when exporting for a specific case
    if (report && meta.srikandiShowTable) {
        parts.push(buildEntomologyTableXml(report, fontName, halfPt));
    }

    // Optional Tindak Lanjut box
    const tlBody = meta.srikandiTindakLanjutBody.trim()
        ? t(meta.srikandiTindakLanjutBody)
        : report
          ? (report.pe?.recommendation ??
            (isPositif
                ? 'Direkomendasikan pelaksanaan Fogging Fokus 2 Siklus (H+0 dan H+7), Larvasidasi (Abatisasi), serta gerakan PSN 3M Plus serentak di lokasi fokus.'
                : 'Tidak diperlukan fogging fokus. Dilaksanakan PSN 3M Plus, abatisasi selektif, serta penyuluhan Jumantik mandiri di tingkat RT/RW.'))
          : '';
    if (meta.srikandiShowTindakLanjutBox && tlBody.trim()) {
        parts.push(
            buildBoxXml(
                t(meta.srikandiTindakLanjutTitle),
                tlBody,
                fontName,
                halfPt,
            ),
        );
    }

    // Optional free-form paragraphs
    if (meta.srikandiIsiTambahan.trim()) {
        for (const para of t(meta.srikandiIsiTambahan)
            .split('\n')
            .map((l) => l.trim())
            .filter(Boolean)) {
            parts.push(
                wPara(wRun(para, { font: fontName, sizeHalfPt: halfPt }), {
                    align: 'both',
                    firstLineIndent: 567,
                    spaceAfter: 100,
                    lineSpacing: 276,
                }),
            );
        }
    }

    // Closing paragraph
    for (const para of t(meta.srikandiPenutup)
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean)) {
        parts.push(
            wPara(wRun(para, { font: fontName, sizeHalfPt: halfPt }), {
                align: 'both',
                firstLineIndent: 567,
                spaceAfter: 180,
                lineSpacing: 276,
            }),
        );
    }

    // Right-column SRIKANDI TTE signature block (literal placeholders, NO manual signature image)
    const sigLeftW = 5100;
    const sigRightW = CONTENT_WIDTH_TWIPS - sigLeftW;
    const sigLines: string[] = [
        wPara(
            wRun(t(meta.srikandiJabatanPengirim), {
                font: fontName,
                sizeHalfPt: halfPt,
            }),
            { spaceAfter: 60, lineSpacing: 240 },
        ),
        wPara('', { spaceAfter: 240, lineSpacing: 240 }),
        wPara(
            wRun(t(meta.srikandiTtdPlaceholder), {
                font: fontName,
                sizeHalfPt: halfPt,
            }),
            { leftIndent: 420, spaceAfter: 240, lineSpacing: 240 },
        ),
        wPara('', { spaceAfter: 120, lineSpacing: 240 }),
    ];
    if (meta.srikandiNamaPengirim.trim()) {
        sigLines.push(
            wPara(
                wRun(t(meta.srikandiNamaPengirim), {
                    font: fontName,
                    sizeHalfPt: halfPt,
                }),
                { spaceAfter: 20, lineSpacing: 240 },
            ),
        );
    }
    if (meta.srikandiPangkatPengirim.trim()) {
        sigLines.push(
            wPara(
                wRun(t(meta.srikandiPangkatPengirim), {
                    font: fontName,
                    sizeHalfPt: halfPt,
                }),
                { spaceAfter: 20, lineSpacing: 240 },
            ),
        );
    }
    if (meta.srikandiNipPengirim.trim()) {
        sigLines.push(
            wPara(
                wRun(t(meta.srikandiNipPengirim), {
                    font: fontName,
                    sizeHalfPt: halfPt,
                }),
                { spaceAfter: 20, lineSpacing: 240 },
            ),
        );
    }

    parts.push(
        `<w:tbl>` +
            `<w:tblPr><w:tblW w:w="${CONTENT_WIDTH_TWIPS}" w:type="dxa"/>` +
            `<w:tblBorders><w:top w:val="none"/><w:left w:val="none"/><w:bottom w:val="none"/><w:right w:val="none"/><w:insideH w:val="none"/><w:insideV w:val="none"/></w:tblBorders>` +
            `</w:tblPr>` +
            `<w:tblGrid><w:gridCol w:w="${sigLeftW}"/><w:gridCol w:w="${sigRightW}"/></w:tblGrid>` +
            `<w:tr>` +
            `<w:tc><w:tcPr><w:tcW w:w="${sigLeftW}" w:type="dxa"/></w:tcPr>${wPara('', { spaceAfter: 0 })}</w:tc>` +
            `<w:tc><w:tcPr><w:tcW w:w="${sigRightW}" w:type="dxa"/></w:tcPr>${sigLines.join('')}</w:tc>` +
            `</w:tr>` +
            `</w:tbl>`,
    );

    // Optional Tembusan
    const tembusanLines = meta.srikandiTembusan.trim()
        ? t(meta.srikandiTembusan)
              .split('\n')
              .map((l) => l.trim())
              .filter(Boolean)
        : [];
    if (tembusanLines.length > 0) {
        parts.push(
            wPara(
                wRun(t(meta.srikandiTembusanTitle), {
                    font: fontName,
                    sizeHalfPt: Math.max(17, halfPt - 2),
                    bold: true,
                }),
                { spaceBefore: 160, spaceAfter: 30, lineSpacing: 240 },
            ),
        );
        for (const line of tembusanLines) {
            parts.push(
                wPara(
                    wRun(line, {
                        font: fontName,
                        sizeHalfPt: Math.max(17, halfPt - 2),
                    }),
                    { spaceAfter: 20, lineSpacing: 240 },
                ),
            );
        }
    }

    // Optional BSrE electronic signature footnote
    if (
        meta.srikandiShowElectronicFooter &&
        meta.srikandiElectronicFooterText.trim()
    ) {
        parts.push(
            wPara(
                wRun(t(meta.srikandiElectronicFooterText), {
                    font: fontName,
                    sizeHalfPt: 15,
                    italic: true,
                    color: '4B5563',
                }),
                {
                    align: 'center',
                    spaceBefore: 240,
                    spaceAfter: 0,
                    lineSpacing: 220,
                    borderTop:
                        '<w:top w:val="single" w:sz="4" w:space="4" w:color="D1D5DB"/>',
                },
            ),
        );
    }

    return finalizeDocxPackage(parts.join(''), media, fontName, halfPt);
}

/**
 * Generates Surat Hasil PE ke Kepala Dinas Kesehatan as `.docx`.
 */
export function buildSuratKadinkesDocx(params: {
    report: ReportDetail;
    meta: ResolvedPeDocumentMeta;
}): Buffer {
    const { report, meta } = params;
    const media = new MediaRegistry();
    const fontName = resolveDocxFontName(meta);
    const halfPt = resolveBodyHalfPt(meta);
    const peDateStr = fmtDateId(report.pe?.peDate ?? new Date());
    const letterDate = meta.letterDateText || peDateStr;
    const vars = buildVarsFromContext({ report, meta, peDateStr });
    const t = (tpl: string) => interpolatePeLetterTemplate(tpl, vars);
    const isPositif = report.pe?.transmissionRisk === 'POSITIF_PENULARAN';

    const parts: string[] = [];
    parts.push(buildKopSuratXml(meta, media, fontName));

    const headerRows: Array<{
        label: string;
        value: string;
        boldValue?: boolean;
        rightText?: string;
    }> = [
        {
            label: 'Nomor',
            value: t(meta.kadinkesNomor),
            rightText: `${meta.signatureCity}, ${letterDate}`,
        },
    ];
    if (meta.kadinkesSifat.trim()) {
        headerRows.push({
            label: 'Sifat',
            value: t(meta.kadinkesSifat),
            boldValue: true,
        });
    }
    if (meta.kadinkesLampiran.trim()) {
        headerRows.push({
            label: 'Lampiran',
            value: t(meta.kadinkesLampiran),
        });
    }
    headerRows.push({
        label: 'Perihal',
        value: t(meta.kadinkesPerihal),
        boldValue: true,
    });
    parts.push(buildBorderlessMetaTable(headerRows, fontName, halfPt));
    parts.push(wPara('', { spaceAfter: 100, lineSpacing: 220 }));

    if (meta.kadinkesKepadaPrefix.trim()) {
        parts.push(
            wPara(
                wRun(t(meta.kadinkesKepadaPrefix), {
                    font: fontName,
                    sizeHalfPt: halfPt,
                }),
                { spaceAfter: 20, lineSpacing: 240 },
            ),
        );
    }
    for (const line of t(meta.kadinkesKepada)
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean)) {
        parts.push(
            wPara(
                wRun(line, {
                    font: fontName,
                    sizeHalfPt: halfPt,
                    bold: !/^di\s+tempat$/i.test(line),
                }),
                { spaceAfter: 20, lineSpacing: 240 },
            ),
        );
    }
    parts.push(wPara('', { spaceAfter: 80, lineSpacing: 220 }));

    if (meta.kadinkesSalam.trim()) {
        parts.push(
            wPara(
                wRun(t(meta.kadinkesSalam), {
                    font: fontName,
                    sizeHalfPt: halfPt,
                }),
                { spaceAfter: 80, lineSpacing: 276 },
            ),
        );
    }

    for (const para of t(meta.kadinkesPembuka)
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean)) {
        parts.push(
            wPara(wRun(para, { font: fontName, sizeHalfPt: halfPt }), {
                align: 'both',
                spaceAfter: 100,
                lineSpacing: 276,
            }),
        );
    }

    if (meta.kadinkesShowTable) {
        parts.push(buildEntomologyTableXml(report, fontName, halfPt));
    }

    if (meta.kadinkesShowTindakLanjutBox) {
        const tlBody = meta.kadinkesTindakLanjutBody.trim()
            ? t(meta.kadinkesTindakLanjutBody)
            : (report.pe?.recommendation ??
              (isPositif
                  ? 'Direkomendasikan pelaksanaan Fogging Fokus 2 Siklus (H+0 dan H+7), Larvasidasi (Abatisasi), serta gerakan PSN 3M Plus serentak di lokasi fokus.'
                  : 'Tidak diperlukan fogging fokus. Dilaksanakan PSN 3M Plus, abatisasi selektif, serta penyuluhan Jumantik mandiri di tingkat RT/RW.'));
        parts.push(
            buildBoxXml(
                t(meta.kadinkesTindakLanjutTitle),
                tlBody,
                fontName,
                halfPt,
            ),
        );
    }

    if (meta.kadinkesIsiTambahan.trim()) {
        for (const para of t(meta.kadinkesIsiTambahan)
            .split('\n')
            .map((l) => l.trim())
            .filter(Boolean)) {
            parts.push(
                wPara(wRun(para, { font: fontName, sizeHalfPt: halfPt }), {
                    align: 'both',
                    spaceAfter: 100,
                    lineSpacing: 276,
                }),
            );
        }
    }

    for (const para of t(meta.kadinkesPenutup)
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean)) {
        parts.push(
            wPara(wRun(para, { font: fontName, sizeHalfPt: halfPt }), {
                align: 'both',
                spaceAfter: 120,
                lineSpacing: 276,
            }),
        );
    }

    parts.push(
        buildManualSignatureTableXml({
            mode: meta.kadinkesSignerMode,
            meta,
            letterDate,
            media,
            fontName,
            halfPt,
        }),
    );

    const tembusanLines = meta.kadinkesTembusan.trim()
        ? t(meta.kadinkesTembusan)
              .split('\n')
              .map((l) => l.trim())
              .filter(Boolean)
        : [];
    if (tembusanLines.length > 0) {
        parts.push(
            wPara(
                wRun(t(meta.kadinkesTembusanTitle), {
                    font: fontName,
                    sizeHalfPt: Math.max(17, halfPt - 2),
                    bold: true,
                }),
                { spaceBefore: 140, spaceAfter: 30, lineSpacing: 240 },
            ),
        );
        for (const line of tembusanLines) {
            parts.push(
                wPara(
                    wRun(line, {
                        font: fontName,
                        sizeHalfPt: Math.max(17, halfPt - 2),
                    }),
                    { spaceAfter: 20, lineSpacing: 240 },
                ),
            );
        }
    }

    return finalizeDocxPackage(parts.join(''), media, fontName, halfPt);
}

/**
 * Generates Surat Pemberitahuan Camat & Lurah as `.docx`.
 */
export function buildSuratCamatLurahDocx(params: {
    report: ReportDetail;
    meta: ResolvedPeDocumentMeta;
}): Buffer {
    const { report, meta } = params;
    const media = new MediaRegistry();
    const fontName = resolveDocxFontName(meta);
    const halfPt = resolveBodyHalfPt(meta);
    const peDateStr = fmtDateId(report.pe?.peDate ?? new Date());
    const letterDate = meta.letterDateText || peDateStr;
    const vars = buildVarsFromContext({ report, meta, peDateStr });
    const t = (tpl: string) => interpolatePeLetterTemplate(tpl, vars);

    const parts: string[] = [];
    parts.push(buildKopSuratXml(meta, media, fontName));

    const headerRows: Array<{
        label: string;
        value: string;
        boldValue?: boolean;
        rightText?: string;
    }> = [
        {
            label: 'Nomor',
            value: t(meta.camatNomor),
            rightText: `${meta.signatureCity}, ${letterDate}`,
        },
    ];
    if (meta.camatSifat.trim()) {
        headerRows.push({
            label: 'Sifat',
            value: t(meta.camatSifat),
            boldValue: true,
        });
    }
    if (meta.camatLampiran.trim()) {
        headerRows.push({ label: 'Lampiran', value: t(meta.camatLampiran) });
    }
    headerRows.push({
        label: 'Perihal',
        value: t(meta.camatPerihal),
        boldValue: true,
    });
    parts.push(buildBorderlessMetaTable(headerRows, fontName, halfPt));
    parts.push(wPara('', { spaceAfter: 100, lineSpacing: 220 }));

    if (meta.camatKepadaPrefix.trim()) {
        parts.push(
            wPara(
                wRun(t(meta.camatKepadaPrefix), {
                    font: fontName,
                    sizeHalfPt: halfPt,
                }),
                { spaceAfter: 20, lineSpacing: 240 },
            ),
        );
    }
    for (const line of t(meta.camatKepada)
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean)) {
        parts.push(
            wPara(
                wRun(line, {
                    font: fontName,
                    sizeHalfPt: halfPt,
                    bold: !/^di\s+tempat$/i.test(line),
                }),
                { spaceAfter: 20, lineSpacing: 240 },
            ),
        );
    }
    parts.push(wPara('', { spaceAfter: 80, lineSpacing: 220 }));

    if (meta.camatSalam.trim()) {
        parts.push(
            wPara(
                wRun(t(meta.camatSalam), {
                    font: fontName,
                    sizeHalfPt: halfPt,
                }),
                { spaceAfter: 80, lineSpacing: 276 },
            ),
        );
    }

    for (const para of t(meta.camatPembuka)
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean)) {
        parts.push(
            wPara(wRun(para, { font: fontName, sizeHalfPt: halfPt }), {
                align: 'both',
                spaceAfter: 100,
                lineSpacing: 276,
            }),
        );
    }

    if (meta.camatShowTable) {
        parts.push(buildCamatTableXml(report, fontName, halfPt));
    }

    if (meta.camatShowDukunganBox) {
        parts.push(
            buildBoxXml(
                t(meta.camatDukunganTitle),
                t(meta.camatDukunganBody),
                fontName,
                halfPt,
            ),
        );
    }

    if (meta.camatIsiTambahan.trim()) {
        for (const para of t(meta.camatIsiTambahan)
            .split('\n')
            .map((l) => l.trim())
            .filter(Boolean)) {
            parts.push(
                wPara(wRun(para, { font: fontName, sizeHalfPt: halfPt }), {
                    align: 'both',
                    spaceAfter: 100,
                    lineSpacing: 276,
                }),
            );
        }
    }

    for (const para of t(meta.camatPenutup)
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean)) {
        parts.push(
            wPara(wRun(para, { font: fontName, sizeHalfPt: halfPt }), {
                align: 'both',
                spaceAfter: 120,
                lineSpacing: 276,
            }),
        );
    }

    parts.push(
        buildManualSignatureTableXml({
            mode: meta.camatSignerMode,
            meta,
            letterDate,
            media,
            fontName,
            halfPt,
        }),
    );

    const tembusanLines = meta.camatTembusan.trim()
        ? t(meta.camatTembusan)
              .split('\n')
              .map((l) => l.trim())
              .filter(Boolean)
        : [];
    if (tembusanLines.length > 0) {
        parts.push(
            wPara(
                wRun(t(meta.camatTembusanTitle), {
                    font: fontName,
                    sizeHalfPt: Math.max(17, halfPt - 2),
                    bold: true,
                }),
                { spaceBefore: 140, spaceAfter: 30, lineSpacing: 240 },
            ),
        );
        for (const line of tembusanLines) {
            parts.push(
                wPara(
                    wRun(line, {
                        font: fontName,
                        sizeHalfPt: Math.max(17, halfPt - 2),
                    }),
                    { spaceAfter: 20, lineSpacing: 240 },
                ),
            );
        }
    }

    return finalizeDocxPackage(parts.join(''), media, fontName, halfPt);
}
