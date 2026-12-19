import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AuthShell } from "@/components/account/ui";
import { api } from "@/lib/api";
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
beforeEach(() => navigate.mockReset());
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
  await waitFor(() => expect(navigate).toHaveBeenCalledWith({ to: "/auth/signin", replace: true }));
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
  expect(navigate).not.toHaveBeenCalledWith({ to: "/auth/signin", replace: true });
});

it("does not redirect from a page that does not require sign-in", async () => {
  vi.spyOn(api, "me").mockResolvedValue(signedOut);
  mount("/support");
  expect(await screen.findByText("Private content")).toBeTruthy();
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(navigate).not.toHaveBeenCalledWith({ to: "/auth/signin", replace: true });
});
