import Link from "next/link";
import { Building2, Users } from "lucide-react";

import type { EventCreationBlock } from "@/lib/organization/event-creation-access";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

/**
 * Shown in place of the "create event" form while a business isn't approved yet. It says what is
 * happening and, where the person can do something about it, how; and it reminds them what they
 * can still do, so being unapproved doesn't read as being locked out.
 */
export function EventCreationBlocked({ block }: { block: EventCreationBlock }) {
  return (
    <Card size="lg" className="max-w-xl shadow-sm">
      <CardContent className="space-y-4">
        <div className="flex items-start gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
            <Building2 aria-hidden="true" className="size-5" />
          </span>
          <div className="space-y-1">
            <p className="font-medium">{block.title}</p>
            <p className="text-sm text-muted-foreground">{block.body}</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-3">
          {block.action && (
            <Button render={<Link href={block.action.href} />} nativeButton={false}>
              {block.action.label}
            </Button>
          )}
          <Button variant="outline" render={<Link href="/organization/members" />} nativeButton={false}>
            <Users aria-hidden="true" data-icon="inline-start" />
            Invite your team
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
