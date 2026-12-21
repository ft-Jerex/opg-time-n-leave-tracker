import { cn } from "../../lib/utils";
export const Badge = ({ className, ...p }) => (
  <span
    className={cn(
      "inline-flex items-center rounded-[6px] border px-2 py-0.5 text-xs font-semibold",
      className,
    )}
    {...p}
  />
);
