import { AuthShell } from '@/components/shell/auth-shell';

export default function LengkapiAkunLayout({
    children,
}: {
    children: React.ReactNode;
}) {
    return <AuthShell>{children}</AuthShell>;
}
