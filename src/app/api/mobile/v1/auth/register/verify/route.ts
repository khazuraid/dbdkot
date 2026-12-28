import { verifyAndRegisterAction } from '@/app/daftar/actions';
import { apiError, apiJson } from '@/lib/api-auth';
import type { RegisterInput } from '@/lib/auth-schemas';

export async function POST(request: Request) {
    let body: unknown;
    try {
        body = await request.json();
    } catch {
        return apiError('Body JSON tidak valid.', 400, 'INVALID_JSON');
    }

    const result = await verifyAndRegisterAction(
        body as RegisterInput & { otp: string },
    );
    if (!result.ok) {
        return apiError(result.error, 400, 'VERIFY_OTP_FAILED');
    }

    return apiJson(
        {
            ok: true,
            status: 'PENDING',
            message:
                'Pendaftaran berhasil. Akun Anda menunggu persetujuan administrator Dinas Kesehatan.',
        },
        201,
    );
}
