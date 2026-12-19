import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AuthShell } from "@/components/account/ui";
import { api, type User } from "@/lib/api";
import { useSignOutEverywhere, useSwitchMode } from "@/lib/account-mode";
import { signInHere } from "@/lib/sign-in";
const { navigate } = vi.hoisted(() => ({ navigate: vi.fn() }));
vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => navigate,
  useRouterState: ({
    select,
  }: {
    select: (state: { location: { pathname: string } }) => unknown;
  }) => select({ location: { pathname: window.location.pathname } }),
  Link: ({ to, children }: { to: string; children: React.ReactNode }) => (
    <a href={to}>{children}</a>
  ),
}));
const signedOut = {
  ok: false as const,
  error: { kind: "http" as const, status: 401, code: "AUTH_REQUIRED", message: "Please sign in." },
};
const clients: QueryClient[] = [];
function mount(path: string, signInRequired?: boolean) {
  window.history.replaceState({}, "", path);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  clients.push(client);
  render(
    <QueryClientProvider client={client}>
      <AuthShell title="Private page" {...(signInRequired ? { signInRequired } : {})}>
        <p>Private content</p>
      </AuthShell>
    </QueryClientProvider>,
  );
}
beforeEach(() => {
  navigate.mockReset();
});
afterEach(() => {
  cleanup();
  clients.splice(0).forEach((client) => client.clear());
  vi.restoreAllMocks();
  window.history.replaceState({}, "", "/");
});

it.each([
  ["/notifications", true],
  ["/payments/history", true],
  ["/staff/listings", undefined],
  ["/staff", undefined],
])("sends a signed-out visitor on %s to sign-in instead of the page", async (path, required) => {
  vi.spyOn(api, "me").mockResolvedValue(signedOut);
  mount(path, required);
  // ADR0024: sign-in returns the visitor to the page they asked for.
  await waitFor(() =>
    expect(navigate).toHaveBeenCalledWith({
      to: "/auth/signin",
      search: { next: path },
      replace: true,
    }),
  );
  expect(screen.queryByRole("navigation", { name: "Workspace navigation" })).toBeNull();
  expect(await screen.findByText("Redirecting to sign in…")).toBeTruthy();
  expect(screen.queryByText("Private content")).toBeNull();
});

it("keeps a signed-in account on a private page", async () => {
  const me = vi.spyOn(api, "me").mockResolvedValue({
    ok: true,
    status: 200,
    data: {
      user: {
        id: "fictional-account",
        display_name: "Fictional Learner",
        email: "learner@example.invalid",
        email_verified: true,
        roles: ["LEARNER"],
        created_at: "2026-11-05",
      },
    },
  });
  mount("/notifications", true);
  await waitFor(() => expect(me).toHaveBeenCalled());
  expect(await screen.findByText("Private content")).toBeTruthy();
  expect(navigate).not.toHaveBeenCalled();
});

it("shows only a neutral loader, never the workspace or the page, while the session check loads", async () => {
  vi.spyOn(api, "me").mockImplementation(() => new Promise(() => {}));
  mount("/tutor/dashboard", true);
  expect(await screen.findByRole("status")).toHaveTextContent("Loading…");
  expect(screen.queryByRole("navigation", { name: "Workspace navigation" })).toBeNull();
  expect(screen.queryByRole("navigation", { name: "Teaching workspace navigation" })).toBeNull();
  expect(screen.queryByRole("banner")).toBeNull();
  expect(screen.queryByText("Private content")).toBeNull();
});

it("does not redirect from a page that does not require sign-in", async () => {
  vi.spyOn(api, "me").mockResolvedValue(signedOut);
  mount("/support");
  expect(await screen.findByText("Private content")).toBeTruthy();
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(navigate).not.toHaveBeenCalled();
});

const both: User = {
  id: "fictional-account",
  display_name: "Fictional Both",
  email: "both@example.invalid",
  email_verified: true,
  roles: ["LEARNER", "TUTOR"],
  roles_chosen: true,
  active_mode: "teacher",
  created_at: "2026-11-05",
};
function LeaveButtons() {
  const { switchMode } = useSwitchMode();
  const { signOut } = useSignOutEverywhere();
  return (
    <>
      <button onClick={() => void switchMode("student", both)}>Learn</button>
      <button onClick={() => void signOut()}>Leave</button>
    </>
  );
}
function mountTeaching() {
  window.history.replaceState({}, "", "/tutor/dashboard");
  vi.spyOn(api, "me").mockResolvedValue({ ok: true, status: 200, data: { user: both } });
  vi.spyOn(api, "listings").mockResolvedValue({
    ok: true,
    status: 200,
    data: { listings: [], eligible_subject_ids: [] },
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  clients.push(client);
  render(
    <QueryClientProvider client={client}>
      <AuthShell title="Teaching" signInRequired>
        <LeaveButtons />
      </AuthShell>
    </QueryClientProvider>,
  );
}

it("saves a switch to Student once, without the teaching page switching it back", async () => {
  const setMode = vi.spyOn(api, "setMode").mockImplementation(async (mode) => ({
    ok: true,
    status: 200,
    data: { user: { ...both, active_mode: mode } },
  }));
  mountTeaching();
  fireEvent.click(await screen.findByRole("button", { name: "Learn" }));
  await waitFor(() => expect(navigate).toHaveBeenCalledWith({ to: "/account" }));
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(setMode.mock.calls).toEqual([["student"]]);
});

it("signing out on a private page leaves for the home page before the guard can react", async () => {
  vi.spyOn(api, "signOut").mockResolvedValue({ ok: true, status: 204, data: undefined });
  mountTeaching();
  fireEvent.click(await screen.findByRole("button", { name: "Leave" }));
  await waitFor(() => expect(navigate).toHaveBeenCalled());
  expect(navigate.mock.calls[0]).toEqual([{ to: "/" }]);
});

it("keeps the page first asked for when a second 401 arrives on the sign-in page", () => {
  window.history.replaceState({}, "", "/requests?x=1");
  expect(signInHere()).toEqual({
    to: "/auth/signin",
    search: { next: "/requests?x=1" },
    replace: true,
  });
  window.history.replaceState({}, "", "/auth/signin?next=%2Frequests%3Fx%3D1");
  expect(signInHere()).toEqual({
    to: "/auth/signin",
    search: { next: "/requests?x=1" },
    replace: true,
  });
  window.history.replaceState({}, "", "/auth/signin?next=%2F%2Fevil.example");
  expect(signInHere()).toEqual({ to: "/auth/signin", search: {}, replace: true });
});
