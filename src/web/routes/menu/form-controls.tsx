import { cn } from "cn";
import type * as React from "react";

export const NativeSelect = ({
  className,
  ...props
}: React.ComponentProps<"select">) => (
  <select
    className={cn(
      "border-input bg-background focus-visible:border-ring focus-visible:ring-ring/50 h-8 w-full rounded-lg border px-2.5 text-sm transition-colors outline-none focus-visible:ring-3 disabled:cursor-not-allowed disabled:opacity-50",
      className
    )}
    {...props}
  />
);

interface ErrorBannerProps {
  message: string | null;
}

export const ErrorBanner = ({ message }: ErrorBannerProps) => {
  if (message === null) {
    return null;
  }

  return (
    <div
      role="alert"
      className="border-destructive/30 bg-destructive/10 text-destructive rounded-lg border px-3 py-2 text-sm"
    >
      {message}
    </div>
  );
};
