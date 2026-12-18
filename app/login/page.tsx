import { Suspense } from "react";
import { redirect } from "next/navigation";
import { SignInForm } from "@/features/auth/components/sign-in-form";
import { getSupabaseServerConfig } from "@/lib/supabase/config";
import { getAuthenticatedUser } from "@/lib/supabase/auth";

export const metadata = {
  title: "Sign in | AI Ops Reporting",
};

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="auth-loading" role="status">Loading sign-in…</div>}>
      <LoginContent />
    </Suspense>
  );
}

async function LoginContent() {
  const user = await getAuthenticatedUser();
  if (user) redirect("/");

  const configured = Boolean(getSupabaseServerConfig());

  return (
    <main className="auth-page">
      <section className="auth-card" aria-labelledby="sign-in-title">
        <div className="auth-brand-mark" aria-hidden="true"><span /><span /><span /><span /></div>
        <p className="auth-eyebrow">AI OPS REPORTING</p>
        <h1 id="sign-in-title">Welcome back</h1>
        <p className="auth-description">Sign in with your organization account to view operations reports.</p>
        {!configured ? (
          <p className="auth-configuration-note" role="status">
            Supabase Auth is not configured. Set <code>SUPABASE_URL</code> and <code>SUPABASE_PUBLISHABLE_KEY</code> on the server.
          </p>
        ) : null}
        <SignInForm configured={configured} />
        <p className="auth-footnote">Accounts are managed by your organization.</p>
      </section>
    </main>
  );
}
