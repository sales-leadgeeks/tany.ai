import { forwardRef } from "react";
import Link from "next/link";
import { clsx } from "clsx";

type ButtonVariant = "primary" | "secondary" | "quiet" | "danger";
type ButtonSize = "sm" | "md";

type ButtonStyle = { variant?: ButtonVariant; size?: ButtonSize; className?: string };

/** Classes shared by every button-like element, so links and buttons look the same. */
export function buttonClass({ variant = "primary", size = "md", className }: ButtonStyle = {}): string {
  return clsx(
    "inline-flex shrink-0 items-center justify-center gap-2 rounded-control text-small font-semibold",
    "transition-[background-color,color,border-color,transform] active:translate-y-px motion-reduce:active:translate-y-0",
    "disabled:pointer-events-none disabled:opacity-45 aria-disabled:cursor-default aria-disabled:opacity-45",
    {
      primary: "border border-ink bg-ink text-sheet hover:bg-[color-mix(in_srgb,var(--ink),var(--sheet)_18%)]",
      secondary: "border border-control bg-sheet text-ink hover:border-ink hover:bg-shade",
      quiet: "border border-transparent text-ink hover:bg-shade",
      danger: "border border-transparent text-danger hover:bg-danger hover:text-sheet",
    }[variant],
    // 44px touch targets on small screens, compact from md up.
    { sm: "min-h-11 min-w-11 px-2.5 md:min-h-8 md:min-w-8", md: "min-h-11 px-4 md:min-h-10" }[size],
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
