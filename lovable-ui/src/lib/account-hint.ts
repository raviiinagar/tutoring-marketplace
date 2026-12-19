import type { User } from "./api";

/**
 * A small, non-sensitive hint that this browser is signed in (ADR0024): the name's initial and
 * the chosen mode. While the session check loads, the header draws from it instead of the
 * signed-out state. It is only a hint: it grants nothing, every page still asks the API, and it
 * is replaced or cleared as soon as the session check answers. Storage can be unavailable
 * (private browsing, blocked storage), so every access is guarded.
 */
export type AccountHint = { initial: string; mode: "student" | "teacher" };

const key = "tm-account-hint";

export function readAccountHint(): AccountHint | null {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const value = JSON.parse(raw) as Partial<AccountHint>;
    if (
      typeof value.initial !== "string" ||
      value.initial.length > 2 ||
      (value.mode !== "student" && value.mode !== "teacher")
    )
      return null;
    return { initial: value.initial, mode: value.mode };
  } catch {
    return null;
  }
}

export function rememberAccountHint(user: Pick<User, "display_name" | "active_mode" | "roles">) {
  try {
    const hint: AccountHint = {
      initial: (user.display_name.trim()[0] ?? "").toUpperCase(),
      mode: accountModeOf(user),
    };
    window.localStorage.setItem(key, JSON.stringify(hint));
  } catch {
    // Storage is optional.
  }
}

export function forgetAccountHint() {
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Storage is optional.
  }
}

/**
 * The account's mode. Older responses have no active_mode: an account that only teaches is a
 * Teacher, everyone else a Student, as the migration sets them.
 */
export function accountModeOf(user: Pick<User, "active_mode" | "roles">): "student" | "teacher" {
  if (user.active_mode === "student" || user.active_mode === "teacher") return user.active_mode;
  return user.roles.includes("TUTOR") && !user.roles.includes("LEARNER") ? "teacher" : "student";
}
