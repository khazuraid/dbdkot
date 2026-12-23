'use client';

import { Mic, MicOff } from 'lucide-react';
import {
    useCallback,
    useEffect,
    useRef,
    useState,
    useSyncExternalStore,
} from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

type SpeechRecognitionAlternativeLike = { transcript: string };
type SpeechRecognitionResultLike = {
    0: SpeechRecognitionAlternativeLike;
    isFinal: boolean;
};
type SpeechRecognitionEventLike = {
    results: ArrayLike<SpeechRecognitionResultLike>;
};
type SpeechRecognitionLike = {
    lang: string;
    continuous: boolean;
    interimResults: boolean;
    onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
    onerror: ((ev: { error?: string }) => void) | null;
    onend: (() => void) | null;
    start: () => void;
    stop: () => void;
};

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
    if (typeof window === 'undefined') return null;
    const w = window as unknown as {
        SpeechRecognition?: SpeechRecognitionCtor;
        webkitSpeechRecognition?: SpeechRecognitionCtor;
    };
    return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

/**
 * 100% browser-side Indonesian voice dictation button (Web Speech API `id-ID`).
 * Automatically hides itself (`null`) when the browser does not support SpeechRecognition.
 */
export function VoiceDictationButton({
    onTranscript,
    lang = 'id-ID',
    className,
    label = 'Dikte Suara',
    compact = true,
}: {
    onTranscript: (text: string) => void;
    lang?: string;
    className?: string;
    label?: string;
    compact?: boolean;
}) {
    const supported = useSyncExternalStore(
        () => () => undefined,
        () => Boolean(getSpeechRecognitionCtor()),
        () => false,
    );
    const [listening, setListening] = useState(false);
    const recRef = useRef<SpeechRecognitionLike | null>(null);

    useEffect(() => {
        return () => {
            try {
                recRef.current?.stop();
            } catch {
                // ignore
            }
        };
    }, []);

    const toggle = useCallback(() => {
        const Ctor = getSpeechRecognitionCtor();
        if (!Ctor) return;

        if (listening && recRef.current) {
            try {
                recRef.current.stop();
            } catch {
                // ignore
            }
            setListening(false);
            return;
        }

        try {
            const rec = new Ctor();
            rec.lang = lang;
            rec.continuous = false;
            rec.interimResults = false;
            rec.onresult = (ev) => {
                const chunks: string[] = [];
                for (let i = 0; i < ev.results.length; i++) {
                    const part = ev.results[i]?.[0]?.transcript?.trim();
                    if (part) chunks.push(part);
                }
                const combined = chunks.join(' ').trim();
                if (combined) onTranscript(combined);
            };
            rec.onerror = (ev) => {
                setListening(false);
                if (ev.error === 'not-allowed') {
                    toast.error('Izin mikrofon ditolak oleh browser.');
                } else if (ev.error !== 'no-speech' && ev.error !== 'aborted') {
                    toast.error('Gagal mengenali suara. Coba ucapkan lebih jelas.');
                }
            };
            rec.onend = () => {
                setListening(false);
            };
            recRef.current = rec;
            rec.start();
            setListening(true);
        } catch {
            setListening(false);
            toast.error('Dikte suara tidak dapat dimulai pada perangkat ini.');
        }
    }, [lang, listening, onTranscript]);

    if (!supported) return null;

    return (
        <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={toggle}
            title={listening ? 'Hentikan dikte suara' : `${label} (${lang})`}
            aria-label={listening ? 'Hentikan dikte suara' : label}
            className={cn(
                'gap-1.5',
                listening &&
                    'border-[#e11d48] bg-[#fff1f2] text-[#9f1239] dark:border-[#fb7185] dark:bg-[#4c0519]/40 dark:text-[#fecdd3]',
                className,
            )}
        >
            {listening ? (
                <MicOff className="size-3.5 animate-pulse" />
            ) : (
                <Mic className="size-3.5" />
            )}
            {!compact && (
                <span>{listening ? 'Mendengarkan…' : label}</span>
            )}
        </Button>
    );
}
