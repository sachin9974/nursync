import test from "node:test";
import assert from "node:assert/strict";
import {
  NS_INVITABLE_ROLES,
  buildNsRoleInvitationPayload,
  getNsInvitationFeedback,
  formatNsInvitationStatus,
  canRetryNsInvitation
} from "../../js/features/dashboard/ns-role-invitation-manager.js";

test("NS invitations are restricted to Deputy Superintendent and Ward Incharge", () => {
  assert.deepEqual(NS_INVITABLE_ROLES, ["deputy_superintendent", "ward_incharge"]);
  assert.deepEqual(buildNsRoleInvitationPayload({
    fullName: "  Asha Patel ", email: " ASHA@EXAMPLE.COM ", targetRole: "ward_incharge"
  }), { full_name: "Asha Patel", email: "asha@example.com", target_role: "ward_incharge" });
});

test("NS invitation payload rejects invalid names, emails and roles", () => {
  assert.throws(() => buildNsRoleInvitationPayload({ fullName: "A", email: "asha@example.com", targetRole: "ward_incharge" }), /valid full name/i);
  assert.throws(() => buildNsRoleInvitationPayload({ fullName: "Asha Patel", email: "not-an-email", targetRole: "ward_incharge" }), /valid email/i);
  assert.throws(() => buildNsRoleInvitationPayload({ fullName: "Asha Patel", email: "asha@example.com", targetRole: "hospital_admin" }), /Only Deputy Superintendent/i);
  assert.throws(() => buildNsRoleInvitationPayload({ fullName: "Asha Patel", email: "asha@example.com", targetRole: "nursing_supervisor" }), /Only Deputy Superintendent/i);
});

test("NS invitation feedback reports sent, pending and failed delivery", () => {
  assert.deepEqual(getNsInvitationFeedback({
    success: true, invitation_created: true, email_delivery_status: "sent", email_delivery_message: "Sent."
  }, "Ward Incharge"), { message: "Sent.", type: "success" });
  assert.equal(getNsInvitationFeedback({ success: true, invitation_created: true, email_delivery_status: "pending" }, "Deputy Superintendent").type, "info");
  assert.equal(getNsInvitationFeedback({ success: true, invitation_created: true, email_delivery_status: "failed" }, "Ward Incharge").type, "error");
  assert.throws(() => getNsInvitationFeedback({ success: true }, "Ward Incharge"), /could not be created/i);
});

test("NS invitation status maps invitation and delivery states without exposing outbox internals", () => {
  assert.deepEqual(formatNsInvitationStatus({ invitation_status: "invited", email_status: "failed" }), {
    invitationLabel: "Invitation pending", emailLabel: "Email failed"
  });
  assert.deepEqual(formatNsInvitationStatus({ invitation_status: "accepted", email_status: "sent" }), {
    invitationLabel: "Accepted", emailLabel: "Email sent"
  });
});

test("NS can retry only failed, unexpired invitation delivery below retry cap", () => {
  const base = { invitation_id: "id-1", invitation_status: "invited", email_status: "failed", email_attempts: 2, expires_at: "2099-01-01T00:00:00Z" };
  assert.equal(canRetryNsInvitation(base), true);
  assert.equal(canRetryNsInvitation({ ...base, email_attempts: 5 }), false);
  assert.equal(canRetryNsInvitation({ ...base, invitation_status: "accepted" }), false);
  assert.equal(canRetryNsInvitation({ ...base, email_status: "sent" }), false);
});

test("NS invitation expiry is reflected in the displayed status", () => {
  const now = Date.parse("2026-12-22T12:00:00Z");
  assert.deepEqual(formatNsInvitationStatus({
    invitation_status: "invited",
    email_status: "failed",
    expires_at: "2026-12-22T11:59:00Z"
  }, now), {
    invitationLabel: "Expired",
    emailLabel: "Email failed"
  });
});

test("NS cannot retry an expired invitation even if the stored status is still invited", () => {
  const now = Date.parse("2026-12-22T12:00:00Z");
  assert.equal(canRetryNsInvitation({
    invitation_id: "id-2",
    invitation_status: "invited",
    email_status: "failed",
    email_attempts: 1,
    expires_at: "2026-12-22T11:59:00Z"
  }, now), false);
  assert.equal(canRetryNsInvitation({
    invitation_id: "id-3",
    invitation_status: "invited",
    email_status: "failed",
    email_attempts: 1,
    expires_at: "2026-12-22T12:01:00Z"
  }, now), true);
});
