'use client'

import { useEffect } from 'react'
import { Button } from '@/components/ui/button'

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  useEffect(() => {
    console.error('[App error]', error)
  }, [error])

  return (
    <div className="min-h-screen flex flex-col items-center justify-center p-6 bg-background">
      <h1 className="text-lg font-semibold text-foreground mb-2">Something went wrong</h1>
      <p className="text-sm text-muted-foreground text-center max-w-sm mb-4">
        The app hit an error. Try refreshing or opening the link again. If you’re testing outside Monday.com, the app works best when opened from a Monday board.
      </p>
      <Button onClick={reset}>Try again</Button>
      <p className="mt-6 text-xs text-muted-foreground">
        <a href="https://monday-polls-ten.vercel.app" className="underline">Reload app</a>
      </p>
    </div>
  )
}
