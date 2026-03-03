'use client'

import type { Poll, PollStatus, PollType } from './types'
import { getMondayStorage, setMondayStorage } from './monday-sdk'
import {
  isSupabaseConfigured,
  fetchPollsFromSupabase,
  fetchPollByIdFromSupabase,
  createPollInSupabase,
  updatePollStatusInSupabase,
  deletePollInSupabase,
  insertVoteInSupabase,
  addParticipantInSupabase,
  addParticipantsByIds,
} from './supabase-polls'
import { canUpdatePoll, canDeletePoll, markPollAsCreatedByUs, getOurCreatedPollIds } from './supabase-safety'

// Monday storage key (only used when Supabase is NOT configured)
const MONDAY_STORAGE_KEY = 'polls-app-data'

// Generate a unique poll ID (used only in non-Supabase mode)
function generatePollId(): string {
  const timestamp = Date.now().toString(36)
  const randomPart = Math.random().toString(36).substring(2, 10)
  return `poll-${timestamp}-${randomPart}`
}

export interface StoredPoll extends Omit<Poll, 'options' | 'ratingOptions' | 'rankingOptions'> {
  question: string
  options: { id: string; text: string; votes: number; image?: string | null; link?: string | null }[]
  image?: string | null
  link?: string | null
  symbol?: 'number' | 'star' | 'thumblike' | 'smileface' | 'heart' | 'checkmark' | 'trophy' | 'flag' | 'lightbulb'
  audience?: string
  participants?: string[]
  isCreator?: boolean
  isParticipant?: boolean
  hasSubmitted?: boolean
  groupId?: string
  groupIndex?: number
  groupTotal?: number
  /** When true, multiple-choice poll allows selecting more than one option. */
  isMultiSelect?: boolean
}

// In-memory cache only — never written to localStorage
let pollsCache: StoredPoll[] | null = null
// Tracks whether a background refresh is already in-flight so we don't double-fetch
let backgroundFetchInFlight = false
// Optimistic status overrides: pollId -> { status, expiresAt }
// Prevents background refreshes from overwriting recent local status changes
const optimisticStatuses = new Map<string, { status: PollStatus; expiresAt: number }>()
// Listeners notified when a background refresh completes
type PollsListener = (polls: StoredPoll[]) => void
const pollsListeners = new Set<PollsListener>()

export function subscribeToPollUpdates(fn: PollsListener): () => void {
  pollsListeners.add(fn)
  return () => pollsListeners.delete(fn)
}

function notifyListeners(polls: StoredPoll[]): void {
  pollsListeners.forEach((fn) => fn(polls))
}

// Get polls from in-memory cache (sync, instant)
export function getPolls(): StoredPoll[] {
  return pollsCache ?? []
}

/** Apply optimistic status overrides to a fresh list from Supabase.
 *  Prevents a slow/stale DB response from reverting a status the user just changed. */
function applyOptimisticOverrides(polls: StoredPoll[]): StoredPoll[] {
  if (optimisticStatuses.size === 0) return polls
  const now = Date.now()
  return polls.map((p) => {
    const override = optimisticStatuses.get(p.id)
    if (override && override.expiresAt > now) {
      return { ...p, status: override.status }
    }
    if (override) optimisticStatuses.delete(p.id)
    return p
  })
}

/** Fetch fresh polls in the background and notify listeners when done. */
export function refreshPollsInBackground(): void {
  if (backgroundFetchInFlight) return
  backgroundFetchInFlight = true
  fetchPollsFromSupabase()
    .then((list) => {
      const merged = applyOptimisticOverrides(list)
      pollsCache = merged
      notifyListeners(merged)
    })
    .catch((e) => console.warn('[poll-store] background refresh failed:', e))
    .finally(() => { backgroundFetchInFlight = false })
}

// Fetch polls: returns cache immediately if available (stale-while-revalidate),
// then kicks off a background refresh so UI updates shortly after.
export async function getPollsAsync(): Promise<StoredPoll[]> {
  if (typeof window === 'undefined') return []

  if (isSupabaseConfigured()) {
    // If we already have cached data, return it instantly and refresh in background
    if (pollsCache !== null) {
      refreshPollsInBackground()
      return pollsCache
    }
    // First load — must wait for data
    try {
      const list = await fetchPollsFromSupabase()
      pollsCache = list
      return list
    } catch (e) {
      console.error('[poll-store] getPollsAsync Supabase failed:', e)
      return pollsCache ?? []
    }
  }

  // Non-Supabase: use Monday storage
  const stored = await getMondayStorage(MONDAY_STORAGE_KEY)
  if (stored) {
    try {
      pollsCache = JSON.parse(stored)
      return pollsCache || []
    } catch {
      return []
    }
  }
  return []
}

// Update in-memory cache and persist to Monday storage (non-Supabase only)
function savePolls(polls: StoredPoll[]): void {
  pollsCache = polls
  if (!isSupabaseConfigured()) {
    setMondayStorage(MONDAY_STORAGE_KEY, JSON.stringify(polls)).catch(() => {})
  }
}

// Add a new poll. Always awaits Supabase so the poll is real before returning.
export async function addPoll(
  poll: Omit<StoredPoll, 'id' | 'createdAt' | 'lastActivity' | 'totalResponses'> & { participantIds?: string[] }
): Promise<StoredPoll> {
  if (isSupabaseConfigured()) {
    const created = await createPollInSupabase(poll)
    if (created) {
      const polls = getPolls().filter((p) => p.id !== created.id)
      polls.unshift(created)
      savePolls(polls)
      // Save individually-added participant IDs to poll_participants table
      if (poll.participantIds && poll.participantIds.length > 0) {
        addParticipantsByIds(created.id, poll.participantIds).catch(() => {})
      }
      return created
    }
  }
  // Non-Supabase fallback
  const polls = getPolls()
  const newPoll: StoredPoll = {
    ...poll,
    id: generatePollId(),
    createdAt: new Date().toISOString(),
    lastActivity: new Date().toISOString(),
    totalResponses: 0,
    isCreator: true,
  }
  polls.unshift(newPoll)
  savePolls(polls)
  markPollAsCreatedByUs(newPoll.id)
  return newPoll
}

// Add a poll that was shared with current user (to participate)
export function addReceivedPoll(poll: Omit<StoredPoll, 'id' | 'createdAt' | 'lastActivity' | 'totalResponses' | 'isCreator' | 'isParticipant'> & { id: string }): StoredPoll {
  const polls = getPolls()
  if (polls.find(p => p.id === poll.id)) {
    return polls.find(p => p.id === poll.id)!
  }
  const receivedPoll: StoredPoll = {
    ...poll,
    createdAt: new Date().toISOString(),
    lastActivity: new Date().toISOString(),
    totalResponses: 0,
    isCreator: false,
    isParticipant: true,
  }
  polls.unshift(receivedPoll)
  savePolls(polls)
  return receivedPoll
}

// Get a single poll by ID (from in-memory cache)
export function getPollById(pollId: string): StoredPoll | null {
  return getPolls().find(p => p.id === pollId) || null
}

// Get all polls in the same group, sorted by groupIndex
export function getPollsByGroupId(groupId: string): StoredPoll[] {
  if (!groupId) return []
  return getPolls()
    .filter(p => p.groupId === groupId)
    .sort((a, b) => (a.groupIndex ?? 0) - (b.groupIndex ?? 0))
}

// Update a poll's status — awaits Supabase so callers can refresh after DB is updated
export async function updatePollStatus(pollId: string, status: PollStatus): Promise<void> {
  // Register optimistic override for 10s so background refreshes don't revert this change
  optimisticStatuses.set(pollId, { status, expiresAt: Date.now() + 10_000 })

  const polls = getPolls()
  const index = polls.findIndex((p) => p.id === pollId)
  if (index !== -1) {
    polls[index].status = status
    polls[index].lastActivity = new Date().toISOString()
    savePolls(polls)
    if (isSupabaseConfigured() && canUpdatePoll(pollId)) {
      await updatePollStatusInSupabase(pollId, status).catch((e) =>
        console.error('[poll-store] updatePollStatus Supabase:', e)
      )
    }
  }
}

// Delete a poll
export function deletePoll(pollId: string): void {
  const allPolls = getPolls()
  const poll = allPolls.find((p) => p.id === pollId)
  const polls = allPolls.filter((p) => p.id !== pollId)
  savePolls(polls)
  if (isSupabaseConfigured()) {
    // Allow delete if isCreator flag from Supabase says so, OR if localStorage safety check passes
    const allowedByCreatorFlag = poll?.isCreator === true
    const allowedBySafety = canDeletePoll(pollId)
    if (allowedByCreatorFlag || allowedBySafety) {
      deletePollInSupabase(pollId).catch((e) =>
        console.error('[poll-store] deletePoll Supabase:', e)
      )
    }
  }
}

// Get polls by status
export function getPollsByStatus(status: PollStatus): StoredPoll[] {
  return getPolls().filter(p => p.status === status)
}

export function getLivePolls(): StoredPoll[] {
  return getPolls().filter(p => p.status === 'active')
}

export function getDraftPolls(): StoredPoll[] {
  return getPolls().filter(p => p.status === 'draft')
}

export function getMyPolls(): StoredPoll[] {
  return getPolls().filter(p => p.isCreator !== false)
}

export function getReceivedPolls(): StoredPoll[] {
  return getPolls().filter(p => p.isParticipant === true)
}

// Record a vote (multiple choice)
export async function recordVote(
  pollId: string,
  optionId: string,
  previousOptionId?: string | null
): Promise<StoredPoll | null> {
  const polls = getPolls()
  const index = polls.findIndex((p) => p.id === pollId)
  if (index === -1) return null
  const poll = polls[index]

  if (isSupabaseConfigured()) {
    await addParticipantInSupabase(pollId)
    const option = poll.options.find((o) => o.id === optionId)
    const ok = await insertVoteInSupabase(pollId, optionId, 0, {
      question: poll.question,
      selected_answer: option?.text ?? undefined,
    })
    if (ok) {
      const updated = await fetchPollByIdFromSupabase(pollId)
      if (updated) {
        const next = getPolls().map((p) => (p.id === pollId ? updated : p))
        savePolls(next)
        return updated
      }
    }
  }

  // Non-Supabase fallback
  if (previousOptionId) {
    const prevOption = poll.options.find((o) => o.id === previousOptionId)
    if (prevOption && prevOption.votes > 0) {
      prevOption.votes -= 1
      poll.totalResponses = Math.max(0, (poll.totalResponses || 0) - 1)
    }
  }
  const option = poll.options.find((o) => o.id === optionId)
  if (option) {
    option.votes = (option.votes || 0) + 1
    poll.totalResponses = (poll.totalResponses || 0) + 1
    poll.lastActivity = new Date().toISOString()
  }
  if (poll.isParticipant) poll.hasSubmitted = true
  savePolls(polls)
  return poll
}

// Record multiple votes (multi-select)
export async function recordMultipleVotes(
  pollId: string,
  optionIds: string[],
  previousOptionIds?: string[]
): Promise<StoredPoll | null> {
  const polls = getPolls()
  const index = polls.findIndex((p) => p.id === pollId)
  if (index === -1) return null
  const poll = polls[index]

  if (isSupabaseConfigured()) {
    await addParticipantInSupabase(pollId)
    const selectedTexts = optionIds.map((id) => poll.options.find((o) => o.id === id)?.text ?? id).join(', ')
    const ok = await insertVoteInSupabase(pollId, JSON.stringify(optionIds), 0, {
      question: poll.question,
      selected_answer: selectedTexts,
    })
    if (ok) {
      const updated = await fetchPollByIdFromSupabase(pollId)
      if (updated) {
        const next = getPolls().map((p) => (p.id === pollId ? updated : p))
        savePolls(next)
        return updated
      }
    }
  }

  if (previousOptionIds?.length) {
    for (const prevId of previousOptionIds) {
      const prevOption = poll.options.find((o) => o.id === prevId)
      if (prevOption && prevOption.votes > 0) prevOption.votes -= 1
    }
    poll.totalResponses = Math.max(0, (poll.totalResponses || 0) - 1)
  }
  for (const optionId of optionIds) {
    const option = poll.options.find((o) => o.id === optionId)
    if (option) option.votes = (option.votes || 0) + 1
  }
  poll.totalResponses = (poll.totalResponses || 0) + 1
  poll.lastActivity = new Date().toISOString()
  savePolls(polls)
  return poll
}

// Record a rating vote
export async function recordRatingVote(
  pollId: string,
  rating: number,
  previousRating?: number | null
): Promise<StoredPoll | null> {
  const polls = getPolls()
  const index = polls.findIndex((p) => p.id === pollId)
  if (index === -1) return null
  const poll = polls[index]

  if (isSupabaseConfigured()) {
    await addParticipantInSupabase(pollId)
    const ratingOption = poll.options.find((o) => o.id === rating.toString() || o.text === rating.toString())
    const ok = await insertVoteInSupabase(pollId, String(rating), 0, {
      question: poll.question,
      selected_answer: ratingOption?.text ?? String(rating),
    })
    if (ok) {
      const updated = await fetchPollByIdFromSupabase(pollId)
      if (updated) {
        const next = getPolls().map((p) => (p.id === pollId ? updated : p))
        savePolls(next)
        return updated
      }
    }
  }

  if (previousRating != null) {
    const prevOption = poll.options.find(
      (o) => o.id === previousRating.toString() || o.text === previousRating.toString()
    )
    if (prevOption && prevOption.votes > 0) {
      prevOption.votes -= 1
      poll.totalResponses = Math.max(0, (poll.totalResponses || 0) - 1)
    }
  }
  const option = poll.options.find((o) => o.id === rating.toString() || o.text === rating.toString())
  if (option) {
    option.votes = (option.votes || 0) + 1
    poll.totalResponses = (poll.totalResponses || 0) + 1
    poll.lastActivity = new Date().toISOString()
  }
  savePolls(polls)
  return poll
}

// Record ranking votes
export async function recordRankingVotes(
  pollId: string,
  rankedOptionIds: string[],
  previousRanking?: string[]
): Promise<StoredPoll | null> {
  const polls = getPolls()
  const index = polls.findIndex((p) => p.id === pollId)
  if (index === -1) return null
  const poll = polls[index]

  if (isSupabaseConfigured()) {
    await addParticipantInSupabase(pollId)
    const rankingText = rankedOptionIds
      .map((id, i) => {
        const o = poll.options.find((opt) => opt.id === id)
        return `${i + 1}. ${o?.text ?? id}`
      })
      .join(', ')
    const ok = await insertVoteInSupabase(pollId, JSON.stringify(rankedOptionIds), 0, {
      question: poll.question,
      selected_answer: rankingText,
    })
    if (ok) {
      const updated = await fetchPollByIdFromSupabase(pollId)
      if (updated) {
        const next = getPolls().map((p) => (p.id === pollId ? updated : p))
        savePolls(next)
        return updated
      }
    }
  }

  const totalOptions = rankedOptionIds.length
  if (previousRanking?.length) {
    previousRanking.forEach((optionId, rankIndex) => {
      const option = poll.options.find((o) => o.id === optionId)
      if (option) {
        const points = totalOptions - rankIndex
        option.votes = Math.max(0, (option.votes || 0) - points)
      }
    })
    poll.totalResponses = Math.max(0, (poll.totalResponses || 0) - 1)
  }
  rankedOptionIds.forEach((optionId, rankIndex) => {
    const option = poll.options.find((o) => o.id === optionId)
    if (option) {
      const points = totalOptions - rankIndex
      option.votes = (option.votes || 0) + points
    }
  })
  poll.totalResponses = (poll.totalResponses || 0) + 1
  poll.lastActivity = new Date().toISOString()
  if (poll.isParticipant) poll.hasSubmitted = true
  savePolls(polls)
  return poll
}

// Seed sample received polls (non-Supabase mode only)
export function seedSampleReceivedPolls(): void {
  if (typeof window === 'undefined') return
  if (isSupabaseConfigured()) return

  const polls = getPolls()
  const sampleReceived: StoredPoll[] = [
    {
      id: 'received-mc-sample',
      title: 'Where should we hold the team offsite?',
      question: 'Where should we hold the team offsite?',
      type: 'multiple-choice',
      status: 'active',
      creator: 'Sarah M.',
      createdAt: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(),
      lastActivity: new Date(Date.now() - 30 * 60 * 1000).toISOString(),
      totalResponses: 12,
      isCreator: false,
      isParticipant: true,
      hasSubmitted: true,
      audience: 'Engineering Team',
      options: [
        { id: 'mc-1', text: 'Mountain Lodge', votes: 5 },
        { id: 'mc-2', text: 'Beach Resort', votes: 4 },
        { id: 'mc-3', text: 'City Conference Center', votes: 2 },
        { id: 'mc-4', text: 'Co-working Retreat', votes: 1 },
      ],
    },
    {
      id: 'received-rating-sample',
      title: 'How satisfied are you with the new onboarding process?',
      question: 'How satisfied are you with the new onboarding process?',
      type: 'rating',
      status: 'active',
      creator: 'James R.',
      createdAt: new Date(Date.now() - 1 * 24 * 60 * 60 * 1000).toISOString(),
      lastActivity: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(),
      totalResponses: 8,
      isCreator: false,
      isParticipant: true,
      audience: 'All Hands',
      options: [
        { id: '1', text: '1', votes: 0 },
        { id: '2', text: '2', votes: 1 },
        { id: '3', text: '3', votes: 2 },
        { id: '4', text: '4', votes: 3 },
        { id: '5', text: '5', votes: 2 },
      ],
    },
    {
      id: 'received-ranking-sample',
      title: 'Rank your preferred project management tools',
      question: 'Rank your preferred project management tools',
      type: 'ranking',
      status: 'active',
      creator: 'Alex K.',
      createdAt: new Date(Date.now() - 4 * 60 * 60 * 1000).toISOString(),
      lastActivity: new Date(Date.now() - 1 * 60 * 60 * 1000).toISOString(),
      totalResponses: 6,
      isCreator: false,
      isParticipant: true,
      audience: 'Product Team',
      options: [
        { id: 'rk-1', text: 'Monday.com', votes: 18 },
        { id: 'rk-2', text: 'Jira', votes: 15 },
        { id: 'rk-3', text: 'Asana', votes: 12 },
        { id: 'rk-4', text: 'Trello', votes: 9 },
      ],
    },
  ]

  for (const sample of sampleReceived) {
    if (!polls.find(p => p.id === sample.id)) {
      polls.push(sample)
    }
  }
  savePolls(polls)
}

// Get poll results with calculations
export function getPollResults(pollId: string): {
  poll: StoredPoll | null
  winner: { id: string; text: string; votes: number; percentage: number } | null
  rankedResults: { id: string; text: string; votes: number; percentage: number; rank: number }[]
  totalVotes: number
  averageRating?: number
} {
  const poll = getPollById(pollId)
  if (!poll) {
    return { poll: null, winner: null, rankedResults: [], totalVotes: 0 }
  }

  const totalVotes = poll.options.reduce((sum, opt) => sum + (opt.votes || 0), 0)

  const rankedResults = poll.options
    .map((opt) => ({
      id: opt.id,
      text: opt.text,
      votes: opt.votes || 0,
      percentage: totalVotes > 0 ? Math.round(((opt.votes || 0) / totalVotes) * 100) : 0,
      rank: 0,
    }))
    .sort((a, b) => b.votes - a.votes)
    .map((opt, idx) => ({ ...opt, rank: idx + 1 }))

  const winner = rankedResults.length > 0 && rankedResults[0].votes > 0 ? rankedResults[0] : null

  let averageRating: number | undefined
  if (poll.type === 'rating' && totalVotes > 0) {
    const weightedSum = poll.options.reduce((sum, opt) => {
      const ratingValue = parseInt(opt.id) || parseInt(opt.text) || 0
      return sum + ratingValue * (opt.votes || 0)
    }, 0)
    averageRating = weightedSum / totalVotes
  }

  return { poll, winner, rankedResults, totalVotes, averageRating }
}
