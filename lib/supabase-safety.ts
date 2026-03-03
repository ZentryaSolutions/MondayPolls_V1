'use client'

/**
 * Supabase data safety: existing table data must NOT be changed or deleted.
 *
 * Rules:
 * - We only INSERT new rows (polls, votes, poll_participants).
 * - We only UPDATE or DELETE rows that THIS APP created (tracked in localStorage).
 * - Pre-existing data in Supabase tables is read-only for our app.
 */

const OUR_POLL_IDS_KEY = 'monday-polls-our-created-poll-ids'

function getOurPollIds(): Set<string> {
  if (typeof window === 'undefined') return new Set()
  try {
    const raw = localStorage.getItem(OUR_POLL_IDS_KEY)
    if (!raw) return new Set()
    const arr = JSON.parse(raw) as string[]
    return new Set(Array.isArray(arr) ? arr : [])
  } catch {
    return new Set()
  }
}

function setOurPollIds(ids: Set<string>): void {
  if (typeof window === 'undefined') return
  try {
    localStorage.setItem(OUR_POLL_IDS_KEY, JSON.stringify([...ids]))
  } catch {
    // ignore
  }
}

/** IDs of polls created by this app (so we're allowed to update/delete them). */
export function getOurCreatedPollIds(): string[] {
  return [...getOurPollIds()]
}

/** Call this when THIS app creates a new poll (so we're allowed to update/delete it later). */
export function markPollAsCreatedByUs(pollId: string): void {
  const set = getOurPollIds()
  set.add(pollId)
  setOurPollIds(set)
}

/** Whether we are allowed to UPDATE this poll (e.g. status). Only true for polls we created. */
export function canUpdatePoll(pollId: string): boolean {
  return getOurPollIds().has(pollId)
}

/** Whether we are allowed to DELETE this poll. Only true for polls we created. */
export function canDeletePoll(pollId: string): boolean {
  return getOurPollIds().has(pollId)
}

/**
 * We never UPDATE or DELETE votes or poll_participants.
 * We only INSERT new votes and new participants.
 * So existing data in those tables is never touched.
 */
