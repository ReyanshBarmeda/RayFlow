import { useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';

export function Section({
  title,
  icon,
  action,
  children,
  defaultOpen = true,
}: {
  title: string;
  icon?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <section className="border-b border-white/[0.055] last:border-b-0">
      <div className="flex items-center gap-2 px-4 py-2.5">
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
          className="group flex min-w-0 flex-1 items-center gap-2 text-left"
        >
          {icon && (
            <span className="shrink-0 text-zinc-500 transition group-hover:text-zinc-300">
              {icon}
            </span>
          )}
          <span className="truncate text-[11px] font-semibold tracking-[0.01em] text-zinc-300">
            {title}
          </span>
          <ChevronDown
            className={`h-3 w-3 shrink-0 text-zinc-600 transition-transform duration-200 ${
              open ? '' : '-rotate-90'
            }`}
          />
        </button>
        {action && <div className="shrink-0">{action}</div>}
      </div>
      <div
        className={`grid transition-[grid-template-rows,opacity] duration-200 ease-out ${
          open ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
        }`}
      >
        <div className="overflow-hidden">
          <div className="space-y-3.5 px-4 pb-4 pt-0.5">{children}</div>
        </div>
      </div>
    </section>
  );
}

export function Toggle({
  label,
  checked,
  onChange,
  disabled = false,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="group flex w-full items-center justify-between gap-3 text-left disabled:cursor-not-allowed disabled:opacity-40"
    >
      <span className="text-[11px] font-medium text-zinc-400 transition group-hover:text-zinc-200">
        {label}
      </span>
      <span
        className={`relative h-[18px] w-8 shrink-0 rounded-full transition-colors duration-150 ${
          checked ? 'bg-accent-500' : 'bg-ink-600'
        }`}
      >
        <span
          className={`absolute top-[2px] h-[14px] w-[14px] rounded-full bg-white shadow-sm shadow-black/40 transition-all duration-150 ${
            checked ? 'left-[16px]' : 'left-[2px]'
          }`}
        />
      </span>
    </button>
  );
}
