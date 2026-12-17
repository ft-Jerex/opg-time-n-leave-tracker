import { cn } from "../../lib/utils";
export const Card = ({ className, ...p }) => (
  <div
    className={cn(
      "rounded-[12px] border border-border bg-card text-card-foreground shadow-none",
      className,
    )}
    {...p}
  />
);
export const CardHeader = ({ className, ...p }) => (
  <div className={cn("flex flex-col space-y-2 p-6", className)} {...p} />
);
export const CardTitle = ({ className, ...p }) => (
  <h2
    className={cn(
      "text-lg font-semibold leading-none tracking-tight",
      className,
    )}
    {...p}
  />
);
export const CardDescription = ({ className, ...p }) => (
  <p className={cn("text-sm text-muted-foreground", className)} {...p} />
);
export const CardContent = ({ className, ...p }) => (
  <div className={cn("p-6 pt-0", className)} {...p} />
);
