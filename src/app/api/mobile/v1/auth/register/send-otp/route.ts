import { sendRegisterOtpAction } from '@/app/daftar/actions';
import { apiError, apiJson } from '@/lib/api-auth';
import type { RegisterInput } from '@/lib/auth-schemas';

export async function POST(request: Request) {
    let body: unknown;
    try {
        body = await request.json();
    } catch {
        return apiError('Body JSON tidak valid.', 400, 'INVALID_JSON');
    }

    const result = await sendRegisterOtpAction(body as RegisterInput);
    if (!result.ok) {
        const isRateLimit = result.error.toLowerCase().includes('terlalu banyak');
        return apiError(
            result.error,
            isRateLimit ? 429 : 400,
            isRateLimit ? 'RATE_LIMITED' : 'SEND_OTP_FAILED',
            result.fieldErrors ? { fieldErrors: result.fieldErrors } : undefined,
        );
    }

    return apiJson({ ok: true });
}
