import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { LearnerDashboard } from "@/components/learner-dashboard";
import { SiteHeader } from "@/components/account/ui";
import { AccountSettings } from "@/components/account-settings";
import { api, type User, type ContactRequest } from "@/lib/api";
import { accountSessionKey } from "@/lib/session";
const { navigate } = vi.hoisted(() => ({ navigate: vi.fn() }));
vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => navigate,
  useLocation: () => window.location.hash.slice(1),
  Link: ({ to, children }: { to: string; children: React.ReactNode }) => (
    <a href={to}>{children}</a>
  ),
}));
vi.mock("@/components/account/ui", async () => {
  const actual =
    await vi.importActual<typeof import("@/components/account/ui")>("@/components/account/ui");
  return {
    ...actual,
    AuthShell: ({ title, children }: { title: string; children: React.ReactNode }) => (
      <main>
        <h1>{title}</h1>
        {children}
      </main>
    ),
  };
});
const user: User = {
  id: "first-account",
  display_name: "Fictional Learner",
  email: "learner@example.invalid",
  email_verified: true,
  roles: ["LEARNER"],
  created_at: "2026-11-03",
};
const clients: QueryClient[] = [];
function mount(component: React.ReactNode) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } },
  });
  clients.push(client);
  render(<QueryClientProvider client={client}>{component}</QueryClientProvider>);
  return client;
}
beforeEach(() => {
  vi.spyOn(api, "me").mockResolvedValue({ ok: true, status: 200, data: { user } });
  vi.spyOn(api, "contactRequests").mockResolvedValue({
    ok: true,
    status: 200,
    data: { requests: [], next_cursor: null },
  });
  vi.spyOn(api, "connections").mockResolvedValue({
    ok: true,
    status: 200,
    data: { connections: [], next_cursor: null },
  });
  vi.spyOn(api, "savedTutors").mockResolvedValue({
    ok: true,
    status: 200,
    data: { items: [], limit: 50 },
  });
  vi.spyOn(api, "learners").mockResolvedValue({ ok: true, status: 200, data: { profiles: [] } });
  vi.spyOn(api, "requestAccess").mockResolvedValue({
    ok: true,
    status: 200,
    data: {
      can_request: false,
      pending_count: 3,
      pending_limit: 5,
      request_policy_version: "contact-v1",
      request_ttl_hours: 72,
      checkout_available: false,
      reason: "ACCESS_REQUIRED",
      coverage: null,
    },
  });
  vi.spyOn(api, "sessions").mockResolvedValue({
    ok: true,
    status: 200,
    data: {
      sessions: [
        {
          id: "session-current",
          current: true,
          created_at: "2026-11-03T00:00:00Z",
          expires_at: "2026-11-04T00:00:00Z",
        },
      ],
    },
  });
  vi.spyOn(api, "staffAccess").mockResolvedValue({
    ok: false,
    error: { kind: "http", status: 403, code: "FORBIDDEN", message: "Not staff" },
  });
});
afterEach(() => {
  cleanup();
  clients.forEach((client) => client.clear());
  clients.length = 0;
  vi.restoreAllMocks();
  navigate.mockReset();
});
it("shows actual access and honest empty learning states without invented phone verification or booking totals", async () => {
  mount(<LearnerDashboard />);
  await screen.findByText("No enquiries yet");
  expect(screen.getByText("Email verified")).toBeTruthy();
  // Learning tools are always visible now (no collapsed box), and the access facts stay real.
  expect(screen.getByRole("navigation", { name: "Learning tools and access" })).toBeTruthy();
  expect(screen.getByText(/of 5 pending enquiries/).textContent).toContain("3");
  expect(screen.getByText(/No current Access Pass/)).toBeTruthy();
  expect(screen.queryByText(/Phone verified|Completed lessons/)).toBeNull();
  expect(screen.getByRole("link", { name: /Manage your account/ }).getAttribute("href")).toBe(
    "/account/settings",
  );
});
it("renders a failed section as a retry rather than an empty count", async () => {
  vi.mocked(api.contactRequests).mockResolvedValueOnce({
    ok: false,
    error: { kind: "unavailable" },
  });
  mount(<LearnerDashboard />);
  await screen.findByText("Enquiries could not be loaded.");
  expect(screen.queryByText("No enquiries yet")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Retry enquiries" }));
  await screen.findByText("No enquiries yet");
});
it("does not leak a late private result after switching accounts", async () => {
  let finish!: (result: Awaited<ReturnType<typeof api.contactRequests>>) => void;
  vi.mocked(api.contactRequests).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const client = mount(<LearnerDashboard />);
  await screen.findByText("Fictional Learner");
  const other = { ...user, id: "second-account", display_name: "Other Learner" };
  vi.mocked(api.me).mockResolvedValue({ ok: true, status: 200, data: { user: other } });
  act(() =>
    client.setQueryData(accountSessionKey, { ok: true, status: 200, data: { user: other } }),
  );
  await screen.findByText("Other Learner");
  await screen.findByText("No enquiries yet");
  const request: ContactRequest = {
    id: "old-private-request",
    listing_id: "offer",
    learner_id: "old-learner",
    learner_alias: "Private alias",
    learner_usable: true,
    offer: {
      title: "Private old-account offer",
      description: "Private",
      domain_id: "school",
      subject_id: "subject-physics",
      level_id: "level-class-10",
      language_ids: [],
      currency: "INR",
      teaching_mode: "ONLINE",
      rate_paise: 50000,
      rate_unit: "HOUR",
      trial_kind: "NONE",
    },
    learning_requirements: "Private message never shown",
    preferred_times: "Tuesday",
    status: "PENDING",
    expires_at: "2026-12-01T00:00:00Z",
    created_at: "2026-11-03T00:00:00Z",
    server_time: "2026-11-03T00:00:00Z",
    reminder: null,
    request_policy_version: "contact-v1",
    connection_id: null,
    test_only: true,
  };
  await act(async () =>
    finish({ ok: true, status: 200, data: { requests: [request], next_cursor: null } }),
  );
  expect(screen.queryByText("Private old-account offer")).toBeNull();
  expect(screen.queryByText("Fictional Learner")).toBeNull();
});
it("clears the dashboard and redirects when a private endpoint returns 401", async () => {
  vi.mocked(api.connections).mockResolvedValue({
    ok: false,
    error: { kind: "http", status: 401, code: "UNAUTHENTICATED", message: "Sign in" },
  });
  mount(<LearnerDashboard />);
  // ADR0024: sign-in returns to the page the session ended on.
  await waitFor(() =>
    expect(navigate).toHaveBeenCalledWith({
      to: "/auth/signin",
      search: { next: window.location.pathname + window.location.search },
      replace: true,
    }),
  );
  expect(screen.queryByText("Fictional Learner")).toBeNull();
});
it("always keeps one role and updates the shared session after an explicit role change", async () => {
  vi.spyOn(api, "changeRoles").mockResolvedValue({
    ok: true,
    status: 200,
    data: { user: { ...user, roles: ["TUTOR"] } },
  });
  const client = mount(<AccountSettings />);
  // Learn / Teach always names at least one role, so an account can never end up with none.
  const current = await screen.findByRole("radio", { name: /^Learn/ });
  expect(current).toBeChecked();
  fireEvent.click(current);
  expect(api.changeRoles).not.toHaveBeenCalled();
  expect(screen.queryByRole("radio", { name: /^Both/ })).toBeNull();
  fireEvent.click(screen.getByRole("radio", { name: /^Teach/ }));
  await waitFor(() => expect(api.changeRoles).toHaveBeenCalledWith(["TUTOR"]));
  await waitFor(() =>
    expect(client.getQueryData(accountSessionKey)).toMatchObject({
      ok: true,
      data: { user: { roles: ["TUTOR"] } },
    }),
  );
  expect(screen.queryByText("Open admin dashboard")).toBeNull();
});
it("keeps sign-out failure visible and only navigates after a confirmed sign-out", async () => {
  vi.spyOn(api, "signOut")
    .mockResolvedValueOnce({ ok: false, error: { kind: "unavailable" } })
    .mockResolvedValueOnce({ ok: true, status: 204, data: undefined });
  mount(<AccountSettings />);
  await screen.findByRole("button", { name: "Sign out" });
  fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
  await waitFor(() => expect(api.signOut).toHaveBeenCalledTimes(1));
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Sign out" }).hasAttribute("disabled")).toBe(false),
  );
  expect(navigate).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
  await waitFor(() => expect(navigate).toHaveBeenCalledWith({ to: "/auth/signin", replace: true }));
});

it("shows the saved Settings portrait on the dashboard and navbar for the same account", async () => {
  vi.mocked(api.me).mockResolvedValue({
    ok: true,
    status: 200,
    data: { user: { ...user, roles: ["LEARNER", "TUTOR"] } },
  });
  vi.spyOn(api, "tutor").mockResolvedValue({
    ok: true,
    status: 200,
    data: { profile: null, claims: [], evidence: [] },
  });
  vi.spyOn(api, "tutorPhoto").mockResolvedValue({
    ok: true,
    status: 200,
    data: {
      photo: {
        id: "saved-owner-photo",
        status: "PENDING",
        self_published: true,
        scan_status: "CLEAN",
        test_only: true,
        review_reason: null,
      },
      policy: {
        auto_publication: true,
        uploads_enabled: true,
        test_only: true,
        max_bytes: 1048576,
        media_types: ["image/png"],
        notice: "Own portrait",
      },
    },
  });
  mount(
    <>
      <div data-testid="settings">
        <AccountSettings />
      </div>
      <div data-testid="dashboard">
        <LearnerDashboard />
      </div>
      <div data-testid="navbar">
        <SiteHeader />
      </div>
    </>,
  );
  const photo = await within(screen.getByTestId("settings")).findByRole("img");
  expect(photo).toHaveAttribute("src", api.photoPreviewUrl("saved-owner-photo"));
  expect(
    await within(screen.getByTestId("dashboard")).findByAltText("Your profile photo"),
  ).toHaveAttribute("src", photo.getAttribute("src"));
  const navbarPhotos = await within(screen.getByTestId("navbar")).findAllByAltText(
    "Your profile photo",
  );
  for (const avatar of navbarPhotos)
    expect(avatar).toHaveAttribute("src", photo.getAttribute("src"));
});

it("does not invite an account that chose Learn to teach, but still invites one that has not chosen", async () => {
  vi.mocked(api.me).mockResolvedValue({
    ok: true,
    status: 200,
    data: { user: { ...user, roles_chosen: true } },
  });
  mount(<LearnerDashboard />);
  await screen.findByText("No enquiries yet");
  expect(screen.queryByRole("heading", { name: "Become a Tutor" })).toBeNull();
  cleanup();
  vi.mocked(api.me).mockResolvedValue({
    ok: true,
    status: 200,
    data: { user: { ...user, roles_chosen: false } },
  });
  mount(<LearnerDashboard />);
  expect(await screen.findByRole("heading", { name: "Become a Tutor" })).toBeVisible();
});
