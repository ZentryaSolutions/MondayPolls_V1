'use client'

import React from "react"
import { useState } from 'react'
import { createPortal } from 'react-dom'
import { Lock, Users, ChevronDown, ChevronLeft, ChevronRight, Circle, Play, Square, X, CheckCircle2, Clock } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import type { StoredPoll } from '@/lib/poll-store'
import { renderRatingSymbol, isIconSymbol } from '@/lib/rating-symbols'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { isDataUrl } from '@/lib/monday-sdk'

interface PollCardProps {
  poll: StoredPoll
  onLaunch?: (pollId: string) => void
  onClose?: (pollId: string) => void
  onReopen?: (pollId: string) => void
  onExport?: (pollId: string) => void
  onEdit?: (pollId: string) => void
  onDelete?: (pollId: string) => void
  onRemove?: (pollId: string) => void
  onClick?: () => void
  groupPolls?: StoredPoll[] // all polls in the same group
  onViewPoll?: (pollId: string) => void
}

export function PollCard({ poll: initialPoll, onLaunch, onClose, onReopen, onExport, onEdit, onDelete, onRemove, onClick, groupPolls, onViewPoll }: PollCardProps) {
  const [dropdownOpen, setDropdownOpen] = useState(false)
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false)
  const [showRemoveConfirm, setShowRemoveConfirm] = useState(false)
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0)
  const [fullscreenImage, setFullscreenImage] = useState<string | null>(null)

  const handleImageClick = (e: React.MouseEvent, src: string) => {
    e.stopPropagation()
    // Always show in-app overlay — avoids browser blocking data: URLs in new tabs
    // and also avoids the card's overflow-hidden clipping (we use a portal below)
    setFullscreenImage(src)
  }

  // If this is a grouped poll, show the current question based on navigation
  const isGrouped = groupPolls && groupPolls.length > 1
  const poll = isGrouped ? groupPolls[currentQuestionIndex] : initialPoll
  const totalQuestions = isGrouped ? groupPolls.length : 1

  const handleLaunch = (e: React.MouseEvent) => {
    e.stopPropagation()
    setDropdownOpen(false)
    if (isGrouped && groupPolls) {
      groupPolls.forEach(p => onLaunch?.(p.id))
    } else {
      onLaunch?.(poll.id)
    }
  }

  const handleClose = (e: React.MouseEvent) => {
    e.stopPropagation()
    setDropdownOpen(false)
    if (isGrouped && groupPolls) {
      groupPolls.forEach(p => onClose?.(p.id))
    } else {
      onClose?.(poll.id)
    }
  }

  const handleEdit = (e: React.MouseEvent) => {
    e.stopPropagation()
    setDropdownOpen(false)
    onEdit?.(poll.id)
  }

  const handleDelete = (e: React.MouseEvent) => {
    e.stopPropagation()
    setDropdownOpen(false)
    setShowDeleteConfirm(true)
  }

  const confirmDelete = () => {
    setShowDeleteConfirm(false)
    // Delete all polls in the group
    if (isGrouped && groupPolls) {
      groupPolls.forEach(p => onDelete?.(p.id))
    } else {
      onDelete?.(poll.id)
    }
  }

  const handleReopen = (e: React.MouseEvent) => {
    e.stopPropagation()
    setDropdownOpen(false)
    if (isGrouped && groupPolls) {
      groupPolls.forEach(p => onReopen?.(p.id))
    } else {
      onReopen?.(poll.id)
    }
  }

  const handleExport = (e: React.MouseEvent) => {
    e.stopPropagation()
    setDropdownOpen(false)
    onExport?.(poll.id)
  }

  const getStatusColor = () => {
    switch (poll.status) {
      case 'active': return 'bg-red-500'
      case 'draft': return 'bg-amber-500'
      case 'closed': return 'bg-purple-500'
      default: return 'bg-muted-foreground'
    }
  }

  const getStatusBadge = () => {
    switch (poll.status) {
      case 'active':
        return (
          <span className="px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide bg-red-500 text-white rounded flex items-center gap-1">
            <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
            Live
          </span>
        )
      case 'draft':
        return (
          <span className="px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide bg-amber-500 text-white rounded">
            Draft
          </span>
        )
      case 'closed':
        return (
          <span className="px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide bg-purple-500 text-white rounded">
            Closed
          </span>
        )
      default:
        return null
    }
  }

  return (
    <div 
      onClick={() => { if (!showDeleteConfirm && !showRemoveConfirm) { isGrouped ? onViewPoll?.(poll.id) : onClick?.() } }}
      className="bg-card border border-border rounded-lg overflow-hidden cursor-pointer hover-lift active:scale-[0.99] transition-all duration-200 flex flex-col h-full touch-manipulation"
    >
      {/* Colored top border */}
      <div className={cn("h-0.5", getStatusColor())} />
      
      {/* Header */}
      <div className="flex items-center justify-between px-2 sm:px-3 py-1.5 border-b border-border">
        <div className="flex items-center gap-2">
          {/* Status badge */}
          {getStatusBadge()}
          {/* Response count at top for non-draft */}
          {poll.status !== 'draft' && (
            <span className="text-[10px] text-muted-foreground">
              {poll.totalResponses ?? 0} {poll.totalResponses === 1 ? 'response' : 'responses'}
            </span>
          )}
          {/* Info text */}
          <span className="text-[10px] text-muted-foreground hidden sm:inline">
            Poll: Names not recorded | Results shared
          </span>
          
          {/* Privacy indicator */}
          <div className="flex items-center gap-1 text-muted-foreground">
            {poll.audience ? (
              <>
                <Users className="w-2.5 h-2.5" />
                <span className="text-[10px]">Shared</span>
              </>
            ) : (
              <>
                <Lock className="w-2.5 h-2.5" />
                <span className="text-[10px]">Only you</span>
              </>
            )}
          </div>
        </div>
        
        {/* Logo */}
        <img src="/logo.png" alt="Polls" className="w-6 h-6 rounded-full object-cover" />
      </div>
      
      {/* Content */}
      <div className="px-2 sm:px-3 py-2 flex-1">
        {/* Question */}
        <div className="flex items-start gap-2 mb-1.5 sm:mb-2">
          {poll.image && (
            <button onClick={(e) => handleImageClick(e, poll.image!)} className="flex-shrink-0 cursor-zoom-in">
              <img src={poll.image} alt="Question" className="w-8 h-8 object-cover rounded border border-border hover:opacity-80 transition-opacity" />
            </button>
          )}
          {!poll.image && poll.link && (
            <a href={poll.link} target="_blank" rel="noopener noreferrer" onClick={e => e.stopPropagation()} className="flex-shrink-0 text-[10px] sm:text-xs font-semibold text-red-500 hover:text-red-600 transition-colors underline">
              Link
            </a>
          )}
          <h3 className="text-[11px] sm:text-sm font-semibold text-foreground break-words">
            {poll.question || poll.title}
          </h3>
        </div>
        
        {/* Options preview - type-specific rendering */}
        {poll.type === 'rating' ? (
          /* Rating: horizontal symbols */
          <div>
            <div className="flex items-center justify-center gap-1.5 sm:gap-2 py-2">
              {(poll.options || []).map((option, idx) => {
                const icon = isIconSymbol(poll.symbol) ? renderRatingSymbol(idx, poll.symbol, 'w-6 h-6 sm:w-7 sm:h-7') : null
                return icon ? (
                  <div key={option.id} className="flex items-center justify-center">
                    {icon}
                  </div>
                ) : (
                  <div
                    key={option.id}
                    className="w-7 h-7 sm:w-8 sm:h-8 rounded-full border-2 border-muted-foreground/60 flex items-center justify-center text-[10px] sm:text-xs font-medium text-muted-foreground"
                  >
                    {option.text}
                  </div>
                )
              })}
            </div>
            <div className="flex items-center justify-between px-0.5 max-w-[140px] sm:max-w-[180px] mx-auto">
              <span className="text-[9px] sm:text-[10px] text-muted-foreground">Low</span>
              <span className="text-[9px] sm:text-[10px] text-muted-foreground">High</span>
            </div>
          </div>
        ) : poll.type === 'ranking' ? (
          /* Ranking: numbered items with drag handle dots */
          <div className="space-y-0.5">
            {(poll.options || []).slice(0, 4).map((option, idx) => (
              <div key={option.id} className="flex items-center gap-1.5 sm:gap-2 px-1.5 py-1 rounded bg-muted/60">
                {/* 6-dot drag handle */}
                <div className="flex-shrink-0 grid grid-cols-2 gap-[2px]">
                  <div className="w-[3px] h-[3px] rounded-full bg-muted-foreground/50" />
                  <div className="w-[3px] h-[3px] rounded-full bg-muted-foreground/50" />
                  <div className="w-[3px] h-[3px] rounded-full bg-muted-foreground/50" />
                  <div className="w-[3px] h-[3px] rounded-full bg-muted-foreground/50" />
                  <div className="w-[3px] h-[3px] rounded-full bg-muted-foreground/50" />
                  <div className="w-[3px] h-[3px] rounded-full bg-muted-foreground/50" />
                </div>
                <span className="text-[10px] sm:text-xs font-semibold text-muted-foreground w-3 text-center flex-shrink-0">{idx + 1}</span>
                {option.image && (
                  <button onClick={(e) => handleImageClick(e, option.image!)} className="flex-shrink-0 cursor-zoom-in">
                    <img src={option.image} alt={option.text} className="w-6 h-6 object-cover rounded border border-border hover:opacity-80 transition-opacity" />
                  </button>
                )}
                {!option.image && option.link && (
                  <a href={option.link} target="_blank" rel="noopener noreferrer" onClick={e => e.stopPropagation()} className="flex-shrink-0 text-[10px] font-semibold text-red-500 hover:text-red-600 transition-colors underline">
                    Link
                  </a>
                )}
                <span className="text-[10px] sm:text-xs text-foreground break-words min-w-0 flex-1">{option.text}</span>
                {poll.status !== 'draft' && (option.votes || 0) > 0 && (
                  <span className="text-[10px] text-muted-foreground ml-auto flex-shrink-0">{option.votes}</span>
                )}
              </div>
            ))}
            {(poll.options || []).length > 4 && (
              <span className="text-[10px] text-muted-foreground pl-5">
                +{poll.options.length - 4} more options
              </span>
            )}
          </div>
        ) : (
          /* Multiple choice: radio circles */
          <div className="space-y-0.5">
            {(poll.options || []).slice(0, 4).map((option) => (
              <div key={option.id} className="flex items-center gap-1.5 sm:gap-2 px-1.5 py-1 rounded bg-muted/60">
                <Circle className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-muted-foreground/70 flex-shrink-0" />
                {option.image && (
                  <button onClick={(e) => handleImageClick(e, option.image!)} className="flex-shrink-0 cursor-zoom-in">
                    <img src={option.image} alt={option.text} className="w-6 h-6 object-cover rounded border border-border hover:opacity-80 transition-opacity" />
                  </button>
                )}
                {!option.image && option.link && (
                  <a href={option.link} target="_blank" rel="noopener noreferrer" onClick={e => e.stopPropagation()} className="flex-shrink-0 text-[10px] font-semibold text-red-500 hover:text-red-600 transition-colors underline">
                    Link
                  </a>
                )}
                <span className="text-[10px] sm:text-xs text-foreground break-words min-w-0 flex-1">{option.text}</span>
                {poll.status !== 'draft' && (option.votes || 0) > 0 && (
                  <span className="text-[10px] text-muted-foreground ml-auto flex-shrink-0">
                    {option.votes}
                  </span>
                )}
              </div>
            ))}
            {(poll.options || []).length > 4 && (
              <span className="text-[10px] text-muted-foreground pl-4 sm:pl-5">
                +{poll.options.length - 4} more options
              </span>
            )}
          </div>
        )}

        {/* Response count + submission status for active/closed polls */}
        {poll.status !== 'draft' && (
          <div className="flex items-center gap-2 mt-1.5 sm:mt-2">
            <span className="text-[10px] text-muted-foreground">
              {poll.totalResponses || 0} responses
            </span>
            {poll.isParticipant && poll.creator !== 'You' && (
              poll.hasSubmitted ? (
                <span className="inline-flex items-center gap-1 text-[10px] font-medium text-green-600 dark:text-green-400 bg-green-500/10 px-1.5 py-0.5 rounded-full">
                  <CheckCircle2 className="w-2.5 h-2.5" />
                  Submitted
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-[10px] font-medium text-amber-600 dark:text-amber-400 bg-amber-500/10 px-1.5 py-0.5 rounded-full">
                  <Clock className="w-2.5 h-2.5" />
                  Unopened
                </span>
              )
            )}
          </div>
        )}
      </div>
      
      {/* Question navigation for grouped polls */}
      {isGrouped && (
        <div className="px-2 sm:px-3 py-1.5 flex items-center justify-between border-t border-border">
          <button
            onClick={(e) => { e.stopPropagation(); setCurrentQuestionIndex(Math.max(0, currentQuestionIndex - 1)) }}
            disabled={currentQuestionIndex === 0}
            className={cn("p-0.5 rounded transition-colors", currentQuestionIndex === 0 ? "text-muted-foreground/30 cursor-default" : "text-muted-foreground hover:text-foreground hover:bg-muted")}
            aria-label="Previous question"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="text-[10px] sm:text-xs text-muted-foreground font-medium">
            Question {currentQuestionIndex + 1} of {totalQuestions}
          </span>
          <button
            onClick={(e) => { e.stopPropagation(); setCurrentQuestionIndex(Math.min(totalQuestions - 1, currentQuestionIndex + 1)) }}
            disabled={currentQuestionIndex === totalQuestions - 1}
            className={cn("p-0.5 rounded transition-colors", currentQuestionIndex === totalQuestions - 1 ? "text-muted-foreground/30 cursor-default" : "text-muted-foreground hover:text-foreground hover:bg-muted")}
            aria-label="Next question"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Footer */}
      <div className="px-2 sm:px-3 py-1.5 sm:py-2 flex items-center justify-between border-t border-border gap-2">
        <div className="relative inline-block">
          {poll.status === 'draft' && (
            <>
              <Button
                variant="outline"
                size="sm"
                className="h-7 px-3 text-xs font-medium bg-transparent gap-1"
                onClick={(e) => {
                  e.stopPropagation()
                  setDropdownOpen(!dropdownOpen)
                }}
              >
                Launch
                <ChevronDown className="w-3 h-3" />
              </Button>
              
              {dropdownOpen && (
                <div className="absolute bottom-full left-0 mb-1 bg-card border border-border rounded shadow-lg z-10 min-w-[110px] overflow-hidden">
                  <button
                    onClick={handleLaunch}
                    className="w-full px-2.5 py-1.5 text-xs text-left hover:bg-muted transition-colors"
                  >
                    Launch now
                  </button>
                  <button
                    onClick={handleEdit}
                    className="w-full px-2.5 py-1.5 text-xs text-left hover:bg-muted transition-colors"
                  >
                    Edit poll
                  </button>
                  <button
                    onClick={handleDelete}
                    className="w-full px-2.5 py-1.5 text-xs text-left hover:bg-muted transition-colors text-destructive"
                  >
                    Delete poll
                  </button>
                </div>
              )}
            </>
          )}

          {poll.isParticipant && poll.creator !== 'You' && poll.status === 'active' && !poll.hasSubmitted && (
            <Button
              size="sm"
              className="h-7 px-3 text-xs font-medium"
              onClick={(e) => { e.stopPropagation(); onClick?.() }}
            >
              Vote now
            </Button>
          )}

          {(poll.status === 'active' || poll.status === 'closed') && (poll.isCreator === true || poll.creator === 'You') && (
            <>
              <Button
                variant="outline"
                size="sm"
                className="h-7 px-3 text-xs font-medium bg-transparent gap-1"
                onClick={(e) => {
                  e.stopPropagation()
                  setDropdownOpen(!dropdownOpen)
                }}
              >
                Response details
                <ChevronDown className="w-3 h-3" />
              </Button>
              
              {dropdownOpen && (
                <div className="absolute bottom-full left-0 mb-1 bg-card border border-border rounded shadow-lg z-10 min-w-[130px] overflow-hidden">
                  {poll.status === 'closed' && (
                    <button
                      onClick={handleReopen}
                      className="w-full px-2.5 py-1.5 text-xs text-left hover:bg-muted transition-colors"
                    >
                      Reopen poll
                    </button>
                  )}
                  {poll.status === 'active' && (
                    <button
                      onClick={handleClose}
                      className="w-full px-2.5 py-1.5 text-xs text-left hover:bg-muted transition-colors"
                    >
                      Close poll
                    </button>
                  )}
                  <button
                    onClick={handleDelete}
                    className="w-full px-2.5 py-1.5 text-xs text-left hover:bg-muted transition-colors text-destructive"
                  >
                    Delete poll
                  </button>
                </div>
              )}
            </>
          )}
        </div>

        {/* Date */}
        <span className="text-[10px] text-muted-foreground">
          {new Date(poll.createdAt).toLocaleDateString('en-US', {
            month: 'short',
            day: 'numeric',
          })}
        </span>
      </div>

      <ConfirmDialog
        open={showDeleteConfirm}
        title="Delete Poll"
        message="Are you sure you want to delete this poll? This action cannot be undone."
        confirmLabel="Delete"
        cancelLabel="Cancel"
        variant="destructive"
        onConfirm={confirmDelete}
        onCancel={() => setShowDeleteConfirm(false)}
      />
      <ConfirmDialog
        open={showRemoveConfirm}
        title="Remove Poll"
        message="Are you sure you want to remove this poll? This action cannot be undone."
        confirmLabel="Remove"
        cancelLabel="Cancel"
        variant="destructive"
        onConfirm={() => { setShowRemoveConfirm(false); if (isGrouped && groupPolls) { groupPolls.forEach(p => onRemove?.(p.id)) } else { onRemove?.(poll.id) } }}
        onCancel={() => setShowRemoveConfirm(false)}
      />

      {/* Fullscreen image overlay — rendered via portal to escape overflow-hidden */}
      {fullscreenImage && typeof document !== 'undefined' && createPortal(
        <div
          className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/90 backdrop-blur-sm"
          onClick={() => setFullscreenImage(null)}
        >
          <button
            className="absolute top-3 right-3 text-white bg-black/50 rounded-full p-1.5 hover:bg-black/80 transition-colors"
            onClick={() => setFullscreenImage(null)}
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={fullscreenImage}
            alt="Full size"
            className="max-w-[90vw] max-h-[90vh] object-contain rounded-lg shadow-2xl"
            onClick={e => e.stopPropagation()}
          />
        </div>,
        document.body
      )}
    </div>
  )
}
