import { forwardRef } from "react";
import Link from "next/link";
import { clsx } from "clsx";

type ButtonVariant = "primary" | "secondary" | "quiet" | "danger" | "destructive" | "gloss" | "pill";
type ButtonSize = "sm" | "md";

type ButtonStyle = { variant?: ButtonVariant; size?: ButtonSize; className?: string };

/** Classes shared by every button-like element, so links and buttons look the same. */
export function buttonClass({ variant = "primary", size = "md", className }: ButtonStyle = {}): string {
  // The two of the public page are materials of living-surface.css, so they must not get any
  // of the flat classes below. "gloss" is the main action, "pill" every other one.
  if (variant === "gloss" || variant === "pill") {
    return clsx(
      "inline-flex min-h-11 shrink-0 items-center justify-center gap-2 text-small whitespace-nowrap",
      "disabled:pointer-events-none disabled:opacity-45 aria-disabled:cursor-default aria-disabled:opacity-45",
      variant === "gloss" ? "ls-btn px-5 py-0" : "ls-card ls-lift rounded-[99px] px-5 font-semibold text-ink active:scale-[.98]",
      className,
    );
  }
  return clsx(
    "inline-flex shrink-0 items-center justify-center gap-2 rounded-control text-small font-semibold",
    "transition-[background-color,color,border-color,transform] active:translate-y-px motion-reduce:active:translate-y-0",
    "disabled:pointer-events-none disabled:opacity-45 aria-disabled:cursor-default aria-disabled:opacity-45",
    {
      primary: "border border-ink bg-ink text-sheet hover:bg-[color-mix(in_srgb,var(--ink),var(--sheet)_18%)]",
      secondary: "border border-control bg-sheet text-ink hover:border-ink hover:bg-shade",
      quiet: "border border-transparent text-ink hover:bg-shade",
      destructive: "border border-danger bg-danger text-sheet hover:bg-[color-mix(in_srgb,var(--danger),var(--ink)_18%)]",
      danger: "border border-transparent text-danger hover:bg-danger hover:text-sheet",
    }[variant],
    // 44px touch targets on small screens, compact from md up.
    { sm: "min-h-11 min-w-11 px-2.5 md:min-h-8 md:min-w-8", md: "min-h-11 px-4 md:min-h-10" }[size],
    className,
  );
}

export type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> &
  ButtonStyle & {
    /** The work has begun: a ring turns, and another click does nothing. */
    pending?: boolean;
  };

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { className, variant, size, type = "button", pending = false, disabled, children, ...props },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || pending}
      aria-busy={pending || undefined}
      className={buttonClass({ variant, size, className })}
      {...props}
    >
      {pending ? (
        <svg aria-hidden="true" viewBox="0 0 16 16" className="ring h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2">
          <circle cx="8" cy="8" r="6" opacity="0.3" />
          <path d="M8 2a6 6 0 0 1 6 6" strokeLinecap="round" />
        </svg>
      ) : null}
      {children}
    </button>
  );
});

export function ButtonLink({
  className,
  variant,
  size,
  ...props
}: React.ComponentProps<typeof Link> & ButtonStyle) {
  return <Link className={buttonClass({ variant, size, className })} {...props} />;
}
