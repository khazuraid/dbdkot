import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { isSafeBrandingUrl } from '@/lib/security';

/**
 * Turns a stored branding logo URL into a data URL React-PDF can embed.
 * Only local files strictly inside `public/` and already-encoded `data:image/`
 * URLs are accepted, preventing arbitrary file reads (path traversal) or
 * remote SSRF fetches during PDF rendering.
 */
export async function resolveSafePdfLogoDataUrl(
    logoUrl: string | null | undefined,
): Promise<string | null> {
    if (!logoUrl) return null;
    if (logoUrl.startsWith('data:image/')) return logoUrl;
    if (!isSafeBrandingUrl(logoUrl)) return null;
    if (logoUrl.startsWith('/') && !logoUrl.startsWith('//')) {
        let decoded: string;
        try {
            decoded = decodeURIComponent(logoUrl);
        } catch {
            return null;
        }
        const rel = decoded.replace(/^\/+/, '');
        if (!rel || rel.includes('\\') || rel.split('/').some((s) => s === '..')) {
            return null;
        }
        const publicDir = path.resolve(process.cwd(), 'public');
        const abs = path.resolve(publicDir, rel);
        if (!abs.startsWith(publicDir + path.sep)) {
            return null;
        }
        try {
            const buf = await readFile(abs);
            const ext = path.extname(rel).toLowerCase();
            const mime =
                ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg' : 'image/png';
            return `data:${mime};base64,${buf.toString('base64')}`;
        } catch {
            return null;
        }
    }
    return null;
}
