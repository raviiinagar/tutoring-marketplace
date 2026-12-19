import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { SiteFooter, SiteHeader } from "@/components/account/ui";
import { api, type Catalogue, type User } from "@/lib/api";
const { navigate, route } = vi.hoisted(() => ({ navigate: vi.fn(), route: { pathname: "/" } }));
const visibility = vi.hoisted(() => ({
  teachingOffers: true,
  howItWorks: true,
  subjectExplorer: true,
}));
const features = vi.hoisted(() => ({ community: true }));
vi.mock("@/lib/site-visibility", () => ({
  homepageSections: visibility,
  siteFeatures: features,
}));
vi.mock("@tanstack/react-router", async () => {
  const React = await import("react");
  return {
    useNavigate: () => navigate,
    useRouterState: ({
      select,
    }: {
      select: (state: { location: { pathname: string } }) => unknown;
    }) => select({ location: { pathname: route.pathname } }),
    Link: React.forwardRef<
      HTMLAnchorElement,
      React.AnchorHTMLAttributes<HTMLAnchorElement> & {
        to: string;
        hash?: string;
        search?: Record<string, string>;
      }
    >(({ to, hash, search, children, onClick, ...props }, ref) => (
      <a
        ref={ref}
        href={
          to +
          (search && Object.keys(search).length ? "?" + new URLSearchParams(search) : "") +
          (hash ? "#" + hash : "")
        }
        {...props}
        onClick={(event) => {
          onClick?.(event);
          event.preventDefault();
        }}
      >
        {children}
      </a>
    )),
  };
});
const anonymous = {
  ok: false as const,
  error: { kind: "http" as const, status: 401, code: "AUTH_REQUIRED", message: "Sign in" },
};
const user: User = {
  id: "test-user",
  display_name: "Test user",
  email: "fixture@example.invalid",
  email_verified: true,
  created_at: "2026-11-03",
  roles: ["LEARNER"],
};
const catalogue: Catalogue = {
  domains: [],
  terms: [
    {
      id: "subject-mathematics",
      kind: "SUBJECT",
      label: "Mathematics",
      aliases: ["Maths"],
      domain_ids: ["school"],
      active: true,
    },
  ],
};
function mount(homepage = false) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  return render(
    <QueryClientProvider client={client}>
      <SiteHeader homepage={homepage} />
    </QueryClientProvider>,
  );
}
beforeEach(() => {
  const store = new Map<string, string>();
  Object.defineProperty(window, "localStorage", {
    configurable: true,
    value: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, value),
      removeItem: (key: string) => void store.delete(key),
      clear: () => store.clear(),
    },
  });
  Object.defineProperty(window, "scrollY", { configurable: true, value: 0, writable: true });
  Object.defineProperty(window, "innerWidth", { configurable: true, value: 390, writable: true });
  vi.spyOn(api, "me").mockResolvedValue(anonymous);
  vi.spyOn(api, "changeRoles");
  navigate.mockClear();
  vi.spyOn(api, "communityPolicy").mockResolvedValue({
    ok: true,
    status: 200,
    data: {
      enabled: true,
      rules_version: "test",
      reactions: [],
      max_message_length: 1000,
      rules: [],
    },
  });
  vi.spyOn(api, "feedbackPolicy").mockResolvedValue({
    ok: true,
    status: 200,
    data: {
      enabled: true,
      screenshots_enabled: false,
      categories: [],
      public_categories: [],
      statuses: [],
      max_screenshot_bytes: 0,
      notice: "",
    },
  });
});
it("header links to the beta Community and Feedback pages on desktop and mobile", async () => {
  mount(true);
  const nav = screen.getByRole("navigation", { name: "Main navigation" });
  expect(within(nav).getByRole("link", { name: "Community" })).toHaveAttribute(
    "href",
    "/community",
  );
  expect(within(nav).getByRole("link", { name: "Feedback" })).toHaveAttribute("href", "/feedback");
  fireEvent.click(await screen.findByRole("button", { name: "Open menu" }));
  const mobile = screen.getByRole("navigation", { name: "Mobile navigation" });
  expect(within(mobile).getByRole("link", { name: "Community" })).toHaveAttribute(
    "href",
    "/community",
  );
  expect(within(mobile).getByRole("link", { name: "Beta feedback" })).toHaveAttribute(
    "href",
    "/feedback",
  );
});
it("Community hidden by the owner leaves no header link and skips its policy request", async () => {
  features.community = false;
  try {
    mount();
    const nav = screen.getByRole("navigation", { name: "Main navigation" });
    expect(within(nav).getByRole("link", { name: "Feedback" })).toBeVisible();
    expect(within(nav).queryByRole("link", { name: "Community" })).toBeNull();
    fireEvent.click(await screen.findByRole("button", { name: "Open menu" }));
    const mobile = screen.getByRole("navigation", { name: "Mobile navigation" });
    expect(within(mobile).queryByRole("link", { name: "Community" })).toBeNull();
    await waitFor(() => expect(api.feedbackPolicy).toHaveBeenCalled());
    expect(api.communityPolicy).not.toHaveBeenCalled();
  } finally {
    features.community = true;
  }
});
it("a beta feature switched off on the API disappears from the header", async () => {
  vi.mocked(api.communityPolicy).mockResolvedValue({
    ok: true,
    status: 200,
    data: {
      enabled: false,
      rules_version: "test",
      reactions: [],
      max_message_length: 1000,
      rules: [],
    },
  });
  mount();
  const nav = screen.getByRole("navigation", { name: "Main navigation" });
  await waitFor(() => expect(within(nav).queryByRole("link", { name: "Community" })).toBeNull());
  expect(within(nav).getByRole("link", { name: "Feedback" })).toBeVisible();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  navigate.mockReset();
});
it("anonymous desktop navigation has own brand, help, teaching and one sign-in destination", async () => {
  mount(true);
  const nav = screen.getByRole("navigation", { name: "Main navigation" });
  await within(nav).findByRole("link", { name: "Sign in" });
  expect(within(nav).getByRole("link", { name: "Become a Tutor" })).toHaveAttribute(
    "href",
    "/auth/signup?intent=teach",
  );
  expect(within(nav).getByRole("link", { name: "Help" })).toHaveAttribute("href", "/#how-it-works");
  expect(within(nav).queryByRole("link", { name: "Join us" })).toBeNull();
  expect(screen.getByRole("link", { name: "Tutor Marketplace home" })).toBeVisible();
  expect(screen.queryByRole("button", { name: /Search for a teacher/ })).toBeNull();
});
it("while homepage steps and subjects are hidden, Help opens Support and no link points at them", async () => {
  visibility.howItWorks = false;
  visibility.subjectExplorer = false;
  try {
    mount(true);
    const nav = screen.getByRole("navigation", { name: "Main navigation" });
    expect(within(nav).getByRole("link", { name: "Help" })).toHaveAttribute("href", "/support");
    fireEvent.click(await screen.findByRole("button", { name: "Open menu" }));
    const mobile = screen.getByRole("navigation", { name: "Mobile navigation" });
    expect(within(mobile).getByRole("link", { name: "Help" })).toHaveAttribute("href", "/support");
    expect(within(mobile).queryByRole("link", { name: "Explore subjects" })).toBeNull();
  } finally {
    visibility.howItWorks = true;
    visibility.subjectExplorer = true;
  }
});
it("pending session announces checking without a false logged-in state", () => {
  vi.mocked(api.me).mockImplementation(() => new Promise(() => {}));
  mount(true);
  expect(screen.getByRole("status")).toHaveTextContent("Checking account");
  expect(screen.queryByRole("link", { name: "Sign in" })).toBeNull();
  expect(screen.queryByRole("button", { name: /My account/ })).toBeNull();
});
const adsOf = (...ads: { status: string; eligible: boolean }[]) =>
  vi.spyOn(api, "listings").mockResolvedValue({
    ok: true,
    status: 200,
    data: { listings: ads, eligible_subject_ids: [], tutor_pro_active: false },
  } as never);
const saveMode = () =>
  vi.spyOn(api, "setMode").mockImplementation(async (mode) => ({
    ok: true,
    status: 200,
    data: { user: { ...user, roles: ["LEARNER", "TUTOR"], active_mode: mode } },
  }));
const openAccountMenu = async () => {
  const nav = screen.getByRole("navigation", { name: "Main navigation" });
  fireEvent.keyDown(await within(nav).findByRole("button", { name: "T My account" }), {
    key: "ArrowDown",
  });
  return screen.findByRole("menu");
};
it("the account menu shows the saved mode, plus Account settings and Sign out (ADR0024)", async () => {
  vi.mocked(api.me).mockResolvedValue({
    ok: true,
    status: 200,
    data: { user: { ...user, roles: ["TUTOR"], active_mode: "teacher" } },
  });
  adsOf({ status: "PUBLISHED", eligible: true });
  const setMode = saveMode();
  mount();
  const menu = await openAccountMenu();
  const student = within(menu).getByRole("menuitemradio", { name: /^Student/ });
  const teacher = within(menu).getByRole("menuitemradio", { name: /^Teacher/ });
  // On the home page, not a Tutor page: the tick comes from the saved mode, not the URL.
  expect(teacher).toHaveAttribute("aria-checked", "true");
  expect(student).toHaveAttribute("aria-checked", "false");
  expect(within(menu).getByRole("menuitem", { name: "Account settings" })).toHaveAttribute(
    "href",
    "/account/settings",
  );
  expect(within(menu).getByRole("menuitem", { name: "Sign out" })).toBeTruthy();
  fireEvent.click(teacher);
  // Already in Teacher mode: it opens the teaching dashboard and saves nothing.
  await waitFor(() => expect(navigate).toHaveBeenCalledWith({ to: "/tutor/dashboard" }));
  expect(setMode).not.toHaveBeenCalled();
  expect(api.changeRoles).not.toHaveBeenCalled();
});
it("choosing Student adds the Learner role, saves Student mode and keeps the Tutor role", async () => {
  vi.mocked(api.me).mockResolvedValue({
    ok: true,
    status: 200,
    data: { user: { ...user, roles: ["TUTOR"], active_mode: "teacher" } },
  });
  vi.mocked(api.changeRoles).mockResolvedValue({
    ok: true,
    status: 200,
    data: { user: { ...user, roles: ["LEARNER", "TUTOR"] } },
  });
  const setMode = saveMode();
  adsOf({ status: "PUBLISHED", eligible: true });
  mount();
  fireEvent.click(within(await openAccountMenu()).getByRole("menuitemradio", { name: /^Student/ }));
  await waitFor(() => expect(navigate).toHaveBeenCalledWith({ to: "/account" }));
  expect(api.changeRoles).toHaveBeenCalledExactlyOnceWith(["TUTOR", "LEARNER"]);
  expect(setMode).toHaveBeenCalledExactlyOnceWith("student");
});
it("the checked side follows the saved mode on a Tutor page too, and switching saves it", async () => {
  vi.mocked(api.me).mockResolvedValue({
    ok: true,
    status: 200,
    data: { user: { ...user, roles: ["LEARNER", "TUTOR"], active_mode: "student" } },
  });
  const listings = adsOf();
  const setMode = saveMode();
  route.pathname = "/tutor/listings";
  try {
    mount();
    await waitFor(() => expect(listings).toHaveBeenCalled());
    const menu = await openAccountMenu();
    expect(within(menu).getByRole("menuitemradio", { name: /^Student/ })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    fireEvent.click(within(menu).getByRole("menuitemradio", { name: /^Teacher/ }));
    await waitFor(() => expect(navigate).toHaveBeenCalledWith({ to: "/tutor/dashboard" }));
    expect(setMode).toHaveBeenCalledExactlyOnceWith("teacher");
    expect(api.changeRoles).not.toHaveBeenCalled();
  } finally {
    route.pathname = "/";
  }
});
it("Become a Tutor switches a signed-in account to Teacher mode", async () => {
  vi.mocked(api.me).mockResolvedValue({
    ok: true,
    status: 200,
    data: { user: { ...user, roles: ["LEARNER", "TUTOR"], active_mode: "student" } },
  });
  const listings = adsOf({ status: "DRAFT", eligible: false });
  const setMode = saveMode();
  mount();
  const nav = screen.getByRole("navigation", { name: "Main navigation" });
  await within(nav).findByRole("button", { name: "T My account" });
  await waitFor(() => expect(listings).toHaveBeenCalled());
  expect(within(nav).queryByRole("button", { name: "Teaching dashboard" })).toBeNull();
  fireEvent.click(within(nav).getByRole("button", { name: "Become a Tutor" }));
  await waitFor(() => expect(navigate).toHaveBeenCalledWith({ to: "/tutor/dashboard" }));
  expect(setMode).toHaveBeenCalledExactlyOnceWith("teacher");
});
it("a signed-in account that has not chosen Learn or Teach yet can still start teaching", async () => {
  vi.mocked(api.me).mockResolvedValue({
    ok: true,
    status: 200,
    data: { user: { ...user, roles_chosen: false } },
  });
  mount();
  const nav = screen.getByRole("navigation", { name: "Main navigation" });
  await within(nav).findByRole("button", { name: "T My account" });
  expect(within(nav).getByRole("button", { name: "Become a Tutor" })).toBeTruthy();
});
it("Teacher mode hides the learner search and Saved Tutors, and shows My ads", async () => {
  vi.mocked(api.me).mockResolvedValue({
    ok: true,
    status: 200,
    data: { user: { ...user, roles: ["LEARNER", "TUTOR"], active_mode: "teacher" } },
  });
  adsOf();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  render(
    <QueryClientProvider client={client}>
      <SiteHeader accountStyle />
    </QueryClientProvider>,
  );
  const nav = screen.getByRole("navigation", { name: "Main navigation" });
  expect(await within(nav).findByRole("link", { name: "My ads" })).toHaveAttribute(
    "href",
    "/tutor/listings",
  );
  expect(screen.queryByRole("link", { name: "Saved Tutors" })).toBeNull();
  expect(screen.queryByRole("button", { name: /What would you like to learn/ })).toBeNull();
  expect(screen.queryByRole("button", { name: "Search for a teacher" })).toBeNull();
});
it("Sign out ends the session through the API and opens the home page", async () => {
  vi.mocked(api.me).mockResolvedValue({
    ok: true,
    status: 200,
    data: { user: { ...user, active_mode: "student" } },
  });
  const signOut = vi
    .spyOn(api, "signOut")
    .mockResolvedValue({ ok: true, status: 204, data: undefined });
  window.localStorage.setItem("tm-account-hint", JSON.stringify({ initial: "T", mode: "student" }));
  mount();
  fireEvent.click(within(await openAccountMenu()).getByRole("menuitem", { name: "Sign out" }));
  await waitFor(() => expect(navigate).toHaveBeenCalledWith({ to: "/" }));
  expect(signOut).toHaveBeenCalledOnce();
  expect(window.localStorage.getItem("tm-account-hint")).toBeNull();
});
it("while the session check loads, a signed-in browser shows its initial, never Become a Tutor", async () => {
  window.localStorage.setItem("tm-account-hint", JSON.stringify({ initial: "T", mode: "teacher" }));
  try {
    vi.mocked(api.me).mockImplementation(() => new Promise(() => {}));
    mount();
    const nav = screen.getByRole("navigation", { name: "Main navigation" });
    expect(await within(nav).findByRole("status", { name: "Checking account" })).toHaveTextContent(
      "T",
    );
    expect(screen.queryByRole("link", { name: "Become a Tutor" })).toBeNull();
    expect(screen.queryByRole("button", { name: /What would you like to learn/ })).toBeNull();
  } finally {
    window.localStorage.removeItem("tm-account-hint");
  }
});
it("an account that chose Learn sees no Become a Tutor in the header, menu or footer", async () => {
  vi.mocked(api.me).mockResolvedValue({
    ok: true,
    status: 200,
    data: { user: { ...user, roles_chosen: true } },
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  render(
    <QueryClientProvider client={client}>
      <SiteHeader />
      <SiteFooter />
    </QueryClientProvider>,
  );
  const nav = screen.getByRole("navigation", { name: "Main navigation" });
  await within(nav).findByRole("button", { name: "T My account" });
  expect(screen.queryByRole("link", { name: "Become a Tutor" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: /Open menu$/ }));
  expect(
    within(screen.getByRole("navigation", { name: "Mobile navigation" })).queryByRole("link", {
      name: "Become a Tutor",
    }),
  ).toBeNull();
});
it("signed-out visitors still see Become a Tutor in the footer", async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  render(
    <QueryClientProvider client={client}>
      <SiteHeader />
      <SiteFooter />
    </QueryClientProvider>,
  );
  const footer = screen.getByRole("navigation", { name: "Footer navigation" });
  await waitFor(() => expect(api.me).toHaveBeenCalled());
  // ADR0024: the header and the footer both open sign-up to teach.
  expect(within(footer).getByRole("link", { name: "Become a Tutor" })).toHaveAttribute(
    "href",
    "/auth/signup?intent=teach",
  );
  const nav = screen.getByRole("navigation", { name: "Main navigation" });
  expect(await within(nav).findByRole("link", { name: "Become a Tutor" })).toHaveAttribute(
    "href",
    "/auth/signup?intent=teach",
  );
});
it("mobile disclosure closes on links and Escape restores the opener", async () => {
  mount(true);
  const opener = await screen.findByRole("button", { name: "Open menu" });
  fireEvent.click(opener);
  expect(screen.getByRole("navigation", { name: "Mobile navigation" })).toBeVisible();
  fireEvent.keyDown(document, { key: "Escape" });
  expect(opener).toHaveFocus();
  expect(screen.queryByRole("navigation", { name: "Mobile navigation" })).toBeNull();
  fireEvent.click(opener);
  fireEvent.click(
    within(screen.getByRole("navigation", { name: "Mobile navigation" })).getByRole("link", {
      name: "Find Tutors",
    }),
  );
  expect(screen.queryByRole("navigation", { name: "Mobile navigation" })).toBeNull();
});
it("mobile disclosure closes on history and desktop resizing", async () => {
  mount(true);
  const opener = await screen.findByRole("button", { name: "Open menu" });
  fireEvent.click(opener);
  fireEvent(window, new PopStateEvent("popstate"));
  expect(screen.queryByRole("navigation", { name: "Mobile navigation" })).toBeNull();
  fireEvent.click(opener);
  window.innerWidth = 1280;
  fireEvent(window, new Event("resize"));
  expect(screen.queryByRole("navigation", { name: "Mobile navigation" })).toBeNull();
});
it("homepage search appears after the hero scroll threshold; other pages show it immediately", () => {
  const { unmount } = mount(true);
  expect(screen.queryByRole("button", { name: /Search for a teacher/ })).toBeNull();
  window.scrollY = 301;
  fireEvent.scroll(window);
  expect(screen.getAllByRole("button", { name: /Search for a teacher/ })).toHaveLength(2);
  window.scrollY = 200;
  fireEvent.scroll(window);
  expect(screen.queryByRole("button", { name: /Search for a teacher/ })).toBeNull();
  unmount();
  mount();
  expect(screen.getAllByRole("button", { name: /Search for a teacher/ })).toHaveLength(2);
});
it("search lazily fetches real catalogue, retries failures and navigates with chosen filters", async () => {
  const catalogueRequest = vi
    .spyOn(api, "catalogue")
    .mockResolvedValueOnce({
      ok: false,
      error: { kind: "unavailable" },
    })
    .mockResolvedValueOnce({ ok: true, status: 200, data: catalogue });
  mount();
  expect(catalogueRequest).not.toHaveBeenCalled();
  const trigger = screen.getAllByRole("button", { name: /Search for a teacher/ })[0]!;
  await waitFor(() => expect(trigger).toBeEnabled());
  fireEvent.click(trigger);
  await screen.findByRole("alert");
  expect(screen.queryByRole("combobox")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Retry search options" }));
  const subject = await screen.findByRole("combobox", { name: "Subject or exam" });
  fireEvent.change(subject, { target: { value: "Maths" } });
  fireEvent.click(screen.getByRole("option", { name: "Mathematics" }));
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: /^Search$/ }));
  expect(navigate).toHaveBeenCalledWith({
    to: "/tutors",
    search: { subject_id: "subject-mathematics" },
  });
  expect(catalogueRequest).toHaveBeenCalledTimes(2);
  expect(screen.queryByRole("dialog")).toBeNull();
});

it("closing a loading search returns focus to its opening control", async () => {
  vi.spyOn(api, "catalogue").mockImplementation(() => new Promise(() => {}));
  mount();
  const trigger = screen.getAllByRole("button", { name: /Search for a teacher/ })[0]!;
  await waitFor(() => expect(trigger).toBeEnabled());
  trigger.focus();
  fireEvent.click(trigger);
  expect(screen.getByText("Loading subjects...")).toBeVisible();
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Close" }));
  await waitFor(() => expect(trigger).toHaveFocus());
  expect(screen.queryByRole("dialog")).toBeNull();
});
