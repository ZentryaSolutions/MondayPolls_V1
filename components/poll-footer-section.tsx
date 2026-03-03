"use client"

import { useState, useRef, useEffect } from "react"
import { Plus, Settings } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

interface PollFooterSectionProps {
  questionsCount: number
  maxQuestions?: number
  onAddQuestion: (type: 'multiple-choice' | 'rating' | 'ranking') => void
  recordNames: boolean
  onRecordNamesChange: (val: boolean) => void
  shareResults: boolean
  onShareResultsChange: (val: boolean) => void
  onLaunch: () => void
  onSaveDraft: () => void
  isSaving: boolean
  isLaunchDisabled?: boolean
  isSaveDisabled?: boolean
}

export function PollFooterSection({
  questionsCount,
  maxQuestions = 10,
  onAddQuestion,
  recordNames,
  onRecordNamesChange,
  shareResults,
  onShareResultsChange,
  onLaunch,
  onSaveDraft,
  isSaving,
  isLaunchDisabled = false,
  isSaveDisabled = false,
}: PollFooterSectionProps) {
  const atMax = questionsCount >= maxQuestions
  const [showDropdown, setShowDropdown] = useState(false)
  const dropdownRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setShowDropdown(false)
      }
    }
    if (showDropdown) {
      document.addEventListener("mousedown", handleClickOutside)
    }
    return () => document.removeEventListener("mousedown", handleClickOutside)
  }, [showDropdown])

  return (
    <div>
      <div className="px-4 py-3 border-t border-border">
        <div className="relative" ref={dropdownRef}>
          <button
            type="button"
            onClick={() => { if (!atMax) setShowDropdown(prev => !prev) }}
            disabled={atMax}
            className={cn(
              "flex items-center gap-1.5 text-sm transition-colors",
              atMax
                ? "text-muted-foreground cursor-not-allowed"
                : "text-emerald-500 hover:text-emerald-600"
            )}
          >
            <div
              className={cn(
                "w-5 h-5 rounded-full flex items-center justify-center",
                atMax ? "bg-muted-foreground" : "bg-emerald-500"
              )}
            >
              <Plus className="w-3 h-3 text-white" />
            </div>
            <span>{"Add question"}{atMax ? " (max 10)" : ""}</span>
          </button>

          {showDropdown && (
            <div className="absolute bottom-full left-0 mb-1 bg-card border border-border rounded-lg shadow-lg z-20 min-w-[180px] overflow-hidden py-1">
              <button
                onClick={() => { setShowDropdown(false); onAddQuestion('multiple-choice') }}
                className="w-full px-3 py-2 text-sm text-left hover:bg-muted transition-colors flex items-center gap-2.5"
              >
                <div className="w-4 h-4 rounded-full border-[3px] border-primary flex-shrink-0" />
                <span>Multiple Choice</span>
              </button>
              <button
                onClick={() => { setShowDropdown(false); onAddQuestion('rating') }}
                className="w-full px-3 py-2 text-sm text-left hover:bg-muted transition-colors flex items-center gap-2.5"
              >
                <svg className="w-4 h-4 text-amber-500 flex-shrink-0" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
                </svg>
                <span>Rating</span>
              </button>
              <button
                onClick={() => { setShowDropdown(false); onAddQuestion('ranking') }}
                className="w-full px-3 py-2 text-sm text-left hover:bg-muted transition-colors flex items-center gap-2.5"
              >
                <svg className="w-4 h-4 text-primary flex-shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M4 6h16M4 12h16M4 18h16" />
                </svg>
                <span>Ranking</span>
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="px-4 py-3 space-y-3">
        <label className="flex items-center gap-3 cursor-pointer group">
          <div
            role="checkbox"
            aria-checked={recordNames}
            tabIndex={0}
            onClick={() => onRecordNamesChange(!recordNames)}
            onKeyDown={(e) => { if (e.key === " " || e.key === "Enter") onRecordNamesChange(!recordNames) }}
            className={cn(
              "w-5 h-5 rounded border-2 flex items-center justify-center transition-colors flex-shrink-0",
              recordNames
                ? "bg-primary border-primary"
                : "border-muted-foreground/40 hover:border-muted-foreground"
            )}
          >
            {recordNames && (
              <svg
                className="w-3 h-3 text-primary-foreground"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={3}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M5 13l4 4L19 7"
                />
              </svg>
            )}
          </div>
          <span className="text-sm text-muted-foreground group-hover:text-foreground transition-colors">
            {"Record names of respondents (only visible to creator)"}
          </span>
        </label>

        <label className="flex items-center gap-3 cursor-pointer group">
          <div
            role="checkbox"
            aria-checked={shareResults}
            tabIndex={0}
            onClick={() => onShareResultsChange(!shareResults)}
            onKeyDown={(e) => { if (e.key === " " || e.key === "Enter") onShareResultsChange(!shareResults) }}
            className={cn(
              "w-5 h-5 rounded border-2 flex items-center justify-center transition-colors flex-shrink-0",
              shareResults
                ? "bg-primary border-primary"
                : "border-muted-foreground/40 hover:border-muted-foreground"
            )}
          >
            {shareResults && (
              <svg
                className="w-3 h-3 text-primary-foreground"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={3}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M5 13l4 4L19 7"
                />
              </svg>
            )}
          </div>
          <span className="text-sm text-muted-foreground group-hover:text-foreground transition-colors">
            {"Share aggregated results with respondents"}
          </span>
        </label>
      </div>

      <div className="px-4 py-3 border-t border-border">
        <div className="flex items-center justify-end gap-2">
          <Button
            variant="outline"
            size="sm"
            className="h-8 text-sm px-4 bg-transparent"
            onClick={onLaunch}
            disabled={isSaving || isLaunchDisabled}
          >
            {"Launch now"}
          </Button>
          <Button
            size="sm"
            className="h-8 text-sm px-4"
            onClick={onSaveDraft}
            disabled={isSaving || isSaveDisabled}
          >
            {"Save as draft"}
          </Button>
        </div>
        <div className="flex items-center justify-center gap-1.5 mt-2 text-[10px] text-muted-foreground whitespace-nowrap">
          <Settings className="w-3 h-3" />
          <span>
            {recordNames ? "Names recorded" : "Names not recorded"}
            {" | "}
            {shareResults ? "Results shared" : "Results private"}
            {" | Private"}
          </span>
        </div>
      </div>
    </div>
  )
}
