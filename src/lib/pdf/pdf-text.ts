/**
 * Sanitizes text rendered inside `@react-pdf/renderer` using built-in
 * Helvetica (WinAnsi / CP1252) so Unicode symbols without valid advance
 * widths (`✓`, `≤`, `≥`, zero-width spaces) never cause glyph overlaps.
 */
export function sanitizePdfText(value: string | null | undefined): string {
    if (!value) return '';
    return value
        .replace(/[\u200B-\u200D\uFEFF]/g, '')
        .replace(/[✓✔]/g, 'X')
        .replace(/≤/g, '<=')
        .replace(/≥/g, '>=')
        .replace(/≠/g, '!=')
        .replace(/→/g, '->')
        .replace(/←/g, '<-')
        .replace(/•/g, '-')
        .replace(/–/g, '-');
}
