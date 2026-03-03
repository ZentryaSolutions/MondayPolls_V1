'use client'

import { cn } from "@/lib/utils"
import { PollFooterSection } from '@/components/poll-footer-section'

import { useState } from 'react'
import { Trash2, ChevronUp, Plus, X, Settings } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { Poll } from '@/lib/types'
import { addPoll } from '@/lib/poll-store'
import { showPollLaunchedNotice, showMondayNotice } from '@/lib/monday-sdk'

interface RatingPollProps {
  poll?: Poll | null
  onBack: () => void
  onClose?: () => void
  onLaunch?: () => void
  onSaveDraft?: () => void
  onChangePollType?: (type: 'multiple-choice' | 'rating' | 'ranking') => void
  onViewResults?: () => void
}

type SymbolType = 'number' | 'star' | 'heart'

export function RatingPoll({ onBack, onClose, onLaunch, onSaveDraft, onChangePollType }: RatingPollProps) {
  const [questions, setQuestions] = useState([
    { id: '1', text: 'How easy do you think it is to use Planner?', level1Label: '', level5Label: '', levels: 5 }
  ])
  const [showPollTypeDropdown, setShowPollTypeDropdown] = useState<string | null>(null)
  const [symbol, setSymbol] = useState<SymbolType>('number')
  const [recordNames, setRecordNames] = useState(false)
  const [shareResults, setShareResults] = useState(true)
  const [showLevelsDropdown, setShowLevelsDropdown] = useState<string | null>(null)
  const [showSymbolDropdown, setShowSymbolDropdown] = useState(false)
  const [showAddQuestionDropdown, setShowAddQuestionDropdown] = useState(false)
  const [isSaving, setIsSaving] = useState(false)

  const handleLaunch = async () => {
    setIsSaving(true)
    for (const q of questions) {
      const ratingOptions = Array.from({ length: q.levels }, (_, i) => ({
        id: String(i + 1),
        text: String(i + 1),
        votes: 0,
      }))
      await addPoll({
        title: q.text,
        question: q.text,
        type: 'rating' as const,
        status: 'active' as const,
        creator: 'You',
        options: ratingOptions,
      })
    }
    await showPollLaunchedNotice('', questions.map(q => q.text).join(','))
    setIsSaving(false)
    onLaunch?.()
    onClose?.()
  }

  const handleSaveDraft = async () => {
    setIsSaving(true)
    for (const q of questions) {
      const ratingOptions = Array.from({ length: q.levels }, (_, i) => ({
        id: String(i + 1),
        text: String(i + 1),
        votes: 0,
      }))
      await addPoll({
        title: q.text,
        question: q.text,
        type: 'rating' as const,
        status: 'draft' as const,
        creator: 'You',
        options: ratingOptions,
      })
    }
    await showMondayNotice('Poll saved as draft', 'info')
    setIsSaving(false)
    onSaveDraft?.()
    onClose?.()
  }

  const addQuestion = () => {
    if (questions.length >= 10) return
    setQuestions(prev => [
      ...prev,
      { id: String(Date.now()), text: '', level1Label: '', level5Label: '', levels: 5 }
    ])
  }

  const updateQuestion = (id: string, field: string, value: string | number) => {
    setQuestions(prev =>
      prev.map(q => (q.id === id ? { ...q, [field]: value } : q))
    )
  }

  const deleteQuestion = (id: string) => {
    if (questions.length > 1) {
      setQuestions(prev => prev.filter(q => q.id !== id))
    }
  }

  const renderSymbol = (index: number, levels: number) => {
    if (symbol === 'number') {
      return (
        <div className="w-7 h-7 rounded-full border-2 border-muted-foreground/40 flex items-center justify-center text-sm text-muted-foreground">
          {index + 1}
        </div>
      )
    } else if (symbol === 'star') {
      return (
        <svg className="w-7 h-7 text-amber-400" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={1.5}>
          <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
        </svg>
      )
    } else {
      return (
        <svg className="w-7 h-7 text-red-400" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={1.5}>
          <path d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z" />
        </svg>
      )
    }
  }

  return (
    <div className="bg-card rounded-lg shadow-lg w-full max-w-lg mx-auto border border-border">
      {/* Header */}
      <div className="flex items-center justify-between p-3 sm:p-4 border-b border-border">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 sm:w-8 sm:h-8 bg-primary/10 rounded flex items-center justify-center">
            <svg className="w-4 h-4 sm:w-5 sm:h-5 text-primary" viewBox="0 0 24 24" fill="currentColor">
              <rect x="4" y="14" width="4" height="6" rx="1" />
              <rect x="10" y="10" width="4" height="10" rx="1" />
              <rect x="16" y="6" width="4" height="14" rx="1" />
            </svg>
          </div>
          <span className="font-semibold text-foreground text-sm sm:text-base">Polls</span>
        </div>
        <button
          onClick={onClose || onBack}
          className="text-muted-foreground hover:text-foreground transition-colors p-1"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Content */}
      <div>
        {questions.map((question, index) => (
          <div key={question.id} className="border-b border-border bg-card">
            {index > 0 && <div className="h-2 bg-muted/30" />}
            {/* Question Type Header */}
            <div className="flex items-center justify-between px-3 sm:px-4 py-2 border-b border-border bg-muted/20">
              <div className="relative">
                <button
                  onClick={() => setShowPollTypeDropdown(showPollTypeDropdown === question.id ? null : question.id)}
                  className="flex items-center gap-2 text-sm text-foreground hover:text-primary transition-colors"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={1.5}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M14 9V5a3 3 0 00-3-3l-4 9v11h11.28a2 2 0 002-1.7l1.38-9a2 2 0 00-2-2.3zM7 22H4a2 2 0 01-2-2v-7a2 2 0 012-2h3" />
                  </svg>
                  Rating
                  <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                  </svg>
                </button>
                
                {showPollTypeDropdown === question.id && (
                  <div className="absolute bottom-full left-0 mb-1 bg-card border border-border rounded-lg shadow-lg z-20 min-w-[160px] overflow-hidden">
                    <button
                      onClick={() => {
                        setShowPollTypeDropdown(null)
                        onChangePollType?.('multiple-choice')
                      }}
                      className="w-full px-3 py-2 text-sm text-left hover:bg-muted transition-colors flex items-center gap-2"
                    >
                      <div className="w-3 h-3 rounded-full border-[3px] border-primary" />
                      Multiple Choice
                    </button>
                    <button
                      onClick={() => setShowPollTypeDropdown(null)}
                      className="w-full px-3 py-2 text-sm text-left hover:bg-muted transition-colors flex items-center gap-2 bg-primary/10"
                    >
                      <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={1.5}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M14 9V5a3 3 0 00-3-3l-4 9v11h11.28a2 2 0 002-1.7l1.38-9a2 2 0 00-2-2.3zM7 22H4a2 2 0 01-2-2v-7a2 2 0 012-2h3" />
                      </svg>
                      Rating
                    </button>
                    <button
                      onClick={() => {
                        setShowPollTypeDropdown(null)
                        onChangePollType?.('ranking')
                      }}
                      className="w-full px-3 py-2 text-sm text-left hover:bg-muted transition-colors flex items-center gap-2"
                    >
                      <svg className="w-3 h-3 text-primary" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2">
                        <path d="M4 6h16M4 12h16M4 18h16" />
                      </svg>
                      Ranking
                    </button>
                  </div>
                )}
              </div>

              <div className="flex items-center gap-1">
                <button
                  onClick={() => deleteQuestion(question.id)}
                  className="p-1.5 text-muted-foreground hover:text-foreground hover:bg-muted rounded transition-colors"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
                <button className="p-1.5 text-muted-foreground hover:text-foreground hover:bg-muted rounded transition-colors">
                  <ChevronUp className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Question Content */}
            <div className="px-3 sm:px-4 py-4 overflow-hidden">
              <div className="flex items-start gap-2 mb-4">
                <span className="text-sm text-foreground font-medium mt-0.5">{index + 1}.</span>
                <input
                  type="text"
                  value={question.text}
                  onChange={(e) => updateQuestion(question.id, 'text', e.target.value)}
                  placeholder="Enter your question"
                  className="flex-1 text-sm text-foreground bg-transparent border-none focus:outline-none"
                />
                <button className="p-1 text-muted-foreground hover:text-foreground hover:bg-muted rounded transition-colors">
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                  </svg>
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2 mb-4 ml-4">
                {Array.from({ length: question.levels }).map((_, i) => (
                  <div key={i}>
                    {renderSymbol(i, question.levels)}
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-4 sm:gap-6 mb-4 ml-4">
                <div className="flex items-center gap-2">
                  <span className="text-sm text-foreground">Levels:</span>
                  <div className="relative">
                    <button
                      onClick={() => setShowLevelsDropdown(showLevelsDropdown === question.id ? null : question.id)}
                      className="flex items-center gap-2 bg-muted border border-border rounded px-3 py-1.5 text-sm text-foreground hover:border-primary/50 transition-colors min-w-[60px] justify-between"
                    >
                      {question.levels}
                      <svg className="w-3 h-3 text-muted-foreground" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                      </svg>
                    </button>
                    {showLevelsDropdown === question.id && (
                      <div className="absolute bottom-full left-0 mb-1 bg-card border border-border rounded shadow-lg z-10 min-w-[60px] overflow-hidden">
                        {[2, 3, 4, 5, 6, 7, 8, 9, 10].map((num) => (
                          <button
                            key={num}
                            onClick={() => {
                              updateQuestion(question.id, 'levels', num)
                              setShowLevelsDropdown(null)
                            }}
                            className={`w-full px-3 py-1.5 text-sm text-left hover:bg-muted transition-colors ${question.levels === num ? 'bg-primary/10' : ''}`}
                          >
                            {num}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-sm text-foreground">Symbol:</span>
                  <div className="relative">
                    <button
                      onClick={() => setShowSymbolDropdown(!showSymbolDropdown)}
                      className="flex items-center gap-2 bg-muted border border-border rounded px-3 py-1.5 text-sm text-foreground hover:border-primary/50 transition-colors min-w-[100px] justify-between"
                    >
                      <div className="flex items-center gap-1.5">
                        {symbol === 'number' && (
                          <div className="w-4 h-4 rounded-full border border-muted-foreground flex items-center justify-center text-[10px]">1</div>
                        )}
                        {symbol === 'star' && (
                          <svg className="w-4 h-4 text-amber-400" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={1.5}>
                            <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
                          </svg>
                        )}
                        {symbol === 'heart' && (
                          <svg className="w-4 h-4 text-red-400" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={1.5}>
                            <path d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z" />
                          </svg>
                        )}
                        <span className="capitalize">{symbol}</span>
                      </div>
                      <svg className="w-3 h-3 text-muted-foreground" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                      </svg>
                    </button>
                    {showSymbolDropdown && (
                      <div className="absolute bottom-full left-0 mb-1 bg-card border border-border rounded shadow-lg z-10 min-w-[100px] overflow-hidden">
                        <button
                          onClick={() => { setSymbol('number'); setShowSymbolDropdown(false) }}
                          className={`w-full px-3 py-1.5 text-sm text-left hover:bg-muted transition-colors flex items-center gap-2 ${symbol === 'number' ? 'bg-primary/10' : ''}`}
                        >
                          <div className="w-4 h-4 rounded-full border border-muted-foreground flex items-center justify-center text-[10px]">1</div>
                          Number
                        </button>
                        <button
                          onClick={() => { setSymbol('star'); setShowSymbolDropdown(false) }}
                          className={`w-full px-3 py-1.5 text-sm text-left hover:bg-muted transition-colors flex items-center gap-2 ${symbol === 'star' ? 'bg-primary/10' : ''}`}
                        >
                          <svg className="w-4 h-4 text-amber-400" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={1.5}>
                            <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
                          </svg>
                          Star
                        </button>
                        <button
                          onClick={() => { setSymbol('heart'); setShowSymbolDropdown(false) }}
                          className={`w-full px-3 py-1.5 text-sm text-left hover:bg-muted transition-colors flex items-center gap-2 ${symbol === 'heart' ? 'bg-primary/10' : ''}`}
                        >
                          <svg className="w-4 h-4 text-red-400" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={1.5}>
                            <path d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z" />
                          </svg>
                          Heart
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <div className="space-y-3 ml-4">
                <div className="flex items-center gap-3">
                  <span className="text-sm text-foreground w-14">Level 1:</span>
                  <input
                    type="text"
                    value={question.level1Label}
                    onChange={(e) => updateQuestion(question.id, 'level1Label', e.target.value)}
                    placeholder="Input a label (optional)"
                    className="flex-1 text-sm text-foreground bg-muted/50 border border-border rounded px-3 py-1.5 placeholder:text-muted-foreground focus:outline-none focus:border-primary/50 transition-colors"
                  />
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-sm text-foreground w-14">Level {question.levels}:</span>
                  <input
                    type="text"
                    value={question.level5Label}
                    onChange={(e) => updateQuestion(question.id, 'level5Label', e.target.value)}
                    placeholder="Input a label (optional)"
                    className="flex-1 text-sm text-foreground bg-muted/50 border border-border rounded px-3 py-1.5 placeholder:text-muted-foreground focus:outline-none focus:border-primary/50 transition-colors"
                  />
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Footer Section */}
      <PollFooterSection
        questionsCount={questions.length}
        onAddQuestion={addQuestion}
        recordNames={recordNames}
        onRecordNamesChange={setRecordNames}
        shareResults={shareResults}
        onShareResultsChange={setShareResults}
        onLaunch={handleLaunch}
        onSaveDraft={handleSaveDraft}
        isSaving={isSaving}
        isLaunchDisabled={questions.some(q => !q.text.trim())}
        isSaveDisabled={questions.some(q => !q.text.trim())}
      />
    </div>
  )
}
