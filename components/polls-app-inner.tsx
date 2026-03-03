'use client'

import { useState, useEffect } from 'react'
import { WelcomeScreen } from '@/components/welcome-screen'
import { AudienceSelector } from '@/components/audience-selector'
import { PollCreator } from '@/components/poll-creator'
import { PollViewer } from '@/components/poll-viewer'
import { getPollById, getPollsByGroupId, getPollsAsync, type StoredPoll } from '@/lib/poll-store'
import { fetchPollByIdFromSupabase, isSupabaseConfigured } from '@/lib/supabase-polls'
import { getPollIdFromUrl, listenToPollNavigation, listenToMondayLocation, clearPollNavigation } from '@/lib/monday-sdk'
import type { Poll } from '@/lib/types'

type ViewType = 'welcome' | 'multiple-choice' | 'rating' | 'ranking' | 'view-poll' | 'edit-poll'

export function PollsAppInner() {
  const [currentView, setCurrentView] = useState<ViewType>('welcome')
  const [selectedPoll, setSelectedPoll] = useState<Poll | null>(null)
  const [showAudienceSelector, setShowAudienceSelector] = useState(false)
  const [selectedAudience, setSelectedAudience] = useState<string | null>(null)
  const [selectedParticipantIds, setSelectedParticipantIds] = useState<string[]>([])
  const [refreshKey, setRefreshKey] = useState(0)
  const [viewingPollId, setViewingPollId] = useState<string | null>(null)
  const [editingPollId, setEditingPollId] = useState<string | null>(null)
  // Holds a directly-fetched poll (fast path from URL) when in-memory cache isn't populated yet
  const [directPoll, setDirectPoll] = useState<StoredPoll | null>(null)

  useEffect(() => {
    let cancelled = false

    const init = async () => {
      try {
        // Check if a pollId is in the URL right away
        const urlPollId = getPollIdFromUrl()

        if (urlPollId && isSupabaseConfigured()) {
          // Fast path: fetch only the specific poll directly — no need to load all polls first
          const poll = await fetchPollByIdFromSupabase(urlPollId)
          if (cancelled) return
          if (poll) {
            setDirectPoll(poll)
            setViewingPollId(urlPollId)
            setCurrentView('view-poll')
            // Load full poll list in background so "Back" shows all polls
            getPollsAsync().catch(() => {})
            return
          }
        }

        // Normal path: load all polls then check URL
        await getPollsAsync()
        if (cancelled) return
        const pollId = getPollIdFromUrl()
        if (pollId) handleViewPoll(pollId)
      } catch (e) {
        console.warn('[Polls] init failed:', e)
      }
    }

    init()

    const cleanup = listenToPollNavigation((pollId) => {
      try {
        handleViewPoll(pollId)
      } catch (e) {
        console.warn('[Polls] poll navigation:', e)
      }
    })

    // Listen for Monday notification clicks — fires when user clicks a notification link inside Monday.com
    listenToMondayLocation(async (pollId) => {
      try {
        if (isSupabaseConfigured()) {
          const { fetchPollByIdFromSupabase } = await import('@/lib/supabase-polls')
          const poll = await fetchPollByIdFromSupabase(pollId)
          if (poll) {
            setDirectPoll(poll)
            setViewingPollId(pollId)
            setCurrentView('view-poll')
            getPollsAsync().catch(() => {})
            return
          }
        }
        handleViewPoll(pollId)
      } catch (e) {
        console.warn('[Polls] location navigation:', e)
      }
    })

    return () => {
      cancelled = true
      cleanup()
    }
  }, [])

  const handleViewPoll = (pollId: string) => {
    const poll = getPollById(pollId)
    if (poll) {
      setViewingPollId(pollId)
      setCurrentView('view-poll')
    }
  }

  const handleNewPoll = () => setShowAudienceSelector(true)
  const handleAudienceSelect = (audience: string, participantIds: string[]) => {
    if (audience) setSelectedAudience(audience)
    if (participantIds.length > 0) setSelectedParticipantIds(prev => [...new Set([...prev, ...participantIds])])
    setShowAudienceSelector(false)
    setCurrentView('multiple-choice')
  }
  const handleCreateNew = () => {
    setShowAudienceSelector(false)
    setCurrentView('multiple-choice')
  }
  const handleBack = () => {
    setCurrentView('welcome')
    setSelectedPoll(null)
    setSelectedAudience(null)
    setSelectedParticipantIds([])
    setViewingPollId(null)
    setEditingPollId(null)
    setDirectPoll(null)
    clearPollNavigation()
    setRefreshKey(prev => prev + 1)
  }
  const handleEditPoll = (pollId: string) => {
    setEditingPollId(pollId)
    setCurrentView('edit-poll')
  }
  const handlePollLaunch = () => {
    setCurrentView('welcome')
    setViewingPollId(null)
    setSelectedPoll(null)
    setSelectedAudience(null)
    clearPollNavigation()
    setRefreshKey(prev => prev + 1)
  }
  const handlePollSaveDraft = () => {
    setCurrentView('welcome')
    setViewingPollId(null)
    setSelectedPoll(null)
    setSelectedAudience(null)
    setEditingPollId(null)
    clearPollNavigation()
    setRefreshKey(prev => prev + 1)
  }

  const renderView = () => {
    switch (currentView) {
      case 'welcome':
        return <WelcomeScreen onNewPoll={handleNewPoll} onRefresh={refreshKey} onViewPoll={handleViewPoll} onEditPoll={handleEditPoll} />
      case 'multiple-choice':
      case 'rating':
      case 'ranking':
        return (
          <div className="flex-1 overflow-y-auto">
            <div className="p-2 sm:p-6">
              <PollCreator
                onBack={handleBack}
                onClose={handleBack}
                onLaunch={handlePollLaunch}
                onSaveDraft={handlePollSaveDraft}
                audience={selectedAudience || undefined}
                participantIds={selectedParticipantIds.length > 0 ? selectedParticipantIds : undefined}
                initialType={currentView}
              />
            </div>
          </div>
        )
      case 'edit-poll': {
        const editPoll = editingPollId ? getPollById(editingPollId) : null
        if (editPoll) {
          return (
            <div className="flex-1 overflow-y-auto">
              <div className="p-2 sm:p-6">
                <PollCreator
                  key={editingPollId}
                  initialPoll={editPoll}
                  onBack={handleBack}
                  onClose={handleBack}
                  onLaunch={handlePollLaunch}
                  onSaveDraft={handlePollSaveDraft}
                  audience={editPoll.audience || undefined}
                  initialType={editPoll.type as 'multiple-choice' | 'rating' | 'ranking'}
                />
              </div>
            </div>
          )
        }
        return <WelcomeScreen onNewPoll={handleNewPoll} onRefresh={refreshKey} onViewPoll={handleViewPoll} onEditPoll={handleEditPoll} />
      }
      case 'view-poll': {
        // Use directly-fetched poll (fast URL path) or fall back to in-memory cache
        const viewingPoll = (viewingPollId ? getPollById(viewingPollId) : null) ?? directPoll
        if (viewingPoll) {
          const groupPolls = viewingPoll.groupId ? getPollsByGroupId(viewingPoll.groupId) : undefined
          return (
            <PollViewer
              poll={viewingPoll}
              onBack={handleBack}
              onRefresh={() => setRefreshKey(prev => prev + 1)}
              groupPolls={groupPolls && groupPolls.length > 1 ? groupPolls : undefined}
            />
          )
        }
        return <WelcomeScreen onNewPoll={handleNewPoll} onRefresh={refreshKey} onViewPoll={handleViewPoll} onEditPoll={handleEditPoll} />
      }
      default:
        return <WelcomeScreen onNewPoll={handleNewPoll} onRefresh={refreshKey} onViewPoll={handleViewPoll} onEditPoll={handleEditPoll} />
    }
  }

  return (
    <div className="h-screen flex flex-col bg-background">
      {renderView()}
      {showAudienceSelector && (
        <AudienceSelector
          onClose={() => setShowAudienceSelector(false)}
          onSelect={handleAudienceSelect}
          onCreateNew={handleCreateNew}
        />
      )}
    </div>
  )
}
