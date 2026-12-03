import type { ButtonHTMLAttributes, ReactNode } from "react";

type Variant = "ghost" | "secondary" | "primary" | "rec";

const styles: Record<Variant, string> = {
  ghost: "hover:bg-muted text-foreground",
  secondary: "bg-secondary text-secondary-foreground hover:bg-input/70",
  primary: "bg-primary text-primary-foreground hover:bg-primary/85",
  rec: "bg-rec text-background hover:bg-rec/85",
};

export function Btn({
  variant = "ghost",
  icon,
  active,
  className = "",
  children,
  ...p
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; icon?: ReactNode; active?: boolean }) {
  return (
    <button
      {...p}
      className={`inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-full px-2.5 text-sm font-medium whitespace-nowrap transition-all outline-none select-none focus-visible:ring-3 focus-visible:ring-ring/50 active:translate-y-px disabled:pointer-events-none disabled:opacity-40 [&_svg]:size-4 [&_svg]:shrink-0 ${
        active ? "bg-primary/15 text-primary" : styles[variant]
      } ${children ? "" : "w-8 px-0"} ${className}`}
    >
      {icon}
      {children}
    </button>
  );
}

export const Sep = () => <div className="mx-1 h-5 w-px shrink-0 bg-border" />;

export function Field({
  label,
  value,
  children,
}: {
  label: string;
  value?: string;
  children: ReactNode;
}) {
  return (
    <label className="block space-y-1.5">
      <div className="flex items-baseline justify-between text-xs">
        <span className="text-muted-foreground">{label}</span>
        {value && <span className="font-medium tabular-nums">{value}</span>}
      </div>
      {children}
    </label>
  );
}

export function Range(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input type="range" {...props} className="w-full accent-primary" />;
}

export function Card({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="space-y-3 rounded-xl border border-border bg-background p-3">
      <div>
        <h3 className="text-sm font-semibold">{title}</h3>
        {hint && <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>}
      </div>
      {children}
    </section>
  );
}
