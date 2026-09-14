import { createContext, useContext, type ReactNode } from "react";

import type { AccountProfile } from "../../account";

/**
 * Who is signed in, for the app behind the paywall.
 *
 * The gate already knows this — it had to, to decide whether to open at all —
 * so the app reads it from here rather than asking Supabase a second time.
 *
 * `profile` is null more often than it looks. The paywall has two doors and
 * only one of them involves an account: a buyer holding a license key gets in
 * without ever registering, and demo mode and dev builds walk straight
 * through. Anything that assumes an email exists will be wrong for those
 * three, which is most of the ways this app gets opened during development.
 */
export type AccountAccess = {
  profile: AccountProfile | null;
  /** Re-run the gate. Used after signing out, so the paywall comes back. */
  recheck: () => void;
};

const AccountAccessContext = createContext<AccountAccess>({
  profile: null,
  recheck: () => {},
});

export function AccountAccessProvider({
  value,
  children,
}: {
  value: AccountAccess;
  children: ReactNode;
}) {
  return (
    <AccountAccessContext.Provider value={value}>
      {children}
    </AccountAccessContext.Provider>
  );
}

export function useAccountAccess(): AccountAccess {
  return useContext(AccountAccessContext);
}
