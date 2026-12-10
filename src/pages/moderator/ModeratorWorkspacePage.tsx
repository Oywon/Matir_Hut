import { useState } from 'react'
import { EvidencePackPage } from './EvidencePackPage'
import { ModeratorQueuePage } from './ModeratorQueuePage'

/**
 * Unified Moderator demo workspace connecting the alert queue and evidence pack
 * handoff without altering src/App.tsx routing.
 */
export function ModeratorWorkspacePage() {
  const [activeEvidenceCaseId, setActiveEvidenceCaseId] = useState<string | null>(null)

  if (activeEvidenceCaseId) {
    return (
      <EvidencePackPage
        caseId={activeEvidenceCaseId}
        onBackToQueue={() => setActiveEvidenceCaseId(null)}
      />
    )
  }

  return (
    <ModeratorQueuePage
      onInspectEvidencePack={(caseId) => setActiveEvidenceCaseId(caseId)}
    />
  )
}
