import { NextResponse } from 'next/server';
import { consumeRateLimit } from '@/lib/rate-limit';
import { isValidWilayahCode } from '@/lib/security';
import {
    getCities,
    getDistricts,
    getProvinces,
    getVillages,
} from '@/lib/services/sumopod';
import { requireActor, type Actor } from '@/lib/session';

export async function GET(req: Request) {
    let actor: Actor;
    try {
        actor = await requireActor();
    } catch {
        return NextResponse.json(
            { error: 'Sesi berakhir. Masuk ulang.' },
            { status: 401 },
        );
    }

    const limit = await consumeRateLimit(`api:wilayah:${actor.userId}`, 60, 60);
    if (!limit.allowed) {
        return NextResponse.json(
            { error: 'Terlalu banyak permintaan. Coba sebentar lagi.' },
            {
                status: 429,
                headers: { 'Retry-After': String(limit.retryAfter ?? 60) },
            },
        );
    }

    const { searchParams } = new URL(req.url);
    const level = searchParams.get('level') || 'provinsi';
    const q = searchParams.get('q')?.trim().slice(0, 100) || undefined;

    try {
        if (level === 'provinsi') {
            const provinces = await getProvinces(q);
            return NextResponse.json({ data: provinces });
        }

        if (level === 'kota') {
            const provinsiCode = (searchParams.get('provinsi') || '').trim();
            if (!provinsiCode || !isValidWilayahCode(provinsiCode)) {
                return NextResponse.json(
                    {
                        error: 'Parameter kode provinsi wajib diisi dan harus valid',
                    },
                    { status: 400 },
                );
            }
            const cities = await getCities(provinsiCode, q);
            return NextResponse.json({ data: cities });
        }

        if (level === 'kecamatan') {
            const kotaCode = (searchParams.get('kota') || '').trim();
            if (!kotaCode || !isValidWilayahCode(kotaCode)) {
                return NextResponse.json(
                    {
                        error: 'Parameter kode kota wajib diisi dan harus valid',
                    },
                    { status: 400 },
                );
            }
            const districts = await getDistricts(kotaCode, q);
            return NextResponse.json({ data: districts });
        }

        if (level === 'kelurahan') {
            const kecamatanCode = (searchParams.get('kecamatan') || '').trim();
            const kecamatanName =
                searchParams.get('kecamatanName')?.trim().slice(0, 100) ||
                undefined;
            if (!kecamatanCode && !kecamatanName) {
                return NextResponse.json(
                    { error: 'Parameter kode atau nama kecamatan wajib diisi' },
                    { status: 400 },
                );
            }
            if (kecamatanCode && !isValidWilayahCode(kecamatanCode)) {
                return NextResponse.json(
                    { error: 'Kode kecamatan tidak valid' },
                    { status: 400 },
                );
            }
            const villages = await getVillages(kecamatanCode, kecamatanName, q);
            return NextResponse.json({ data: villages });
        }

        return NextResponse.json(
            {
                error: 'Level wilayah tidak valid (pilihan: provinsi, kota, kecamatan, kelurahan)',
            },
            { status: 400 },
        );
    } catch (error) {
        console.error('Error fetching wilayah:', error);
        return NextResponse.json(
            { error: 'Gagal memuat data wilayah' },
            { status: 500 },
        );
    }
}
