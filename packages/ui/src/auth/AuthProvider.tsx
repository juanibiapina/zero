import { ClerkProvider } from "@clerk/react";
import type { ReactNode } from "react";

/**
 * Wraps the app in Clerk auth using the `VITE_CLERK_PUBLISHABLE_KEY` env var.
 * Shared so every Zero dashboard page configures auth identically.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const publishableKey = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY;

  if (!publishableKey) {
    throw new Error("Add your Clerk Publishable Key to the .env file");
  }

  return (
    <ClerkProvider
      publishableKey={publishableKey}
      signInUrl="/sign-in"
      signUpUrl="/sign-up"
      afterSignOutUrl="/sign-in"
    >
      {children}
    </ClerkProvider>
  );
}
