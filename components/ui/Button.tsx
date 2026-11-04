import { forwardRef, type ButtonHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

type Variant = "primary" | "secondary" | "ghost" | "danger";
type Size = "sm" | "md";

const VARIANTS: Record<Variant, string> = {
  primary: "bg-shop text-panel hover:bg-shop-deep shadow-[0_1px_0_0_rgba(0,0,0,0.25)]",
  secondary: "bg-panel text-ink border border-line hover:border-ink-faint",
  ghost: "text-ink-soft hover:text-ink hover:bg-ink/5",
  danger: "bg-panel text-brick border border-brick/40 hover:bg-brick-soft",
};

const SIZES: Record<Size, string> = {
  sm: "h-8 px-3 text-[13px] gap-1.5",
  md: "h-10 px-4 text-sm gap-2",
};

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "primary", size = "md", loading, disabled, className, children, ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cn(
        "inline-flex items-center justify-center rounded-lg font-semibold whitespace-nowrap transition-colors",
        "disabled:opacity-50 disabled:pointer-events-none",
        VARIANTS[variant],
        SIZES[size],
        className,
      )}
      {...rest}
    >
      {loading && (
        <span className="size-3.5 rounded-full border-2 border-current border-r-transparent animate-spin" aria-hidden />
      )}
      {children}
    </button>
  );
});
