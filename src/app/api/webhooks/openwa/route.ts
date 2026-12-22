import { type NextRequest, NextResponse } from 'next/server';
import { ensureDatabaseSchema } from '@/db/ensure-schema';
import {
    type OpenWaWebhookPayload,
    processOpenWaWebhookEvent,
    readWebhookSecret,
    verifyOpenWaSignature,
} from '@/lib/openwa-webhook';

const MAX_WEBHOOK_BYTES = 256 * 1024; // 256 KB

export async function GET() {
    return NextResponse.json(
        {
            ok: true,
            service: 'wali-epi-openwa-webhook',
            method: 'POST',
            signatureHeader: 'X-OpenWA-Signature',
        },
        { status: 200 },
    );
}

export async function POST(request: NextRequest) {
    try {
        await ensureDatabaseSchema();

        const contentLength = Number(
            request.headers.get('content-length') ?? 0,
        );
        if (
            Number.isFinite(contentLength) &&
            contentLength > MAX_WEBHOOK_BYTES
        ) {
            return NextResponse.json(
                { ok: false, error: 'Payload melebihi batas 256 KB.' },
                { status: 413 },
            );
        }

        const rawBody = await request.text();
        if (Buffer.byteLength(rawBody, 'utf8') > MAX_WEBHOOK_BYTES) {
            return NextResponse.json(
                { ok: false, error: 'Payload melebihi batas 256 KB.' },
                { status: 413 },
            );
        }

        const { secret } = await readWebhookSecret();
        if (!secret) {
            console.warn(
                JSON.stringify({
                    level: 'warn',
                    event: 'openwa_webhook_unconfigured',
                    message: 'WHATSAPP_WEBHOOK_SECRET belum diatur',
                }),
            );
            return NextResponse.json(
                {
                    ok: false,
                    error: 'WHATSAPP_WEBHOOK_SECRET belum dikonfigurasi di server VEKTORIS.',
                },
                { status: 503 },
            );
        }

        const signature =
            request.headers.get('x-openwa-signature') ??
            request.headers.get('x-hub-signature-256') ??
            request.headers.get('x-webhook-signature');
        if (!verifyOpenWaSignature(rawBody, signature, secret)) {
            console.warn(
                JSON.stringify({
                    level: 'warn',
                    event: 'openwa_webhook_invalid_signature',
                    hasSignatureHeader: Boolean(signature),
                }),
            );
            return NextResponse.json(
                { ok: false, error: 'Tanda tangan webhook tidak valid.' },
                { status: 401 },
            );
        }

        let payload: OpenWaWebhookPayload;
        try {
            const parsed = JSON.parse(rawBody) as unknown;
            if (!parsed || typeof parsed !== 'object') {
                return NextResponse.json(
                    { ok: false, error: 'Body JSON harus berupa objek.' },
                    { status: 400 },
                );
            }
            payload = parsed as OpenWaWebhookPayload;
        } catch {
            return NextResponse.json(
                { ok: false, error: 'Body bukan JSON valid.' },
                { status: 400 },
            );
        }

        if (typeof payload.event !== 'string' || !payload.event.trim()) {
            return NextResponse.json(
                { ok: false, error: 'Field "event" wajib diisi.' },
                { status: 400 },
            );
        }

        const result = await processOpenWaWebhookEvent(payload);
        return NextResponse.json(result, { status: 200 });
    } catch (err) {
        console.error(
            JSON.stringify({
                level: 'error',
                event: 'openwa_webhook_error',
                message: err instanceof Error ? err.message : String(err),
            }),
        );
        return NextResponse.json(
            { ok: false, error: 'Gagal memproses event webhook.' },
            { status: 500 },
        );
    }
}
