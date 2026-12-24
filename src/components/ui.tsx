import type { ButtonHTMLAttributes, ReactNode } from "react";

const tones = {
  neutral: "border-line-strong text-soft",
  good: "border-good/35 bg-good/10 text-good",
  warn: "border-warn/40 bg-warn/10 text-warn",
} as const;

export function Badge({
  tone = "neutral",
  title,
  children,
}: {
  tone?: keyof typeof tones;
  title?: string;
  children: ReactNode;
}) {
  return (
    <span
      title={title}
      className={`data inline-flex h-6 items-center gap-1.5 whitespace-nowrap rounded border px-2 text-xs font-medium ${tones[tone]}`}
    >
      {children}
    </span>
  );
}

const buttons = {
  primary: "bg-ink text-canvas hover:bg-white/85",
  secondary: "border border-line-strong text-ink hover:border-faint hover:bg-raised",
  ghost: "text-soft hover:bg-raised hover:text-ink",
  danger: "border border-bad/50 text-bad hover:bg-bad/10",
} as const;

export function Button({
  variant = "secondary",
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: keyof typeof buttons }) {
  return (
    <button
      type="button"
      className={`inline-flex h-9 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-md px-3.5 font-medium transition-colors duration-150 disabled:pointer-events-none disabled:opacity-40 ${buttons[variant]} ${className}`}
      {...props}
    />
  );
}

export function Panel({ className = "", children }: { className?: string; children: ReactNode }) {
  return <section className={`rounded-lg border border-line bg-panel ${className}`}>{children}</section>;
}

export function PageHeader({
  title,
  description,
  children,
}: {
  title: string;
  description: ReactNode;
  children?: ReactNode;
}) {
  return (
    <header className="mb-5 flex items-center justify-between gap-6">
      <div className="min-w-0">
        <h1 className="text-xl font-semibold leading-7 tracking-tight">{title}</h1>
        <p className="text-soft">{description}</p>
      </div>
      <div className="flex shrink-0 items-center gap-2">{children}</div>
    </header>
  );
}

export function Toggle({
  checked,
  onChange,
  label,
  hint,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  label: string;
  hint: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="flex w-full items-center justify-between gap-6 rounded text-left"
    >
      <span>
        <span className="block font-medium">{label}</span>
        <span className="block text-[13px] text-faint">{hint}</span>
      </span>
      <span
        className={`relative h-5 w-9 shrink-0 rounded-full transition-colors duration-150 ${checked ? "bg-ink" : "bg-line-strong"}`}
      >
        <span
          className={`absolute left-0.5 top-0.5 size-4 rounded-full transition-transform duration-150 ${
            checked ? "translate-x-4 bg-canvas" : "bg-soft"
          }`}
        />
      </span>
    </button>
  );
}
