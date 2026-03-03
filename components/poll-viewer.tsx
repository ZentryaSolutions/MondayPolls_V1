'use client'

import { useState, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { ArrowLeft, Share2, ChevronDown, ChevronLeft, ChevronRight, Lock, Users, Trophy, TrendingUp, ArrowRight, Copy, Check, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import type { StoredPoll } from '@/lib/poll-store'
import { updatePollStatus, recordVote, recordMultipleVotes, recordRankingVotes, getPollById } from '@/lib/poll-store'
import { renderRatingSymbol, isIconSymbol } from '@/lib/rating-symbols'
import { showMondayNotice, openExternalUrl, notifyPollParticipants } from '@/lib/monday-sdk'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { deletePoll } from '@/lib/poll-store'

interface PollViewerProps {
  poll: StoredPoll
  onBack: () => void
  onRefresh?: () => void
  groupPolls?: StoredPoll[] // all polls in the same group for navigation
}

export function PollViewer({ poll: initialPoll, onBack, onRefresh, groupPolls }: PollViewerProps) {
  const isGrouped = groupPolls && groupPolls.length > 1
  const initialIndex = isGrouped ? groupPolls.findIndex(p => p.id === initialPoll.id) : 0

  // Use groupPolls for navigation, fall back to single poll — must be before any hook that uses poll
  const activePoll = isGrouped ? groupPolls[Math.max(0, initialIndex)] : initialPoll
  const [poll, setPoll] = useState<StoredPoll>(activePoll)
  const [currentGroupIndex, setCurrentGroupIndex] = useState(Math.max(0, initialIndex))
  const totalQuestions = isGrouped ? groupPolls.length : 1

  const [selectedOption, setSelectedOption] = useState<string | null>(null)
  const [previousVotedOption, setPreviousVotedOption] = useState<string | null>(null)
  const [selectedOptions, setSelectedOptions] = useState<string[]>([])
  const [previousVotedOptions, setPreviousVotedOptions] = useState<string[]>([])
  const [hasVoted, setHasVoted] = useState(false)
  const [showDropdown, setShowDropdown] = useState(false)
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false)
  const [rankedOptions, setRankedOptions] = useState<{ id: string; text: string; votes: number }[]>([])
  const [activeRankItem, setActiveRankItem] = useState<string | null>(null)
  const [rankDragIndex, setRankDragIndex] = useState<number | null>(null)
  const [rankDragOverIndex, setRankDragOverIndex] = useState<number | null>(null)
  const [previousRanking, setPreviousRanking] = useState<string[]>([])
  const [rankingInitialized, setRankingInitialized] = useState(false)
  const [linkCopied, setLinkCopied] = useState(false)
  const [shareUrl, setShareUrl] = useState('')
  const [fullscreenImageUrl, setFullscreenImageUrl] = useState<string | null>(null)
  const [responseSubmittedMessage, setResponseSubmittedMessage] = useState(false)

  useEffect(() => {
    if (typeof window !== 'undefined') setShareUrl(`${window.location.origin}${window.location.pathname || '/'}?pollId=${poll.id}`)
  }, [poll.id])

  // Update poll state when navigating between group questions
  const currentOptions = poll.options || []
  
  const handleGroupNav = (newIndex: number) => {
    if (!isGrouped) return
    const newPoll = groupPolls[newIndex]
    setCurrentGroupIndex(newIndex)
    setPoll(newPoll)
    // Reset voting state for the new question
    setSelectedOption(null)
    setPreviousVotedOption(null)
    setSelectedOptions([])
    setPreviousVotedOptions([])
    setHasVoted(false)
    setRankedOptions([...newPoll.options])
    setRankingInitialized(false)
    setShowDropdown(false)
  }

  const isRanking = poll.type === 'ranking'
  const isRating = poll.type === 'rating'

  // Initialize ranked options for ranking polls
  if (isRanking && !rankingInitialized && currentOptions.length > 0) {
    setRankedOptions([...currentOptions])
    setRankingInitialized(true)
  }

  const totalPoints = currentOptions.reduce((sum, opt) => sum + (opt.votes || 0), 0)
  // For ranking: options store points, not response count — use poll.totalResponses for "X responses"
  const totalVotes = isRanking ? (poll.totalResponses || 0) : totalPoints

  const moveRankedOption = (fromIndex: number, direction: 'up' | 'down') => {
    const toIndex = direction === 'up' ? fromIndex - 1 : fromIndex + 1
    if (toIndex < 0 || toIndex >= rankedOptions.length) return
    const newOptions = [...rankedOptions]
    const [item] = newOptions.splice(fromIndex, 1)
    newOptions.splice(toIndex, 0, item)
    setRankedOptions(newOptions)
  }

  const handleRankDragStart = (index: number) => {
    setRankDragIndex(index)
    setActiveRankItem(rankedOptions[index]?.id || null)
  }
  const handleRankDragOver = (e: React.DragEvent, index: number) => {
    e.preventDefault()
    if (rankDragIndex !== null && rankDragIndex !== index) setRankDragOverIndex(index)
  }
  const handleRankDragEnd = () => {
    if (rankDragIndex !== null && rankDragOverIndex !== null && rankDragIndex !== rankDragOverIndex) {
      const newOptions = [...rankedOptions]
      const [item] = newOptions.splice(rankDragIndex, 1)
      newOptions.splice(rankDragOverIndex, 0, item)
      setRankedOptions(newOptions)
    }
    setRankDragIndex(null)
    setRankDragOverIndex(null)
    setActiveRankItem(null)
  }

  const handleRankingVote = async () => {
    if (rankedOptions.length === 0) return
    const rankedIds = rankedOptions.map(o => o.id)
    const updatedPoll = await recordRankingVotes(poll.id, rankedIds, previousRanking.length > 0 ? previousRanking : undefined)
    if (updatedPoll) {
      setPoll(updatedPoll)
      setPreviousRanking(rankedIds)
    }
    setHasVoted(true)
    setResponseSubmittedMessage(true)
    setTimeout(() => setResponseSubmittedMessage(false), 3000)
    await showMondayNotice('Response submitted!', 'success')
    onRefresh?.()
  }

  const isMultiSelect = poll.type === 'multiple-choice' && !!poll.isMultiSelect

  const handleOptionClick = (optionId: string) => {
    if (hasVoted || poll.status !== 'active') return
    if (isMultiSelect) {
      setSelectedOptions(prev =>
        prev.includes(optionId) ? prev.filter(id => id !== optionId) : [...prev, optionId]
      )
    } else {
      setSelectedOption(optionId)
    }
  }

  const handleVote = async () => {
    if (isMultiSelect) {
      if (selectedOptions.length === 0) return
      const updatedPoll = await recordMultipleVotes(poll.id, selectedOptions, previousVotedOptions.length > 0 ? previousVotedOptions : undefined)
      if (updatedPoll) {
        setPoll(updatedPoll)
        setPreviousVotedOptions(selectedOptions)
      }
    } else {
      if (!selectedOption) return
      const updatedPoll = await recordVote(poll.id, selectedOption, previousVotedOption)
      if (updatedPoll) {
        setPoll(updatedPoll)
        setPreviousVotedOption(selectedOption)
      }
    }
    setHasVoted(true)
    setResponseSubmittedMessage(true)
    setTimeout(() => setResponseSubmittedMessage(false), 3000)
    await showMondayNotice('Response submitted!', 'success')
    onRefresh?.()
  }

  const handleClosePoll = async () => {
    await updatePollStatus(poll.id, 'closed')
    const updatedPoll = getPollById(poll.id)
    if (updatedPoll) setPoll(updatedPoll)
    await showMondayNotice('Poll closed', 'info')
    onRefresh?.()
  }

  const handleLaunchPoll = async () => {
    const pollSnapshot = poll
    await updatePollStatus(poll.id, 'active')
    const updatedPoll = getPollById(poll.id)
    if (updatedPoll) setPoll(updatedPoll)
    showMondayNotice('Draft poll is now live! Participants have been notified.', 'success').catch(() => {})
    notifyPollParticipants(poll.id, pollSnapshot).catch(() => {})
    onRefresh?.()
  }

  const handleReopenPoll = async () => {
    await updatePollStatus(poll.id, 'active')
    const updatedPoll = getPollById(poll.id)
    if (updatedPoll) setPoll(updatedPoll)
    await showMondayNotice('Poll reopened!', 'success')
    setShowDropdown(false)
    onRefresh?.()
  }

  const getVotePercentage = (votes: number) => {
    const divisor = isRanking ? totalPoints : totalVotes
    if (divisor === 0) return 0
    return Math.round((votes / divisor) * 100)
  }

  const handlePrevQuestion = () => {
  if (isGrouped) {
    handleGroupNav(Math.max(0, currentGroupIndex - 1))
  }
  }
  
  const handleNextQuestion = () => {
  if (isGrouped) {
    handleGroupNav(Math.min(totalQuestions - 1, currentGroupIndex + 1))
  }
  }

  // Get sorted options for results display
  const sortedOptions = [...currentOptions].sort((a, b) => (b.votes || 0) - (a.votes || 0))
  const leadingOption = sortedOptions[0]

  return (
    <div className="min-h-[100dvh] bg-background">
      {/* Header */}
      <div className="sticky top-0 z-10 bg-background/95 backdrop-blur border-b border-border">
        <div className="max-w-6xl mx-auto px-3 sm:px-4 py-2.5 sm:py-3 flex items-center justify-between">
          <button
            onClick={onBack}
            className="flex items-center gap-1.5 sm:gap-2 text-muted-foreground hover:text-foreground transition-colors"
          >
            <ArrowLeft className="w-4 h-4 sm:w-5 sm:h-5" />
            <span className="text-xs sm:text-sm font-medium">Back</span>
          </button>
          
          <Button
            variant="outline"
            size="sm"
            className="h-7 sm:h-8 gap-1 sm:gap-1.5 bg-transparent text-xs sm:text-sm px-2 sm:px-3"
            onClick={() => {
              const base = typeof window !== 'undefined' ? window.location.origin + (window.location.pathname || '/') : 'https://monday-polls-ten.vercel.app/'
              const shareUrl = (base.endsWith('/') ? base : base + '/') + '?pollId=' + poll.id
              navigator.clipboard?.writeText(shareUrl).then(() => showMondayNotice('Link copied! Share this link so others can vote.', 'success'))
            }}
          >
            <Share2 className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
            <span className="hidden xs:inline">Share</span>
          </Button>
        </div>
      </div>

      {/* Content - Stack on mobile, side by side on desktop */}
      <div className="max-w-6xl mx-auto px-3 sm:px-4 py-4 sm:py-8">
        <div className="flex flex-col lg:flex-row gap-4 sm:gap-6 items-start">
          
          {/* Left: Poll Card */}
          <div className="flex-1 w-full lg:max-w-md">
            <div className="bg-card border border-border rounded-lg overflow-hidden shadow-sm">
              {/* Card Header */}
              <div className="flex items-center justify-between px-3 sm:px-4 py-2.5 sm:py-3 border-b border-border">
                <div className="flex items-center gap-2 sm:gap-3">
                  {/* Status Badge */}
                  {poll.status === 'active' && (
                    <span className="px-2 sm:px-2.5 py-0.5 sm:py-1 text-[10px] sm:text-xs font-bold text-white bg-rose-500 rounded-full uppercase tracking-wide">
                      Live
                    </span>
                  )}
                  {poll.status === 'draft' && (
                    <span className="px-2 sm:px-2.5 py-0.5 sm:py-1 text-[10px] sm:text-xs font-bold text-white bg-emerald-600 rounded-full uppercase tracking-wide">
                      Draft
                    </span>
                  )}
                  {poll.status === 'closed' && (
                    <span className="px-2 sm:px-2.5 py-0.5 sm:py-1 text-[10px] sm:text-xs font-bold text-muted-foreground bg-muted rounded-full uppercase tracking-wide">
                      Closed
                    </span>
                  )}
                  
                  {/* Info Text - Hidden on mobile */}
                  <span className="text-[10px] sm:text-xs text-muted-foreground hidden md:inline">
                    Poll: Names not recorded | Results shared
                  </span>
                  
                  {/* Privacy Indicator */}
                  <div className="flex items-center gap-1 text-muted-foreground sm:hidden md:flex">
                    {poll.audience ? (
                      <Users className="w-3 h-3" />
                    ) : (
                      <Lock className="w-3 h-3" />
                    )}
                  </div>
                </div>
                
                {/* Logo */}
                <img src="/logo.png" alt="Polls" className="w-7 h-7 sm:w-8 sm:h-8 rounded-full object-cover flex-shrink-0" />
              </div>

              {/* In-app "Response submitted!" popup when Monday SDK notice is not available */}
              {responseSubmittedMessage && (
                <div className="mx-3 sm:mx-4 mt-2 rounded-lg bg-emerald-600 text-white px-3 py-2.5 text-sm font-medium flex items-center gap-2 animate-fade-in shadow-lg">
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-white/20 shrink-0">
                    <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                    </svg>
                  </span>
                  Response submitted!
                </div>
              )}

              {/* Card Content - slides when changing question in multi-question poll */}
              <div key={poll.id} className="animate-slide-question">
              <div className="p-3 sm:p-4">
                {/* Question with number if multi-question */}
                <div className="flex items-start gap-2.5 mb-3 sm:mb-4">
                  {poll.image && (
                    <button
                      type="button"
                      className="flex-shrink-0 rounded border border-border overflow-hidden focus:outline-none focus:ring-2 focus:ring-primary/50"
                      onClick={() => setFullscreenImageUrl(poll.image || null)}
                    >
                      <img src={poll.image} alt="Question" className="w-10 h-10 object-cover hover:opacity-80 transition-opacity" />
                    </button>
                  )}
                  {!poll.image && poll.link && (
                    <button
                      type="button"
                      onClick={() => openExternalUrl(poll.link)}
                      className="flex-shrink-0 text-xs sm:text-sm font-semibold text-red-500 hover:text-red-600 transition-colors underline"
                    >
                      Link
                    </button>
                  )}
                  <h2 className="text-sm sm:text-lg font-semibold text-foreground break-words min-w-0">
                    {isGrouped && (
                      <span className="text-muted-foreground mr-1">{currentGroupIndex + 1}.</span>
                    )}
                    {poll.question || poll.title}
                  </h2>
                </div>

                {/* Options */}
                {isRanking && poll.status === 'active' && !hasVoted ? (
                  /* Ranking: Drag-to-reorder voting UI */
                  <div className="space-y-0.5 mb-3 sm:mb-4">
                    {rankedOptions.map((option, optIndex) => {
                      const isActive = activeRankItem === option.id
                      const isDragging = rankDragIndex === optIndex
                      const isDragOver = rankDragOverIndex === optIndex && rankDragIndex !== optIndex

                      return (
                        <div
                          key={option.id}
                          draggable
                          onDragStart={() => handleRankDragStart(optIndex)}
                          onDragOver={(e) => handleRankDragOver(e, optIndex)}
                          onDragEnd={handleRankDragEnd}
                          onClick={() => setActiveRankItem(isActive ? null : option.id)}
                          className={cn(
                            "group flex items-center gap-2.5 px-2.5 py-2.5 rounded-md transition-all cursor-grab active:cursor-grabbing select-none",
                            isActive
                              ? "bg-[hsl(245,58%,51%)] text-white shadow-md"
                              : "bg-muted/40 hover:bg-muted/70 text-foreground",
                            isDragging && "opacity-40",
                            isDragOver && "ring-2 ring-primary ring-offset-1 ring-offset-background"
                          )}
                        >
                          {/* 6-dot drag handle */}
                          <div className={cn("flex-shrink-0 grid grid-cols-2 gap-[3px]", isActive ? "text-white/60" : "text-muted-foreground/50")}>
                            <div className="w-[3px] h-[3px] rounded-full bg-current" />
                            <div className="w-[3px] h-[3px] rounded-full bg-current" />
                            <div className="w-[3px] h-[3px] rounded-full bg-current" />
                            <div className="w-[3px] h-[3px] rounded-full bg-current" />
                            <div className="w-[3px] h-[3px] rounded-full bg-current" />
                            <div className="w-[3px] h-[3px] rounded-full bg-current" />
                          </div>

                          {/* Rank number */}
                          <span className={cn("text-sm font-semibold flex-shrink-0 w-4 text-center", isActive ? "text-white" : "text-muted-foreground")}>{optIndex + 1}</span>

                          {/* Option image — div avoids invalid nested <button> */}
                          {option.image && (
                            <div
                              role="button"
                              tabIndex={0}
                              className="flex-shrink-0 rounded border border-border/50 overflow-hidden cursor-pointer focus:outline-none focus:ring-2 focus:ring-primary/50"
                              onClick={(e) => { e.stopPropagation(); setFullscreenImageUrl(option.image || null) }}
                              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.stopPropagation(); setFullscreenImageUrl(option.image || null) } }}
                            >
                              <img src={option.image} alt={option.text} className="w-7 h-7 object-cover hover:opacity-90 transition-opacity" />
                            </div>
                          )}
                          {!option.image && option.link && (
                            <a href={option.link} target="_blank" rel="noopener noreferrer" className="flex-shrink-0 text-xs font-semibold text-red-500 hover:text-red-600 transition-colors underline" onClick={(e) => e.stopPropagation()}>
                              Link
                            </a>
                          )}

                          {/* Option text */}
                          <span className="flex-1 text-xs sm:text-sm min-w-0 break-words">{option.text}</span>

                          {/* Up/Down arrows - always visible */}
                          <div className="flex items-center gap-0.5 flex-shrink-0 ml-auto">
                            <button
                              onClick={(e) => { e.stopPropagation(); moveRankedOption(optIndex, 'up') }}
                              disabled={optIndex === 0}
                              className={cn(
                                "p-1 rounded transition-colors",
                                optIndex === 0
                                  ? "opacity-30 cursor-not-allowed"
                                  : isActive ? "hover:bg-white/20" : "hover:bg-muted"
                              )}
                            >
                              <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M12 19V5M5 12l7-7 7 7" /></svg>
                            </button>
                            <button
                              onClick={(e) => { e.stopPropagation(); moveRankedOption(optIndex, 'down') }}
                              disabled={optIndex === rankedOptions.length - 1}
                              className={cn(
                                "p-1 rounded transition-colors",
                                optIndex === rankedOptions.length - 1
                                  ? "opacity-30 cursor-not-allowed"
                                  : isActive ? "hover:bg-white/20" : "hover:bg-muted"
                              )}
                            >
                              <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M12 5v14M5 12l7 7 7-7" /></svg>
                            </button>
                          </div>
                        </div>
                      )
                    })}
                    <p className="text-[10px] sm:text-xs text-muted-foreground mt-2">Drag or use arrows to rank options in your preferred order</p>
                  </div>
                ) : isRating ? (
                  /* Rating: Symbols in a horizontal row */
                  <div className="mb-3 sm:mb-4">
                    <div className="flex items-center justify-center gap-2.5 sm:gap-3 py-3 sm:py-4 flex-wrap">
                      {currentOptions.map((option, idx) => {
                        const isSelected = selectedOption === option.id
                        const canInteract = poll.status === 'active' && !hasVoted
                        const useIcon = isIconSymbol(poll.symbol)
                        const icon = useIcon ? renderRatingSymbol(idx, poll.symbol, 'w-8 h-8 sm:w-10 sm:h-10') : null
                        return (
                          <button
                            type="button"
                            key={option.id}
                            onClick={() => handleOptionClick(option.id)}
                            disabled={!canInteract}
                            className={cn(
                              "flex items-center justify-center transition-all touch-manipulation select-none",
                              useIcon
                                ? cn(
                                    "p-1 rounded-lg",
                                    isSelected
                                      ? "scale-125 drop-shadow-lg opacity-100"
                                      : hasVoted
                                        ? "opacity-30 cursor-default"
                                        : "opacity-60 hover:opacity-100 hover:scale-110 active:scale-95 cursor-pointer"
                                  )
                                : cn(
                                    "w-11 h-11 sm:w-12 sm:h-12 rounded-full border-2 text-sm sm:text-base font-medium",
                                    hasVoted && isSelected
                                      ? "border-primary bg-primary text-primary-foreground"
                                      : isSelected
                                        ? "border-primary bg-primary text-primary-foreground scale-110 shadow-md"
                                        : hasVoted
                                          ? "border-muted-foreground/40 text-muted-foreground/50 cursor-default"
                                          : "border-muted-foreground/60 text-muted-foreground hover:border-primary hover:text-foreground active:scale-95 cursor-pointer"
                                  )
                            )}
                          >
                            {icon || option.text}
                          </button>
                        )
                      })}
                    </div>
                    <div className="flex items-center justify-center gap-8 sm:gap-12 mt-1">
                      <span className="text-[10px] sm:text-xs text-muted-foreground">Low</span>
                      <span className="text-[10px] sm:text-xs text-muted-foreground">High</span>
                    </div>
                    {hasVoted && selectedOption && (
                      <p className="text-[10px] sm:text-xs text-muted-foreground text-center mt-2">
                        You rated: {selectedOption} &middot; Your response
                      </p>
                    )}
                  </div>
                ) : (
                  /* Multiple choice: single or multi-select */
                  <div className="space-y-1.5 mb-3 sm:mb-4">
                    {currentOptions.map((option, optIndex) => {
                      const percentage = getVotePercentage(option.votes || 0)
                      const isSelected = isMultiSelect ? selectedOptions.includes(option.id) : selectedOption === option.id
                      const isUserResponse = hasVoted && isSelected
                      const canInteract = poll.status === 'active' && !hasVoted
                      
                      return (
                        <div
                          key={option.id}
                          role="button"
                          tabIndex={canInteract ? 0 : -1}
                          onClick={() => canInteract && handleOptionClick(option.id)}
                          onKeyDown={(e) => { if (canInteract && (e.key === 'Enter' || e.key === ' ')) handleOptionClick(option.id) }}
                          className={cn(
                            "w-full flex items-center gap-2.5 px-2.5 py-2.5 rounded-md transition-all text-left select-none",
                            isSelected && !hasVoted
                              ? "bg-primary text-primary-foreground shadow-md"
                              : isUserResponse
                                ? "bg-primary text-primary-foreground shadow-md"
                                : "bg-muted/40 text-foreground",
                            canInteract && !isSelected && "hover:bg-muted/70 cursor-pointer",
                            !canInteract && "cursor-default"
                          )}
                        >
                          {/* Radio (single) or checkbox (multi-select) */}
                          <div className={cn(
                            "flex-shrink-0 flex items-center justify-center transition-colors",
                            isMultiSelect ? "w-4 h-4 rounded border-2" : "w-4 h-4 rounded-full border-2",
                            isSelected || isUserResponse ? "border-primary-foreground bg-primary-foreground/20" : "border-muted-foreground/50"
                          )}>
                            {(isSelected || isUserResponse) && (
                              isMultiSelect ? (
                                <Check className="w-2.5 h-2.5 text-primary-foreground" />
                              ) : (
                                <div className="w-2 h-2 rounded-full bg-primary-foreground" />
                              )
                            )}
                          </div>

                          {/* Option image — always clickable for preview regardless of poll status */}
                          {option.image && (
                            <div
                              role="button"
                              tabIndex={0}
                              className="flex-shrink-0 rounded border border-border/50 overflow-hidden cursor-pointer focus:outline-none focus:ring-2 focus:ring-primary/50"
                              onClick={(e) => { e.stopPropagation(); setFullscreenImageUrl(option.image || null) }}
                              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.stopPropagation(); setFullscreenImageUrl(option.image || null) } }}
                            >
                              <img src={option.image} alt={option.text} className="w-7 h-7 object-cover hover:opacity-90 transition-opacity" />
                            </div>
                          )}
                          {!option.image && option.link && (
                            <a href={option.link} target="_blank" rel="noopener noreferrer" className="flex-shrink-0 text-xs font-semibold text-red-500 hover:text-red-600 transition-colors underline" onClick={(e) => e.stopPropagation()}>
                              Link
                            </a>
                          )}

                          {/* Option text */}
                          <span className="flex-1 text-xs sm:text-sm min-w-0 break-words">{option.text}</span>

                          {/* Your response label */}
                          {isUserResponse && (
                            <span className="text-[10px] sm:text-xs font-medium text-primary-foreground/70 whitespace-nowrap">
                              Your response
                            </span>
                          )}

                          {/* Vote percentage */}
                          <span className={cn(
                            "text-xs sm:text-sm font-medium flex-shrink-0 ml-auto tabular-nums",
                            isSelected || isUserResponse ? "text-primary-foreground" : "text-muted-foreground"
                          )}>
                            {percentage}%
                          </span>
                        </div>
                      )
                    })}
                  </div>
                )}

                {/* Response Count */}
                <div className="text-xs sm:text-sm text-foreground mb-3 sm:mb-4">
                  {totalVotes} {totalVotes === 1 ? 'response' : 'responses'}
                </div>

                {/* Footer Actions */}
                <div className="flex items-center flex-wrap pt-2.5 sm:pt-3 border-t border-border gap-2 sm:gap-3">
                  {poll.status === 'active' && !hasVoted && (
                    <Button
                      size="sm"
                      className="h-8 sm:h-9 text-xs sm:text-sm px-3 sm:px-4"
                      onClick={isRanking ? handleRankingVote : handleVote}
                      disabled={isRanking ? rankedOptions.length === 0 : isMultiSelect ? selectedOptions.length === 0 : !selectedOption}
                    >
                      Submit
                    </Button>
                  )}


                    
                  {poll.status === 'draft' && (
                    <Button
                      size="sm"
                      className="h-9"
                      onClick={handleLaunchPoll}
                    >
                      Launch Poll
                    </Button>
                  )}
                    
                  <div className="relative">
                    {(poll.status === 'active' || poll.status === 'closed') && (poll.isCreator === true || poll.creator === 'You') && (
                      <>
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-9 gap-1 bg-transparent"
                          onClick={() => setShowDropdown(!showDropdown)}
                        >
                          Response details
                          <ChevronDown className="w-3.5 h-3.5" />
                        </Button>
                        
                        {showDropdown && (
                          <div className="absolute bottom-full left-0 mb-1 bg-card border border-border rounded shadow-lg z-10 min-w-[140px] overflow-hidden">
                            {poll.status === 'closed' && (
                              <button
                                onClick={handleReopenPoll}
                                className="w-full px-3 py-2 text-sm text-left hover:bg-muted transition-colors"
                              >
                                Reopen poll
                              </button>
                            )}
                            {poll.status === 'active' && hasVoted && (
                              <button
                                onClick={() => {
                                  setHasVoted(false)
                                  setSelectedOption(null)
                                  setSelectedOptions([])
                                  setPreviousVotedOptions([])
                                  if (isRanking) {
                                    setRankedOptions([...currentOptions])
                                    setActiveRankItem(null)
                                  }
                                  setShowDropdown(false)
                                }}
                                className="w-full px-3 py-2 text-sm text-left hover:bg-muted transition-colors"
                              >
                                {isRanking ? 'Change ranking' : 'Change vote'}
                              </button>
                            )}
                            {poll.status === 'active' && (
                              <button
                                onClick={() => {
                                  setShowDropdown(false)
                                  handleClosePoll()
                                }}
                                className="w-full px-3 py-2 text-sm text-left hover:bg-muted transition-colors"
                              >
                                Close poll
                              </button>
                            )}
                            <button
                              onClick={() => { setShowDropdown(false); setShowDeleteConfirm(true) }}
                              className="w-full px-3 py-2 text-sm text-left hover:bg-muted transition-colors text-destructive"
                            >
                              Delete poll
                            </button>
                          </div>
                        )}
                      </>
                    )}
                  </div>



                </div>
              </div>
            </div>
          </div>
          </div>

          {/* Arrow Connector - Desktop only */}
          <div className="hidden lg:flex items-center justify-center w-12 self-center">
            <div className="flex items-center gap-1 text-muted-foreground">
              <div className="w-8 h-0.5 bg-border" />
              <ArrowRight className="w-5 h-5" />
            </div>
          </div>

          {/* Right: Results Card */}
          <div className="flex-1 w-full lg:max-w-md">
            <div className="bg-card border border-border rounded-lg overflow-hidden shadow-sm">
              {/* Results Header */}
              <div className="flex items-center justify-between px-3 sm:px-4 py-2.5 sm:py-3 border-b border-border">
                <div className="flex items-center gap-2">
                  <TrendingUp className="w-4 h-4 sm:w-5 sm:h-5 text-primary" />
                  <h3 className="font-semibold text-foreground text-sm sm:text-base">Live Results</h3>
                </div>
                {isGrouped && (
                  <span className="text-[10px] sm:text-xs text-muted-foreground bg-muted px-1.5 sm:px-2 py-0.5 sm:py-1 rounded-full">
                    Q{currentGroupIndex + 1} of {totalQuestions}
                  </span>
                )}
              </div>

              {/* Results Content */}
              <div className="p-3 sm:p-4">
                {/* Question being shown */}
                <div className="flex items-start gap-2 mb-3 sm:mb-4">
                  {poll.image && (
                    <button
                      type="button"
                      className="flex-shrink-0 rounded border border-border overflow-hidden focus:outline-none focus:ring-2 focus:ring-primary/50"
                      onClick={() => setFullscreenImageUrl(poll.image || null)}
                    >
                      <img src={poll.image} alt="Question" className="w-8 h-8 object-cover hover:opacity-80 transition-opacity" />
                    </button>
                  )}
                  {!poll.image && poll.link && (
                    <button
                      type="button"
                      onClick={() => openExternalUrl(poll.link)}
                      className="flex-shrink-0 text-xs font-semibold text-red-500 hover:text-red-600 transition-colors underline"
                    >
                      Link
                    </button>
                  )}
                  <p className="text-[11px] sm:text-sm text-muted-foreground break-words min-w-0">
                    {poll.question || poll.title}
                  </p>
                </div>

                {/* Sorted Results */}
                {isRating ? (
                  /* Rating results: symbols with vote indicators */
                  <div className="mb-3 sm:mb-4">
                    <div className="flex items-center justify-center gap-1.5 sm:gap-2 py-3 sm:py-4 flex-wrap">
                      {currentOptions.map((option, idx) => {
                        const percentage = getVotePercentage(option.votes || 0)
                        const hasAnyVotes = (option.votes || 0) > 0
                        const isHighest = leadingOption?.id === option.id && hasAnyVotes
                        const useIcon = isIconSymbol(poll.symbol)
                        const icon = useIcon ? renderRatingSymbol(idx, poll.symbol, 'w-7 h-7 sm:w-9 sm:h-9') : null
                        return (
                          <div key={option.id} className="flex flex-col items-center gap-1">
                            {icon ? (
                              <div className={cn(
                                "flex items-center justify-center transition-all",
                                isHighest ? "scale-110 drop-shadow-lg opacity-100" : hasAnyVotes ? "opacity-80" : "opacity-40"
                              )}>
                                {icon}
                              </div>
                            ) : (
                              <div className={cn(
                                "w-8 h-8 sm:w-10 sm:h-10 rounded-full border-2 flex items-center justify-center text-xs sm:text-sm font-medium transition-all",
                                isHighest
                                  ? "border-primary bg-primary/10 text-primary"
                                  : hasAnyVotes
                                    ? "border-muted-foreground/60 text-foreground"
                                    : "border-muted-foreground/40 text-muted-foreground/60"
                              )}>
                                {option.text}
                              </div>
                            )}
                            <span className={cn(
                              "text-[9px] sm:text-[10px]",
                              isHighest ? "text-primary font-medium" : "text-muted-foreground"
                            )}>
                              {percentage}%
                            </span>
                          </div>
                        )
                      })}
                    </div>
                    <div className="flex items-center justify-center gap-8 sm:gap-12 px-1 mb-2">
                      <span className="text-[10px] sm:text-xs text-muted-foreground">Low</span>
                      <span className="text-[10px] sm:text-xs text-muted-foreground">High</span>
                    </div>
                  </div>
                ) : (
                <div className="space-y-2.5 sm:space-y-3 mb-3 sm:mb-4">
                  {sortedOptions.map((option, index) => {
                    const percentage = getVotePercentage(option.votes || 0)
                    const isLeading = index === 0 && (option.votes || 0) > 0
                    const rankMedal = index === 0 ? '1st' : index === 1 ? '2nd' : index === 2 ? '3rd' : `${index + 1}th`
                    
                    return (
                      <div key={option.id} className="space-y-1 sm:space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 flex-1">
                            {isRanking ? (
                              <span className={cn(
                                "text-[10px] sm:text-xs font-bold flex-shrink-0 w-7 sm:w-8 text-center rounded-full py-0.5",
                                index === 0 && (option.votes || 0) > 0 ? "bg-amber-500/20 text-amber-500" :
                                index === 1 && (option.votes || 0) > 0 ? "bg-muted text-muted-foreground" :
                                index === 2 && (option.votes || 0) > 0 ? "bg-orange-500/20 text-orange-500" :
                                "bg-muted text-muted-foreground"
                              )}>
                                {rankMedal}
                              </span>
                            ) : isLeading ? (
                              <Trophy className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-amber-500 flex-shrink-0" />
                            ) : null}
                            {option.image && (
                              <button
                                type="button"
                                className="flex-shrink-0 rounded border border-border/50 overflow-hidden focus:outline-none focus:ring-2 focus:ring-primary/50"
                                onClick={() => setFullscreenImageUrl(option.image || null)}
                              >
                                <img src={option.image} alt={option.text} className="w-6 h-6 object-cover hover:opacity-90 transition-opacity" />
                              </button>
                            )}
                            {!option.image && option.link && (
                              <button
                                type="button"
                                onClick={() => openExternalUrl(option.link!)}
                                className="flex-shrink-0 text-[10px] sm:text-xs font-semibold text-red-500 hover:text-red-600 transition-colors underline"
                              >
                                Link
                              </button>
                            )}
                            <span className={cn(
                              "text-[11px] sm:text-sm break-words min-w-0",
                              isLeading ? "font-semibold text-foreground" : "text-foreground"
                            )}>
                              {option.text}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5 sm:gap-2 flex-shrink-0">
                            <span className="text-[10px] sm:text-xs text-muted-foreground">
                              {isRanking ? `${option.votes || 0} pts` : `${option.votes || 0} votes`}
                            </span>
                            <span className={cn(
                              "text-xs sm:text-sm font-medium w-10 sm:w-12 text-right",
                              isLeading ? "text-primary" : "text-foreground"
                            )}>
                              {percentage}%
                            </span>
                          </div>
                        </div>
                        
                        {/* Progress Bar */}
                        <div className="h-1.5 sm:h-2 bg-muted rounded-full overflow-hidden">
                          <div 
                            className={cn(
                              "h-full rounded-full transition-all duration-500",
                              index === 0 && isRanking && (option.votes || 0) > 0 ? "bg-amber-500" :
                              isLeading ? "bg-primary" : "bg-muted-foreground/40"
                            )}
                            style={{ width: `${percentage}%` }}
                          />
                        </div>
                      </div>
                    )
                  })}
                </div>
                )}

                {/* Summary Stats */}
                <div className="pt-3 sm:pt-4 border-t border-border">
                  <div className={cn("grid gap-2 sm:gap-4", isRanking ? "grid-cols-3" : "grid-cols-2")}>
                    <div className="bg-muted/50 rounded-lg p-2 sm:p-3">
                      <p className="text-[10px] sm:text-xs text-muted-foreground mb-0.5 sm:mb-1">
                        {isRanking ? 'Responses' : isRating ? 'Total Ratings' : 'Total Responses'}
                      </p>
                      <p className="text-lg sm:text-xl font-bold text-foreground">
                        {isRanking ? poll.totalResponses || 0 : totalVotes}
                      </p>
                    </div>
                    <div className="bg-muted/50 rounded-lg p-2 sm:p-3">
                      <p className="text-[10px] sm:text-xs text-muted-foreground mb-0.5 sm:mb-1">
                        {isRanking ? 'Winner' : isRating ? 'Avg Rating' : 'Leading Choice'}
                      </p>
                      <p className="text-xs sm:text-sm font-semibold text-foreground truncate">
                        {isRating ? (
                          totalVotes > 0
                            ? (currentOptions.reduce((sum, opt) => sum + (Number(opt.text) || 0) * (opt.votes || 0), 0) / totalVotes).toFixed(1)
                            : 'No ratings yet'
                        ) : leadingOption && (leadingOption.votes || 0) > 0 
                          ? leadingOption.text 
                          : 'No votes yet'}
                      </p>
                    </div>
                    {isRanking && (
                      <div className="bg-muted/50 rounded-lg p-2 sm:p-3">
                        <p className="text-[10px] sm:text-xs text-muted-foreground mb-0.5 sm:mb-1">Top Score</p>
                        <p className="text-lg sm:text-xl font-bold text-amber-500">
                          {leadingOption && (leadingOption.votes || 0) > 0 ? `${leadingOption.votes} pts` : '-'}
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Question navigation for grouped polls */}
        {isGrouped && (
          <div className="mt-4 flex items-center justify-center gap-3">
            <button
              onClick={() => handleGroupNav(currentGroupIndex - 1)}
              disabled={currentGroupIndex === 0}
              className={cn(
                "p-1.5 rounded-md border border-border transition-colors",
                currentGroupIndex === 0
                  ? "text-muted-foreground/30 cursor-default"
                  : "text-muted-foreground hover:text-foreground hover:bg-muted"
              )}
              aria-label="Previous question"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="text-sm text-muted-foreground font-medium">
              Question {currentGroupIndex + 1} of {totalQuestions}
            </span>
            <button
              onClick={() => handleGroupNav(currentGroupIndex + 1)}
              disabled={currentGroupIndex === totalQuestions - 1}
              className={cn(
                "p-1.5 rounded-md border border-border transition-colors",
                currentGroupIndex === totalQuestions - 1
                  ? "text-muted-foreground/30 cursor-default"
                  : "text-muted-foreground hover:text-foreground hover:bg-muted"
              )}
              aria-label="Next question"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Share link box */}
        <div className="mt-6 p-3 sm:p-4 bg-muted/50 border border-border rounded-lg">
          <p className="text-xs font-medium text-muted-foreground mb-2">Share this poll — copy the link and send to others:</p>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              readOnly
              value={shareUrl || `https://monday-polls-ten.vercel.app/?pollId=${poll.id}`}
              className="flex-1 min-w-0 px-3 py-2 text-xs sm:text-sm bg-background border border-border rounded-md font-mono text-foreground"
            />
            <Button
              size="sm"
              className="shrink-0 gap-1.5"
              onClick={() => {
                const url = shareUrl || `https://monday-polls-ten.vercel.app/?pollId=${poll.id}`
                navigator.clipboard?.writeText(url).then(() => {
                  setLinkCopied(true)
                  showMondayNotice('Link copied!', 'success')
                  setTimeout(() => setLinkCopied(false), 2000)
                })
              }}
            >
              {linkCopied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {linkCopied ? 'Copied!' : 'Copy link'}
            </Button>
          </div>
          <p className="text-[10px] text-muted-foreground mt-2">Poll ID: <code className="bg-muted px-1 py-0.5 rounded">{poll.id}</code></p>
        </div>
      </div>

      {/* Fullscreen image overlay — portal to escape overflow-hidden parents */}
      {fullscreenImageUrl && typeof document !== 'undefined' && createPortal(
        <div
          className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/90 p-4"
          onClick={() => setFullscreenImageUrl(null)}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => e.key === 'Escape' && setFullscreenImageUrl(null)}
          aria-label="Close"
        >
          <button
            type="button"
            className="absolute top-3 right-3 p-2 rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors"
            onClick={(e) => { e.stopPropagation(); setFullscreenImageUrl(null) }}
            aria-label="Close"
          >
            <X className="w-6 h-6" />
          </button>
          <img
            src={fullscreenImageUrl}
            alt=""
            className="max-w-full max-h-[90vh] w-auto h-auto object-contain rounded"
            onClick={(e) => e.stopPropagation()}
          />
        </div>,
        document.body
      )}
    </div>
  )
}
