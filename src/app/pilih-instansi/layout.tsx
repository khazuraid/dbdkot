import { AuthShell } from '@/components/shell/auth-shell';

export default function PilihInstansiLayout({
    children,
}: {
    children: React.ReactNode;
}) {
    return <AuthShell>{children}</AuthShell>;
}
