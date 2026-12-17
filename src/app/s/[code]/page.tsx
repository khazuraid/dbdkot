import { connection } from 'next/server';
import { notFound, redirect } from 'next/navigation';
import { resolveShortLinkCode } from '@/lib/short-links';

export const instant = false;

export default async function ShortLinkRedirectPage({
    params,
}: {
    params: Promise<{ code: string }>;
}) {
    await connection();
    const { code } = await params;
    const targetPath = await resolveShortLinkCode(code);

    if (!targetPath) {
        notFound();
    }

    redirect(targetPath);
}
