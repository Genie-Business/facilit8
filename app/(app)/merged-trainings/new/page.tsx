import { redirect } from "next/navigation";

import { auth } from "@/lib/auth";
import { createMergedTrainingAction } from "@/lib/actions/merged-training.actions";
import { getInviteGroupsForInitiator } from "@/lib/services/merged-training-invite-candidates";
import { MergedTrainingForm } from "@/components/merged-training/merged-training-form";
import { EventCreationBlocked } from "@/components/organization/event-creation-blocked";
import { describeEventCreationBlock } from "@/lib/organization/event-creation-access";
import { getApprovedOrganizationId, canManageOrganization, getEventCreationAccess } from "@/lib/services/organization.service";

const CREATOR_ROLES = ["EVENT_MANAGER", "PROFESSIONAL", "FACILITATOR"] as const;

export default async function NewMergedTrainingPage() {
  const session = await auth();
  if (!session || !CREATOR_ROLES.includes(session.user.role as (typeof CREATOR_ROLES)[number])) {
    redirect("/merged-trainings");
  }

  const role = session.user.role as (typeof CREATOR_ROLES)[number];

  // A business's event managers can't start sessions until Facilit8 has approved the business.
  const block = role === "EVENT_MANAGER" ? describeEventCreationBlock(await getEventCreationAccess(session.user.id)) : null;
  if (block) {
    return (
      <div className="space-y-6">
        <h1 className="text-2xl font-semibold">Start a merged training session</h1>
        <EventCreationBlocked block={block} />
      </div>
    );
  }
  const inviteGroups = await getInviteGroupsForInitiator(role, session.user.id);
  const organizationId = await getApprovedOrganizationId(session.user.id);
  const canOfferTeamOnly = organizationId ? await canManageOrganization(session.user.id, organizationId) : false;

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Start a merged training session</h1>
      <MergedTrainingForm
        action={createMergedTrainingAction}
        submitLabel="Create session"
        inviteGroups={inviteGroups}
        hideInitiatorDelegates={role === "FACILITATOR"}
        canOfferTeamOnly={canOfferTeamOnly}
      />
    </div>
  );
}
