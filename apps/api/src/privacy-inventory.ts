import type { PoolClient } from "pg";
import type { Config } from "./config.js";
import { decrypt } from "./security.js";
import { createHmac } from "node:crypto";
type Row = Record<string, any>;
export const availabilityEmailHash = (email: string, config: Config) =>
  createHmac("sha256", config.authSecret)
    .update("availability:" + email)
    .digest("hex");
export async function personalExport(
  client: PoolClient,
  user: Row,
  config: Config,
  at: Date,
) {
  const rows = async (sql: string, params: unknown[] = [user.id]) =>
    (await client.query(sql, params)).rows;
  const read = (payload: any) =>
    payload ? decrypt<Row>(payload, config.authSecret) : null;
  // Older recovery archives may be erased before additive migrations run.
  const couponTable=(await client.query("SELECT to_regclass('public.coupon_redemptions') AS present")).rows[0].present;
  const classTable=(await client.query("SELECT to_regclass('public.class_invitations') AS present")).rows[0].present;
  const savedTable=(await client.query("SELECT to_regclass('public.saved_tutors') AS present")).rows[0].present;
  const presenceTable=(await client.query("SELECT to_regclass('public.tutor_presence') AS present")).rows[0].present;
  const proTable=(await client.query("SELECT to_regclass('public.tutor_pro_grants') AS present")).rows[0].present;
  const directPublicationTable=(await client.query("SELECT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='tutor_profiles' AND column_name='publication_status') AS present")).rows[0].present;
  const draftTable=(await client.query("SELECT to_regclass('public.tutor_onboarding_drafts') AS present")).rows[0].present;
  const recommendationsTable=(await client.query("SELECT to_regclass('public.tutor_recommendations') AS present")).rows[0].present;
  const reputationDocumentsTable=(await client.query("SELECT to_regclass('public.tutor_reputation_documents') AS present")).rows[0].present;
  const communityTable=(await client.query("SELECT to_regclass('public.community_members') AS present")).rows[0].present;
  const feedbackTable=(await client.query("SELECT to_regclass('public.feedback_items') AS present")).rows[0].present;
  const photoReportsTable=(await client.query("SELECT to_regclass('public.photo_reports') AS present")).rows[0].present;
  const identitiesTable=(await client.query("SELECT to_regclass('public.user_identities') AS present")).rows[0].present;
  const onboardingHelpTable=(await client.query("SELECT to_regclass('public.tutor_onboarding_requests') AS present")).rows[0].present;
  const profile = (
    await rows(
      "SELECT * FROM tutor_profiles WHERE user_id=$1",
    )
  )[0];
  const cleanAsset = (row: Row) => {
    const { encrypted_payload, ...metadata } = row;
    return {
      ...metadata,
      ...(row.scan_status === "CLEAN" && encrypted_payload
        ? {
            asset_base64: read(encrypted_payload)?.data,
            media_type: row.media_type || "image/jpeg",
          }
        : { asset_excluded: "No current clean scanned asset" }),
    };
  };
  const reviewRows = await rows(
    "SELECT * FROM connection_reviews WHERE author_id=$1",
  );
  const support = await rows(
    "SELECT id,category,status,source_id,related_id,encrypted_description,created_at FROM support_cases WHERE owner_id=$1",
  );
  for (const item of support) {
    item.description = read(item.encrypted_description);
    delete item.encrypted_description;
    item.events = (
      await rows(
        "SELECT e.outcome,e.encrypted_payload,e.created_at FROM support_events e JOIN support_cases c ON c.id=e.case_id WHERE c.owner_id=$1 AND c.id=$2 AND e.visibility='USER' ORDER BY e.sequence",
        [user.id, item.id],
      )
    ).map((e) => {
      const p = read(e.encrypted_payload);
      return {
        outcome: e.outcome,
        message: p?.message,
        created_at: e.created_at,
      };
    });
  }
  const hash = availabilityEmailHash(user.email, config);
  return {
    format_version: "privacy-export-v1",
    generated_at: at.toISOString(),
    scope:
      "Your contributed content and owned records; other participants, staff-only notes, authentication secrets and unsafe uploads are excluded.",
    account: {
      id: user.id,
      email: user.email,
      display_name: user.display_name,
      roles: user.roles,
      active_mode: user.active_mode,
      email_verified_at: user.email_verified_at,
      created_at: user.created_at,
    },
    learners: await rows(
      "SELECT id,kind,alias,age_band,learning_requirements,status,adult_attested_at,created_at,updated_at FROM learner_profiles WHERE owner_id=$1",
    ),
    consents: await rows(
      "SELECT profile_id,notice_version,consent_version,accepted_at,withdrawn_at FROM learner_consents WHERE owner_id=$1",
    ),
    guardian_verifications: (
      await rows(
        "SELECT id,status,policy_id,notice_version,consent_version,encrypted_evidence,created_at,reviewed_at,review_reason FROM guardian_verifications WHERE user_id=$1",
      )
    ).map((r) => {
      const { encrypted_evidence, ...m } = r;
      return { ...m, evidence: read(encrypted_evidence) };
    }),
    tutor: profile
      ? {
          display_name: profile.display_name,
          biography: profile.biography,
          ...(proTable?{public_id:profile.public_id,public_revision:profile.public_revision,subject_ids:profile.subject_ids,hourly_rate_paise:profile.hourly_rate_paise,identity_country:profile.identity_country,identity_document:profile.identity_document,public_email_consent_at:profile.public_email_consent_at,public_email_consent_version:profile.public_email_consent_version}:{}),
          birth_date: read(profile.encrypted_birth_date)?.birth_date,
          ...(directPublicationTable?{publication_status:profile.publication_status,publication_restricted:profile.publication_restricted,adult_declared_at:profile.adult_declared_at}:{}),
          status: profile.status,
          revision: profile.revision,
          created_at: profile.created_at,
        }
      : null,
    tutor_claims: await rows(
      "SELECT id,profile_revision,kind,subject_id,description,evidence_id,status,review_reason,reviewed_check,expires_at,created_at FROM tutor_claims WHERE user_id=$1",
    ),
    tutor_onboarding_draft: draftTable ? (await rows("SELECT revision,step,encrypted_payload,updated_at FROM tutor_onboarding_drafts WHERE user_id=$1")).map(row => ({revision:row.revision,step:row.step,data:read(row.encrypted_payload),updated_at:row.updated_at}))[0] ?? null : null,
    tutor_recommendations: recommendationsTable ? (await rows("SELECT id,tutor_id,relationship,encrypted_text,status,revision,created_at,updated_at FROM tutor_recommendations WHERE author_id=$1")).map(row => {const {encrypted_text,...metadata}=row;return {...metadata,text:read(encrypted_text)?.text};}) : [],
    tutor_reputation_documents: reputationDocumentsTable ? await rows("SELECT evidence_id,profile_revision,kind,created_at FROM tutor_reputation_documents WHERE user_id=$1") : [],
    evidence: (
      await rows(
        "SELECT id,media_type,byte_length,scan_status,test_only,created_at,encrypted_payload FROM tutor_evidence WHERE user_id=$1",
      )
    ).map(cleanAsset),
    photos: (
      await rows(
        "SELECT id,status,scan_status,test_only,byte_length,review_reason,created_at,encrypted_payload FROM tutor_photos WHERE user_id=$1",
      )
    ).map(cleanAsset),
    listings: await rows(
      "SELECT id,payload,status,revision,review_reason,created_at FROM teaching_listings WHERE user_id=$1",
    ),
    contact_requests: (
      await rows(
        "SELECT id,learner_id,listing_id,offer_snapshot,encrypted_message,status,expires_at,created_at FROM contact_requests WHERE payer_id=$1",
      )
    ).map((r) => {
      const { encrypted_message, ...m } = r;
      return { ...m, message: read(encrypted_message) };
    }),
    tutor_request_decisions: await rows(
      "SELECT r.id,r.status,r.created_at FROM contact_requests r WHERE r.tutor_id=$1",
    ),
    connections: await rows(
      "SELECT c.id,c.status,c.created_at,p.role FROM connections c JOIN connection_participants p ON p.connection_id=c.id WHERE p.user_id=$1",
    ),
    own_class_invitations: (
      classTable?await rows('SELECT id,connection_id,encrypted_payload,starts_at,duration_minutes,status,revision,created_at,updated_at FROM class_invitations WHERE created_by=$1 ORDER BY starts_at,id'):[]
    ).map(r=>{const {encrypted_payload,...metadata}=r;return {...metadata,details:read(encrypted_payload)};}),
    received_class_invitations: classTable?await rows('SELECT c.id,c.connection_id,c.starts_at,c.duration_minutes,c.status,c.revision,c.created_at,c.updated_at FROM class_invitations c JOIN connection_participants p ON p.connection_id=c.connection_id WHERE p.user_id=$1 AND c.created_by<>$1 ORDER BY c.starts_at,c.id'):[],
    own_messages: (
      await rows(
        "SELECT conversation_id,sequence,encrypted_text,created_at FROM conversation_messages WHERE sender_id=$1 ORDER BY conversation_id,sequence",
      )
    ).map((r) => ({
      conversation_id: r.conversation_id,
      sequence: Number(r.sequence),
      text: read(r.encrypted_text)?.text,
      created_at: r.created_at,
    })),
    reviews: reviewRows.map((r) => ({
      id: r.id,
      rating: r.rating,
      text: read(r.encrypted_text)?.text,
      status: r.status,
      revision: r.revision,
      created_at: r.created_at,
    })),
    review_appeals: (
      await rows(
        "SELECT id,review_id,review_revision,encrypted_description,status,created_at FROM review_appeals WHERE actor_id=$1",
      )
    ).map((r) => {
      const { encrypted_description, ...m } = r;
      return { ...m, ...read(encrypted_description) };
    }),
    safety_reports: (
      await rows(
        "SELECT id,category,status,revision,encrypted_report,public_notice,created_at FROM safety_cases WHERE reporter_id=$1",
      )
    ).map((r) => ({
      id: r.id,
      category: r.category,
      status: r.status,
      revision: r.revision,
      description: read(r.encrypted_report)?.input?.description,
      public_notice: r.public_notice,
      created_at: r.created_at,
    })),
    safety_appeals: (
      await rows(
        "SELECT id,case_id,status,case_revision,encrypted_description,created_at FROM safety_appeals WHERE actor_id=$1",
      )
    ).map((r) => {
      const { encrypted_description, ...m } = r;
      return { ...m, ...read(encrypted_description) };
    }),
    support_cases: support,
    feedback: feedbackTable ? await Promise.all((await rows("SELECT id,category,status,public,hidden,vote_count,screenshot_status,encrypted_body,encrypted_screenshot,created_at FROM feedback_items WHERE owner_id=$1 ORDER BY created_at,id")).map(async ({encrypted_body,encrypted_screenshot,...item}) => ({
      ...item,
      ...read(encrypted_body),
      ...(encrypted_screenshot ? { screenshot_base64: read(encrypted_screenshot)?.data, screenshot_media_type: "image/jpeg" } : {}),
      events: (await rows("SELECT outcome,encrypted_payload,created_at FROM feedback_events WHERE item_id=$1 AND visibility='USER' ORDER BY sequence", [item.id])).map((e) => ({ outcome: e.outcome, status: read(e.encrypted_payload)?.status, message: read(e.encrypted_payload)?.message, created_at: e.created_at })),
    }))) : [],
    community: communityTable ? {
      membership: (await rows("SELECT nickname,adult_confirmed_at,rules_accepted_at,rules_version,left_at,created_at FROM community_members WHERE user_id=$1"))[0] ?? null,
      messages: (await rows("SELECT m.id,c.name AS channel,m.reply_to,m.status,m.pinned,m.encrypted_body,m.created_at FROM community_messages m JOIN community_channels c ON c.id=m.channel_id WHERE m.author_id=$1 ORDER BY m.created_at,m.id")).map(({encrypted_body,...m}) => ({ ...m, body: read(encrypted_body)?.body })),
      reactions: await rows("SELECT message_id,emoji,created_at FROM community_reactions WHERE user_id=$1 ORDER BY created_at"),
      reports_filed: (await rows("SELECT message_id,category,status,encrypted_note,created_at FROM community_reports WHERE reporter_id=$1 ORDER BY created_at")).map(({encrypted_note,...r}) => ({ ...r, note: read(encrypted_note)?.note || null })),
      mute: (await rows("SELECT muted_until,reason,created_at FROM community_mutes WHERE user_id=$1"))[0] ?? null,
    } : null,
    // Photo reports this account made (ADR0021).
    photo_reports: photoReportsTable ? await rows("SELECT photo_id,reason,created_at FROM photo_reports WHERE reporter_id=$1 ORDER BY created_at,photo_id") : [],
    // Sign-in providers linked to the account (ADR0020).
    linked_sign_in: identitiesTable ? await rows("SELECT provider,email,created_at,last_used_at FROM user_identities WHERE user_id=$1 ORDER BY provider") : [],
    // Assisted onboarding requests (ADR0018): status, consent and the contact details the Tutor gave.
    tutor_onboarding_requests: onboardingHelpTable ? (await rows("SELECT id,status,consent_version,consent_accepted_at,encrypted_contact,created_at,completed_at,cancelled_at,cancelled_by FROM tutor_onboarding_requests WHERE user_id=$1 ORDER BY created_at,id")).map(({encrypted_contact,...row}) => ({...row,contact:encrypted_contact?read(encrypted_contact):null})) : [],
    feedback_votes: feedbackTable ? await rows("SELECT item_id,created_at FROM feedback_votes WHERE user_id=$1 ORDER BY created_at,item_id") : [],
    saved_tutors:savedTable?await rows("SELECT profile_id,created_at FROM saved_tutors WHERE owner_id=$1 ORDER BY created_at DESC,profile_id"):[],
    tutor_presence:presenceTable?await rows("SELECT location,teaching_modes,accepting_students,weekly_slots,timezone,revision,updated_at FROM tutor_presence WHERE user_id=$1"):[],
    tutor_pro_grants:proTable?await rows("SELECT id,source,cycle_id,coupon_redemption_id,status,test_only,starts_at,ends_at,created_at FROM tutor_pro_grants WHERE payer_id=$1"):[],
    purchases: await rows(
      "SELECT id,policy_version,amount_paise,currency,disclosures,status,captured_at,created_at FROM purchase_cycles WHERE payer_id=$1",
    ),
    payment_facts: await rows(
      "SELECT j.kind,j.amount_paise,j.currency,j.recorded_at FROM payment_journal j JOIN purchase_cycles p ON p.id=j.cycle_id WHERE p.payer_id=$1",
    ),
    reversals: await rows(
      "SELECT j.kind,j.amount_paise,j.currency,j.recorded_at FROM reversal_journal j JOIN purchase_cycles p ON p.id=j.cycle_id WHERE p.payer_id=$1",
    ),
    payment_documents: await rows(
      "SELECT d.id,d.snapshot,d.issued_at FROM payment_documents d JOIN purchase_cycles p ON p.id=d.cycle_id WHERE p.payer_id=$1",
    ),
    refund_cases: (
      await rows(
        "SELECT id,cycle_id,status,encrypted_reason,review_reason,amount_paise,access_treatment,created_at FROM refund_cases WHERE payer_id=$1",
      )
    ).map((r) => {
      const { encrypted_reason, ...m } = r;
      return { ...m, ...read(encrypted_reason) };
    }),
    availability: await rows(
      "SELECT id,selection,status,consent_version,verified_at,expires_at,created_at FROM availability_subscriptions WHERE email_hash=$1",
      [hash],
    ),
    notification_preferences: await rows(
      "SELECT enquiry_email,chat_email,availability_email,marketing_email,teaching_reminder_email,notice_version,updated_at FROM notification_preferences WHERE user_id=$1",
    ),
    notifications: await rows(
      "SELECT template,category,channel,status,created_at,sent_at FROM notification_outbox WHERE recipient_id=$1",
    ),
    sessions: await rows(
      "SELECT id,created_at,expires_at,revoked_at FROM sessions WHERE user_id=$1",
    ),
    purchase_domains: await rows('SELECT f.cycle_id,f.domain_id,f.recorded_at FROM purchase_domain_facts f JOIN purchase_cycles p ON p.id=f.cycle_id WHERE p.payer_id=$1'),
    coupon_redemptions: couponTable ? await rows("SELECT id,code,policy_version,percent_off,base_paise,discount_paise,total_paise,cycle_id,created_at FROM coupon_redemptions WHERE payer_id=$1") : [],
    access_entitlements: await rows(
      "SELECT id,policy_version,status,captured_at,matching_deadline,starts_at,ends_at,created_at FROM access_entitlements WHERE payer_id=$1",
    ),
    refund_operations: await rows(
      "SELECT r.id,r.cycle_id,r.amount_paise,r.currency,r.status,r.created_at,r.updated_at FROM refund_operations r JOIN purchase_cycles p ON p.id=r.cycle_id WHERE p.payer_id=$1",
    ),
    payment_disputes: await rows(
      "SELECT d.id,d.cycle_id,d.amount_paise,d.currency,d.status,d.phase,d.updated_at FROM payment_disputes d JOIN purchase_cycles p ON p.id=d.cycle_id WHERE p.payer_id=$1",
    ),
    guardian_decisions: await rows(
      "SELECT r.verification_id,r.decision,r.reason,r.created_at FROM guardian_reviews r JOIN guardian_verifications g ON g.id=r.verification_id WHERE g.user_id=$1",
    ),
    tutor_claim_decisions: await rows(
      "SELECT r.claim_id,r.outcome,r.checked_item,r.reason,r.expires_at,r.created_at FROM tutor_claim_reviews r JOIN tutor_claims c ON c.id=r.claim_id WHERE c.user_id=$1",
    ),
    listing_decisions: await rows(
      "SELECT d.listing_id,d.revision,d.outcome,d.reason,d.created_at FROM listing_decisions d JOIN teaching_listings l ON l.id=d.listing_id WHERE l.user_id=$1",
    ),
    review_decisions: await rows(
      "SELECT d.review_id,d.revision,d.outcome,d.policy_code,d.reason,d.created_at FROM review_decisions d JOIN connection_reviews r ON r.id=d.review_id WHERE r.author_id=$1",
    ),
    own_blocks: await rows(
      "SELECT blocked_id,created_at FROM account_blocks WHERE owner_id=$1",
    ),
    operations_commands:await rows("SELECT request_key,correlation_id,result,created_at FROM operations_commands WHERE actor_id=$1"),
    operations_replays:await rows("SELECT request_key,kind,target_id,status,correlation_id,created_at FROM operations_replays WHERE actor_id=$1"),
    operations_observations:await rows("SELECT kind,healthy,observed_at,valid_until,evidence_reference,created_at FROM operations_observations WHERE actor_id=$1"),
    deployment_recoveries:await rows("SELECT id,archive_id,source_snapshot_at,release_id,state,started_at,privacy_reapplied_at,released_at,evidence_reference,reconciliation_ids FROM deployment_recoveries WHERE released_by=$1"),
    staff_membership: await rows(
      "SELECT scopes,enabled,(encrypted_secret IS NOT NULL) AS mfa_enrolled,updated_at FROM staff_accounts WHERE user_id=$1",
    ),
    privacy_requests: await rows(
      "SELECT id,kind,status,created_at,completed_at FROM privacy_requests WHERE user_id=$1",
    ),
    audit: await rows(
      "SELECT event_type,created_at FROM audit_events WHERE user_id=$1 ORDER BY created_at,id",
    ),
  };
}
