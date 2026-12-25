import { forwardRef } from "react";
import Link from "next/link";
import { clsx } from "clsx";

type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
type ButtonSize = "sm" | "md";

type ButtonStyle = { variant?: ButtonVariant; size?: ButtonSize; className?: string };

/** Classes shared by every button-like element, so links and buttons look the same. */
export function buttonClass({ variant = "primary", size = "md", className }: ButtonStyle = {}): string {
  return clsx(
    "inline-flex items-center justify-center gap-2 rounded-md font-semibold transition-colors duration-200",
    "focus:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
    "disabled:cursor-not-allowed disabled:opacity-60",
    {
      // Darker, not transparent: over a white page that would be too light for the text.
      primary: "bg-primary text-primary-foreground hover:bg-[color-mix(in_srgb,var(--color-primary),black_12%)]",
      secondary: "border border-border bg-secondary text-secondary-foreground hover:bg-secondary/80",
      ghost: "border border-transparent bg-transparent text-foreground hover:bg-muted",
      danger: "bg-red-700 text-white hover:bg-red-800",
    }[variant],
    // 44px touch targets on small screens, compact from md up.
    { sm: "min-h-11 min-w-11 px-3 py-1.5 text-xs md:min-h-8 md:min-w-8", md: "min-h-11 px-4 py-2 text-sm md:min-h-9" }[size],
    className,
  );
}

export type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & ButtonStyle;

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { className, variant, size, type = "button", ...props },
  ref,
) {
  return <button ref={ref} type={type} className={buttonClass({ variant, size, className })} {...props} />;
});

export function ButtonLink({
  className,
  variant,
  size,
  ...props
}: React.ComponentProps<typeof Link> & ButtonStyle) {
  return <Link className={buttonClass({ variant, size, className })} {...props} />;
}
