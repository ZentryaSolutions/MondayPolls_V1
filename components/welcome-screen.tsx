'use client'

import { useState, useEffect, useRef, useCallback } from 'react'
import { createPortal } from 'react-dom'
import Image from 'next/image'
import { Plus, ChevronDown, HelpCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ThemeToggle } from '@/components/theme-toggle'
import { PollCard } from '@/components/poll-card'
import { getPollsAsync, getPolls, updatePollStatus, deletePoll, getMyPolls, getReceivedPolls, seedSampleReceivedPolls, getPollById, subscribeToPollUpdates, type StoredPoll } from '@/lib/poll-store'
import { isSupabaseConfigured } from '@/lib/supabase-polls'
import { notifyPollParticipants, showMondayNotice } from '@/lib/monday-sdk'
import { cn } from '@/lib/utils'

interface WelcomeScreenProps {
  onNewPoll: () => void
  onRefresh?: number
  onViewPoll?: (pollId: string) => void
  onEditPoll?: (pollId: string) => void
}

export function WelcomeScreen({ onNewPoll, onRefresh, onViewPoll, onEditPoll }: WelcomeScreenProps) {
  const [activeTab, setActiveTab] = useState<'my-polls' | 'received' | 'suggestions'>('my-polls')
  const [statusFilter, setStatusFilter] = useState('all')
  const [statusOpen, setStatusOpen] = useState(false)
  const [myPolls, setMyPolls] = useState<StoredPoll[]>([])
  const [receivedPolls, setReceivedPolls] = useState<StoredPoll[]>([])
  const [polls, setPolls] = useState<StoredPoll[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [creatorFilter, setCreatorFilter] = useState('all')
  const [creatorOpen, setCreatorOpen] = useState(false)
  const statusTriggerRef = useRef<HTMLButtonElement>(null)
  const [statusDropdownRect, setStatusDropdownRect] = useState<{ top: number; left: number } | null>(null)

  // Helper: count polls the same way we display them (multi-question group = 1 poll)
  const getDisplayCount = (sourcePolls: StoredPoll[]): number => {
    const seenGroups = new Set<string>()
    let count = 0
    for (const poll of sourcePolls) {
      if (!poll.groupId) {
        count += 1
        continue
      }
      if (seenGroups.has(poll.groupId)) continue
      const isFirstInGroup = (poll.groupIndex ?? 0) === 0
      if (!isFirstInGroup) continue
      seenGroups.add(poll.groupId)
      count += 1
    }
    return count
  }

  // Stable function to apply a poll list to all state slices
  const applyList = useCallback((list: StoredPoll[]) => {
    setPolls(list)
    setMyPolls(list.filter((p) => p.isCreator !== false))
    setReceivedPolls(list.filter((p) => p.isParticipant === true))
    setIsLoading(false)
  }, [])

  // Load polls from Supabase or localStorage; seed sample only when not using Supabase
  useEffect(() => {
    setIsLoading(true)
    if (!isSupabaseConfigured()) seedSampleReceivedPolls()

    // Show cached data instantly (if available), then background refresh updates UI
    getPollsAsync().then(applyList).catch(() => setIsLoading(false))

    // When background refresh completes, update UI without showing loading spinner
    const unsub = subscribeToPollUpdates(applyList)
    return unsub
  }, [onRefresh, applyList])

  // Get polls based on active tab
  const currentPolls = activeTab === 'my-polls' ? myPolls : activeTab === 'received' ? receivedPolls : []
  
  // Filter polls based on status, and exclude polls with no title/question
  const filteredPolls = currentPolls
    .filter(poll => {
      // Hide polls that have no content (no title and no question text)
      if (!poll.title?.trim() && !poll.question?.trim()) return false
      if (statusFilter !== 'all') {
        if (statusFilter === 'Live' && poll.status !== 'active') return false
        if (statusFilter === 'Draft' && poll.status !== 'draft') return false
        if (statusFilter === 'Closed' && poll.status !== 'closed') return false
      }
      return true
    })
    // Sort by date (most recent first)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())

  // One card per poll: for multi-question (groupId), show only the first question (groupIndex 0) so it behaves as one poll
  const displayPolls = (() => {
    const seenGroups = new Set<string>()
    return filteredPolls.filter(poll => {
      if (!poll.groupId) return true // standalone polls always show
      if (seenGroups.has(poll.groupId)) return false
      // Only show the first question of the group as the single card (groupIndex 0)
      const isFirstInGroup = (poll.groupIndex ?? 0) === 0
      if (isFirstInGroup) seenGroups.add(poll.groupId)
      return isFirstInGroup
    })
  })()

  // Build a lookup of all polls by groupId for navigation, sorted by groupIndex
  const pollsByGroup = filteredPolls.reduce<Record<string, typeof filteredPolls>>((acc, poll) => {
    if (poll.groupId) {
      if (!acc[poll.groupId]) acc[poll.groupId] = []
      acc[poll.groupId].push(poll)
    }
    return acc
  }, {})
  // Sort each group by groupIndex so navigation is always in order
  Object.values(pollsByGroup).forEach(group => {
    group.sort((a, b) => (a.groupIndex ?? 0) - (b.groupIndex ?? 0))
  })

  const myPollsDisplayCount = getDisplayCount(myPolls)
  const receivedPollsDisplayCount = getDisplayCount(receivedPolls)
  const hasPolls = myPolls.length > 0 || receivedPolls.length > 0

  const handleLaunchPoll = async (pollId: string) => {
    const pollSnapshot = getPollById(pollId)
    await updatePollStatus(pollId, 'active')
    applyList(getPolls())
    showMondayNotice('Draft poll is now live! Participants have been notified.', 'success').catch(() => {})
    notifyPollParticipants(pollId, pollSnapshot).catch(() => {})
  }

  const handleClosePoll = async (pollId: string) => {
    await updatePollStatus(pollId, 'closed')
    applyList(getPolls())
  }

  const handleEditPoll = (pollId: string) => {
    onEditPoll?.(pollId)
  }

  const handleDeletePoll = (pollId: string) => {
    deletePoll(pollId)
    applyList(getPolls())
  }

  const handleReopenPoll = async (pollId: string) => {
    await updatePollStatus(pollId, 'active')
    applyList(getPolls())
  }

  const handleRemovePoll = (pollId: string) => {
    deletePoll(pollId)
    applyList(getPolls())
  }

  const handleExportPoll = (pollId: string) => {
    const poll = [...myPolls, ...receivedPolls].find(p => p.id === pollId)
    if (!poll) return
    
    // Create CSV content
    const csvContent = [
      ['Option', 'Votes', 'Percentage'],
      ...poll.options.map(opt => {
        const total = poll.totalResponses || 1
        const percentage = ((opt.votes || 0) / total * 100).toFixed(1)
        return [opt.text, opt.votes || 0, `${percentage}%`]
      })
    ].map(row => row.join(',')).join('\n')
    
    // Download file
    const blob = new Blob([csvContent], { type: 'text/csv' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `poll-${poll.id}-results.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="flex-1 flex flex-col bg-background animate-fade-in">
      {/* Top Navigation Bar - Mobile Responsive */}
      <div className="border-b border-border bg-card/50 backdrop-blur-sm transition-shadow">
        {/* Top row with logo and actions */}
        <div className="relative z-30 flex items-center justify-between px-3 sm:px-6 py-3 bg-background">
          <div className="flex items-center gap-2 sm:gap-4">
            {/* Logo */}
            <div className="flex items-center gap-2">
              <Image
                src="/logo.png"
                alt="Polls"
                width={32}
                height={32}
                className="rounded-lg sm:w-9 sm:h-9"
              />
              <span className="text-base sm:text-lg font-semibold text-foreground tracking-tight hidden xs:inline">Polls</span>
            </div>
            
            <Button
              onClick={onNewPoll}
              className="h-8 sm:h-9 px-3 sm:px-5 text-xs sm:text-sm font-semibold rounded-lg shadow-md hover:shadow-lg hover:scale-[1.02] active:scale-[0.98] transition-all duration-200 btn-press"
            >
              <Plus className="w-4 h-4 sm:mr-1.5" />
              <span className="hidden sm:inline">New Poll</span>
            </Button>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <ThemeToggle />
            
            {/* Status Filter Dropdown - portal so it always draws on top (no overlay issues in iframe) */}
            <div className="relative">
              <button
                ref={statusTriggerRef}
                onClick={() => {
                  if (!statusOpen && statusTriggerRef.current) {
                    const r = statusTriggerRef.current.getBoundingClientRect()
                    setStatusDropdownRect({ top: r.bottom + 4, left: r.right - 120 })
                  } else {
                    setStatusDropdownRect(null)
                  }
                  setStatusOpen(!statusOpen)
                  setCreatorOpen(false)
                }}
                className="flex items-center gap-1 sm:gap-2 px-2 sm:px-3 py-1.5 text-xs sm:text-sm border border-border rounded hover:border-primary/50 transition-colors min-w-[80px] sm:min-w-[120px] justify-between"
              >
                <span className="truncate">{statusFilter === 'all' ? 'All' : statusFilter}</span>
                <ChevronDown className="w-3 h-3 sm:w-4 sm:h-4 text-muted-foreground flex-shrink-0" />
              </button>
              {statusOpen && typeof document !== 'undefined' && statusDropdownRect && createPortal(
                <>
                  <div
                    className="fixed inset-0 z-[9998]"
                    aria-hidden
                    onClick={() => { setStatusOpen(false); setStatusDropdownRect(null) }}
                  />
                  <div
                    className="fixed z-[9999] bg-card border border-border rounded shadow-lg min-w-[120px] overflow-hidden"
                    style={{ top: statusDropdownRect.top, left: statusDropdownRect.left }}
                  >
                    <button
                      onClick={() => { setStatusFilter('all'); setStatusOpen(false); setStatusDropdownRect(null) }}
                      className={cn(
                        'w-full px-3 py-2 text-xs sm:text-sm text-left transition-colors',
                        statusFilter === 'all' ? 'bg-muted-foreground text-primary-foreground' : 'hover:bg-muted'
                      )}
                    >
                      All Status
                    </button>
                    <button
                      onClick={() => { setStatusFilter('Draft'); setStatusOpen(false); setStatusDropdownRect(null) }}
                      className={cn(
                        'w-full px-3 py-2 text-xs sm:text-sm text-left transition-colors',
                        statusFilter === 'Draft' ? 'bg-muted-foreground text-primary-foreground' : 'hover:bg-muted'
                      )}
                    >
                      Draft
                    </button>
                    <button
                      onClick={() => { setStatusFilter('Live'); setStatusOpen(false); setStatusDropdownRect(null) }}
                      className={cn(
                        'w-full px-3 py-2 text-xs sm:text-sm text-left transition-colors',
                        statusFilter === 'Live' ? 'bg-muted-foreground text-primary-foreground' : 'hover:bg-muted'
                      )}
                    >
                      Live
                    </button>
                    <button
                      onClick={() => { setStatusFilter('Closed'); setStatusOpen(false); setStatusDropdownRect(null) }}
                      className={cn(
                        'w-full px-3 py-2 text-xs sm:text-sm text-left transition-colors',
                        statusFilter === 'Closed' ? 'bg-muted-foreground text-primary-foreground' : 'hover:bg-muted'
                      )}
                    >
                      Closed
                    </button>
                  </div>
                </>,
                document.body
              )}
            </div>
          </div>
        </div>
        
        {/* Tabs row - Scrollable on mobile */}
        <div className="flex items-center gap-1 px-3 sm:px-6 overflow-x-auto scrollbar-hide">
          <button
            onClick={() => setActiveTab('my-polls')}
            className={cn(
              'cursor-pointer px-3 sm:px-4 py-2 text-xs sm:text-sm font-medium transition-colors relative whitespace-nowrap',
              activeTab === 'my-polls'
                ? 'text-foreground'
                : 'text-muted-foreground hover:text-foreground'
            )}
          >
            My Polls
            {myPollsDisplayCount > 0 && (
              <span className="ml-1 sm:ml-1.5 text-[9px] sm:text-[10px] bg-primary/20 text-primary px-1 sm:px-1.5 py-0.5 rounded-full">
                {myPollsDisplayCount}
              </span>
            )}
            {activeTab === 'my-polls' && (
              <span className="absolute bottom-0 left-1/2 -translate-x-1/2 w-6 sm:w-8 h-0.5 bg-primary rounded-full transition-all duration-300" />
            )}
          </button>
          
          <button
            onClick={() => setActiveTab('received')}
            className={cn(
              'cursor-pointer px-3 sm:px-4 py-2 text-xs sm:text-sm font-medium transition-colors relative whitespace-nowrap',
              activeTab === 'received'
                ? 'text-foreground'
                : 'text-muted-foreground hover:text-foreground'
            )}
          >
            Received
            {receivedPollsDisplayCount > 0 && (
              <span className="ml-1 sm:ml-1.5 text-[9px] sm:text-[10px] bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 px-1 sm:px-1.5 py-0.5 rounded-full">
                {receivedPollsDisplayCount}
              </span>
            )}
            {activeTab === 'received' && (
              <span className="absolute bottom-0 left-1/2 -translate-x-1/2 w-6 sm:w-8 h-0.5 bg-primary rounded-full transition-all duration-300" />
            )}
          </button>
          
          <button
            onClick={() => setActiveTab('suggestions')}
            className={cn(
              'cursor-pointer px-3 sm:px-4 py-2 text-xs sm:text-sm font-medium transition-colors relative whitespace-nowrap',
              activeTab === 'suggestions'
                ? 'text-foreground'
                : 'text-muted-foreground hover:text-foreground'
            )}
          >
            Idea Bank
            {activeTab === 'suggestions' && (
              <span className="absolute bottom-0 left-1/2 -translate-x-1/2 w-6 sm:w-8 h-0.5 bg-primary rounded-full transition-all duration-300" />
            )}
          </button>
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 overflow-y-auto">
        {activeTab === 'suggestions' ? (
          <div className="flex-1 flex flex-col items-center justify-center px-4 py-16 sm:py-24 h-full min-h-[400px]">
            {/* Idea Bank Illustration */}
            <div className="mb-6 sm:mb-8">
              <svg width="140" height="140" viewBox="0 0 140 140" fill="none" xmlns="http://www.w3.org/2000/svg" className="sm:w-[180px] sm:h-[180px]">
                {/* Lightbulb */}
                <ellipse cx="70" cy="32" rx="16" ry="16" className="fill-amber-400" />
                <rect x="64" y="46" width="12" height="6" rx="2" className="fill-amber-400" />
                <rect x="66" y="50" width="8" height="3" rx="1" className="fill-amber-500" />
                {/* Lightbulb rays */}
                <line x1="70" y1="8" x2="70" y2="14" className="stroke-amber-400" strokeWidth="2.5" strokeLinecap="round" />
                <line x1="48" y1="18" x2="52" y2="22" className="stroke-amber-400" strokeWidth="2.5" strokeLinecap="round" />
                <line x1="92" y1="18" x2="88" y2="22" className="stroke-amber-400" strokeWidth="2.5" strokeLinecap="round" />
                <line x1="42" y1="34" x2="48" y2="34" className="stroke-amber-400" strokeWidth="2.5" strokeLinecap="round" />
                <line x1="98" y1="34" x2="92" y2="34" className="stroke-amber-400" strokeWidth="2.5" strokeLinecap="round" />
                {/* House/Bank roof */}
                <polygon points="70,52 30,88 110,88" className="fill-[hsl(var(--foreground)/0.85)]" />
                {/* Bank building body */}
                <rect x="38" y="88" width="64" height="40" className="fill-[hsl(var(--foreground)/0.85)]" />
                {/* Pillars */}
                <rect x="44" y="92" width="6" height="32" rx="1" className="fill-[hsl(var(--foreground)/0.65)]" />
                <rect x="58" y="92" width="6" height="32" rx="1" className="fill-[hsl(var(--foreground)/0.65)]" />
                <rect x="76" y="92" width="6" height="32" rx="1" className="fill-[hsl(var(--foreground)/0.65)]" />
                <rect x="90" y="92" width="6" height="32" rx="1" className="fill-[hsl(var(--foreground)/0.65)]" />
                {/* Base */}
                <rect x="32" y="126" width="76" height="6" rx="2" className="fill-[hsl(var(--foreground)/0.85)]" />
                {/* IDEA BANK text area */}
                <rect x="48" y="100" width="44" height="16" rx="2" className="fill-background/20" />
                <text x="70" y="112" textAnchor="middle" className="fill-background text-[7px] font-bold" fontFamily="sans-serif">IDEA BANK</text>
              </svg>
            </div>

            <h3 className="text-xl sm:text-2xl font-bold text-foreground mb-2">Coming Soon</h3>
            <p className="text-sm sm:text-base text-muted-foreground max-w-xs text-center leading-relaxed">
              Share your ideas and vote for the best solutions
            </p>
          </div>
        ) : !isLoading && hasPolls ? (
          <div className="p-3 sm:p-6 max-w-6xl mx-auto">
            {/* Section Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4 sm:mb-6 animate-fade-in-up opacity-0 [animation-fill-mode:forwards] [animation-duration:0.4s] [animation-delay:0.05s]">
              <div className="flex items-center gap-2 sm:gap-3">
                <h2 className="text-lg sm:text-xl font-semibold text-foreground">
                  {activeTab === 'my-polls' ? 'My Polls' : activeTab === 'received' ? 'Received Polls' : 'Idea Bank'}
                </h2>
                <span className="text-[10px] sm:text-xs text-muted-foreground bg-muted px-2 sm:px-2.5 py-0.5 sm:py-1 rounded-full">
                  {displayPolls.length} {displayPolls.length === 1 ? 'poll' : 'polls'}
                </span>
              </div>
              {activeTab === 'received' && receivedPolls.length > 0 && (
                <p className="text-xs sm:text-sm text-muted-foreground">
                  Polls shared with you to participate
                </p>
              )}
            </div>

            {/* Polls Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-2 gap-3 sm:gap-4">
              {displayPolls.map((poll, index) => (
                <div
                  key={poll.id}
                  className="animate-fade-in-up opacity-0 [animation-fill-mode:forwards]"
                  style={{ animationDelay: `${Math.min(index, 6) * 60}ms` }}
                >
                  <PollCard
                    poll={poll}
                    onClick={() => onViewPoll?.(poll.id)}
                    onLaunch={handleLaunchPoll}
                    onClose={handleClosePoll}
                    onReopen={handleReopenPoll}
                    onExport={handleExportPoll}
                    onEdit={handleEditPoll}
                    onDelete={handleDeletePoll}
                    onRemove={handleRemovePoll}
                    groupPolls={poll.groupId ? pollsByGroup[poll.groupId] : undefined}
                    onViewPoll={onViewPoll}
                  />
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center px-4 relative overflow-hidden h-full min-h-[400px] sm:min-h-[500px]">
            {/* Background decoration */}
            <div className="absolute inset-0 overflow-hidden">
              <div className="absolute top-1/4 left-1/4 w-48 sm:w-96 h-48 sm:h-96 bg-primary/5 rounded-full blur-3xl" />
              <div className="absolute bottom-1/4 right-1/4 w-40 sm:w-80 h-40 sm:h-80 bg-primary/3 rounded-full blur-3xl" />
            </div>
            
            {/* Floating Elements Animation Container */}
            <div className="relative mb-8 sm:mb-12">
              {/* Animated circles background */}
              <div className="absolute -inset-10 sm:-inset-20 opacity-40">
                <div className="absolute top-0 left-0 w-20 sm:w-32 h-20 sm:h-32 bg-primary/30 rounded-full blur-2xl animate-pulse" />
                <div className="absolute bottom-0 right-0 w-24 sm:w-40 h-24 sm:h-40 bg-primary/20 rounded-full blur-3xl animate-pulse" style={{ animationDelay: '1s' }} />
                <div className="absolute top-1/2 right-0 w-16 sm:w-24 h-16 sm:h-24 bg-emerald-500/20 rounded-full blur-2xl animate-pulse" style={{ animationDelay: '0.5s' }} />
              </div>

              {/* Main Illustration - Theme aware */}
              <div className="relative z-10 w-56 sm:w-80 h-40 sm:h-56">
                {/* Main card */}
                <div className="absolute left-4 sm:left-8 top-4 sm:top-8 w-36 sm:w-48 h-32 sm:h-44 bg-card rounded-xl sm:rounded-2xl shadow-2xl border border-border overflow-hidden">
                  {/* Card header */}
                  <div className="h-10 bg-gradient-to-r from-primary/10 to-primary/5 border-b border-border flex items-center px-3 gap-2">
                    <div className="w-2 h-2 rounded-full bg-destructive/60" />
                    <div className="w-2 h-2 rounded-full bg-amber-400/60" />
                    <div className="w-2 h-2 rounded-full bg-emerald-400/60" />
                  </div>
                  
                  {/* Question placeholder */}
                  <div className="p-3 space-y-2">
                    <div className="h-3 bg-foreground/10 rounded-full w-4/5" />
                    <div className="h-2 bg-foreground/5 rounded-full w-3/5" />
                  </div>
                  
                  {/* Poll options */}
                  <div className="px-3 space-y-2">
                    <div className="flex items-center gap-2 p-2 bg-primary/10 rounded-lg border border-primary/20">
                      <div className="w-4 h-4 rounded-full bg-primary flex items-center justify-center">
                        <svg className="w-2.5 h-2.5 text-primary-foreground" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="3">
                          <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                        </svg>
                      </div>
                      <div className="h-2 bg-primary/30 rounded-full flex-1" />
                    </div>
                    <div className="flex items-center gap-2 p-2 rounded-lg">
                      <div className="w-4 h-4 rounded-full border-2 border-muted-foreground/60" />
                      <div className="h-2 bg-muted rounded-full w-3/4" />
                    </div>
                    <div className="flex items-center gap-2 p-2 rounded-lg">
                      <div className="w-4 h-4 rounded-full border-2 border-muted-foreground/60" />
                      <div className="h-2 bg-muted rounded-full w-2/3" />
                    </div>
                  </div>
                  
                  {/* Submit button */}
                  <div className="absolute bottom-3 left-3 right-3">
                    <div className="h-7 bg-gradient-to-r from-primary to-primary/80 rounded-lg" />
                  </div>
                </div>
                
                {/* Success badge */}
                <div className="absolute left-0 top-2 w-10 h-10 bg-emerald-500 rounded-full flex items-center justify-center shadow-lg shadow-emerald-500/30">
                  <svg className="w-5 h-5 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                  </svg>
                </div>
                
                {/* Floating notification */}
                <div className="absolute right-0 top-0 w-20 h-14 bg-card rounded-xl shadow-xl border border-border p-2">
                  <div className="flex items-center gap-1.5 mb-1.5">
                    <div className="w-3 h-3 rounded-full bg-primary/20 flex items-center justify-center">
                      <div className="w-1.5 h-1.5 rounded-full bg-primary" />
                    </div>
                    <div className="h-1.5 bg-muted rounded-full flex-1" />
                  </div>
                  <div className="h-1.5 bg-muted rounded-full w-3/4" />
                </div>
                
                {/* Stats chart */}
                <div className="absolute right-4 bottom-0 flex items-end gap-1">
                  <div className="w-2 h-6 bg-primary/40 rounded-t" />
                  <div className="w-2 h-10 bg-primary rounded-t" />
                  <div className="w-2 h-8 bg-primary/60 rounded-t" />
                </div>
              </div>
            </div>

            {/* Text Content with enhanced styling */}
            <div className="text-center relative z-10 px-2">
              <h1 className="text-2xl sm:text-4xl font-bold text-foreground mb-3 sm:mb-4 tracking-tight">
                {"Let's get interactive!"}
              </h1>
              <p className="text-sm sm:text-lg text-muted-foreground max-w-lg leading-relaxed mb-6 sm:mb-10">
                Engage your audience instantly with polls, quizzes, and word clouds. 
                Capture real-time feedback that matters.
              </p>
              
              {/* Feature highlights - Stack on mobile */}
              <div className="flex flex-col sm:flex-row items-center justify-center gap-3 sm:gap-8 text-xs sm:text-sm">
                <div className="flex items-center gap-2 text-muted-foreground">
                  <div className="w-2 h-2 sm:w-2.5 sm:h-2.5 rounded-full bg-primary shadow-sm shadow-primary/50" />
                  <span>Real-time results</span>
                </div>
                <div className="flex items-center gap-2 text-muted-foreground">
                  <div className="w-2 h-2 sm:w-2.5 sm:h-2.5 rounded-full bg-emerald-500 shadow-sm shadow-emerald-500/50" />
                  <span>Anonymous voting</span>
                </div>
                <div className="flex items-center gap-2 text-muted-foreground">
                  <div className="w-2 h-2 sm:w-2.5 sm:h-2.5 rounded-full bg-amber-500 shadow-sm shadow-amber-500/50" />
                  <span>Easy sharing</span>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Help Button */}
      <div className="fixed bottom-4 right-4 sm:bottom-6 sm:right-6">
        <Button
          className="h-9 sm:h-10 px-3 sm:px-5 rounded-full shadow-lg text-xs sm:text-sm"
        >
          <HelpCircle className="w-4 h-4 sm:mr-1.5" />
          <span className="hidden sm:inline">Help</span>
        </Button>
      </div>


    </div>
  )
}
