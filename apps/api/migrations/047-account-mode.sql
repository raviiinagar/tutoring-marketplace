-- Owner decision, 18 Dec 2026 (ADR0024): an account remembers whether it is using the site as a
-- Student or a Teacher, so the account menu, the header and the page after sign-in agree with
-- the side it last chose. It is a display preference only: it grants no role or permission, and
-- every role check stays on the server.
ALTER TABLE users ADD COLUMN active_mode text NOT NULL DEFAULT 'student'
  CHECK (active_mode IN ('student','teacher'));
-- Existing Tutors keep landing where they did before: an account that only teaches, or that
-- owns an ad (a private draft counts), starts in Teacher mode.
UPDATE users SET active_mode='teacher'
WHERE 'TUTOR'=ANY(roles)
  AND (NOT ('LEARNER'=ANY(roles))
       OR EXISTS (SELECT 1 FROM teaching_listings l WHERE l.user_id=users.id AND l.archived_at IS NULL));
