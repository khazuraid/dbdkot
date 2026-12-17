'use client';

import { createAuthClient } from 'better-auth/react';
import { usernameClient } from 'better-auth/client/plugins';

function resolveClientAuthBaseUrl(): string | undefined {
    if (typeof window !== 'undefined' && window.location?.origin) {
        return window.location.origin;
    }
    return process.env.NEXT_PUBLIC_APP_URL || undefined;
}

export const authClient = createAuthClient({
    baseURL: resolveClientAuthBaseUrl(),
    plugins: [usernameClient()],
});

export const { signIn, signUp, signOut, useSession } = authClient;
