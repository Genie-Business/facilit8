import { describe, expect, it } from "vitest";

import {
  describeEventCreationBlock,
  eventCreationErrorMessage,
  VERIFY_BUSINESS_HREF,
  type EventCreationAccess,
} from "./event-creation-access";

const notApproved = (
  status: "UNVERIFIED" | "PENDING" | "AWAITING_DOCUMENTS" | "REJECTED",
  overrides: { isOwner?: boolean; failedReason?: string | null } = {}
): EventCreationAccess => ({
  allowed: false,
  reason: "business_not_approved",
  organizationName: "Acme Training Ltd",
  status,
  failedReason: overrides.failedReason ?? null,
  isOwner: overrides.isOwner ?? true,
});

describe("describeEventCreationBlock", () => {
  it("says nothing to someone who may create events", () => {
    expect(describeEventCreationBlock({ allowed: true })).toBeNull();
    expect(eventCreationErrorMessage({ allowed: true })).toBeNull();
  });

  it("sends the owner of an unapproved business to submit its details", () => {
    const block = describeEventCreationBlock(notApproved("UNVERIFIED"));
    expect(block?.title).toBe("Your business isn't approved yet");
    expect(block?.body).toContain("Acme Training Ltd");
    expect(block?.action).toEqual({ label: "Submit business details", href: VERIFY_BUSINESS_HREF });
  });

  it("walks the owner through each stage of the review", () => {
    expect(describeEventCreationBlock(notApproved("AWAITING_DOCUMENTS"))?.action?.label).toBe("Upload documents");
    expect(describeEventCreationBlock(notApproved("PENDING"))?.title).toBe("Your business is being reviewed");
    expect(describeEventCreationBlock(notApproved("REJECTED"))?.action?.label).toBe("Review and resubmit");
  });

  it("shows the reason a business was turned down or had its approval withdrawn", () => {
    const block = describeEventCreationBlock(notApproved("REJECTED", { failedReason: "The CAC number doesn't match." }));
    expect(block?.body).toContain("The CAC number doesn't match.");
    const generic = describeEventCreationBlock(notApproved("REJECTED"));
    expect(generic?.body).toContain("Acme Training Ltd wasn't approved");
  });

  it("tells a team member to ask the owner instead of offering a form they can't use", () => {
    for (const status of ["UNVERIFIED", "AWAITING_DOCUMENTS", "PENDING", "REJECTED"] as const) {
      const block = describeEventCreationBlock(notApproved(status, { isOwner: false }));
      expect(block?.action, status).toBeUndefined();
      expect(block?.body, status).toContain("Ask the owner");
    }
  });

  it("reminds people that their team can still register and be invited", () => {
    expect(describeEventCreationBlock(notApproved("UNVERIFIED"))?.body).toContain("can still register");
    expect(describeEventCreationBlock(notApproved("PENDING"))?.body).toContain("can still register");
  });

  it("explains a membership that hasn't been accepted, was declined, or is missing", () => {
    expect(describeEventCreationBlock({ allowed: false, reason: "membership_pending", organizationName: "Acme" })?.title).toBe(
      "Waiting for your business to accept you"
    );
    expect(describeEventCreationBlock({ allowed: false, reason: "membership_declined", organizationName: "Acme" })?.title).toBe(
      "Your request to join was declined"
    );
    expect(describeEventCreationBlock({ allowed: false, reason: "no_membership" })?.title).toBe("We couldn't find your business");
  });

  it("writes a one-line error for a failed form submission", () => {
    const message = eventCreationErrorMessage(notApproved("PENDING"));
    expect(message).toMatch(/^Your business is being reviewed\. /);
  });
});
