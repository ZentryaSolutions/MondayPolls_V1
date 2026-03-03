'use client'

import { supabase } from './supabase'
import { getMondayUser, getMondayContext, clearMondayContextCache } from './monday-sdk'
import { canUpdatePoll, canDeletePoll, markPollAsCreatedByUs } from './supabase-safety'
import type { StoredPoll } from './poll-store'
import type { PollStatus } from './types'

const DEV_USER_ID = 'dev-user'

// Clear Monday context cache when tab becomes visible again (user may have switched board).
// We do NOT clear on every fetch — context is cached in monday-sdk.ts and reused across calls.
if (typeof window !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') clearMondayContextCache()
  })
}

function isSupabaseConfigured(): boolean {
  return Boolean(
    typeof process !== 'undefined' &&
      process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  )
}

function getBoardIdFromEnvironment(
  ctx: Awaited<ReturnType<typeof getMondayContext>> | null
): string | null {
  if (ctx?.boardId != null) return String(ctx.boardId)
  if (typeof window === 'undefined') return null
  try {
    const params = new URLSearchParams(window.location.search)
    const fromQuery = params.get('boardId') ?? params.get('board_id')
    return fromQuery
  } catch {
    return null
  }
}

/** Get current user id for votes/participants (Monday user or dev fallback). */
export async function getCurrentUserId(): Promise<string> {
  const user = await getMondayUser()
  if (user?.id) return String(user.id)
  if (typeof window !== 'undefined') {
    let devId = localStorage.getItem('monday-polls-dev-user-id')
    if (!devId) {
      devId = `dev-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`
      localStorage.setItem('monday-polls-dev-user-id', devId)
    }
    return devId
  }
  return DEV_USER_ID
}

// ---- DB shape: id, board_id, organization_id, organization_name, question, options, ... ----
interface PollRow {
  id: string
  board_id: string | null
  organization_id?: string | null
  organization_name?: string | null
  question: string | null
  options: unknown
  is_multi_select: boolean | null
  questions: unknown
  rating_symbol: string | null
  rating_levels: number | null
  rating_labels: unknown
  created_by: string | null
  status: string | null
  audience_type: string | null
  created_at: string | null
  updated_at: string | null
  launched_at: string | null
  closed_at: string | null
}

interface VoteRow {
  id: string
  poll_id: string
  user_id: string
  option: string
  question_index: number
  created_at: string
}

interface PollImageRow {
  id: string
  poll_id: string
  image_url: string
  context: 'question' | 'option'
  question_index: number
  option_id: string | null
  created_at: string | null
}

// options in DB: array of { id, text, image?, link? }; votes come from votes table
interface OptionShape {
  id: string
  text: string
  image?: string | null
  link?: string | null
}

// questions jsonb: { type, groupId?, groupIndex?, groupTotal?, symbol? }; or question_type: { type: "ranking" }
interface QuestionsMeta {
  type?: 'multiple-choice' | 'rating' | 'ranking'
  groupId?: string
  groupIndex?: number
  groupTotal?: number
  symbol?: string
}

type PollTypeForVotes = 'multiple-choice' | 'rating' | 'ranking'

function mapDbStatusToApp(dbStatus: string | null | undefined): PollStatus {
  if (dbStatus === 'live') return 'active'
  if (dbStatus === 'draft' || dbStatus === 'closed') return dbStatus
  if (dbStatus === 'deleted') return 'closed'
  return 'draft'
}

function mapAppStatusToDb(appStatus: PollStatus): string {
  if (appStatus === 'active') return 'live'
  return appStatus
}

function parseOptions(v: unknown): OptionShape[] {
  if (!Array.isArray(v)) return []
  return v.map((o, idx) => {
    if (typeof o === 'string') {
      return { id: String(idx), text: o, image: null, link: null }
    }
    return {
      id: String((o as { id?: string }).id ?? idx),
      text: String((o as { text?: string }).text ?? ''),
      image: (o as { image?: string | null }).image ?? null,
      link: (o as { link?: string | null }).link ?? null,
    }
  })
}

function parseQuestionsMeta(v: unknown): QuestionsMeta {
  if (v && typeof v === 'object' && !Array.isArray(v)) return v as QuestionsMeta
  return {}
}

function getPollTypeFromRow(row: PollRow): PollTypeForVotes {
  const q = row.questions
  if (Array.isArray(q) && q.length > 0 && q[0] && typeof q[0] === 'object') {
    const t = (q[0] as { type?: string }).type as string | undefined
    if (t === 'ranking' || t === 'rating' || t === 'multiple-choice' || t === 'multiple choice')
      return t === 'multiple choice' ? 'multiple-choice' : (t as PollTypeForVotes)
  }
  if (row.rating_symbol != null && row.rating_levels != null) return 'rating'
  return 'multiple-choice'
}

/** Build StoredPoll from DB row + vote counts. responseCount = distinct users who voted (use when available so ranking/multi-select show correct count). */
function toStoredPoll(
  row: PollRow,
  optionVotes: Record<string, number>,
  participantUserIds: Set<string>,
  currentUserId: string,
  isCreator: boolean,
  responseCount?: number
): StoredPoll {
  const options = parseOptions(row.options)
  const type = getPollTypeFromRow(row)
  const symbol = (row.rating_symbol ?? 'number') as StoredPoll['symbol']
  const questionText = row.question ?? ''

  const optionsWithVotes = options.map((o) => ({
    ...o,
    votes: optionVotes[o.id] ?? 0,
  }))

  const totalResponses =
    responseCount !== undefined
      ? responseCount
      : optionsWithVotes.reduce((s, o) => s + o.votes, 0)
  const created = row.created_at ?? new Date().toISOString()
  const updated = row.updated_at ?? row.launched_at ?? row.closed_at ?? created
  const firstQuestion = Array.isArray(row.questions) && row.questions[0] && typeof row.questions[0] === 'object'
    ? (row.questions[0] as { groupId?: string; groupIndex?: number; groupTotal?: number; image?: string | null; link?: string | null })
    : null

  return {
    id: row.id,
    title: questionText,
    question: questionText,
    type,
    status: mapDbStatusToApp(row.status),
    creator: row.created_by ?? 'Unknown',
    createdAt: created,
    lastActivity: updated,
    totalResponses,
    options: optionsWithVotes,
    image: firstQuestion?.image ?? null,
    link: firstQuestion?.link ?? null,
    symbol: type === 'rating' ? symbol : undefined,
    audience: row.audience_type ?? undefined,
    groupId: firstQuestion?.groupId ?? undefined,
    groupIndex: firstQuestion?.groupIndex ?? undefined,
    groupTotal: firstQuestion?.groupTotal ?? undefined,
    isCreator,
    isParticipant: participantUserIds.has(currentUserId),
    hasSubmitted: false, // set by caller if we have a vote for this poll
    isMultiSelect: row.is_multi_select ?? false,
  }
}

/** Fetch vote counts per option for a poll. Only latest vote per user counts (we only INSERT, never delete). Returns counts and responseCount (distinct users). */
async function getVoteCountsByOption(
  pollId: string,
  pollType: PollTypeForVotes = 'multiple-choice'
): Promise<{ counts: Record<string, number>; responseCount: number }> {
  const empty = { counts: {} as Record<string, number>, responseCount: 0 }
  const { data, error } = await supabase
    .from('votes')
    .select('user_id, option, created_at')
    .eq('poll_id', pollId)
    .order('created_at', { ascending: false })
  if (error) return empty

  const latestByUser = new Map<string, { option: string }>()
  for (const row of (data ?? []) as { user_id: string; option: string }[]) {
    if (row.user_id && !latestByUser.has(row.user_id)) {
      latestByUser.set(row.user_id, { option: row.option })
    }
  }

  const counts: Record<string, number> = {}
  for (const { option: opt } of latestByUser.values()) {
    if (!opt) continue
    try {
      const parsed = JSON.parse(opt) as unknown
      if (Array.isArray(parsed)) {
        parsed.forEach((optionId: string, rankIndex: number) => {
          const points =
            pollType === 'ranking' ? parsed.length - rankIndex : 1
          counts[optionId] = (counts[optionId] ?? 0) + points
        })
        continue
      }
    } catch {
      // not JSON
    }
    counts[opt] = (counts[opt] ?? 0) + 1
  }
  return { counts, responseCount: latestByUser.size }
}

/** Insert rows into poll_images for a newly created poll (question image + option images). */
async function insertPollImages(
  pollId: string,
  poll: Omit<StoredPoll, 'id' | 'createdAt' | 'lastActivity' | 'totalResponses'>
): Promise<void> {
  if (!supabase) return
  const rows: { poll_id: string; image_url: string; context: 'question' | 'option'; question_index: number; option_id: string | null }[] = []
  const questionImage = (poll as { image?: string | null }).image
  if (questionImage && questionImage.trim()) {
    rows.push({ poll_id: pollId, image_url: questionImage.trim(), context: 'question', question_index: 0, option_id: null })
  }
  for (const opt of poll.options) {
    const img = (opt as { image?: string | null }).image
    if (img && img.trim()) {
      rows.push({ poll_id: pollId, image_url: img.trim(), context: 'option', question_index: 0, option_id: opt.id })
    }
  }
  if (rows.length === 0) return
  const { error } = await supabase.from('poll_images').insert(rows)
  if (error) console.warn('[supabase-polls] insertPollImages:', error.message)
}

/** Fetch poll_images for given poll IDs; returns map pollId -> { questionImage, optionImages }. */
async function fetchPollImagesMap(
  pollIds: string[]
): Promise<Record<string, { questionImage: string | null; optionImages: Record<string, string> }>> {
  const out: Record<string, { questionImage: string | null; optionImages: Record<string, string> }> = {}
  for (const id of pollIds) {
    out[id] = { questionImage: null, optionImages: {} }
  }
  if (!supabase || pollIds.length === 0) return out
  const { data: rows, error } = await supabase
    .from('poll_images')
    .select('poll_id, image_url, context, question_index, option_id')
    .in('poll_id', pollIds)
  if (error || !rows) return out
  for (const r of (rows ?? []) as Pick<PollImageRow, 'poll_id' | 'image_url' | 'context' | 'question_index' | 'option_id'>[]) {
    const cur = out[r.poll_id]
    if (!cur) continue
    if (r.context === 'question' && r.question_index === 0) {
      cur.questionImage = r.image_url
    } else if (r.context === 'option' && r.option_id) {
      cur.optionImages[r.option_id] = r.image_url
    }
  }
  return out
}

/** Merge images from poll_images into a StoredPoll (question image + option images). */
function mergePollImages(
  poll: StoredPoll,
  images: { questionImage: string | null; optionImages: Record<string, string> }
): StoredPoll {
  const next: StoredPoll = {
    ...poll,
    image: images.questionImage ?? poll.image ?? null,
    options: poll.options.map((o) => ({
      ...o,
      image: images.optionImages[o.id] ?? o.image ?? null,
    })),
  }
  return next
}

/** Fetch participant user ids for a poll (exported for launch-time notifications). */
export async function getParticipantUserIds(pollId: string): Promise<Set<string>> {
  const { data, error } = await supabase
    .from('poll_participants')
    .select('user_id')
    .eq('poll_id', pollId)
  if (error) return new Set()
  return new Set((data ?? []).map((r) => r.user_id).filter(Boolean))
}

/** Check if current user has a vote for this poll (for hasSubmitted). */
async function getUserVoteOption(pollId: string, userId: string): Promise<string | null> {
  const { data, error } = await supabase
    .from('votes')
    .select('option')
    .eq('poll_id', pollId)
    .eq('user_id', userId)
    .limit(1)
    .maybeSingle()
  if (error || !data) return null
  return (data as { option: string }).option ?? null
}

/** Batch-load votes + participants for many polls at once to avoid N+1 queries. */
async function getVotesAndParticipantsForPolls(
  rows: PollRow[],
  currentUserId: string
): Promise<{
  optionVotesByPoll: Record<string, Record<string, number>>
  participantsByPoll: Record<string, Set<string>>
  userHasVoteByPoll: Record<string, boolean>
  responseCountByPoll: Record<string, number>
}> {
  const optionVotesByPoll: Record<string, Record<string, number>> = {}
  const participantsByPoll: Record<string, Set<string>> = {}
  const userHasVoteByPoll: Record<string, boolean> = {}
  const responseCountByPoll: Record<string, number> = {}

  if (!supabase || rows.length === 0) {
    return { optionVotesByPoll, participantsByPoll, userHasVoteByPoll, responseCountByPoll }
  }

  const pollIds = rows.map((r) => r.id)

  // Map pollId -> pollType so we can interpret JSON option values correctly (ranking vs multi-select)
  const pollTypeById: Record<string, PollTypeForVotes> = {}
  for (const row of rows) {
    pollTypeById[row.id] = getPollTypeFromRow(row)
  }

  // 1) Votes: fetch latest vote per user per poll in one query
  const latestByUserByPoll = new Map<string, Map<string, string>>()
  const { data: voteRows, error: votesError } = await supabase
    .from('votes')
    .select('poll_id, user_id, option, created_at')
    .in('poll_id', pollIds)
    .order('created_at', { ascending: false })

  if (!votesError && Array.isArray(voteRows)) {
    for (const row of voteRows as { poll_id: string; user_id: string; option: string }[]) {
      if (!row.poll_id || !row.user_id) continue
      let perUser = latestByUserByPoll.get(row.poll_id)
      if (!perUser) {
        perUser = new Map<string, string>()
        latestByUserByPoll.set(row.poll_id, perUser)
      }
      // keep only the latest vote per user (rows are ordered DESC)
      if (perUser.has(row.user_id)) continue
      perUser.set(row.user_id, row.option)
      if (row.user_id === currentUserId && row.option) {
        userHasVoteByPoll[row.poll_id] = true
      }
    }
  }

  for (const pollId of pollIds) {
    const perUser = latestByUserByPoll.get(pollId)
    responseCountByPoll[pollId] = perUser ? perUser.size : 0
    const pollType = pollTypeById[pollId] ?? 'multiple-choice'
    const counts: Record<string, number> = {}
    if (perUser) {
      for (const [, opt] of perUser) {
        if (!opt) continue
        try {
          const parsed = JSON.parse(opt) as unknown
          if (Array.isArray(parsed)) {
            parsed.forEach((optionId: string, rankIndex: number) => {
              const points = pollType === 'ranking' ? parsed.length - rankIndex : 1
              counts[optionId] = (counts[optionId] ?? 0) + points
            })
            continue
          }
        } catch {
          // not JSON
        }
        counts[opt] = (counts[opt] ?? 0) + 1
      }
    }
    optionVotesByPoll[pollId] = counts
  }

  // 2) Participants: one query for all polls
  const { data: participantRows, error: participantsError } = await supabase
    .from('poll_participants')
    .select('poll_id, user_id')
    .in('poll_id', pollIds)

  if (!participantsError && Array.isArray(participantRows)) {
    for (const row of participantRows as { poll_id: string; user_id: string }[]) {
      if (!row.poll_id || !row.user_id) continue
      let set = participantsByPoll[row.poll_id]
      if (!set) {
        set = new Set<string>()
        participantsByPoll[row.poll_id] = set
      }
      set.add(row.user_id)
    }
  }

  return { optionVotesByPoll, participantsByPoll, userHasVoteByPoll, responseCountByPoll }
}

/** Fetch all polls from Supabase.
 *  Scoped by board_id when available (from Monday context); else no board filter so polls still load.
 *  Optionally scoped by organization_id when available.
 */
export async function fetchPollsFromSupabase(): Promise<StoredPoll[]> {
  if (!isSupabaseConfigured() || !supabase) return []

  const mondayContext = await getMondayContext()
  const organizationId = mondayContext?.account?.id != null ? String(mondayContext.account.id) : null
  const boardId = getBoardIdFromEnvironment(mondayContext)

  // No context at all = standalone URL opened outside Monday.com — don't fetch unscoped data
  if (organizationId == null && boardId == null) return []

  let query = supabase.from('polls').select('*').order('created_at', { ascending: false })
  if (organizationId != null) {
    query = query.eq('organization_id', organizationId)
  }
  if (boardId != null) {
    query = query.eq('board_id', boardId)
  }
  const { data: rows, error } = await query
  if (error) {
    console.error('[supabase-polls] fetchPolls error:', error)
    return []
  }

  const currentUserId = await getCurrentUserId()
  const result: StoredPoll[] = []
  const pollRows = (rows ?? []) as PollRow[]
  const pollIds = pollRows.map((r) => r.id)

  // Skip poll_images query entirely when there are no polls to fetch images for
  const [imagesMap, votesAndParticipants] = await Promise.all([
    pollIds.length > 0 ? fetchPollImagesMap(pollIds) : Promise.resolve({} as Record<string, { questionImage: string | null; optionImages: Record<string, string> }>),
    getVotesAndParticipantsForPolls(pollRows, currentUserId),
  ])

  const { optionVotesByPoll, participantsByPoll, userHasVoteByPoll, responseCountByPoll } = votesAndParticipants

  for (const row of pollRows) {
    const optionVotes = optionVotesByPoll[row.id] ?? {}
    const participantIds = participantsByPoll[row.id] ?? new Set<string>()
    const isCreator = row.created_by === currentUserId
    const responseCount = responseCountByPoll[row.id] ?? 0
    let poll = toStoredPoll(row, optionVotes, participantIds, currentUserId, isCreator, responseCount)
    poll.hasSubmitted = userHasVoteByPoll[row.id] ?? false
    const images = imagesMap[row.id]
    if (images) poll = mergePollImages(poll, images)
    result.push(poll)
  }

  return result
}

/** Fetch one poll by id. Returns null if poll belongs to another organization or another board (strict isolation). */
export async function fetchPollByIdFromSupabase(pollId: string): Promise<StoredPoll | null> {
  if (!isSupabaseConfigured() || !supabase) return null

  const mondayContext = await getMondayContext()
  const organizationId = mondayContext?.account?.id != null ? String(mondayContext.account.id) : null
  const boardId = getBoardIdFromEnvironment(mondayContext)

  const { data: row, error } = await supabase
    .from('polls')
    .select('*')
    .eq('id', pollId)
    .maybeSingle()
  if (error || !row) return null

  const pollRow = row as PollRow
  if (boardId != null && pollRow.board_id != null && String(pollRow.board_id) !== boardId) {
    return null
  }
  if (organizationId != null && pollRow.organization_id != null && pollRow.organization_id !== organizationId) {
    return null
  }

  const currentUserId = await getCurrentUserId()
  const pollType = getPollTypeFromRow(row as PollRow)
  const [voteResult, participantIds] = await Promise.all([
    getVoteCountsByOption(pollId, pollType),
    getParticipantUserIds(pollId),
  ])
  const optionVotes = voteResult.counts
  const responseCount = voteResult.responseCount
  const hasVote = await getUserVoteOption(pollId, currentUserId)
  const isCreator = (row as PollRow).created_by === currentUserId
  let poll = toStoredPoll(
    row as PollRow,
    optionVotes,
    participantIds,
    currentUserId,
    isCreator,
    responseCount
  )
  poll.hasSubmitted = hasVote != null && hasVote !== ''
  const imagesMap = await fetchPollImagesMap([pollId])
  const images = imagesMap[pollId]
  if (images) poll = mergePollImages(poll, images)
  return poll
}

/** Insert a new poll. Matches your table: id, board_id, question, options, is_multi_select, questions, rating_symbol, rating_levels, rating_labels, created_by, status, audience_type, created_at, updated_at, launched_at, closed_at */
export async function createPollInSupabase(
  poll: Omit<StoredPoll, 'id' | 'createdAt' | 'lastActivity' | 'totalResponses'>
): Promise<StoredPoll | null> {
  if (!isSupabaseConfigured() || !supabase) return null

  const questionText = poll.question || poll.title
  const optionsForDb = poll.options.map((o) => ({
    id: o.id,
    text: o.text,
    image: o.image ?? null,
    link: o.link ?? null,
  }))
  const now = new Date().toISOString()
  const dbStatus = mapAppStatusToDb(poll.status)
  const [createdBy, mondayContext] = await Promise.all([getCurrentUserId(), getMondayContext()])
  const boardIdFromEnv = getBoardIdFromEnvironment(mondayContext)
  const boardId = boardIdFromEnv ?? mondayContext?.boardId ?? 0
  const organizationId = mondayContext?.account?.id != null ? String(mondayContext.account.id) : null
  const organizationName = mondayContext?.account?.name ?? null

  const isMultiSelect = (poll as { isMultiSelect?: boolean }).isMultiSelect ?? false
  const questionsItem: Record<string, unknown> = {
    type: poll.type === 'multiple-choice' ? 'multiple-choice' : poll.type,
    options: optionsForDb.map((o) => o.text),
    question: questionText,
    is_multi_select: isMultiSelect,
    image: (poll as { image?: string | null }).image ?? null,
    link: (poll as { link?: string | null }).link ?? null,
  }
  if (poll.groupId != null) questionsItem.groupId = poll.groupId
  if (poll.groupIndex != null) questionsItem.groupIndex = poll.groupIndex
  if (poll.groupTotal != null) questionsItem.groupTotal = poll.groupTotal
  if (poll.type === 'rating') {
    const levels = poll.options?.length ?? 5
    questionsItem.rating_symbol = poll.symbol ?? 'number'
    questionsItem.rating_levels = levels
    questionsItem.rating_label1 = ''
    questionsItem[`rating_label${levels}`] = ''
  }

  const row: Record<string, unknown> = {
    board_id: boardId,
    organization_id: organizationId,
    organization_name: organizationName,
    question: questionText,
    options: optionsForDb,
    is_multi_select: isMultiSelect,
    questions: [questionsItem],
    created_by: createdBy,
    status: dbStatus,
    audience_type: poll.audience ?? 'all',
    created_at: now,
    updated_at: now,
    launched_at: dbStatus === 'live' ? now : null,
    closed_at: dbStatus === 'closed' ? now : null,
  }
  if (poll.type === 'rating') {
    row.rating_symbol = poll.symbol ?? 'number'
    row.rating_levels = poll.options?.length ?? 5
    row.rating_labels = {}
  }

  const { data: inserted, error } = await supabase
    .from('polls')
    .insert(row)
    .select('id, created_at')
    .single()

  if (error) {
    console.error('[supabase-polls] createPoll error:', error.message, error.code, error.details)
    return null
  }

  const id = (inserted as { id?: string })?.id
  if (!id) {
    console.error('[supabase-polls] createPoll: no id/poll_id in insert response', inserted)
    return null
  }
  markPollAsCreatedByUs(id)

  await insertPollImages(id, poll)

  return fetchPollByIdFromSupabase(id)
}

/** Update poll status. Only runs if canUpdatePoll(pollId). DB uses live/draft/closed. */
export async function updatePollStatusInSupabase(
  pollId: string,
  status: PollStatus
): Promise<boolean> {
  if (!isSupabaseConfigured() || !supabase || !canUpdatePoll(pollId)) return false

  const now = new Date().toISOString()
  const updates: Record<string, unknown> = {
    status: mapAppStatusToDb(status),
    updated_at: now,
  }
  if (status === 'active') updates.launched_at = now
  if (status === 'closed') updates.closed_at = now

  const { error } = await supabase.from('polls').update(updates).eq('id', pollId)
  if (error) {
    console.error('[supabase-polls] updatePollStatus error:', error)
    return false
  }
  return true
}

/** Delete poll from Supabase. Caller is responsible for permission checks. */
export async function deletePollInSupabase(pollId: string): Promise<boolean> {
  if (!isSupabaseConfigured() || !supabase) return false

  const { error } = await supabase.from('polls').delete().eq('id', pollId)
  if (error) {
    console.error('[supabase-polls] deletePoll error:', error)
    return false
  }
  return true
}

/** Insert a vote. Only INSERT — never update/delete existing votes. */
export async function insertVoteInSupabase(
  pollId: string,
  optionValue: string,
  questionIndex: number = 0,
  extra?: { question?: string; selected_answer?: string }
): Promise<boolean> {
  if (!isSupabaseConfigured() || !supabase) return false

  const userId = await getCurrentUserId()
  const user = await getMondayUser()
  const userName = user?.name ?? null
  const { error } = await supabase.from('votes').insert({
    poll_id: pollId,
    user_id: userId,
    option: optionValue,
    question_index: questionIndex,
    ...(userName != null && { user_name: userName }),
    ...(extra?.question != null && { question: extra.question }),
    ...(extra?.selected_answer != null && { selected_answer: extra.selected_answer }),
  })
  if (error) {
    console.error('[supabase-polls] insertVote error:', error)
    return false
  }
  return true
}

/** Bulk-insert a list of Monday user IDs as participants for a poll (used when creator adds individual participants). */
export async function addParticipantsByIds(pollId: string, userIds: string[]): Promise<void> {
  if (!isSupabaseConfigured() || !supabase || userIds.length === 0) return
  const rows = userIds.map(uid => ({ poll_id: pollId, user_id: uid }))
  const { error } = await supabase.from('poll_participants').upsert(rows, { onConflict: 'poll_id,user_id', ignoreDuplicates: true })
  if (error) {
    console.warn('[supabase-polls] addParticipantsByIds error:', error.message, error.code)
  } else {
    console.log(`[supabase-polls] addParticipantsByIds: saved ${userIds.length} participants for poll ${pollId}`)
  }
}

/** Add participant. Only INSERT. */
export async function addParticipantInSupabase(pollId: string): Promise<boolean> {
  if (!isSupabaseConfigured() || !supabase) return false

  const userId = await getCurrentUserId()
  const user = await getMondayUser()
  const userName = user?.name ?? null
  const { error } = await supabase.from('poll_participants').insert({
    poll_id: pollId,
    user_id: userId,
    ...(userName != null && { user_name: userName }),
  })
  if (error) {
    // ignore duplicate
    console.warn('[supabase-polls] addParticipant:', error.message)
    return false
  }
  return true
}

export { isSupabaseConfigured }
