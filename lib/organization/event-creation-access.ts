/**
 * Who may create events. A business can register, invite its team and be browsed like any other, but
 * its event managers can't create events until an admin has approved the business. Individual event
 * managers (no company name at signup) keep the normal flow.
 *
 * Kept free of database code so the wording and the rule can be tested on their own; the lookup that
 * produces an `EventCreationAccess` lives in organization.service.ts.
 */

export type OrganizationApprovalStatus = "UNVERIFIED" | "PENDING" | "AWAITING_DOCUMENTS" | "VERIFIED" | "REJECTED";

export type EventCreationAccess =
  | { allowed: true }
  | { allowed: false; reason: "no_membership" }
  | { allowed: false; reason: "membership_pending" | "membership_declined"; organizationName: string }
  | {
      allowed: false;
      reason: "business_not_approved";
      organizationName: string;
      status: Exclude<OrganizationApprovalStatus, "VERIFIED">;
      /** Why the business was turned down or had its approval withdrawn, when that is the state it is in. */
      failedReason: string | null;
      /** Only the owner can submit the business's details; everyone else is told to ask them. */
      isOwner: boolean;
    };

export interface EventCreationBlock {
  title: string;
  body: string;
  /** Where the person can fix it themselves, if they can. */
  action?: { label: string; href: string };
}

export const VERIFY_BUSINESS_HREF = "/organization/verify";

/** What to tell someone who tried to create an event and may not. Null when they may. */
export function describeEventCreationBlock(access: EventCreationAccess): EventCreationBlock | null {
  if (access.allowed) return null;

  switch (access.reason) {
    case "no_membership":
      return {
        title: "We couldn't find your business",
        body: "Your account isn't linked to a business yet, so you can't create events. Please contact Facilit8 support and we'll sort it out.",
      };

    case "membership_pending":
      return {
        title: "Waiting for your business to accept you",
        body: `Your request to join ${access.organizationName} hasn't been approved by its owner yet. You can create events once it is, and once ${access.organizationName} itself is approved by Facilit8.`,
      };

    case "membership_declined":
      return {
        title: "Your request to join was declined",
        body: `The owner of ${access.organizationName} declined your request to join, so you can't create events for it. Ask them to add you, or contact Facilit8 support.`,
      };

    case "business_not_approved": {
      const name = access.organizationName;
      const team = "Your team can still register and be invited in the meantime.";

      if (!access.isOwner) {
        return {
          title: `${name} isn't approved yet`,
          body: `Facilit8 approves each business before it can create events. Ask the owner of ${name} to submit its details for approval. ${team}`,
        };
      }

      switch (access.status) {
        case "UNVERIFIED":
          return {
            title: "Your business isn't approved yet",
            body: `Facilit8 approves each business before it can create events. Submit ${name}'s details so we can review them. ${team}`,
            action: { label: "Submit business details", href: VERIFY_BUSINESS_HREF },
          };
        case "AWAITING_DOCUMENTS":
          return {
            title: "Upload your business documents",
            body: `We have ${name}'s details. Upload the documents we asked for and we'll review them; you can create events as soon as it's approved.`,
            action: { label: "Upload documents", href: VERIFY_BUSINESS_HREF },
          };
        case "PENDING":
          return {
            title: "Your business is being reviewed",
            body: `${name} is waiting for a decision from Facilit8. You'll be told as soon as it's approved, and you can create events then. ${team}`,
            action: { label: "See where it stands", href: VERIFY_BUSINESS_HREF },
          };
        case "REJECTED":
          return {
            title: "Your business wasn't approved",
            body: access.failedReason
              ? `${access.failedReason} Fix this and submit ${name} again to create events.`
              : `${name} wasn't approved. Review its details and submit it again to create events.`,
            action: { label: "Review and resubmit", href: VERIFY_BUSINESS_HREF },
          };
      }
    }
  }
}

/** The one-line version for a failed form submission. */
export function eventCreationErrorMessage(access: EventCreationAccess): string | null {
  const block = describeEventCreationBlock(access);
  return block ? `${block.title}. ${block.body}` : null;
}
