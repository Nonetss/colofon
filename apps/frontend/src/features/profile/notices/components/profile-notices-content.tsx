import { useState } from "react"
import { PageHero } from "@/components/shared/layout/page-hero"
import { PageShell } from "@/components/shared/layout/page-shell"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { ReceivedNotices } from "@/features/profile/notices/components/received-notices"
import { SentNotices } from "@/features/profile/notices/components/sent-notices"

const TABS = [
  { value: "sent", label: "Enviados" },
  { value: "received", label: "Recibidos" },
] as const

type Tab = (typeof TABS)[number]["value"]

function isTab(value: unknown): value is Tab {
  return TABS.some((tab) => tab.value === value)
}

/**
 * The notices of the last 30 days: those the user sent from their agent,
 * with who has received each, and those sent to them. Reading them here
 * never marks one as received, so it still reaches the user's agent.
 */
export function ProfileNoticesContent() {
  const [tab, setTab] = useState<Tab>("sent")

  return (
    <PageShell maxWidth="full">
      <div className="flex flex-col gap-6">
        <PageHero surface="profile-notices" />
        <Tabs
          value={tab}
          onValueChange={(next) => {
            if (isTab(next)) setTab(next)
          }}
        >
          <TabsList variant="line" className="w-full justify-start">
            {TABS.map((each) => (
              <TabsTrigger
                key={each.value}
                value={each.value}
                className="flex-none"
              >
                {each.label}
              </TabsTrigger>
            ))}
          </TabsList>
          <TabsContent value="sent" className="mt-4">
            <SentNotices />
          </TabsContent>
          <TabsContent value="received" className="mt-4">
            <ReceivedNotices />
          </TabsContent>
        </Tabs>
      </div>
    </PageShell>
  )
}
