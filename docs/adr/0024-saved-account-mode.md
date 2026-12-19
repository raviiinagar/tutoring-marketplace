# Saved Student / Teacher mode and one sign-in guard

On 18 December 2026 the owner asked for the account to remember whether it is being used as a Student or a Teacher. Until then the account menu worked it out from the page address, so it showed Student again as soon as a Tutor left the teaching pages.

## Decision

**The mode is saved on the account.** `users.active_mode` is `student` (default) or `teacher`.
- It is a display preference. It grants no role or permission, and every role check stays on the server.
- Switching never removes a role, so a Tutor's ads stay online while they learn.
- With one role there is one side: choosing Learn or Teach in My Account sets the matching mode. With both roles the saved mode stays.

**Every switch does the same thing.** The account menu, "Switch to learning", "Switch to teaching" and "Become a Tutor" all save the mode, update the signed-in account and open that mode's dashboard: `/tutor/dashboard` or `/account`.

**Pages keep the mode in step.** Opening `/tutor` or `/tutor/*` saves Teacher; opening `/account` saves Student. This happens once per page opened. My Account and messages are shared by both modes and change nothing.

**After sign-in**, by email or Google, the account opens the page it first asked for (`?next=`, same-site paths only). Without one it opens the dashboard of its saved mode. An account that has not yet chosen Learn or Teach opens My Account. If it signed up through "Become a Tutor" it opens `/tutor` instead, and once it has started an ad, its teaching dashboard.

**One guard protects private pages.** While the session check loads, a private page shows only a neutral loader. A signed-out visitor goes to `/auth/signin?next=<page>`. Browser storage holds a small hint (the name's initial and the mode) so the header does not show the signed-out state while loading. The hint is not an identity and is cleared on sign-out.

**Public features never wait for the session check.** Search, the subject arrows and the save hearts work immediately. Only saving a Tutor needs an account.

**"Become a Tutor" goes to one place.** Visitors go to `/auth/signup?intent=teach`; signed-in accounts switch to Teacher mode.

## Unchanged

Accounts that chose Learn are still not shown "Become a Tutor" or "Start teaching" (owner, 21 November 2026; confirmed on 18 December 2026). They can still choose Teacher in the account menu.

## Release order

1. Apply migration 047 (additive). It starts accounts that only teach, or that own an unarchived ad, in Teacher mode; everyone else starts as a Student.
2. Deploy the API.
3. Deploy the frontend.

The new frontend needs `GET /v1/auth/session`, so it must not go live before the API. The old frontend works with the new API. If the API has to be rolled back, roll the frontend back first. Migration 047 can stay in place.
