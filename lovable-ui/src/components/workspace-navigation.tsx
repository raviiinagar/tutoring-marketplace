import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { api, type User } from "@/lib/api";
import { useSwitchMode } from "@/lib/account-mode";
import { accountSessionKey } from "@/lib/session";
import { useTeachingPresence } from "@/lib/teaching-presence";

export const workspaceLinks = [
  { to: "/account", label: "Dashboard" },
  { to: "/connections", label: "My messages" },
  { to: "/account/settings", label: "My Account" },
] as const;

const linkClass = "reference-workspace-link";
const activeProps = {
  "aria-current": "page",
  className: "reference-workspace-active",
} as const;

/**
 * The learner workspace navigation. Once an account owns at least one ad
 * (a private draft counts), the teaching tabs join it so the owner can always
 * find their ads again. That only reveals the owner's own workspace: it never
 * makes an ad public. The switch into Teacher mode (ADR0024) is "Switch to teaching" for a
 * Tutor and "Start teaching" for an account that has not yet chosen Learn or Teach; an account
 * that chose Learn is not invited to teach (owner, 21 Nov 2026, kept on 18 Dec 2026).
 */
export function WorkspaceNavigation() {
  const { isTutor, hasAds, summary, learnerOnly } = useTeachingPresence();
  const session = useQuery({
    queryKey: accountSessionKey,
    queryFn: api.me,
    enabled: false,
    retry: false,
  });
  const user = session.data?.ok ? session.data.data.user : null;
  const switchLabel = isTutor ? "Switch to teaching" : learnerOnly ? null : "Start teaching";
  return (
    <nav aria-label="Workspace navigation" className="reference-workspace-nav">
      <Link
        to="/account"
        activeOptions={{ exact: true }}
        activeProps={activeProps}
        className={linkClass}
      >
        Dashboard
      </Link>
      <Link
        to="/connections"
        activeOptions={{ includeSearch: false }}
        activeProps={activeProps}
        className={linkClass}
      >
        My messages
      </Link>
      {hasAds && (
        <>
          <Link to="/tutor/listings" activeProps={activeProps} className={linkClass}>
            My ads
          </Link>
          {(summary?.online ?? 0) > 0 && (
            <Link to="/tutor/evaluations" activeProps={activeProps} className={linkClass}>
              Evaluations
            </Link>
          )}
        </>
      )}
      <Link to="/account/settings" activeProps={activeProps} className={linkClass}>
        My Account
      </Link>
      {user && switchLabel && <ModeSwitchButton user={user} mode="teacher" label={switchLabel} />}
    </nav>
  );
}

/** The workspace switch between Student and Teacher mode (ADR0024). */
export function ModeSwitchButton({
  user,
  mode,
  label,
}: {
  user: User;
  mode: "student" | "teacher";
  label: string;
}) {
  const { busy, error, switchMode } = useSwitchMode();
  return (
    <>
      <button
        type="button"
        disabled={busy}
        onClick={() => void switchMode(mode, user)}
        className={`${linkClass} reference-workspace-switch`}
      >
        {label}
      </button>
      {error && (
        <span role="alert" className="self-center text-xs text-destructive">
          {error}
        </span>
      )}
    </>
  );
}
