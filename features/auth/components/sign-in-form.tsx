"use client";

import { useActionState } from "react";
import { signInAction, type SignInState } from "@/features/auth/server/actions";

const initialState: SignInState = { error: null };

export function SignInForm({ configured }: { configured: boolean }) {
  const [state, action, pending] = useActionState(signInAction, initialState);

  return (
    <form action={action} className="sign-in-form">
      <label htmlFor="email">Email address</label>
      <input
        autoComplete="username"
        id="email"
        name="email"
        type="email"
        required
        disabled={!configured || pending}
      />

      <label htmlFor="password">Password</label>
      <input
        autoComplete="current-password"
        id="password"
        name="password"
        type="password"
        required
        disabled={!configured || pending}
      />

      {state.error ? <p className="sign-in-error" role="alert">{state.error}</p> : null}

      <button type="submit" disabled={!configured || pending}>
        {pending ? "Signing in…" : "Sign in"}
      </button>
    </form>
  );
}
