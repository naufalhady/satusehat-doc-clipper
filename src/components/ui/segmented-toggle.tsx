import { cn } from '@/lib/utils';

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  disabled?: boolean;
}

export interface SegmentedToggleProps<T extends string> {
  value: T;
  onValueChange: (value: T) => void;
  options: Array<SegmentedOption<T>>;
  fullWidth?: boolean;
  size?: 'sm' | 'md';
  className?: string;
}

export function SegmentedToggle<T extends string>({
  value,
  onValueChange,
  options,
  fullWidth = false,
  size = 'md',
  className,
}: SegmentedToggleProps<T>) {
  return (
    <div
      role="group"
      className={cn(
        'inline-flex rounded-md border bg-muted p-0.5',
        fullWidth && 'w-full',
        className,
      )}
    >
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            aria-pressed={active}
            disabled={opt.disabled}
            onClick={() => onValueChange(opt.value)}
            className={cn(
              'rounded font-medium text-[11px] transition-colors disabled:opacity-40',
              fullWidth && 'flex-1',
              size === 'sm' ? 'px-2 py-0.5' : 'px-2 py-1',
              active
                ? 'bg-background text-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}
