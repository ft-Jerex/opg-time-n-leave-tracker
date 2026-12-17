import React from "react";
import { cva } from "class-variance-authority";
import { cn } from "../../lib/utils";

const v = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-[8px] text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50",
  {
    variants: {
      variant: {
        default:
          "bg-primary text-primary-foreground hover:bg-[#FFD038]",
        outline:
          "border border-border bg-transparent text-foreground hover:border-[#404040] hover:bg-secondary",
        secondary:
          "border border-[#2E2E2E] bg-secondary text-secondary-foreground hover:border-[#404040] hover:bg-[#242424]",
        ghost:
          "text-foreground hover:bg-[#1E1E1E]",
      },
      size: {
        default: "h-10 px-4 py-2",
        sm: "h-8 rounded-[8px] px-3 text-xs",
        icon: "h-8 w-8 rounded-[8px]",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);

export const Button = React.forwardRef(
  ({ className, variant, size, ...p }, r) => (
    <button ref={r} className={cn(v({ variant, size, className }))} {...p} />
  ),
);
