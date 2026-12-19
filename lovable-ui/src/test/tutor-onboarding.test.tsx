import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { StrictMode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { api, type TutorState, type TutorClaim } from "@/lib/api";
import { TutorOnboarding } from "@/components/tutor-onboarding";

vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => vi.fn(),
  Link: ({
    to,
    children,
    className,
  }: {
    to: string;
    children: React.ReactNode;
    className?: string;
  }) => (
    <a href={to} className={className}>
      {children}
    </a>
  ),
}));
const profile = {
  display_name: "Fictional Tutor",
  biography: "I teach Physics using worked examples and patient explanations.",
  birth_date: "1995-01-01",
  public_id: "44444444-4444-4444-8444-444444444444",
  public_revision: 1,
  onboarding_version: 2,
  subject_ids: ["subject-physics"],
  hourly_rate_paise: 50000,
  identity_country: "IN" as const,
  identity_document: "AADHAAR" as const,
  public_email_consent: false,
  revision: 1,
  status: "DRAFT",
  eligible: false,
};
const docs = [
  {
    id: "11111111-1111-4111-8111-111111111111",
    media_type: "application/pdf",
    byte_length: 2048,
    scan_status: "CLEAN" as const,
    test_only: true,
  },
  {
    id: "22222222-2222-4222-8222-222222222222",
    media_type: "application/pdf",
    byte_length: 3072,
    scan_status: "CLEAN" as const,
    test_only: true,
  },
];
const claim = (kind: TutorClaim["kind"], index: number): TutorClaim => ({
  id: `claim-${index}`,
  kind,
  subject_id: kind === "IDENTITY" ? null : "subject-physics",
  description:
    kind === "IDENTITY" ? "Fictional identity document" : "Fictional Physics qualification",
  evidence_id: docs[index]!.id,
  status: "PENDING",
  reviewed_by: null,
  reviewed_at: null,
  expires_at: null,
  review_reason: null,
  reviewed_check: null,
});
let saved: TutorState;
function mount() {
  return render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <TutorOnboarding />
    </QueryClientProvider>,
  );
}
beforeEach(() => {
  // These tests manage an already-created profile/ad. First-ad setup has its
  // own coverage; do not accidentally model these returning Tutors as new.
  vi.spyOn(api, "listings").mockResolvedValue({
    ok: true,
    status: 200,
    data: {
      eligible_subject_ids: ["subject-physics"],
      listings: [
        {
          id: "existing-ad",
          user_id: "owner",
          revision: 1,
          profile_revision: 1,
          status: "DRAFT",
          eligible: false,
          requires_profile_review: false,
          review_reason: null,
          safety_reason: null,
          offer: {
            title:
              "An existing teaching ad with enough words to retain its saved publication intent",
            description: "Saved class description.",
            domain_id: "school",
            subject_id: "subject-physics",
            level_id: "level-class-10",
            curriculum_id: "curriculum-cbse",
            language_ids: ["language-english"],
            teaching_mode: "ONLINE",
            currency: "INR",
            rate_paise: 50000,
            rate_unit: "HOUR",
            trial_kind: "NONE",
          },
        },
      ],
    },
  });
  vi.spyOn(api, "tutorPresence").mockResolvedValue({
    ok: true,
    status: 200,
    data: {
      presence: {
        revision: 0,
        location: null,
        teaching_modes: ["ONLINE"],
        accepting_students: null,
        weekly_slots: [],
        timezone: "Asia/Kolkata",
        updated_at: null,
      },
    },
  });
  saved = { profile: { ...profile }, evidence: [...docs], claims: [] };
  vi.spyOn(api, "tutorPro").mockResolvedValue({
    ok: true,
    status: 200,
    data: {
      policy: { version: "tutor-pro-v1", amount_paise: 60000, currency: "INR", access_days: 30 },
      checkout_available: false,
      active: null,
      purchase: null,
    },
  });
  vi.spyOn(api, "tutor").mockImplementation(async () => ({
    ok: true,
    status: 200,
    data: structuredClone(saved),
  }));
  vi.spyOn(api, "tutorPolicy").mockResolvedValue({
    ok: true,
    status: 200,
    data: {
      uploads_enabled: true,
      test_only: true,
      max_bytes: 1048576,
      media_types: ["application/pdf"],
    },
  });
  vi.spyOn(api, "catalogue").mockResolvedValue({
    ok: true,
    status: 200,
    data: {
      domains: [],
      terms: [
        {
          id: "subject-physics",
          kind: "SUBJECT",
          label: "Physics",
          active: true,
          aliases: [],
          domain_ids: [],
        },
      ],
    },
  });
  vi.spyOn(api, "tutorPhoto").mockResolvedValue({
    ok: true,
    status: 200,
    data: {
      photo: {
        id: "portrait",
        status: "PENDING",
        scan_status: "CLEAN",
        test_only: true,
        review_reason: null,
      },
      policy: {
        uploads_enabled: true,
        test_only: true,
        max_bytes: 1048576,
        media_types: ["image/png"],
        notice: "Upload your own adult portrait.",
      },
    },
  });
  // Editing now runs through the unified wizard, which reads any private
  // working draft before seeding itself from the saved profile.
  vi.spyOn(api, "tutorOnboardingDraft").mockResolvedValue({
    ok: true,
    status: 200,
    data: { draft: null },
  });
  // The teaching pages are private (ADR0024): the fixture is a signed-in fictional Tutor.
  vi.spyOn(api, "me").mockResolvedValue({
    ok: true,
    status: 200,
    data: {
      user: {
        id: "fictional-onboarding-tutor",
        display_name: "Fictional Tutor",
        email: "tutor@example.test",
        email_verified: true,
        created_at: "2026-11-05",
        roles: ["TUTOR"],
        roles_chosen: true,
        active_mode: "teacher",
      },
    },
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it("keeps identity verification optional and collapsed while offering free ads", async () => {
  mount();
  expect(await screen.findByRole("heading", { name: "1. About you" })).toBeVisible();
  expect(screen.getByText(/Subjects, skills and experience are self-declared/)).toBeVisible();
  expect(screen.queryByLabelText("Date of birth")).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Add claim" })).not.toBeInTheDocument();
  const identity = screen
    .getByText(/Identity verification.*optional/, { selector: "summary" })
    .closest("details")!;
  expect(identity).not.toHaveAttribute("open");
  expect(screen.getByRole("link", { name: "Create or manage my ads" })).toBeVisible();
  // ADR0021: Tutor Pro waits until the profile is public; the photo lives in My Account.
  expect(screen.queryByText(/Your profile and teaching ads are free/)).toBeNull();
  const photo = screen.getByRole("heading", { name: "Profile photo" }).closest("section")!;
  expect(within(photo).getByRole("link", { name: "My Account" })).toHaveAttribute(
    "href",
    "/account/settings",
  );
});
it("one upload automatically submits identity and restores scan and pending review status after reload", async () => {
  vi.spyOn(api, "submitTutorIdentity").mockImplementation(async () => {
    saved = {
      ...saved,
      profile: { ...profile, status: "SUBMITTED" },
      claims: [claim("IDENTITY", 0)],
    };
    return { ok: true, status: 200, data: structuredClone(saved) };
  });
  const view = mount();
  fireEvent.click(
    await screen.findByText(/Identity verification.*optional/, { selector: "summary" }),
  );
  fireEvent.click(screen.getByRole("button", { name: "Submit fictional ID sample" }));
  expect(
    await screen.findByText(/ID uploaded, scan passed, and submitted for Trust review/),
  ).toBeVisible();
  expect(screen.getByText("Waiting for review")).toBeVisible();
  expect(
    screen.queryByRole("button", { name: "Submit fictional ID sample" }),
  ).not.toBeInTheDocument();
  view.unmount();
  mount();
  fireEvent.click(
    await screen.findByText(/Identity verification.*optional/, { selector: "summary" }),
  );
  expect(await screen.findByText("Waiting for review")).toBeVisible();
  expect(screen.getByText("Scan passed", { exact: false })).toBeVisible();
});
it("approved identity has a public-profile link while Tutor Pro stays a separate optional step", async () => {
  saved = {
    ...saved,
    profile: { ...profile, status: "APPROVED", eligible: true, identity_verified: true },
    claims: [{ ...claim("IDENTITY", 0), status: "APPROVED" }],
  };
  mount();
  expect(await screen.findByRole("link", { name: "View your public profile" })).toBeVisible();
  expect(screen.getByText(/Your profile is public/)).toBeVisible();
  expect(screen.getByLabelText("Tutor Pro coupon (optional)")).toBeEnabled();
});
it("profile editing uses the unified wizard, names the public email consent and avoids a compulsory portrait or qualification document", async () => {
  mount();
  fireEvent.click(await screen.findByRole("button", { name: "Edit profile" }));
  // A complete introduction resumes on Review: there is no incomplete step to
  // land on. Every earlier step stays reachable through Go back.
  expect(await screen.findByRole("heading", { name: "Review your introduction" })).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Go back" }));
  expect(
    await screen.findByRole("heading", { name: "Ready to share your teaching?" }),
  ).toBeVisible();
  expect(screen.getByLabelText(/Show my verified email publicly to everyone/)).not.toBeChecked();
  expect(screen.queryByLabelText("Date of birth")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Go back" }));
  fireEvent.click(await screen.findByRole("button", { name: "Go back" }));
  fireEvent.click(await screen.findByRole("button", { name: "Go back" }));
  expect(
    await screen.findByRole("heading", { name: "Which subjects do you teach?" }),
  ).toBeVisible();
  expect(screen.getByRole("heading", { name: "Profile photo" })).toBeVisible();
  expect(screen.getByText(/No qualification document required/)).toBeVisible();
});

it("does not infer verified identity from a public eligible profile", async () => {
  saved = {
    ...saved,
    profile: { ...profile, status: "APPROVED", eligible: true, identity_verified: false },
    claims: [{ ...claim("IDENTITY", 0), status: "APPROVED" }],
  };
  mount();
  expect(await screen.findByRole("link", { name: "View your public profile" })).toBeVisible();
  expect(screen.getByText(/Identity not verified/)).toBeVisible();
  // ADR0021: a public profile shows Tutor Pro, and no longer the set-up steps.
  expect(screen.getByText(/Your profile and teaching ads are free/)).toBeVisible();
  expect(screen.getByRole("button", { name: "Continue to test payment" })).toBeDisabled();
  expect(screen.queryByRole("list", { name: "Profile progress" })).toBeNull();
  expect(screen.queryByText(/Your identity verification is current/)).not.toBeInTheDocument();
});
it("keeps the editor open when a slower duplicate profile load finishes after Edit profile", async () => {
  // React StrictMode (on in development) runs the load effect twice. Whichever
  // load finishes last must not close an editor the Tutor has already opened.
  const answers: ((value: Awaited<ReturnType<typeof api.tutor>>) => void)[] = [];
  vi.spyOn(api, "tutor").mockImplementation(() => new Promise((resolve) => answers.push(resolve)));
  render(
    <StrictMode>
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <TutorOnboarding />
      </QueryClientProvider>
    </StrictMode>,
  );
  await waitFor(() => expect(answers).toHaveLength(2));
  const answer = () => ({ ok: true as const, status: 200, data: structuredClone(saved) });
  await act(async () => answers[0]!(answer()));
  fireEvent.click(await screen.findByRole("button", { name: "Edit profile" }));
  expect(screen.queryByRole("button", { name: "Edit profile" })).toBeNull();
  await act(async () => answers[1]!(answer()));
  expect(screen.queryByRole("button", { name: "Edit profile" })).toBeNull();
});
