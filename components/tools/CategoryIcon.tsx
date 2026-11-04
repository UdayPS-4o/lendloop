import { Car, CookingPot, Drill, Hammer, Package, Shovel, SprayCan, Tent, type LucideProps } from "lucide-react";
import type { Category } from "@/convex/lib/domain";

function Ladder(props: LucideProps) {
  const { size = 24, strokeWidth = 2, className } = props;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="M7 2 5 22M17 2l2 20M6.5 6h11M6 11h12.3M5.5 16h13.2" />
    </svg>
  );
}

const ICONS: Record<Category, (p: LucideProps) => React.ReactNode> = {
  power_tools: (p) => <Drill {...p} />,
  hand_tools: (p) => <Hammer {...p} />,
  garden: (p) => <Shovel {...p} />,
  kitchen: (p) => <CookingPot {...p} />,
  camping: (p) => <Tent {...p} />,
  cleaning: (p) => <SprayCan {...p} />,
  ladders: (p) => <Ladder {...p} />,
  automotive: (p) => <Car {...p} />,
  other: (p) => <Package {...p} />,
};

export function CategoryIcon({ category, ...props }: { category: Category } & LucideProps) {
  return ICONS[category]({ "aria-hidden": true, ...props });
}
