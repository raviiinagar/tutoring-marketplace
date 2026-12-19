import { useEffect, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { api, describeFailure, type ApiResult, type User } from "./api";
import { accountModeOf, forgetAccountHint, rememberAccountHint } from "./account-hint";
import { accountSessionKey } from "./session";
import { safeNext } from "./sign-in";

export type AccountMode = "student" | "teacher";
export { accountModeOf, safeNext };

/** The dashboard of each mode (ADR0024). Teacher mode without an ad shows "Start teaching". */
export const modeHome = (mode: AccountMode) =>
  mode === "teacher" ? ("/tutor/dashboard" as const) : ("/account" as const);

/** The page after sign-in: the requested page, else the dashboard of the saved mode. */
export function landingFor(
  user: Pick<User, "roles" | "roles_chosen" | "active_mode">,
  next?: string,
): string {
  const requested = safeNext(next);
  if (requested) return requested;
  // A new "Become a Tutor" account starts its ad; every other Teacher opens the dashboard, which
  // shows "Start teaching" until there is something to teach.
  if (accountModeOf(user) === "teacher")
    return user.roles_chosen === false && !user.roles.includes("TUTOR")
      ? "/tutor"
      : modeHome("teacher");
  // ADR0021: a new account answers "I want to: Learn or Teach" in My Account first.
  return user.roles_chosen === false ? "/account/settings" : "/account";
}

function storeAccount(
  client: ReturnType<typeof useQueryClient>,
  result: Extract<ApiResult<{ user: User }>, { ok: true }>,
) {
  client.setQueryData(accountSessionKey, { ok: true, status: 200, data: result.data });
  rememberAccountHint(result.data.user);
}

/**
 * The one way to change mode (ADR0024): save it, update the signed-in account everywhere, then
 * open that mode's dashboard. Switching never removes a role, so a Tutor's ads stay online while
 * they learn; Student adds the Learner role only to an account that does not have it.
 */
export function useSwitchMode() {
  const navigate = useNavigate();
  const client = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const switchMode = async (mode: AccountMode, user: User) => {
    if (busy) return false;
    // Already in that mode: open its dashboard without saving anything.
    if (mode === accountModeOf(user) && (mode === "teacher" || user.roles.includes("LEARNER"))) {
      await navigate({ to: modeHome(mode) });
      return true;
    }
    setBusy(true);
    setError(undefined);
    try {
      if (mode === "student" && !user.roles.includes("LEARNER")) {
        const roles = await api.changeRoles([...user.roles, "LEARNER"]);
        if (!roles.ok) {
          setError(describeFailure(roles.error));
          return false;
        }
      }
      const saved = await api.setMode(mode);
      if (!saved.ok) {
        setError(describeFailure(saved.error));
        return false;
      }
      storeAccount(client, saved);
      await navigate({ to: modeHome(mode) });
      return true;
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, switchMode };
}

/**
 * Keeps the saved mode in step with the page (ADR0024): teaching pages are Teacher mode and the
 * learner dashboard is Student mode. Pages both modes share (My Account, messages) leave it as
 * it is. An account that only teaches has no learner dashboard, so /account never switches it.
 * It acts once per page opened: a switch made on the page must not be undone by the page it is
 * leaving.
 */
export function useModeSync(user: User | null, pathname: string | undefined) {
  const client = useQueryClient();
  const synced = useRef<string | undefined>(undefined);
  const wanted: AccountMode | undefined =
    !user || !pathname
      ? undefined
      : pathname === "/tutor" || pathname.startsWith("/tutor/")
        ? "teacher"
        : pathname === "/account" && user.roles.includes("LEARNER")
          ? "student"
          : undefined;
  const current = user ? accountModeOf(user) : undefined;
  useEffect(() => {
    if (!user || !pathname) return;
    const arrival = `${user.id}:${pathname}`;
    if (synced.current === arrival) return;
    synced.current = arrival;
    if (!wanted || wanted === current) return;
    void api.setMode(wanted).then((saved) => {
      if (saved.ok) storeAccount(client, saved);
    });
  }, [user, pathname, wanted, current, client]);
}

/**
 * Forgets the signed-in account in this browser. Leave the private page first: its guard would
 * otherwise send the visitor to sign-in.
 */
export async function clearSignedInState(client: ReturnType<typeof useQueryClient>) {
  forgetAccountHint();
  await client.cancelQueries();
  client.removeQueries({ predicate: (query) => query.queryKey[0] !== accountSessionKey[0] });
  client.setQueryData(accountSessionKey, {
    ok: false,
    error: { kind: "http", status: 401, code: "UNAUTHENTICATED", message: "Please sign in." },
  });
}

/** Signs out through the API, clears the signed-in state in this browser and opens the home page. */
export function useSignOutEverywhere() {
  const navigate = useNavigate();
  const client = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const signOut = async () => {
    if (busy) return;
    setBusy(true);
    setError(undefined);
    const result = await api.signOut();
    setBusy(false);
    if (!result.ok && !(result.error.kind === "http" && result.error.status === 401)) {
      setError(describeFailure(result.error));
      return;
    }
    await navigate({ to: "/" });
    await clearSignedInState(client);
  };
  return { busy, error, signOut };
}
