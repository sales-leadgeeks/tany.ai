"use client";

import { useActionState, useState } from "react";
import { Eye, EyeOff } from "lucide-react";

import { useI18n } from "@/lib/i18n/client";

import { loginAction } from "./actions";

// The login page is always dark, so it does not use the themed admin inputs.
const inputClass =
  "w-full rounded-md border border-slate-600 bg-slate-950 px-3 py-2.5 text-sm text-white placeholder:text-slate-400 focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 aria-[invalid=true]:border-rose-400";

export function LoginForm({ nextPath = "/admin" }: { nextPath?: string }) {
  const { t } = useI18n();
  // The form works before JavaScript has loaded, and without it.
  const [state, action, isPending] = useActionState(loginAction, null);
  const errors = state?.fieldErrors ?? {};
  const [showPassword, setShowPassword] = useState(false);

  return (
    <form action={action} className="space-y-6" noValidate>
      <input type="hidden" name="next" value={nextPath} />
      <div className="space-y-2">
        <label htmlFor="email" className="block text-sm font-medium text-slate-200">
          {t("login.email")}
        </label>
        <input
          id="email"
          name="email"
          defaultValue={state?.email}
          type="email"
          autoComplete="username"
          className={inputClass}
          aria-invalid={errors.email ? true : undefined}
          aria-describedby={errors.email ? "email-error" : undefined}
        />
        {errors.email ? (
          <p id="email-error" className="text-sm text-rose-300" role="alert">
            {errors.email}
          </p>
        ) : null}
      </div>

      <div className="space-y-2">
        <label htmlFor="password" className="block text-sm font-medium text-slate-200">
          {t("login.password")}
        </label>
        <div className="relative">
          <input
            id="password"
            name="password"
            type={showPassword ? "text" : "password"}
            autoComplete="current-password"
            className={`${inputClass} pr-12`}
            aria-invalid={errors.password ? true : undefined}
            aria-describedby={errors.password ? "password-error" : undefined}
          />
          <button
            type="button"
            onClick={() => setShowPassword((shown) => !shown)}
            aria-label={t(showPassword ? "common.password.hide" : "common.password.show")}
            aria-controls="password"
            className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-md text-slate-300 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
          >
            {showPassword ? <EyeOff aria-hidden="true" className="h-4 w-4" /> : <Eye aria-hidden="true" className="h-4 w-4" />}
          </button>
        </div>
        {errors.password ? (
          <p id="password-error" className="text-sm text-rose-300" role="alert">
            {errors.password}
          </p>
        ) : null}
      </div>

      <div role="status" aria-live="polite">
        {state ? (
          <p className="rounded-md border border-rose-400/40 bg-rose-950 px-3 py-2 text-sm text-rose-200">{state.error}</p>
        ) : null}
      </div>

      <button
        type="submit"
        className="min-h-11 w-full rounded-md bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-indigo-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300 disabled:cursor-not-allowed disabled:bg-slate-700"
        disabled={isPending}
      >
        {isPending ? t("login.submitting") : t("login.submit")}
      </button>
    </form>
  );
}
