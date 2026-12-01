'use client';

import { useState, type CSSProperties } from 'react';
import { Calendar, X } from 'lucide-react';
import { DayPicker, type DayPickerLocale } from 'react-day-picker';
import { id } from 'react-day-picker/locale';
import {
    Popover,
    PopoverContent,
    PopoverTrigger,
} from '@/components/ui/popover';
import { formatDate } from '@/lib/format';
import { cn } from '@/lib/utils';
import 'react-day-picker/style.css';

const DAY_PICKER_THEME_VARS = {
    '--rdp-accent-color': 'var(--accent)',
    '--rdp-accent-background-color': 'var(--accent-soft)',
    '--rdp-today-color': 'var(--accent)',
    '--rdp-day-height': '36px',
    '--rdp-day-width': '36px',
    '--rdp-day_button-height': '34px',
    '--rdp-day_button-width': '34px',
    '--rdp-day_button-border-radius': '8px',
    '--rdp-nav_button-height': '30px',
    '--rdp-nav_button-width': '30px',
    '--rdp-nav-height': '34px',
    '--rdp-selected-font': '600 13px var(--font-sans, inherit)',
} as CSSProperties;

/**
 * A calendar field for the clinical dates. A `<input type="date">` makes the
 * operator read a date from a format they did not choose and type it back;
 * a month grid makes the day a pick, and the picked day is echoed as text so
 * the value is legible without opening the calendar.
 *
 * Rendered inside a Radix Popover portal (`z-50`) with automatic collision
 * flipping so the calendar is never clipped by parent `overflow-hidden` cards.
 */
export function DateField({
    id: fieldId,
    value,
    onChange,
    className,
    placeholder = 'Pilih tanggal',
    captionLayout = 'label',
    startMonth,
    endMonth,
    disabled = false,
    'aria-invalid': ariaInvalid,
    'aria-describedby': ariaDescribedBy,
}: {
    id: string;
    value?: string;
    onChange: (value: string) => void;
    className?: string;
    placeholder?: string;
    captionLayout?: 'label' | 'dropdown';
    startMonth?: Date;
    endMonth?: Date;
    disabled?: boolean;
    'aria-invalid'?: true;
    'aria-describedby'?: string;
}) {
    const [open, setOpen] = useState(false);
    const selected =
        typeof value === 'string' && value ? parseISODate(value) : undefined;

    return (
        <div className={cn('relative mt-1', className)}>
            <Popover
                open={open && !disabled}
                onOpenChange={(next) => {
                    if (!disabled) setOpen(next);
                }}
            >
                <PopoverTrigger asChild>
                    {/* `aria-invalid` is not permitted on `role=button`, so the error
                        reaches assistive tech through the description instead. */}
                    <button
                        id={fieldId}
                        type="button"
                        disabled={disabled}
                        aria-haspopup="dialog"
                        aria-expanded={open && !disabled}
                        aria-describedby={ariaDescribedBy}
                        className={cn(
                            'flex h-[var(--control-height)] w-full items-center justify-between gap-2 rounded-[var(--radius-control)] border bg-[var(--surface)] px-3 text-left text-[13.5px] transition-colors outline-none focus-visible:border-[var(--accent)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]/25 disabled:cursor-not-allowed disabled:bg-[var(--raised)] disabled:opacity-65',
                            ariaInvalid
                                ? 'border-[var(--negative)] ring-2 ring-[var(--negative)]/20'
                                : 'border-[var(--control)]',
                        )}
                    >
                        <span className="truncate">
                            {selected ? (
                                formatDate(selected)
                            ) : (
                                <span className="text-faint">{placeholder}</span>
                            )}
                        </span>
                        <Calendar
                            aria-hidden
                            className="size-4 shrink-0 text-muted-foreground"
                        />
                    </button>
                </PopoverTrigger>

                <PopoverContent
                    align="start"
                    sideOffset={6}
                    collisionPadding={12}
                    aria-label="Pilih tanggal"
                    className="w-auto max-w-[calc(100vw-1.5rem)] rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-3 text-[13px] text-foreground shadow-[var(--elev-pop)] ring-0"
                >
                    <div
                        style={DAY_PICKER_THEME_VARS}
                        className="[&_.rdp-caption_label]:text-[13.5px] [&_.rdp-caption_label]:font-semibold [&_.rdp-dropdowns]:gap-1.5 [&_.rdp-months]:text-[13px] [&_.rdp-weekday]:text-[11.5px] [&_.rdp-weekday]:font-medium [&_.rdp-weekday]:text-muted-foreground"
                    >
                        {/* The shipped `id` locale is complete at runtime, but its
                            declaration is typed against react-day-picker's own
                            date-fns copy and does not structurally match the one
                            this app resolves. */}
                        <DayPicker
                            mode="single"
                            locale={id as Partial<DayPickerLocale>}
                            captionLayout={captionLayout}
                            startMonth={startMonth}
                            endMonth={endMonth}
                            selected={selected}
                            defaultMonth={selected ?? endMonth}
                            onSelect={(day) => {
                                onChange(toISODate(day));
                                setOpen(false);
                            }}
                        />
                    </div>
                    {selected && (
                        <div className="flex justify-end border-t border-[var(--rule)] pt-2">
                            <button
                                type="button"
                                onClick={() => {
                                    onChange('');
                                    setOpen(false);
                                }}
                                className="inline-flex items-center gap-1 rounded-[var(--radius-control)] px-2 py-1 text-[12px] text-muted-foreground hover:bg-[var(--raised)] hover:text-foreground"
                            >
                                <X className="size-3" aria-hidden /> Kosongkan
                            </button>
                        </div>
                    )}
                </PopoverContent>
            </Popover>
        </div>
    );
}

/**
 * `YYYY-MM-DD` read as a local date. `new Date('2024-05-01')` is UTC midnight,
 * which is the previous day west of Greenwich — the calendar and the echoed
 * text would disagree about which day was picked.
 */
function parseISODate(value: string): Date | undefined {
    const [year, month, day] = value.split('-').map(Number);
    if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) {
        return undefined;
    }
    const d = new Date(year, month - 1, day);
    return Number.isNaN(d.getTime()) ? undefined : d;
}

/** The `YYYY-MM-DD` the form schema and the server expect. */
function toISODate(day: Date | undefined): string {
    if (!day) return '';

    const month = String(day.getMonth() + 1).padStart(2, '0');
    const date = String(day.getDate()).padStart(2, '0');
    return `${day.getFullYear()}-${month}-${date}`;
}
