'use client'

import { X, Users, TrendingUp, Star } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import type { Poll } from '@/lib/types'

interface ResultsPanelProps {
  poll: Poll
  isOpen: boolean
  onClose: () => void
}

export function ResultsPanel({ poll, isOpen, onClose }: ResultsPanelProps) {
  return (
    <>
      {isOpen && (
        <div 
          className="fixed inset-0 bg-foreground/10 z-40"
          onClick={onClose}
        />
      )}
      
      <div className={cn(
        'fixed top-0 right-0 h-full w-96 bg-card border-l border-border shadow-xl z-50 transition-transform duration-300 ease-out',
        isOpen ? 'translate-x-0' : 'translate-x-full'
      )}>
        <div className="flex flex-col h-full">
          <div className="flex items-center justify-between p-4 border-b border-border">
            <div>
              <h2 className="text-sm font-semibold text-foreground">Poll Results</h2>
              <p className="text-xs text-muted-foreground">{poll.totalResponses} responses</p>
            </div>
            <Button variant="ghost" size="icon" className="h-7 w-7" onClick={onClose}>
              <X className="w-4 h-4" />
            </Button>
          </div>
          
          <div className="flex-1 overflow-auto p-4">
            <div className="mb-4">
              <h3 className="text-sm font-medium text-foreground mb-1">{poll.title}</h3>
              {poll.description && (
                <p className="text-xs text-muted-foreground">{poll.description}</p>
              )}
            </div>
            
            <div className="flex items-center gap-2 mb-4 p-3 rounded bg-muted/50">
              <Users className="w-4 h-4 text-muted-foreground" />
              <span className="text-sm text-foreground font-medium">{poll.totalResponses}</span>
              <span className="text-xs text-muted-foreground">total responses</span>
            </div>

            {poll.type === 'multiple-choice' && poll.options && (
              <MultipleChoiceResults options={poll.options} total={poll.totalResponses} />
            )}

            {poll.type === 'rating' && poll.ratingOptions && (
              <RatingResults options={poll.ratingOptions} maxRating={poll.maxRating || 5} />
            )}

            {poll.type === 'ranking' && poll.rankingOptions && (
              <RankingResults options={poll.rankingOptions} />
            )}
          </div>
          

        </div>
      </div>
    </>
  )
}

function MultipleChoiceResults({ options, total }: { options: { id: string; text: string; votes: number }[]; total: number }) {
  const maxVotes = Math.max(...options.map(o => o.votes))
  
  return (
    <div className="space-y-3">
      <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Response Breakdown</h4>
      
      {options.map((option) => {
        const percentage = total > 0 ? Math.round((option.votes / total) * 100) : 0
        const isWinner = option.votes === maxVotes && maxVotes > 0
        
        return (
          <div key={option.id} className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className={cn(
                'text-sm',
                isWinner ? 'font-medium text-foreground' : 'text-foreground'
              )}>
                {option.text}
                {isWinner && <TrendingUp className="w-3 h-3 inline ml-1.5 text-primary" />}
              </span>
              <span className="text-xs text-muted-foreground">{option.votes} votes</span>
            </div>
            <div className="h-2 bg-muted rounded-full overflow-hidden">
              <div 
                className={cn(
                  'h-full rounded-full transition-all duration-500',
                  isWinner ? 'bg-primary' : 'bg-muted-foreground/40'
                )}
                style={{ width: `${percentage}%` }}
              />
            </div>
            <p className="text-[10px] text-muted-foreground">{percentage}%</p>
          </div>
        )
      })}
    </div>
  )
}

function RatingResults({ options, maxRating }: { options: { id: string; label: string; averageRating: number }[]; maxRating: number }) {
  return (
    <div className="space-y-3">
      <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Average Ratings</h4>
      
      {options.map((option) => (
        <div key={option.id} className="p-3 rounded border border-border bg-secondary/20">
          <div className="flex items-center justify-between mb-2">
            <span className="text-sm font-medium text-foreground">{option.label}</span>
            <span className="text-xs text-muted-foreground">{option.averageRating.toFixed(1)} / {maxRating}</span>
          </div>
          
          <div className="flex items-center gap-1">
            {Array.from({ length: maxRating }).map((_, i) => {
              const filled = i < Math.floor(option.averageRating)
              const partial = i === Math.floor(option.averageRating) && option.averageRating % 1 > 0
              
              return (
                <Star
                  key={i}
                  className={cn(
                    'w-4 h-4',
                    filled ? 'fill-amber-400 text-amber-400' : 
                    partial ? 'fill-amber-400/50 text-amber-400' : 
                    'fill-transparent text-muted-foreground/50'
                  )}
                />
              )
            })}
          </div>
          
          <div className="mt-2 h-1.5 bg-muted rounded-full overflow-hidden">
            <div 
              className="h-full bg-amber-400 rounded-full transition-all duration-500"
              style={{ width: `${(option.averageRating / maxRating) * 100}%` }}
            />
          </div>
        </div>
      ))}
    </div>
  )
}

function RankingResults({ options }: { options: { id: string; text: string; averageRank: number; totalResponses: number }[] }) {
  const sortedOptions = [...options].sort((a, b) => a.averageRank - b.averageRank)
  const maxRank = options.length
  
  return (
    <div className="space-y-3">
      <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Ranking Results</h4>
      <p className="text-xs text-muted-foreground mb-2">Lower average rank = Higher priority</p>
      
      {sortedOptions.map((option, index) => {
        const score = ((maxRank - option.averageRank + 1) / maxRank) * 100
        
        return (
          <div key={option.id} className="p-3 rounded border border-border bg-secondary/20">
            <div className="flex items-center gap-3 mb-2">
              <div className={cn(
                'w-6 h-6 rounded flex items-center justify-center text-xs font-semibold flex-shrink-0',
                index === 0 ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground'
              )}>
                {index + 1}
              </div>
              <span className="text-sm font-medium text-foreground flex-1">{option.text}</span>
            </div>
            
            <div className="flex items-center justify-between text-xs text-muted-foreground mb-1.5">
              <span>Avg. rank: {option.averageRank.toFixed(1)}</span>
              <span>{option.totalResponses} responses</span>
            </div>
            
            <div className="h-1.5 bg-muted rounded-full overflow-hidden">
              <div 
                className={cn(
                  'h-full rounded-full transition-all duration-500',
                  index === 0 ? 'bg-primary' : 'bg-muted-foreground/40'
                )}
                style={{ width: `${score}%` }}
              />
            </div>
          </div>
        )
      })}
    </div>
  )
}
