'use client'

import dynamic from 'next/dynamic'

const PollsAppInner = dynamic(
  () => import('@/components/polls-app-inner').then((m) => m.PollsAppInner),
  { ssr: false, loading: () => <div className="h-screen flex items-center justify-center bg-background text-muted-foreground text-sm">Loading…</div> }
)

export default function Page() {
  return <PollsAppInner />
}
