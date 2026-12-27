"use client";

import { useCallback, useState, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { LocaleProvider } from "../../i18n/locale-context";
import { WindowBar } from "../../workbench/WindowBar";
import { configApi } from "../../lib/config-api/client";

export type AuthMode = "login" | "register" | "forgot" | "verify" | "reset";

const AUTH_MODE_META: Record<AuthMode, { title: string; subtitle: string; submit: string }> = {
  login: { title: "Sign in", subtitle: "Welcome back to AgentVerse", submit: "Sign in" },
  register: { title: "Create account", subtitle: "Get started with AgentVerse", submit: "Create account" },
  forgot: { title: "Forgot password", subtitle: "We'll send you a reset link", submit: "Send reset link" },
  verify: { title: "Verify email", subtitle: "Enter the code we sent you", submit: "Verify email" },
  reset: { title: "Reset password", subtitle: "Choose a new password", submit: "Reset password" },
};

export const AUTH_BUTTON_CLASS =
  "flex h-10 w-full items-center justify-center gap-2 rounded-[11px] bg-[#df5017] px-4 text-sm font-semibold text-white shadow-[0_2px_10px_rgba(223,80,23,0.22)] transition-all hover:bg-[#c8430d] hover:shadow-[0_4px_14px_rgba(200,67,13,0.26)] active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#df5017]/35 focus-visible:ring-offset-2 focus-visible:ring-offset-white disabled:cursor-not-allowed disabled:opacity-55 disabled:shadow-none";

/**
 * Self-contained password auth journey. `login` and `register` are distinct
 * routes (`/login`, `/register`) so each has its own URL + tab title; the
 * transient steps (`forgot`/`reset`/`verify`) are sub-states of the route they
 * flow from and navigate back to the canonical routes when finished.
 */
export function AuthFlow({
  initialMode,
  onAuthenticated,
  error = null,
  registrationEnabled = true,
}: {
  initialMode: AuthMode;
  onAuthenticated: () => void | Promise<void>;
  error?: string | null;
  registrationEnabled?: boolean;
}) {
  const router = useRouter();
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [token, setToken] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const goToSubMode = useCallback((next: AuthMode) => {
    setMode(next);
    setLocalError(null);
    setMessage(null);
  }, []);

  // Forgot/reset/verify are in-page sub-modes of /login or /register. Pushing
  // `/login` alone is a no-op when already on that route, so also reset mode.
  const goToLogin = useCallback(() => {
    goToSubMode("login");
    router.push("/login");
  }, [goToSubMode, router]);
  const goToRegister = useCallback(() => router.push("/register"), [router]);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitting(true);
    setLocalError(null);
    setMessage(null);
    try {
      if ((mode === "register" || mode === "reset") && password.length < 6) {
        setLocalError("Password must be at least 6 characters.");
        return;
      }
      if (mode === "login") {
        await configApi.login({ email, password });
        await onAuthenticated();
        return;
      }
      if (mode === "register") {
        const result = await configApi.register({ email, password, displayName });
        setMessage(
          result.verificationToken ? `Verify email token: ${result.verificationToken}` : "Verify email",
        );
        setMode("verify");
        return;
      }
      if (mode === "forgot") {
        const result = await configApi.forgotPassword({ email });
        setMessage(
          result.resetToken ? `Reset token: ${result.resetToken}` : "Check your email for a reset link.",
        );
        setMode("reset");
        return;
      }
      if (mode === "verify") {
        await configApi.verifyEmail({ token });
        router.push("/login");
        return;
      }
      if (mode === "reset") {
        await configApi.resetPassword({ token, password });
        setMessage("Password reset. Sign in to continue.");
        setMode("login");
      }
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setSubmitting(false);
    }
  };

  const meta = AUTH_MODE_META[mode];
  const shownError = localError || error;

  return (
    <PasswordAuthShell title={meta.title} subtitle={meta.subtitle}>
      <form className="flex flex-col gap-4" onSubmit={submit} noValidate>
        {mode === "register" ? (
          <AuthField
            id="auth-display-name"
            label="Display name"
            value={displayName}
            onChange={setDisplayName}
            placeholder="Ada Lovelace"
            autoComplete="name"
          />
        ) : null}
        {mode === "verify" || mode === "reset" ? (
          <AuthField
            id="auth-token"
            label={mode === "verify" ? "Verification code" : "Reset code"}
            value={token}
            onChange={setToken}
            placeholder={mode === "verify" ? "Paste your verification code" : "Paste your reset code"}
            autoComplete="one-time-code"
          />
        ) : null}
        {mode !== "verify" && mode !== "reset" ? (
          <AuthField
            id="auth-email"
            label="Email"
            type="email"
            value={email}
            onChange={setEmail}
            placeholder="you@example.com"
            autoComplete="email"
          />
        ) : null}
        {mode !== "forgot" && mode !== "verify" ? (
          <AuthField
            id="auth-password"
            label={mode === "reset" ? "New password" : "Password"}
            type="password"
            value={password}
            onChange={setPassword}
            placeholder={mode === "login" ? "••••••••" : "At least 6 characters"}
            hint={mode === "register" || mode === "reset" ? "At least 6 characters" : undefined}
            autoComplete={mode === "login" ? "current-password" : "new-password"}
            {...(mode === "login"
              ? {
                  action: (
                    <button
                      type="button"
                      onClick={() => goToSubMode("forgot")}
                      className="text-xs font-medium text-[#8a8079] transition-colors hover:text-[#a83709]"
                    >
                      Forgot password?
                    </button>
                  ),
                }
              : {})}
          />
        ) : null}

        {message ? (
          <p role="status" className="rounded-[10px] border border-[#f2d8c5] bg-[#fff5ed] px-3 py-2 text-xs leading-relaxed text-[#8a3b14]">
            {message}
          </p>
        ) : null}
        {shownError ? (
          <p
            role="alert"
            className="flex items-start gap-2 rounded-[10px] border border-[#f0d0cb] bg-[#fdf3f2] px-3 py-2 text-xs leading-relaxed text-[#a63a28]"
          >
            <ErrorDotIcon />
            <span>{shownError}</span>
          </p>
        ) : null}

        <button className={AUTH_BUTTON_CLASS} disabled={submitting} type="submit">
          {submitting ? (
            <>
              <SpinnerIcon />
              <span>Please wait…</span>
            </>
          ) : (
            meta.submit
          )}
        </button>
      </form>

      <AuthModeSwitch
        mode={mode}
        registrationEnabled={registrationEnabled}
        onGoLogin={goToLogin}
        onGoRegister={goToRegister}
      />
    </PasswordAuthShell>
  );
}

function AuthModeSwitch({
  mode,
  registrationEnabled,
  onGoLogin,
  onGoRegister,
}: {
  mode: AuthMode;
  registrationEnabled: boolean;
  onGoLogin: () => void;
  onGoRegister: () => void;
}) {
  const link = (label: string, onClick: () => void) => (
    <button
      type="button"
      onClick={onClick}
      className="font-semibold text-[#a83709] underline-offset-2 transition-colors hover:text-[#df5017] hover:underline"
    >
      {label}
    </button>
  );

  return (
    <div className="mt-5 border-t border-[#ede7e1] pt-4 text-center text-xs text-[#79736f]">
      {mode === "login" ? (
        registrationEnabled ? (
          <p>New to AgentVerse? {link("Create an account", onGoRegister)}</p>
        ) : (
          <p>Registration is closed. Contact your deployment administrator.</p>
        )
      ) : mode === "register" ? (
        <p>Already have an account? {link("Sign in", onGoLogin)}</p>
      ) : (
        <p>{link("Back to sign in", onGoLogin)}</p>
      )}
    </div>
  );
}

function AuthField({
  id,
  label,
  value,
  onChange,
  placeholder,
  hint,
  type = "text",
  autoComplete,
  action,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  hint?: string;
  type?: string;
  autoComplete?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between">
        <label htmlFor={id} className="text-xs font-medium text-[#403e3c]">
          {label}
        </label>
        {action}
      </div>
      <input
        id={id}
        type={type}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        autoComplete={autoComplete}
        className="h-10 w-full rounded-[11px] border border-[#e4dbd4] bg-[#fffdfb] px-3.5 text-sm text-[#282421] caret-[#df5017] outline-none transition-all placeholder:text-[#a0968f] hover:border-[#d5c6ba] focus:border-[#e68b5b] focus:bg-white focus:ring-[3px] focus:ring-[#df5017]/12"
      />
      {hint ? <p className="text-[11px] leading-relaxed text-[#8a8079]">{hint}</p> : null}
    </div>
  );
}

export function PasswordAuthShell({
  children,
  title,
  subtitle,
}: {
  children?: ReactNode;
  title: string;
  subtitle?: string;
}) {
  return (
    <main
      className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#fcfaf8] p-6 text-[#282421]"
      style={{
        backgroundImage:
          "radial-gradient(ellipse 65% 50% at 50% 18%, #ffefe2 0%, #fff8f3 46%, rgba(252,250,248,0) 78%), radial-gradient(ellipse 40% 35% at 82% 85%, rgba(255,236,222,0.45) 0%, rgba(252,250,248,0) 70%)",
      }}
    >
      <div className="fixed inset-x-0 top-0 z-50">
        <LocaleProvider><WindowBar /></LocaleProvider>
      </div>
      <section className="auth-card-in relative z-10 w-full max-w-[400px] pt-6">
        <div className="mb-6 flex flex-col items-center gap-2.5 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white shadow-[0_6px_22px_rgba(223,80,23,0.14),0_1px_4px_rgba(86,46,18,0.06)] ring-1 ring-[#f2e4da]">
            <img src="/agentverse.svg" alt="" width={34} height={34} className="rounded-lg" />
          </div>
          <span className="text-[21px] font-bold tracking-[-0.03em] text-[#282421]">AgentVerse</span>
        </div>
        <div className="rounded-[22px] border border-[#e9dfd8] bg-white/95 p-7 shadow-[0_14px_42px_rgba(86,46,18,0.08),0_2px_8px_rgba(86,46,18,0.04)] backdrop-blur-sm">
          <div className="mb-6 text-center">
            <h1 className="text-[20px] font-semibold tracking-[-0.02em] text-[#282421]">{title}</h1>
            {subtitle ? <p className="mt-1.5 text-[13px] text-[#79736f]">{subtitle}</p> : null}
          </div>
          {children}
        </div>
      </section>
    </main>
  );
}

function SpinnerIcon() {
  return (
    <svg viewBox="0 0 16 16" className="h-4 w-4 animate-spin" fill="none" aria-hidden>
      <circle cx="8" cy="8" r="6" stroke="currentColor" strokeOpacity="0.25" strokeWidth="2" />
      <path d="M14 8a6 6 0 0 0-6-6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function ErrorDotIcon() {
  return (
    <svg viewBox="0 0 16 16" className="mt-0.5 h-3.5 w-3.5 shrink-0" fill="currentColor" aria-hidden>
      <path d="M8 1a7 7 0 1 0 0 14A7 7 0 0 0 8 1Zm.9 10.5a.9.9 0 1 1-1.8 0 .9.9 0 0 1 1.8 0ZM7.1 4.4a.9.9 0 0 1 1.8 0l-.2 3.8a.7.7 0 0 1-1.4 0l-.2-3.8Z" />
    </svg>
  );
}
