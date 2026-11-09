import { forwardRef, type ButtonHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

type Variant = "primary" | "secondary" | "ghost" | "danger" | "dark";
type Size = "sm" | "md" | "lg";

/** Near-black means "do this". Red means it can't be undone. */
const VARIANTS: Record<Variant, string> = {
  primary: "press border border-transparent bg-ink text-white hover:bg-black",
  secondary: "press border border-[#e4e4e1] bg-panel text-ink hover:border-[#a1a1aa]",
  dark: "press border border-transparent bg-ink text-white hover:bg-black",
  danger: "press border border-transparent bg-red text-white hover:bg-[#a81f17]",
  ghost: "press border border-transparent bg-transparent text-ink hover:bg-manila",
};

const SIZES: Record<Size, string> = {
  sm: "h-9 rounded-lg px-3 text-sm gap-1.5",
  md: "h-11 rounded-[10px] px-[18px] text-[15px] gap-2",
  lg: "h-[50px] rounded-[10px] px-[22px] text-base gap-2.5",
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
        "inline-flex items-center justify-center font-medium whitespace-nowrap",
        "disabled:opacity-45 disabled:pointer-events-none",
        VARIANTS[variant],
        SIZES[size],
        className,
      )}
      {...rest}
    >
      {loading && <span className="size-3.5 rounded-full border-2 border-current border-r-transparent animate-spin" aria-hidden />}
      {children}
    </button>
  );
});

/** Same look for links that act like buttons. */
export function buttonClass(variant: Variant = "primary", size: Size = "md", className?: string) {
  return cn("inline-flex items-center justify-center font-medium whitespace-nowrap", VARIANTS[variant], SIZES[size], className);
}
