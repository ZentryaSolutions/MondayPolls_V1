'use client'

import { useState, useRef } from 'react'
import { X, ChevronDown, Pencil, Trash2, Plus, Circle, Settings, Link, ImageIcon, Camera, Sparkles } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { cn } from '@/lib/utils'
import { addPoll } from '@/lib/poll-store'
import { showPollLaunchedNotice, showMondayNotice } from '@/lib/monday-sdk'
import { PollFooterSection } from '@/components/poll-footer-section'

interface MultipleChoicePollProps {
  onBack?: () => void
  onClose?: () => void
  onLaunch?: () => void
  onSaveDraft?: () => void
  onChangePollType?: (type: 'multiple-choice' | 'rating' | 'ranking') => void
  audience?: string
  participants?: string[]
}

interface MCQuestion {
  id: string;
  text: string;
  image: string | null;
  link: string | null;
  options: { id: string; text: string; image: string | null; link: string | null }[];
  multipleSelections: boolean;
}

export function MultipleChoicePoll({ onClose, onLaunch, onSaveDraft, onChangePollType, audience, participants }: MultipleChoicePollProps) {
  const [questions, setQuestions] = useState<MCQuestion[]>([
    {
      id: '1',
      text: 'Where app should we use to track Task?',
      image: null,
      link: null,
      options: [
        { id: '1', text: 'Planner', image: null, link: null },
        { id: '2', text: 'To Do', image: null, link: null },
        { id: '3', text: 'Loop', image: null, link: null },
        { id: '4', text: 'Project', image: null, link: null },
      ],
      multipleSelections: false
    }
  ])
  const [showPollTypeDropdown, setShowPollTypeDropdown] = useState<string | null>(null)
  const [isSaving, setIsSaving] = useState(false)
  const [recordNames, setRecordNames] = useState(false)
  const [shareResults, setShareResults] = useState(true)
  const [editingOption, setEditingOption] = useState<string | null>(null)
  const [showMediaPopup, setShowMediaPopup] = useState<{ type: 'question' | 'option', questionId: string, optionId?: string } | null>(null)
  const [mediaType, setMediaType] = useState<'image' | 'link' | 'photo' | 'gif'>('image')
  const [mediaUrl, setMediaUrl] = useState('')
  const [mediaPreview, setMediaPreview] = useState<string | null>(null)
  const photoInputRef = useRef<HTMLInputElement>(null)
  const imageUploadRef = useRef<HTMLInputElement>(null)

  const handleFileSelected = (file: File) => {
    const reader = new FileReader()
    reader.onload = (e) => {
      const dataUrl = e.target?.result as string
      setMediaUrl(dataUrl)
      setMediaPreview(dataUrl)
    }
    reader.readAsDataURL(file)
  }
  const [showAddQuestionDropdown, setShowAddQuestionDropdown] = useState(false)
  
  const addQuestion = () => {
    if (questions.length >= 10) return; // Maximum 10 questions
    setQuestions(prev => [
      ...prev,
      {
        id: String(Date.now()),
        text: '',
        image: null,
        link: null,
        options: [
          { id: '1', text: 'Option 1', image: null, link: null },
          { id: '2', text: 'Option 2', image: null, link: null },
        ],
        multipleSelections: false
      }
    ])
    setShowAddQuestionDropdown(false)
  }
  
  const updateQuestion = (questionId: string, field: string, value: string | boolean | null) => {
    setQuestions(prev => prev.map(q => q.id === questionId ? { ...q, [field]: value } : q))
  }
  
  const deleteQuestion = (questionId: string) => {
    if (questions.length > 1) {
      setQuestions(prev => prev.filter(q => q.id !== questionId))
    }
  }

  const addOption = (questionId: string) => {
    setQuestions(prev => prev.map(q => {
      if (q.id === questionId) {
        const newId = String(Date.now())
        return {
          ...q,
          options: [...q.options, { id: newId, text: `Option ${q.options.length + 1}`, image: null, link: null }]
        }
      }
      return q
    }))
  }

  const handleAddMedia = () => {
    if (!showMediaPopup || !mediaUrl.trim()) return
    
    const isImageType = mediaType === 'image' || mediaType === 'photo' || mediaType === 'gif'
    
    if (showMediaPopup.type === 'question') {
      setQuestions(prev => prev.map(q => {
        if (q.id === showMediaPopup.questionId) {
          return isImageType 
            ? { ...q, image: mediaUrl }
            : { ...q, link: mediaUrl }
        }
        return q
      }))
    } else if (showMediaPopup.optionId) {
      setQuestions(prev => prev.map(q => {
        if (q.id === showMediaPopup.questionId) {
          return {
            ...q,
            options: q.options.map(opt => {
              if (opt.id === showMediaPopup.optionId) {
                return isImageType 
                  ? { ...opt, image: mediaUrl }
                  : { ...opt, link: mediaUrl }
              }
              return opt
            })
          }
        }
        return q
      }))
    }
    
    setShowMediaPopup(null)
    setMediaUrl('')
  }

  const deleteOption = (questionId: string, optionId: string) => {
    setQuestions(prev => prev.map(q => {
      if (q.id === questionId) {
        return {
          ...q,
          options: q.options.filter(opt => opt.id !== optionId)
        }
      }
      return q
    }))
  }

  const updateOption = (questionId: string, optionId: string, text: string) => {
    setQuestions(prev => prev.map(q => {
      if (q.id === questionId) {
        return {
          ...q,
          options: q.options.map(opt => opt.id === optionId ? { ...opt, text } : opt)
        }
      }
      return q
    }))
  }

  const handleLaunch = async () => {
    setIsSaving(true)
    const groupId = questions.length > 1 ? `group-${Date.now().toString(36)}-${Math.random().toString(36).substring(2, 8)}` : undefined
    const groupTotal = questions.length > 1 ? questions.length : undefined
    for (let i = 0; i < questions.length; i++) {
      const q = questions[i]
      const groupProps = groupId ? { groupId, groupIndex: i, groupTotal } : {}
      await addPoll({
        title: q.text,
        question: q.text,
        type: 'multiple-choice' as const,
        status: 'active' as const,
        creator: 'You',
        image: q.image || null,
        link: q.link || null,
        options: q.options.map(opt => ({ id: opt.id, text: opt.text, votes: 0, image: opt.image || null, link: opt.link || null })),
        audience,
        participants,
        ...groupProps,
      })
    }
    await showPollLaunchedNotice('', questions.map(q => q.text).join(','))
    setIsSaving(false)
    onLaunch?.()
    onClose?.()
  }

  const handleSaveDraft = async () => {
    setIsSaving(true)
    const groupId = questions.length > 1 ? `group-${Date.now().toString(36)}-${Math.random().toString(36).substring(2, 8)}` : undefined
    const groupTotal = questions.length > 1 ? questions.length : undefined
    for (let i = 0; i < questions.length; i++) {
      const q = questions[i]
      const groupProps = groupId ? { groupId, groupIndex: i, groupTotal } : {}
      await addPoll({
        title: q.text,
        question: q.text,
        type: 'multiple-choice' as const,
        status: 'draft' as const,
        creator: 'You',
        image: q.image || null,
        link: q.link || null,
        options: q.options.map(opt => ({ id: opt.id, text: opt.text, votes: 0, image: opt.image || null, link: opt.link || null })),
        audience,
        participants,
        ...groupProps,
      })
    }
    await showMondayNotice('Poll saved as draft', 'info')
    setIsSaving(false)
    onSaveDraft?.()
    onClose?.()
  }

  return (
    <div className="bg-card rounded-lg shadow-lg w-full max-w-lg mx-auto border border-border">
      {/* Header */}
      <div className="flex items-center justify-between p-3 sm:p-4 pb-2 sm:pb-3 border-b border-border">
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
          onClick={onClose}
          className="text-muted-foreground hover:text-foreground transition-colors p-1"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Content */}
      <div className="px-3 sm:px-4 pb-4">
        {/* Poll Type Selector */}
        <div className="relative flex items-center gap-2 mb-3 sm:mb-4">
          <div className="w-3.5 h-3.5 sm:w-4 sm:h-4 rounded-full border-[4px] sm:border-[5px] border-primary" />
          <button 
            onClick={() => setShowPollTypeDropdown(!showPollTypeDropdown)}
            className="flex items-center gap-1 text-xs sm:text-sm text-foreground hover:text-primary transition-colors"
          >
            Multiple Choice
            <ChevronDown className="w-4 h-4" />
          </button>
          
          {showPollTypeDropdown && (
            <div className="absolute top-full left-0 mt-1 bg-card border border-border rounded-lg shadow-lg z-20 min-w-[160px] overflow-hidden">
              <button
                onClick={() => {
                  setShowPollTypeDropdown(false)
                }}
                className="w-full px-3 py-2 text-sm text-left hover:bg-muted transition-colors flex items-center gap-2 bg-primary/10"
              >
                <div className="w-3 h-3 rounded-full border-[3px] border-primary" />
                Multiple Choice
              </button>
              <button
                onClick={() => {
                  setShowPollTypeDropdown(false)
                  onChangePollType?.('rating')
                }}
                className="w-full px-3 py-2 text-sm text-left hover:bg-muted transition-colors flex items-center gap-2"
              >
                <svg className="w-3 h-3 text-amber-500" fill="currentColor" viewBox="0 0 24 24">
                  <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
                </svg>
                Rating
              </button>
              <button
                onClick={() => {
                  setShowPollTypeDropdown(false)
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

        {/* Questions */}
        {questions.map((question, questionIndex) => (
          <div key={question.id} className="mb-4 pb-4 border-b border-border last:border-b-0">
            {/* Question Header with number and delete */}
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs text-muted-foreground font-medium">Question {questionIndex + 1}</span>
              {questions.length > 1 && (
                <button
                  onClick={() => deleteQuestion(question.id)}
                  className="text-red-500 hover:text-red-600 p-1"
                  title="Delete question"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
            <div className="relative flex items-center gap-2">
              {question.image && (
                <div className="relative flex-shrink-0 group/thumb">
                  <a href={question.image} target="_blank" rel="noopener noreferrer">
                    <img src={question.image} alt="Question" className="w-10 h-10 object-cover rounded border border-border hover:opacity-80 transition-opacity" />
                  </a>
                  <button 
                    onClick={() => setQuestions(prev => prev.map(q => q.id === question.id ? { ...q, image: null } : q))}
                    className="absolute -top-1.5 -right-1.5 bg-background border border-border rounded-full p-0.5 text-muted-foreground hover:text-foreground shadow-sm opacity-0 group-hover/thumb:opacity-100 transition-opacity"
                  >
                    <X className="w-2.5 h-2.5" />
                  </button>
                </div>
              )}
              <input
                type="text"
                value={question.text}
                onChange={(e) => updateQuestion(question.id, 'text', e.target.value)}
                className="flex-1 px-3 py-2.5 text-sm bg-muted/50 border-0 border-b-2 border-muted-foreground/40 focus:border-primary focus:bg-muted/30 outline-none transition-colors text-foreground"
                placeholder="Ask a question"
              />
              <button 
                onClick={() => {
                  setShowMediaPopup({ type: 'question', questionId: question.id })
                  setMediaType('image')
                }}
                className="text-primary hover:text-primary/80 p-1 transition-colors"
                title="Add image or link"
              >
                <ImageIcon className="w-4 h-4" />
              </button>
            </div>
            {question.link && (
              <div className="flex items-center gap-1 mt-1 text-xs text-primary">
                <Link className="w-3 h-3" />
                <a href={question.link} target="_blank" rel="noopener noreferrer" className="truncate hover:underline">
                  {question.link}
                </a>
                <button onClick={() => setQuestions(prev => prev.map(q => q.id === question.id ? { ...q, link: null } : q))} className="text-muted-foreground hover:text-foreground">
                  <X className="w-3 h-3" />
                </button>
              </div>
            )}

            {/* Options */}
            <div className="space-y-1 mb-3">
              {question.options.map((option) => (
                <div
                  key={option.id}
                  className="group"
                >
                  <div className="flex items-center gap-2 py-1.5">
                    {/* Circle radio on left */}
                    <Circle className="w-4 h-4 text-muted-foreground/50 flex-shrink-0" />
                    
                    {/* Thumbnail next to option */}
                    {option.image && (
                      <div className="relative flex-shrink-0 group/thumb">
                        <a href={option.image} target="_blank" rel="noopener noreferrer">
                          <img src={option.image} alt={option.text} className="w-8 h-8 object-cover rounded border border-border hover:opacity-80 transition-opacity" />
                        </a>
                        <button 
                          onClick={() => setQuestions(prev => prev.map(q => q.id === question.id ? { ...q, options: q.options.map(o => o.id === option.id ? { ...o, image: null } : o) } : q))}
                          className="absolute -top-1.5 -right-1.5 bg-background border border-border rounded-full p-0.5 text-muted-foreground hover:text-foreground shadow-sm opacity-0 group-hover/thumb:opacity-100 transition-opacity"
                        >
                          <X className="w-2.5 h-2.5" />
                        </button>
                      </div>
                    )}

                    {/* Input field with blue media icon inside */}
                    <div className="flex-1 flex flex-col bg-muted/50 rounded px-3 py-2">
                      <div className="flex items-center">
                        {editingOption === option.id ? (
                          <input
                            type="text"
                            value={option.text}
                            onChange={(e) => updateOption(question.id, option.id, e.target.value)}
                            onBlur={() => setEditingOption(null)}
                            onKeyDown={(e) => e.key === 'Enter' && setEditingOption(null)}
                            autoFocus
                            className="flex-1 text-sm bg-transparent outline-none text-foreground"
                          />
                        ) : (
                          <div 
                            onClick={() => setEditingOption(option.id)}
                            className="flex-1 text-sm text-foreground cursor-text"
                          >
                            {option.text}
                          </div>
                        )}
                        
                        {/* Blue media icon INSIDE the input */}
                        <button
                          onClick={() => {
                            setShowMediaPopup({ type: 'option', questionId: question.id, optionId: option.id })
                            setMediaType('image')
                          }}
                          className="ml-2 text-primary hover:text-primary/80 transition-colors flex-shrink-0"
                          title="Add image or link"
                        >
                          <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                            <rect x="3" y="3" width="18" height="18" rx="2" />
                            <circle cx="8.5" cy="8.5" r="1.5" fill="currentColor" />
                            <path d="M21 15l-5-5L5 21" />
                          </svg>
                        </button>
                      </div>
                      
                      {/* Link display inside the answer row */}
                      {option.link && (
                        <div className="flex items-center gap-1 mt-1 text-xs text-primary">
                          <Link className="w-3 h-3" />
                          <a href={option.link} target="_blank" rel="noopener noreferrer" className="truncate hover:underline max-w-[200px]">
                            {option.link}
                          </a>
                          <button 
                            onClick={() => setQuestions(prev => prev.map(q => q.id === question.id ? { ...q, options: q.options.map(o => o.id === option.id ? { ...o, link: null } : o) } : q))}
                            className="text-muted-foreground hover:text-foreground"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Red trash icon OUTSIDE on right */}
                    <button
                      onClick={() => deleteOption(question.id, option.id)}
                      disabled={question.options.length <= 2}
                      className={cn(
                        "p-1 transition-colors flex-shrink-0",
                        question.options.length > 2 
                          ? "text-red-500 hover:text-red-600" 
                          : "text-muted-foreground/30 cursor-not-allowed"
                      )}
                      title="Delete option"
                    >
                      <Trash2 className="w-5 h-5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* Add Option & Multiple Selections */}
            <div className="flex items-center justify-between mb-4">
              <button
                onClick={() => addOption(question.id)}
                className="flex items-center gap-1.5 text-sm text-primary hover:text-primary/80 transition-colors"
              >
                <Plus className="w-4 h-4" />
                Add option
              </button>
              <div className="flex items-center gap-2">
                <Switch
                  checked={question.multipleSelections}
                  onCheckedChange={(checked) => setQuestions(prev => prev.map(q => q.id === question.id ? { ...q, multipleSelections: checked } : q))}
                  className="data-[state=checked]:bg-primary"
                />
                <span className="text-sm text-foreground">Multiple selections</span>
              </div>
            </div>
          </div>
        ))}
        
      </div>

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
        isLaunchDisabled={questions.some(q => !q.text.trim() || q.options.length < 2)}
        isSaveDisabled={questions.some(q => !q.text.trim())}
      />

      {/* Hidden file inputs */}
      <input
        ref={photoInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => { const f = e.target.files?.[0]; if (f) handleFileSelected(f); e.target.value = '' }}
      />
      <input
        ref={imageUploadRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => { const f = e.target.files?.[0]; if (f) handleFileSelected(f); e.target.value = '' }}
      />

      {/* Media Popup */}
      {showMediaPopup && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50" onClick={() => { setShowMediaPopup(null); setMediaPreview(null) }}>
          <div className="bg-card border border-border rounded-lg shadow-xl w-full max-w-sm p-4" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-semibold text-foreground">Add Media</h3>
              <button onClick={() => { setShowMediaPopup(null); setMediaPreview(null) }} className="text-muted-foreground hover:text-foreground">
                <X className="w-4 h-4" />
              </button>
            </div>
            
            {/* Media Type Grid */}
            <div className="grid grid-cols-2 gap-2 mb-4">
              {[
                { type: 'link' as const, icon: <Link className="w-4 h-4" />, label: 'Hyperlink' },
                { type: 'image' as const, icon: <ImageIcon className="w-4 h-4" />, label: 'Images' },
                { type: 'photo' as const, icon: <Camera className="w-4 h-4" />, label: 'Take photo' },
                { type: 'gif' as const, icon: <Sparkles className="w-4 h-4" />, label: 'GIF' },
              ].map(({ type, icon, label }) => (
                <button key={type} onClick={() => {
                  setMediaType(type)
                  setMediaPreview(null)
                  setMediaUrl('')
                  if (type === 'photo') {
                    photoInputRef.current?.click()
                  } else if (type === 'image') {
                    imageUploadRef.current?.click()
                  }
                }}
                  className={cn("flex items-center gap-2 px-3 py-2.5 rounded-lg border text-sm transition-colors", mediaType === type ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground hover:text-foreground hover:border-muted-foreground")}
                >{icon}{label}</button>
              ))}
            </div>

            {/* Preview for uploaded/captured images */}
            {mediaPreview && (mediaType === 'image' || mediaType === 'photo') ? (
              <div className="mb-3">
                <div className="relative rounded-lg overflow-hidden border border-border bg-muted">
                  <img src={mediaPreview} alt="Preview" className="w-full max-h-40 object-contain" />
                  <button
                    onClick={() => { setMediaPreview(null); setMediaUrl('') }}
                    className="absolute top-1.5 right-1.5 p-1 rounded-full bg-black/60 text-white hover:bg-black/80 transition-colors"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <p className="text-xs text-muted-foreground mt-1.5">
                  {mediaType === 'photo' ? 'Photo captured' : 'Image uploaded'} - click Add to attach
                </p>
              </div>
            ) : (mediaType === 'photo' || mediaType === 'image') && !mediaPreview ? (
              <button
                onClick={() => mediaType === 'photo' ? photoInputRef.current?.click() : imageUploadRef.current?.click()}
                className="w-full flex flex-col items-center justify-center gap-2 py-6 mb-3 rounded-lg border-2 border-dashed border-border text-muted-foreground hover:border-primary hover:text-foreground transition-colors cursor-pointer"
              >
                {mediaType === 'photo' ? <Camera className="w-6 h-6" /> : <ImageIcon className="w-6 h-6" />}
                <span className="text-sm">{mediaType === 'photo' ? 'Tap to open camera' : 'Tap to choose from files'}</span>
              </button>
            ) : (
              <input
                type="text"
                value={mediaUrl}
                onChange={(e) => setMediaUrl(e.target.value)}
                placeholder={mediaType === 'link' ? 'Enter URL...' : 'Enter GIF URL...'}
                className="w-full px-3 py-2 text-sm bg-muted/50 border border-border rounded-lg outline-none focus:border-primary text-foreground mb-3"
                autoFocus
              />
            )}
            
            <div className="flex justify-end gap-2">
              <Button variant="outline" size="sm" onClick={() => { setShowMediaPopup(null); setMediaPreview(null) }} className="bg-transparent">
                Cancel
              </Button>
              <Button size="sm" onClick={() => { handleAddMedia(); setMediaPreview(null) }} disabled={!mediaUrl.trim()}>
                Add {mediaType === 'link' ? 'Link' : mediaType === 'image' ? 'Image' : mediaType === 'photo' ? 'Photo' : 'GIF'}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
