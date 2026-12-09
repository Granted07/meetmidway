import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { getCaptchaToken } from "./captcha";

// Turns Supabase's sign-in failures into something the person (or you) can act on.
const signInMessage = (error: { message?: string; code?: string } | null): string => {
  const text = `${error?.code ?? ""} ${error?.message ?? ""}`.toLowerCase();
  if (text.includes("anonymous") && text.includes("disabled")) {
    return "Anonymous sign-ins are switched off for this Supabase project. Enable them in Authentication, Sign In / Providers.";
  }
  if (text.includes("captcha")) {
    return "Verification failed. Reload the page and try again.";
  }
  if (text.includes("rate") || text.includes("too many")) {
    return "Too many sign-ins from this network. Try again later.";
  }
  return "Couldn't sign in. Try again.";
};

let client: SupabaseClient | null = null;
let signingIn: Promise<string> | null = null;

export const getSupabase = (): SupabaseClient => {
  if (client) return client;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) throw new Error("Live sessions are not configured.");
  client = createClient(url, key, {
    auth: { persistSession: true, autoRefreshToken: true },
  });
  return client;
};

// Returns the user id. Concurrent callers share one sign-in.
export const ensureSignedIn = (): Promise<string> => {
  if (!signingIn) {
    signingIn = (async (): Promise<string> => {
      const supabase = getSupabase();
      const { data } = await supabase.auth.getSession();
      if (data.session) return data.session.user.id;

      const captchaToken = await getCaptchaToken();
      const { data: signedIn, error } = await supabase.auth.signInAnonymously(
        captchaToken ? { options: { captchaToken } } : undefined
      );
    if (error || !signedIn.user) throw new Error(signInMessage(error));
      return signedIn.user.id;
    })().finally(() => {
      signingIn = null;
    });
  }
  return signingIn;
};