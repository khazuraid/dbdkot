import { randomBytes } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { getDb } from '../db';
import { ensureDatabaseSchema } from '../db/ensure-schema';
import { shortLinks } from '../db/schema';
import { buildAppUrl, resolveAppOrigin } from './domain/wa-templates';

const SHORT_LINK_ALPHABET =
    'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
const ALPHABET_LEN = SHORT_LINK_ALPHABET.length; // 57
const MAX_UNBIASED_BYTE = Math.floor(256 / ALPHABET_LEN) * ALPHABET_LEN; // 228

const INTERNAL_ROUTE_PREFIX_RE =
    /^\/(?:laporan|ghpr|paghbtb|pe|tindak-lanjut|admin\/koreksi-wilayah)(?:\/|\?|$)/;

export function normalizeShortTargetPath(raw: string): string | null {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    if (trimmed.length > 512) return null;
    if (!trimmed.startsWith('/')) return null;
    if (trimmed.startsWith('//')) return null;
    if (/[\r\n\s]/.test(trimmed)) return null;
    if (trimmed.includes('://')) return null;
    return trimmed;
}

export function generateShortCode(length = 6): string {
    let code = '';
    while (code.length < length) {
        const bytes = randomBytes(Math.max(16, length * 2));
        for (const byte of bytes) {
            if (byte >= MAX_UNBIASED_BYTE) continue;
            code += SHORT_LINK_ALPHABET[byte % ALPHABET_LEN];
            if (code.length >= length) break;
        }
    }
    return code;
}

export async function getOrCreateShortPath(
    targetPath: string,
): Promise<string> {
    const normalized = normalizeShortTargetPath(targetPath);
    if (!normalized) return targetPath;
    if (normalized.startsWith('/s/')) return normalized;

    try {
        await ensureDatabaseSchema();
        const db = getDb();
        const [existing] = await db
            .select({ code: shortLinks.code })
            .from(shortLinks)
            .where(eq(shortLinks.targetPath, normalized))
            .limit(1);

        if (existing?.code) {
            return `/s/${existing.code}`;
        }

        for (let attempt = 0; attempt < 5; attempt++) {
            const candidate = generateShortCode(6);
            const inserted = await db
                .insert(shortLinks)
                .values({
                    code: candidate,
                    targetPath: normalized,
                })
                .onConflictDoNothing()
                .returning({ code: shortLinks.code });

            if (inserted[0]?.code) {
                return `/s/${inserted[0].code}`;
            }

            const [raceWinner] = await db
                .select({ code: shortLinks.code })
                .from(shortLinks)
                .where(eq(shortLinks.targetPath, normalized))
                .limit(1);

            if (raceWinner?.code) {
                return `/s/${raceWinner.code}`;
            }
        }
    } catch (err) {
        console.warn('[short-links] fallback to original path:', err);
    }

    return normalized;
}

export async function resolveShortLinkCode(
    code: string,
): Promise<string | null> {
    const trimmed = code.trim();
    if (!/^[A-Za-z0-9]{4,16}$/.test(trimmed)) return null;

    await ensureDatabaseSchema();
    const [row] = await getDb()
        .select({ targetPath: shortLinks.targetPath })
        .from(shortLinks)
        .where(eq(shortLinks.code, trimmed))
        .limit(1);

    if (!row?.targetPath) return null;
    return normalizeShortTargetPath(row.targetPath);
}

export async function buildShortAppUrl(
    targetPath: string,
    origin?: string,
): Promise<string> {
    const shortPath = await getOrCreateShortPath(targetPath);
    return buildAppUrl(shortPath, origin);
}

function escapeRegex(value: string): string {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export async function shortenAppUrlsInMessage(
    message: string,
    origin?: string,
    resolveShortPath: (path: string) => Promise<string> = getOrCreateShortPath,
): Promise<string> {
    if (!message) return message;
    const resolvedOrigin =
        origin !== undefined
            ? origin.trim().replace(/\/+$/, '')
            : resolveAppOrigin();

    const pathCache = new Map<string, string>();
    const getShort = async (rawPath: string): Promise<string> => {
        const normalized = normalizeShortTargetPath(rawPath);
        if (!normalized || normalized.startsWith('/s/')) return rawPath;
        if (!INTERNAL_ROUTE_PREFIX_RE.test(normalized)) return rawPath;
        const cached = pathCache.get(normalized);
        if (cached) return cached;
        const shortened = await resolveShortPath(normalized);
        pathCache.set(normalized, shortened);
        return shortened;
    };

    let output = message;

    if (resolvedOrigin) {
        const originPattern = new RegExp(
            `${escapeRegex(resolvedOrigin)}(\\/(?:laporan|ghpr|paghbtb|pe|tindak-lanjut|admin\\/koreksi-wilayah)[^\\s]*)`,
            'g',
        );
        const matches = Array.from(output.matchAll(originPattern));
        const replacements = new Map<string, string>();
        for (const m of matches) {
            const fullUrl = m[0];
            const rawPath = m[1];
            if (replacements.has(fullUrl)) continue;
            const shortPath = await getShort(rawPath);
            replacements.set(fullUrl, `${resolvedOrigin}${shortPath}`);
        }
        if (replacements.size > 0) {
            output = output.replace(
                originPattern,
                (full) => replacements.get(full) ?? full,
            );
        }
    } else {
        const tautanAbsPattern =
            /(Tautan[^:\n]*:\s*)(https?:\/\/[^/\s]+)(\/(?:laporan|ghpr|paghbtb|pe|tindak-lanjut|admin\/koreksi-wilayah)[^\s]*)/g;
        const absMatches = Array.from(output.matchAll(tautanAbsPattern));
        const absReplacements = new Map<string, string>();
        for (const m of absMatches) {
            const rawPath = m[3];
            if (absReplacements.has(rawPath)) continue;
            const shortPath = await getShort(rawPath);
            absReplacements.set(rawPath, shortPath);
        }
        if (absReplacements.size > 0) {
            output = output.replace(
                tautanAbsPattern,
                (_, prefix: string, host: string, rawPath: string) =>
                    `${prefix}${host}${absReplacements.get(rawPath) ?? rawPath}`,
            );
        }

        const relativePattern =
            /(Tautan[^:\n]*:\s*)(\/(?:laporan|ghpr|paghbtb|pe|tindak-lanjut|admin\/koreksi-wilayah)[^\s]*)/g;
        const matches = Array.from(output.matchAll(relativePattern));
        const replacements = new Map<string, string>();
        for (const m of matches) {
            const rawPath = m[2];
            if (replacements.has(rawPath)) continue;
            const shortPath = await getShort(rawPath);
            replacements.set(rawPath, shortPath);
        }
        if (replacements.size > 0) {
            output = output.replace(
                relativePattern,
                (_, prefix: string, rawPath: string) =>
                    `${prefix}${replacements.get(rawPath) ?? rawPath}`,
            );
        }
    }

    return output;
}
