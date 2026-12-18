"use server";

import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseServerConfig } from "@/lib/supabase/config";

export interface SignInState {
  error: string | null;
}

export async function signInAction(
  _previousState: SignInState,
  formData: FormData,
): Promise<SignInState> {
  const email = formData.get("email");
  const password = formData.get("password");

  if (typeof email !== "string" || typeof password !== "string" || !email.trim() || !password) {
    return { error: "Enter your email address and password." };
  }

  if (!getSupabaseServerConfig()) {
    return { error: "Supabase Auth is not configured for this application." };
  }

  try {
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (error) return { error: "Sign in failed. Check your email and password." };
  } catch {
    return { error: "The sign-in service is unavailable. Try again later." };
  }

  redirect("/");
}

export async function signOutAction(): Promise<void> {
  try {
    if (getSupabaseServerConfig()) {
      const supabase = await createSupabaseServerClient();
      await supabase.auth.signOut();
    }
  } finally {
    redirect("/login");
  }
}
