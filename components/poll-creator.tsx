'use client'

import { useState, useRef, useEffect } from 'react'
import { X, ChevronDown, Trash2, Plus, Circle, Link, ImageIcon, Camera, Sparkles } from 'lucide-react'
import { Switch } from '@/components/ui/switch'
import { cn } from '@/lib/utils'
import { addPoll, deletePoll, type StoredPoll } from '@/lib/poll-store'
import { showPollLaunchedNotice, showMondayNotice, getMondayContext, sendMondayNotification, getPollOpenUrl, openExternalUrl, isDataUrl } from '@/lib/monday-sdk'
import { fetchGroupsFromSupabase } from '@/lib/supabase-groups'
import { PollFooterSection } from '@/components/poll-footer-section'

type QuestionType = 'multiple-choice' | 'rating' | 'ranking'

interface MCOption {
  id: string
  text: string
  image: string | null
  link: string | null
}

interface RankingOption {
  id: string
  text: string
  emoji?: string
  image?: string | null
  link?: string | null
  isEditing?: boolean
}

interface BaseQuestion {
  id: string
  text: string
  image: string | null
  link: string | null
}

interface MCQuestion extends BaseQuestion {
  type: 'multiple-choice'
  options: MCOption[]
  multipleSelections: boolean
}

interface RatingQuestion extends BaseQuestion {
  type: 'rating'
  levels: number
  symbol: 'number' | 'star' | 'thumblike' | 'smileface' | 'heart' | 'checkmark' | 'trophy' | 'flag' | 'lightbulb'
  level1Label: string
  levelMaxLabel: string
}

interface RankingQuestion extends BaseQuestion {
  type: 'ranking'
  options: RankingOption[]
}

type PollQuestion = MCQuestion | RatingQuestion | RankingQuestion

interface PollCreatorProps {
  onBack?: () => void
  onClose?: () => void
  onLaunch?: () => void
  onSaveDraft?: () => void
  audience?: string
  participants?: string[]
  /** Monday user IDs of individual participants to notify after poll is created */
  participantIds?: string[]
  initialType?: QuestionType
  /** When provided, form is pre-filled and saving replaces this draft instead of creating new */
  initialPoll?: StoredPoll
}

function createMCQuestion(): MCQuestion {
  return {
    id: String(Date.now()),
    type: 'multiple-choice',
    text: '',
    image: null,
    link: null,
    options: [
      { id: '1', text: 'Option 1', image: null, link: null },
      { id: '2', text: 'Option 2', image: null, link: null },
    ],
    multipleSelections: false,
  }
}

function createRatingQuestion(): RatingQuestion {
  return {
    id: String(Date.now()),
    type: 'rating',
    text: '',
    image: null,
    link: null,
    levels: 5,
    symbol: 'number',
    level1Label: '',
    levelMaxLabel: '',
  }
}

function createRankingQuestion(): RankingQuestion {
  return {
    id: String(Date.now()),
    type: 'ranking',
    text: '',
    image: null,
    link: null,
    options: [
      { id: '1', text: 'Option 1', image: null, link: null },
      { id: '2', text: 'Option 2', image: null, link: null },
    ],
  }
}

function storedPollToQuestions(poll: StoredPoll): PollQuestion[] {
  const base = { id: poll.id || '1', text: poll.question || poll.title || '', image: poll.image ?? null, link: poll.link ?? null }
  const opts = poll.options || []
  if (poll.type === 'rating') {
    const levels = opts.length >= 2 ? opts.length : 5
    return [{
      ...base,
      type: 'rating',
      levels,
      symbol: (poll.symbol || 'number') as RatingQuestion['symbol'],
      level1Label: '',
      levelMaxLabel: '',
    }]
  }
  if (poll.type === 'ranking') {
    return [{
      ...base,
      type: 'ranking',
      options: opts.map(o => ({ id: o.id, text: o.text, image: o.image ?? null, link: o.link ?? null })),
    }]
  }
  return [{
    ...base,
    type: 'multiple-choice',
    options: opts.length >= 2 ? opts.map(o => ({ id: o.id, text: o.text, image: o.image ?? null, link: o.link ?? null })) : [
      { id: '1', text: 'Option 1', image: null, link: null },
      { id: '2', text: 'Option 2', image: null, link: null },
    ],
    multipleSelections: !!poll.isMultiSelect,
  }]
}

export function PollCreator({ onClose, onLaunch, onSaveDraft, audience, participants, participantIds, initialType = 'multiple-choice', initialPoll }: PollCreatorProps) {
  const [questions, setQuestions] = useState<PollQuestion[]>(() => {
    if (initialPoll) return storedPollToQuestions(initialPoll)
    if (initialType === 'rating') return [{ ...createRatingQuestion(), id: '1', text: 'How easy do you think it is to use Planner?' }]
    if (initialType === 'ranking') return [{ ...createRankingQuestion(), id: '1', text: 'What do you think about our meeting?', options: [
      { id: '1', text: 'Yes every point was clear', emoji: '👍', image: null, link: null },
      { id: '2', text: 'We need definitely other sessions', emoji: '💡', image: null, link: null },
      { id: '3', text: 'Organize another meeting', emoji: '🎉', image: null, link: null },
    ]}]
    return [{ ...createMCQuestion(), id: '1', text: 'Where app should we use to track Task?', options: [
      { id: '1', text: 'Planner', image: null, link: null },
      { id: '2', text: 'To Do', image: null, link: null },
      { id: '3', text: 'Loop', image: null, link: null },
      { id: '4', text: 'Project', image: null, link: null },
    ]}]
  })

  const [isSaving, setIsSaving] = useState(false)
  const [recordNames, setRecordNames] = useState(false)
  const [shareResults, setShareResults] = useState(true)
  const [editingOption, setEditingOption] = useState<string | null>(null)
  const [showMediaPopup, setShowMediaPopup] = useState<{ type: 'question' | 'option', questionId: string, optionId?: string } | null>(null)
  const [mediaType, setMediaType] = useState<'image' | 'link' | 'photo' | 'gif'>('image')
  const [mediaUrl, setMediaUrl] = useState('')
  const [mediaPreview, setMediaPreview] = useState<string | null>(null)
  const [previewImageUrl, setPreviewImageUrl] = useState<string | null>(null)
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
  const [showLevelsDropdown, setShowLevelsDropdown] = useState<string | null>(null)
  const [showSymbolDropdown, setShowSymbolDropdown] = useState<string | null>(null)
  const [showTypeDropdown, setShowTypeDropdown] = useState<string | null>(null)
  const typeDropdownRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (typeDropdownRef.current && !typeDropdownRef.current.contains(e.target as Node)) {
        setShowTypeDropdown(null)
      }
    }
    if (showTypeDropdown) {
      document.addEventListener("mousedown", handleClickOutside)
    }
    return () => document.removeEventListener("mousedown", handleClickOutside)
  }, [showTypeDropdown])

  const addQuestion = (type: QuestionType) => {
    if (questions.length >= 10) return
    let newQ: PollQuestion
    if (type === 'rating') newQ = createRatingQuestion()
    else if (type === 'ranking') newQ = createRankingQuestion()
    else newQ = createMCQuestion()
    setQuestions(prev => [...prev, newQ])
  }

  const updateQuestion = (id: string, updates: Partial<PollQuestion>) => {
    setQuestions(prev => prev.map(q => q.id === id ? { ...q, ...updates } as PollQuestion : q))
  }

  const deleteQuestion = (id: string) => {
    if (questions.length > 1) {
      setQuestions(prev => prev.filter(q => q.id !== id))
    }
  }

  const changeQuestionType = (id: string, newType: QuestionType) => {
    setQuestions(prev => prev.map(q => {
      if (q.id !== id || q.type === newType) return q
      const base = { id: q.id, text: q.text, image: q.image, link: q.link }
      if (newType === 'multiple-choice') return { ...createMCQuestion(), ...base }
      if (newType === 'rating') return { ...createRatingQuestion(), ...base }
      return { ...createRankingQuestion(), ...base }
    }))
    setShowTypeDropdown(null)
  }

  const handleLaunch = async () => {
    setIsSaving(true)
    try {
      if (initialPoll) deletePoll(initialPoll.id)
      const groupId = questions.length > 1 ? `group-${Date.now().toString(36)}-${Math.random().toString(36).substring(2, 8)}` : undefined
      const groupTotal = questions.length > 1 ? questions.length : undefined

      const pollPromises = questions.map((q, i) => {
        const groupProps = groupId ? { groupId, groupIndex: i, groupTotal } : {}
        const questionMedia = { image: q.image || null, link: q.link || null }
        const participantIdsForFirstQ = i === 0 && participantIds?.length ? { participantIds } : {}
        if (q.type === 'multiple-choice') {
          return addPoll({ title: q.text, question: q.text, type: 'multiple-choice', status: 'active' as const, creator: 'You', options: q.options.map(o => ({ id: o.id, text: o.text, votes: 0, image: o.image || null, link: o.link || null })), isMultiSelect: q.multipleSelections, ...questionMedia, audience, participants, ...groupProps, ...participantIdsForFirstQ })
        } else if (q.type === 'rating') {
          return addPoll({ title: q.text, question: q.text, type: 'rating', status: 'active' as const, creator: 'You', symbol: q.symbol, options: Array.from({ length: q.levels }, (_, idx) => ({ id: String(idx + 1), text: String(idx + 1), votes: 0 })), ...questionMedia, ...groupProps, ...participantIdsForFirstQ })
        } else {
          return addPoll({ title: q.text, question: q.text, type: 'ranking', status: 'active' as const, creator: 'You', options: q.options.map(o => ({ id: o.id, text: o.text, votes: 0, image: o.image || null, link: o.link || null })), ...questionMedia, ...groupProps, ...participantIdsForFirstQ })
        }
      })

      const createdPolls = await Promise.all(pollPromises)
      const createdPollIds = createdPolls.map(p => p.id)

      // Show Monday top notice (fire and forget)
      showMondayNotice('Poll created!', 'success').catch(() => {})

      // Save all participant IDs to poll_participants + send notifications in background
      if (createdPollIds.length > 0) {
        const firstPollId = createdPollIds[0]
        const pollTitle = questions[0]?.text || 'Poll'

        // STEP 1: Save group members to poll_participants (independent of Monday SDK/boardId)
        if (audience && firstPollId) {
          getMondayContext().then(async (ctx) => {
            const userId = ctx?.user?.id != null ? String(ctx.user.id) : null
            if (!userId) return
            const { addParticipantsByIds } = await import('@/lib/supabase-polls')
            fetchGroupsFromSupabase(userId).then(async (groups) => {
              const grp = groups.find(g => g.id === audience)
              const membersWithId = grp?.members.filter(m => m.monday_user_id) ?? []
              if (membersWithId.length > 0) {
                const memberIds = membersWithId.map(m => m.monday_user_id as string)
                await addParticipantsByIds(firstPollId, memberIds)
                console.log(`[poll-creator] saved ${memberIds.length} group members to poll_participants for poll ${firstPollId}`)
              }
            }).catch((e) => console.warn('[poll-creator] save group members failed:', e))
          }).catch(() => {})
        }

        // STEP 2: Send notifications (requires boardId — separate from saving)
        getMondayContext().then(async (ctx) => {
          const boardId = ctx?.boardId
          if (!boardId || String(boardId) === 'local-dev') {
            console.warn('[poll-creator] no boardId — skipping notifications')
            return
          }
          const pollUrl = firstPollId ? getPollOpenUrl(firstPollId) : undefined
          const notifyText = `📊 New poll: "${pollTitle}" — your vote is needed!`

          // Group members notifications
          if (audience) {
            const userId = ctx?.user?.id != null ? String(ctx.user.id) : null
            if (userId) {
              fetchGroupsFromSupabase(userId).then(async (groups) => {
                const grp = groups.find(g => g.id === audience)
                const membersWithId = grp?.members.filter(m => m.monday_user_id) ?? []
                if (membersWithId.length > 0) {
                  Promise.all(membersWithId.map(m =>
                    sendMondayNotification(m.monday_user_id as string, notifyText, boardId, 'Board', pollUrl)
                  )).catch(() => {})
                }
              }).catch(() => {})
            }
          }

          // Individual participants notifications
          if (participantIds && participantIds.length > 0) {
            Promise.all(participantIds.map(uid =>
              sendMondayNotification(uid, notifyText, boardId, 'Board', pollUrl)
            )).catch(() => {})
          }
        }).catch(() => {})
      }
    } finally {
      setIsSaving(false)
      onLaunch?.()
      onClose?.()
    }
  }

  const handleSaveDraft = async () => {
    setIsSaving(true)
    try {
      if (initialPoll) deletePoll(initialPoll.id)
      const groupId = questions.length > 1 ? `group-${Date.now().toString(36)}-${Math.random().toString(36).substring(2, 8)}` : undefined
      const groupTotal = questions.length > 1 ? questions.length : undefined

      const draftPromises = questions.map((q, i) => {
        const groupProps = groupId ? { groupId, groupIndex: i, groupTotal } : {}
        const questionMedia = { image: q.image || null, link: q.link || null }
        const participantIdsForFirstQ = i === 0 && participantIds?.length ? { participantIds } : {}
        if (q.type === 'multiple-choice') {
          return addPoll({ title: q.text, question: q.text, type: 'multiple-choice', status: 'draft' as const, creator: 'You', options: q.options.map(o => ({ id: o.id, text: o.text, votes: 0, image: o.image || null, link: o.link || null })), isMultiSelect: q.multipleSelections, ...questionMedia, audience, participants, ...groupProps, ...participantIdsForFirstQ })
        } else if (q.type === 'rating') {
          return addPoll({ title: q.text, question: q.text, type: 'rating', status: 'draft' as const, creator: 'You', symbol: q.symbol, options: Array.from({ length: q.levels }, (_, idx) => ({ id: String(idx + 1), text: String(idx + 1), votes: 0 })), ...questionMedia, ...groupProps, ...participantIdsForFirstQ })
        } else {
          return addPoll({ title: q.text, question: q.text, type: 'ranking', status: 'draft' as const, creator: 'You', options: q.options.map(o => ({ id: o.id, text: o.text, votes: 0, image: o.image || null, link: o.link || null })), ...questionMedia, ...groupProps, ...participantIdsForFirstQ })
        }
      })
      await Promise.all(draftPromises)
    } finally {
      setIsSaving(false)
      onSaveDraft?.()
      onClose?.()
    }
  }

  const handleAddMedia = () => {
    if (!showMediaPopup || !mediaUrl.trim()) return
    const isImageType = mediaType === 'image' || mediaType === 'photo' || mediaType === 'gif'
    if (showMediaPopup.type === 'question') {
      updateQuestion(showMediaPopup.questionId, isImageType ? { image: mediaUrl } : { link: mediaUrl })
    } else if (showMediaPopup.optionId) {
      setQuestions(prev => prev.map(q => {
        if (q.id === showMediaPopup.questionId && (q.type === 'multiple-choice' || q.type === 'ranking')) {
          return { ...q, options: q.options.map(opt => opt.id === showMediaPopup.optionId ? (isImageType ? { ...opt, image: mediaUrl } : { ...opt, link: mediaUrl }) : opt) } as PollQuestion
        }
        return q
      }))
    }
    setShowMediaPopup(null)
    setMediaUrl('')
  }


  const getTypeIcon = (type: QuestionType) => {
    if (type === 'multiple-choice') return <div className="w-3.5 h-3.5 rounded-full border-[3px] border-primary" />
    if (type === 'rating') return <svg className="w-3.5 h-3.5 text-amber-500" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" /></svg>
    return <svg className="w-3.5 h-3.5 text-primary" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 6h16M4 12h16M4 18h16" /></svg>
  } 

  const getTypeLabel = (type: QuestionType) => {
    if (type === 'multiple-choice') return 'Multiple Choice'
    if (type === 'rating') return 'Rating'
    return 'Ranking'
  }

  type RatingSymbol = 'number' | 'star' | 'thumblike' | 'smileface' | 'heart' | 'checkmark' | 'trophy' | 'flag' | 'lightbulb'

  const SYMBOL_OPTIONS: { value: RatingSymbol; label: string }[] = [
    { value: 'star', label: 'Star' },
    { value: 'number', label: 'Number' },
    { value: 'thumblike', label: 'Thumb like' },
    { value: 'smileface', label: 'Smile face' },
    { value: 'heart', label: 'Heart' },
    { value: 'checkmark', label: 'Checkmark' },
    { value: 'trophy', label: 'Trophy' },
    { value: 'flag', label: 'Flag' },
    { value: 'lightbulb', label: 'Lightbulb' },
  ]

  const renderRatingSymbol = (index: number, symbol: RatingSymbol) => {
    const cls = "w-7 h-7"
    switch (symbol) {
      case 'number':
        return <div className="w-7 h-7 rounded-full border-2 border-muted-foreground/60 flex items-center justify-center text-sm font-medium text-muted-foreground">{index + 1}</div>
      case 'star':
        return <svg className={cn(cls, "text-amber-400")} fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={1.5}><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" /></svg>
      case 'thumblike':
        return <svg className={cn(cls, "text-blue-400")} fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={1.5}><path strokeLinecap="round" strokeLinejoin="round" d="M6.633 10.25c.806 0 1.533-.446 2.031-1.08a9.041 9.041 0 012.861-2.4c.723-.384 1.35-.956 1.653-1.715a4.498 4.498 0 00.322-1.672V2.75a.75.75 0 01.75-.75 2.25 2.25 0 012.25 2.25c0 1.152-.26 2.243-.723 3.218-.266.558.107 1.282.725 1.282m0 0h3.126c1.026 0 1.945.694 2.054 1.715.045.422.068.85.068 1.285a11.95 11.95 0 01-2.649 7.521c-.388.482-.987.729-1.605.729H13.48c-.483 0-.964-.078-1.423-.23l-3.114-1.04a4.501 4.501 0 00-1.423-.23H5.25M6.633 10.25H5.25a1.125 1.125 0 00-1.125 1.125v6.75c0 .621.504 1.125 1.125 1.125h1.383c.621 0 1.125-.504 1.125-1.125v-6.75c0-.621-.504-1.125-1.125-1.125z" /></svg>
      case 'smileface':
        return <svg className={cn(cls, "text-yellow-400")} fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={1.5}><path strokeLinecap="round" strokeLinejoin="round" d="M15.182 15.182a4.5 4.5 0 01-6.364 0M21 12a9 9 0 11-18 0 9 9 0 0118 0zM9.75 9.75c0 .414-.168.75-.375.75S9 10.164 9 9.75 9.168 9 9.375 9s.375.336.375.75zm-.375 0h.008v.015h-.008V9.75zm5.625 0c0 .414-.168.75-.375.75s-.375-.336-.375-.75.168-.75.375-.75.375.336.375.75zm-.375 0h.008v.015h-.008V9.75z" /></svg>
      case 'heart':
        return <svg className={cn(cls, "text-red-400")} fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={1.5}><path d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z" /></svg>
      case 'checkmark':
        return <svg className={cn(cls, "text-green-400")} fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={1.5}><path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
      case 'trophy':
        return <svg className={cn(cls, "text-amber-500")} fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={1.5}><path strokeLinecap="round" strokeLinejoin="round" d="M16.5 18.75h-9m9 0a3 3 0 013 3h-15a3 3 0 013-3m9 0v-3.375c0-.621-.503-1.125-1.125-1.125h-.871M7.5 18.75v-3.375c0-.621.504-1.125 1.125-1.125h.872m5.007 0H9.497m5.007 0a7.454 7.454 0 01-.982-3.172M9.497 14.25a7.454 7.454 0 00.981-3.172M5.25 4.236c-.982.143-1.954.317-2.916.52A6.003 6.003 0 007.73 9.728M5.25 4.236V4.5c0 2.108.966 3.99 2.48 5.228M5.25 4.236V2.721C7.456 2.41 9.71 2.25 12 2.25c2.291 0 4.545.16 6.75.47v1.516M18.75 4.236c.982.143 1.954.317 2.916.52A6.003 6.003 0 0016.27 9.728M18.75 4.236V4.5c0 2.108-.966 3.99-2.48 5.228m0 0a6.023 6.023 0 01-2.77.896m5.25-6.388V2.721" /></svg>
      case 'flag':
        return <svg className={cn(cls, "text-sky-400")} fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={1.5}><path strokeLinecap="round" strokeLinejoin="round" d="M3 3v1.5M3 21v-6m0 0l2.77-.693a9 9 0 016.208.682l.108.054a9 9 0 006.086.71l3.114-.732a48.524 48.524 0 01-.005-10.499l-3.11.732a9 9 0 01-6.085-.711l-.108-.054a9 9 0 00-6.208-.682L3 4.5M3 15V4.5" /></svg>
      case 'lightbulb':
        return <svg className={cn(cls, "text-yellow-300")} fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={1.5}><path strokeLinecap="round" strokeLinejoin="round" d="M12 18v-5.25m0 0a6.01 6.01 0 001.5-.189m-1.5.189a6.01 6.01 0 01-1.5-.189m3.75 7.478a12.06 12.06 0 01-4.5 0m3.75 2.383a14.406 14.406 0 01-3 0M14.25 18v-.192c0-.983.658-1.823 1.508-2.316a7.5 7.5 0 10-7.517 0c.85.493 1.509 1.333 1.509 2.316V18" /></svg>
      default:
        return <div className="w-7 h-7 rounded-full border-2 border-muted-foreground/60 flex items-center justify-center text-sm font-medium text-muted-foreground">{index + 1}</div>
    }
  }

  const getSymbolIcon = (symbol: RatingSymbol) => renderRatingSymbol(0, symbol)

  const renderMCQuestion = (question: MCQuestion, index: number) => (
    <div className="px-3 sm:px-4 py-3">
      {/* Question input */}
      <div className="relative flex items-center gap-2 mb-1">
        {question.image && (
          <div className="relative flex-shrink-0 group/thumb">
            <button
              type="button"
              onClick={() => isDataUrl(question.image) ? setPreviewImageUrl(question.image!) : openExternalUrl(question.image)}
              className="rounded border border-border overflow-hidden focus:outline-none focus:ring-2 focus:ring-primary/50"
            >
              <img src={question.image} alt="Question" className="w-10 h-10 object-cover hover:opacity-80 transition-opacity" />
            </button>
            <button 
              onClick={() => updateQuestion(question.id, { image: null })}
              className="absolute -top-1.5 -right-1.5 bg-background border border-border rounded-full p-0.5 text-muted-foreground hover:text-foreground shadow-sm opacity-0 group-hover/thumb:opacity-100 transition-opacity"
            >
              <X className="w-2.5 h-2.5" />
            </button>
          </div>
        )}
        <input
          type="text"
          value={question.text}
          onChange={(e) => updateQuestion(question.id, { text: e.target.value })}
          className="flex-1 px-3 py-2.5 text-sm bg-muted/50 border-0 border-b-2 border-muted-foreground/40 focus:border-primary focus:bg-muted/30 outline-none transition-colors text-foreground"
          placeholder="Ask a question"
        />
        <button
          onClick={() => { setShowMediaPopup({ type: 'question', questionId: question.id }); setMediaType('image') }}
          className="text-primary hover:text-primary/80 p-1 transition-colors"
        >
          <ImageIcon className="w-4 h-4" />
        </button>
      </div>
      {question.link && (
        <div className="flex items-center gap-1 mb-2 ml-1 text-xs text-primary">
          <Link className="w-3 h-3" />
          <button
            type="button"
            onClick={() => openExternalUrl(question.link)}
            className="truncate hover:underline max-w-[250px] text-left"
          >
            {question.link}
          </button>
          <button onClick={() => updateQuestion(question.id, { link: null })} className="text-muted-foreground hover:text-foreground">
            <X className="w-3 h-3" />
          </button>
        </div>
      )}

      {/* Options */}
      <div className="space-y-1 mb-3">
        {question.options.map((option) => (
          <div key={option.id} className="group">
            <div className="flex items-center gap-2 py-1.5">
              <Circle className="w-4 h-4 text-muted-foreground/70 flex-shrink-0" />
              {option.image && (
                <div className="relative flex-shrink-0 group/thumb">
                  <button
                    type="button"
                    onClick={() => isDataUrl(option.image) ? setPreviewImageUrl(option.image!) : openExternalUrl(option.image)}
                    className="rounded border border-border overflow-hidden focus:outline-none focus:ring-2 focus:ring-primary/50"
                  >
                    <img src={option.image} alt={option.text} className="w-8 h-8 object-cover hover:opacity-80 transition-opacity" />
                  </button>
                  <button 
                    onClick={() => setQuestions(prev => prev.map(q => q.id === question.id && q.type === 'multiple-choice' ? { ...q, options: q.options.map(o => o.id === option.id ? { ...o, image: null } : o) } : q) as PollQuestion[])}
                    className="absolute -top-1.5 -right-1.5 bg-background border border-border rounded-full p-0.5 text-muted-foreground hover:text-foreground shadow-sm opacity-0 group-hover/thumb:opacity-100 transition-opacity"
                  >
                    <X className="w-2.5 h-2.5" />
                  </button>
                </div>
              )}
              <div className="flex-1 flex flex-col bg-muted/50 rounded px-3 py-2">
                <div className="flex items-center">
                  {editingOption === `${question.id}-${option.id}` ? (
                    <input
                      type="text"
                      value={option.text}
                      onChange={(e) => setQuestions(prev => prev.map(q => q.id === question.id && q.type === 'multiple-choice' ? { ...q, options: q.options.map(o => o.id === option.id ? { ...o, text: e.target.value } : o) } : q) as PollQuestion[])}
                      onBlur={() => setEditingOption(null)}
                      onKeyDown={(e) => e.key === 'Enter' && setEditingOption(null)}
                      autoFocus
                      className="flex-1 text-sm bg-transparent outline-none text-foreground"
                    />
                  ) : (
                    <div onClick={() => setEditingOption(`${question.id}-${option.id}`)} className="flex-1 text-sm text-foreground cursor-text">
                      {option.text}
                    </div>
                  )}
                  <button
                    onClick={() => { setShowMediaPopup({ type: 'option', questionId: question.id, optionId: option.id }); setMediaType('image') }}
                    className="ml-2 text-primary hover:text-primary/80 transition-colors flex-shrink-0"
                  >
                    <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                      <rect x="3" y="3" width="18" height="18" rx="2" />
                      <circle cx="8.5" cy="8.5" r="1.5" fill="currentColor" />
                      <path d="M21 15l-5-5L5 21" />
                    </svg>
                  </button>
                </div>
                {option.link && (
                  <div className="flex items-center gap-1 mt-1 text-xs text-primary">
                    <Link className="w-3 h-3" />
                    <button
                      type="button"
                      onClick={() => openExternalUrl(option.link)}
                      className="truncate hover:underline max-w-[200px] text-left"
                    >
                      {option.link}
                    </button>
                    <button 
                      onClick={() => setQuestions(prev => prev.map(q => q.id === question.id && q.type === 'multiple-choice' ? { ...q, options: q.options.map(o => o.id === option.id ? { ...o, link: null } : o) } : q) as PollQuestion[])}
                      className="text-muted-foreground hover:text-foreground"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                )}
              </div>
              <button
                onClick={() => setQuestions(prev => prev.map(q => q.id === question.id && q.type === 'multiple-choice' ? { ...q, options: q.options.filter(o => o.id !== option.id) } : q) as PollQuestion[])}
                disabled={question.options.length <= 2}
                className={cn("p-1 transition-colors flex-shrink-0", question.options.length > 2 ? "text-red-500 hover:text-red-600" : "text-muted-foreground/30 cursor-not-allowed")}
              >
                <Trash2 className="w-5 h-5" />
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* Add Option & Multiple Selections */}
      <div className="flex items-center justify-between">
        <button
          onClick={() => setQuestions(prev => prev.map(q => q.id === question.id && q.type === 'multiple-choice' ? { ...q, options: [...q.options, { id: String(Date.now()), text: `Option ${q.options.length + 1}`, image: null, link: null }] } : q) as PollQuestion[])}
          className="flex items-center gap-1.5 text-sm text-primary hover:text-primary/80 transition-colors"
        >
          <Plus className="w-4 h-4" />
          Add option
        </button>
        <div className="flex items-center gap-2">
          <Switch
            checked={question.multipleSelections}
            onCheckedChange={(checked) => updateQuestion(question.id, { multipleSelections: !!checked })}
            className="data-[state=checked]:bg-primary"
          />
          <span className="text-sm text-foreground">Multiple selections</span>
        </div>
      </div>
    </div>
  )

  const renderRatingQuestion = (question: RatingQuestion, index: number) => (
    <div className="px-3 sm:px-4 py-3">
      {/* Question input */}
      <div className="flex items-start gap-2 mb-4">
        <input
          type="text"
          value={question.text}
          onChange={(e) => updateQuestion(question.id, { text: e.target.value })}
          placeholder="Enter your question"
            className="flex-1 text-sm text-foreground bg-transparent border-b-2 border-muted-foreground/40 focus:border-primary pb-2 focus:outline-none transition-colors"
        />
      </div>

      {/* Rating symbols */}
      <div className="flex flex-wrap items-center gap-2 mb-4">
        {Array.from({ length: question.levels }).map((_, i) => (
          <div key={i}>{renderRatingSymbol(i, question.symbol)}</div>
        ))}
      </div>

      {/* Levels & Symbol controls */}
      <div className="flex items-center gap-4 mb-4">
        <div className="flex items-center gap-2">
          <span className="text-sm text-foreground">Levels:</span>
          <div className="relative">
            <button
              onClick={() => setShowLevelsDropdown(showLevelsDropdown === question.id ? null : question.id)}
              className="flex items-center gap-2 bg-muted border border-border rounded px-3 py-1.5 text-sm text-foreground hover:border-primary/50 transition-colors min-w-[60px] justify-between"
            >
              {question.levels}
              <ChevronDown className="w-3 h-3 text-muted-foreground" />
            </button>
            {showLevelsDropdown === question.id && (
              <div className="absolute top-full left-0 mt-1 bg-card border border-border rounded shadow-lg z-10 min-w-[60px] overflow-hidden max-h-[200px] overflow-y-auto">
                {[2, 3, 4, 5, 6, 7, 8, 9, 10].map((num) => (
                  <button key={num} onClick={() => { updateQuestion(question.id, { levels: num }); setShowLevelsDropdown(null) }}
                    className={cn("w-full px-3 py-1.5 text-sm text-left hover:bg-muted transition-colors", question.levels === num && "bg-primary/10")}
                  >{num}</button>
                ))}
              </div>
            )}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-sm text-foreground">Symbol:</span>
          <div className="relative">
            <button
              onClick={() => setShowSymbolDropdown(showSymbolDropdown === question.id ? null : question.id)}
              className="flex items-center gap-2 bg-muted border border-border rounded px-3 py-1.5 text-sm text-foreground hover:border-primary/50 transition-colors min-w-[140px] justify-between"
            >
              <div className="flex items-center gap-2">
                <div className="w-4 h-4 flex items-center justify-center [&>svg]:w-4 [&>svg]:h-4 [&>div]:w-4 [&>div]:h-4 [&>div]:text-[8px]">
                  {getSymbolIcon(question.symbol)}
                </div>
                <span>{SYMBOL_OPTIONS.find(s => s.value === question.symbol)?.label ?? question.symbol}</span>
              </div>
              <ChevronDown className="w-3 h-3 text-muted-foreground" />
            </button>
            {showSymbolDropdown === question.id && (
              <div className="absolute top-full left-0 mt-1 bg-card border border-border rounded shadow-lg z-10 w-full overflow-hidden">
                {SYMBOL_OPTIONS.map((s) => (
                  <button key={s.value} onClick={() => { updateQuestion(question.id, { symbol: s.value }); setShowSymbolDropdown(null) }}
                    className={cn("w-full px-3 py-2 text-sm text-left hover:bg-muted transition-colors flex items-center gap-2.5", question.symbol === s.value && "bg-primary/10")}
                  >
                    <div className="w-4 h-4 flex items-center justify-center [&>svg]:w-4 [&>svg]:h-4 [&>div]:w-4 [&>div]:h-4 [&>div]:text-[8px]">
                      {getSymbolIcon(s.value)}
                    </div>
                    {s.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Level labels */}
      <div className="space-y-3">
        <div className="flex items-center gap-3">
          <span className="text-sm text-foreground w-14">Level 1:</span>
          <input type="text" value={question.level1Label} onChange={(e) => updateQuestion(question.id, { level1Label: e.target.value })}
            placeholder="Input a label (optional)"
            className="flex-1 text-sm text-foreground bg-muted/50 border border-border rounded px-3 py-1.5 placeholder:text-muted-foreground focus:outline-none focus:border-primary/50 transition-colors" />
        </div>
        <div className="flex items-center gap-3">
          <span className="text-sm text-foreground w-14">Level {question.levels}:</span>
          <input type="text" value={question.levelMaxLabel} onChange={(e) => updateQuestion(question.id, { levelMaxLabel: e.target.value })}
            placeholder="Input a label (optional)"
            className="flex-1 text-sm text-foreground bg-muted/50 border border-border rounded px-3 py-1.5 placeholder:text-muted-foreground focus:outline-none focus:border-primary/50 transition-colors" />
        </div>
      </div>
    </div>
  )

  const renderRankingQuestion = (question: RankingQuestion, index: number) => (
    <div className="px-3 sm:px-4 py-3">
      {/* Question input */}
      <div className="flex items-center gap-2 mb-4">
        {question.image && (
          <div className="relative flex-shrink-0 group/thumb">
            <button
              type="button"
              onClick={() => isDataUrl(question.image) ? setPreviewImageUrl(question.image!) : openExternalUrl(question.image)}
              className="rounded border border-border overflow-hidden focus:outline-none focus:ring-2 focus:ring-primary/50"
            >
              <img src={question.image} alt="Question" className="w-10 h-10 object-cover hover:opacity-80 transition-opacity" />
            </button>
            <button 
              onClick={() => updateQuestion(question.id, { image: null })}
              className="absolute -top-1.5 -right-1.5 bg-background border border-border rounded-full p-0.5 text-muted-foreground hover:text-foreground shadow-sm opacity-0 group-hover/thumb:opacity-100 transition-opacity"
            >
              <X className="w-2.5 h-2.5" />
            </button>
          </div>
        )}
        {!question.image && question.link && (
          <div className="relative flex-shrink-0 group/thumb flex items-center">
            <button
              type="button"
              onClick={() => openExternalUrl(question.link)}
              className="text-xs font-semibold text-red-500 hover:text-red-600 transition-colors underline"
            >
              Link
            </button>
            <button 
              onClick={() => updateQuestion(question.id, { link: null })}
              className="ml-1 text-muted-foreground hover:text-foreground opacity-0 group-hover/thumb:opacity-100 transition-opacity"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        )}
        <input
          type="text"
          value={question.text}
          onChange={(e) => updateQuestion(question.id, { text: e.target.value })}
          className="flex-1 text-sm text-foreground bg-transparent border-b border-border pb-2 focus:outline-none focus:border-primary transition-colors"
          placeholder="Type your question here"
        />
        <button
          onClick={() => { setShowMediaPopup({ type: 'question', questionId: question.id }); setMediaType('image') }}
          className="text-primary hover:text-primary/80 p-1 transition-colors"
        >
          <ImageIcon className="w-4 h-4" />
        </button>
      </div>

      {/* Ranking options */}
      <div className="mb-3 space-y-1.5">
        {question.options.map((option, optIndex) => (
          <div key={option.id} className="group flex items-center gap-2">
            {/* Decorative six-dot icon */}
            <div className="flex-shrink-0 grid grid-cols-2 gap-[3px] text-muted-foreground/40">
              <div className="w-[3px] h-[3px] rounded-full bg-current" />
              <div className="w-[3px] h-[3px] rounded-full bg-current" />
              <div className="w-[3px] h-[3px] rounded-full bg-current" />
              <div className="w-[3px] h-[3px] rounded-full bg-current" />
              <div className="w-[3px] h-[3px] rounded-full bg-current" />
              <div className="w-[3px] h-[3px] rounded-full bg-current" />
            </div>

            {/* Rank number */}
            <span className="text-sm font-semibold text-muted-foreground w-4 text-center flex-shrink-0">{optIndex + 1}</span>

            {/* Image thumbnail */}
            {option.image && (
              <div className="relative flex-shrink-0 group/thumb">
                <button
                  type="button"
                  onClick={() => isDataUrl(option.image) ? setPreviewImageUrl(option.image!) : openExternalUrl(option.image)}
                  className="rounded border border-border/50 overflow-hidden focus:outline-none focus:ring-2 focus:ring-primary/50"
                >
                  <img src={option.image} alt={option.text} className="w-7 h-7 object-cover hover:opacity-80 transition-opacity" />
                </button>
                <button 
                  onClick={() => setQuestions(prev => prev.map(q => q.id === question.id && q.type === 'ranking' ? { ...q, options: q.options.map(o => o.id === option.id ? { ...o, image: null } : o) } : q) as PollQuestion[])}
                  className="absolute -top-1.5 -right-1.5 bg-background border border-border rounded-full p-0.5 text-muted-foreground hover:text-foreground shadow-sm opacity-0 group-hover/thumb:opacity-100 transition-opacity"
                >
                  <X className="w-2.5 h-2.5" />
                </button>
              </div>
            )}
            {/* Link label */}
            {!option.image && option.link && (
              <div className="relative flex-shrink-0 group/thumb flex items-center">
                <button
                  type="button"
                  onClick={() => openExternalUrl(option.link)}
                  className="text-xs font-semibold text-red-500 hover:text-red-600 transition-colors underline"
                >
                  Link
                </button>
                <button 
                  onClick={() => setQuestions(prev => prev.map(q => q.id === question.id && q.type === 'ranking' ? { ...q, options: q.options.map(o => o.id === option.id ? { ...o, link: null } : o) } : q) as PollQuestion[])}
                  className="ml-1 text-muted-foreground hover:text-foreground opacity-0 group-hover/thumb:opacity-100 transition-opacity"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            )}

            {/* Highlighted container with text + media button */}
            <div className="flex-1 flex items-center bg-muted/50 rounded px-3 py-2">
              <input
                type="text"
                value={option.text}
                onChange={(e) => setQuestions(prev => prev.map(q => q.id === question.id && q.type === 'ranking' ? { ...q, options: q.options.map(o => o.id === option.id ? { ...o, text: e.target.value } : o) } : q) as PollQuestion[])}
                className="flex-1 text-sm bg-transparent outline-none text-foreground min-w-0"
                placeholder={`Option ${optIndex + 1}`}
              />
              <button
                onClick={() => { setShowMediaPopup({ type: 'option', questionId: question.id, optionId: option.id }); setMediaType('image') }}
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

            {/* Delete button OUTSIDE highlighted area */}
            <button
              onClick={() => setQuestions(prev => prev.map(q => q.id === question.id && q.type === 'ranking' ? { ...q, options: q.options.filter(o => o.id !== option.id) } : q) as PollQuestion[])}
              disabled={question.options.length <= 2}
              className={cn("flex-shrink-0 transition-colors", question.options.length > 2 ? "text-red-500 hover:text-red-600" : "text-muted-foreground/30 cursor-not-allowed")}
            >
              <Trash2 className="w-5 h-5" />
            </button>
          </div>
        ))}
      </div>

      {/* Add option */}
      <button
        onClick={() => setQuestions(prev => prev.map(q => q.id === question.id && q.type === 'ranking' ? { ...q, options: [...q.options, { id: String(Date.now()), text: `Option ${q.options.length + 1}`, image: null, link: null }] } : q) as PollQuestion[])}
        className="flex items-center gap-1.5 text-sm text-primary hover:text-primary/80 transition-colors"
      >
        <Plus className="w-4 h-4" />
        Add option
      </button>
    </div>
  )

  return (
    <div className="bg-card rounded-lg shadow-lg w-full max-w-lg mx-auto border border-border relative">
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
        <button onClick={onClose} className="text-muted-foreground hover:text-foreground transition-colors p-1">
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Questions */}
      <div>
        {questions.map((question, index) => (
          <div key={question.id} className="border-b border-border">
            {/* Question header: type badge + number + delete */}
            <div className="flex items-center justify-between px-3 sm:px-4 pt-3 pb-1">
              <div className="flex items-center gap-2">
                <span className="text-xs text-muted-foreground font-medium">Question {index + 1}</span>
                <span className="text-[10px] text-muted-foreground/70">-</span>
                <div className="relative" ref={showTypeDropdown === question.id ? typeDropdownRef : undefined}>
                  <button
                    type="button"
                    onClick={() => setShowTypeDropdown(showTypeDropdown === question.id ? null : question.id)}
                    className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors rounded px-1.5 py-0.5 hover:bg-muted"
                  >
                    {getTypeIcon(question.type)}
                    <span>{getTypeLabel(question.type)}</span>
                    <ChevronDown className="w-3 h-3" />
                  </button>
                  {showTypeDropdown === question.id && (
                    <div className="absolute top-full left-0 mt-1 bg-card border border-border rounded-lg shadow-lg z-20 min-w-[170px] overflow-hidden py-1">
                      <button
                        onClick={() => changeQuestionType(question.id, 'multiple-choice')}
                        className={cn("w-full px-3 py-2 text-sm text-left hover:bg-muted transition-colors flex items-center gap-2.5", question.type === 'multiple-choice' && "bg-primary/10 text-primary")}
                      >
                        <div className="w-4 h-4 rounded-full border-[3px] border-primary flex-shrink-0" />
                        <span>Multiple Choice</span>
                      </button>
                      <button
                        onClick={() => changeQuestionType(question.id, 'rating')}
                        className={cn("w-full px-3 py-2 text-sm text-left hover:bg-muted transition-colors flex items-center gap-2.5", question.type === 'rating' && "bg-primary/10 text-primary")}
                      >
                        <svg className="w-4 h-4 text-amber-500 flex-shrink-0" viewBox="0 0 24 24" fill="currentColor">
                          <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
                        </svg>
                        <span>Rating</span>
                      </button>
                      <button
                        onClick={() => changeQuestionType(question.id, 'ranking')}
                        className={cn("w-full px-3 py-2 text-sm text-left hover:bg-muted transition-colors flex items-center gap-2.5", question.type === 'ranking' && "bg-primary/10 text-primary")}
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
              {questions.length > 1 && (
                <button onClick={() => deleteQuestion(question.id)} className="text-red-500 hover:text-red-600 p-1" title="Delete question">
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>

            {/* Render question body based on type */}
            {question.type === 'multiple-choice' && renderMCQuestion(question, index)}
            {question.type === 'rating' && renderRatingQuestion(question, index)}
            {question.type === 'ranking' && renderRankingQuestion(question, index)}
          </div>
        ))}
      </div>

      {/* Unified Footer */}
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
        isSaveDisabled={false}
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
              <button onClick={() => { setShowMediaPopup(null); setMediaPreview(null) }} className="text-muted-foreground hover:text-foreground"><X className="w-4 h-4" /></button>
            </div>
            <div className="grid grid-cols-2 gap-2 mb-4">
              {[
                { type: 'link' as const, icon: <Link className="w-4 h-4" />, label: 'Link' },
                { type: 'image' as const, icon: <ImageIcon className="w-4 h-4" />, label: 'Upload Image' },
                { type: 'photo' as const, icon: <Camera className="w-4 h-4" />, label: 'Photo' },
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
                  className={cn("flex items-center gap-2 px-3 py-2 rounded-lg border text-sm transition-colors", mediaType === type ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground hover:text-foreground hover:border-muted-foreground")}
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
                className="w-full px-3 py-2 text-sm bg-muted border border-border rounded-lg text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary mb-3"
              />
            )}

            <div className="flex justify-end gap-2">
              <button onClick={() => { setShowMediaPopup(null); setMediaPreview(null) }} className="px-3 py-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors">Cancel</button>
              <button onClick={() => { handleAddMedia(); setMediaPreview(null) }} disabled={!mediaUrl.trim()}
                className={cn("px-4 py-1.5 text-sm rounded-lg transition-colors", mediaUrl.trim() ? "bg-primary text-primary-foreground hover:bg-primary/90" : "bg-muted text-muted-foreground cursor-not-allowed")}
              >Add</button>
            </div>
          </div>
        </div>
      )}

      {/* Fullscreen image preview (data URLs / uploaded images) */}
      {previewImageUrl && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4"
          onClick={() => setPreviewImageUrl(null)}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => e.key === 'Escape' && setPreviewImageUrl(null)}
          aria-label="Close"
        >
          <button
            type="button"
            className="absolute top-3 right-3 p-2 rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors"
            onClick={(e) => { e.stopPropagation(); setPreviewImageUrl(null) }}
            aria-label="Close"
          >
            <X className="w-6 h-6" />
          </button>
          <img
            src={previewImageUrl}
            alt=""
            className="max-w-full max-h-[90vh] w-auto h-auto object-contain rounded"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </div>
  )
}
