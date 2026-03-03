'use client'

import { supabase } from './supabase'
import { getMondayContext } from './monday-sdk'

function isSupabaseConfigured(): boolean {
  return Boolean(
    typeof process !== 'undefined' &&
      process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  )
}

export interface GroupMember { display_name: string; monday_user_id?: string | null }
export interface GroupData {
  id: string
  label: string
  iconType: 'users' | 'briefcase' | 'usercog'
  members: GroupMember[]
}

// DB: groups table has board_id (NOT NULL) and user_id. We send both so insert succeeds; fetch is by user_id.
interface GroupRow {
  id: string
  user_id: string
  board_id?: string
  name: string
  icon_type: string
  created_at: string | null
  updated_at: string | null
}

interface GroupMemberRow {
  id: string
  group_id: string
  monday_user_id: string | null
  display_name: string
  created_at: string | null
}

/** Fetch all groups for the current user from Supabase (user-scoped; one person cannot see another's groups). Batch-loads members in one query. Accepts 'local-dev' so default groups can be created when Monday user is not available. Groups are not tied to board — same user sees same groups on every board within the organization. */
export async function fetchGroupsFromSupabase(userId: string | null): Promise<GroupData[]> {
  if (!isSupabaseConfigured() || !supabase || !userId) return []
  const { data: rows, error } = await supabase
    .from('groups')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: true })
  if (error) {
    console.error('[supabase-groups] fetch error:', error)
    return []
  }
  const groupRows = (rows ?? []) as GroupRow[]
  if (groupRows.length === 0) return []

  const groupIds = groupRows.map((r) => r.id)
  const { data: memberRows, error: memErr } = await supabase
    .from('group_members')
    .select('group_id, display_name, monday_user_id')
    .in('group_id', groupIds)
    .order('created_at', { ascending: true })
  if (memErr) {
    console.error('[supabase-groups] fetch members error:', memErr)
  }
  const membersByGroup = new Map<string, GroupMember[]>()
  for (const row of (memberRows ?? []) as { group_id: string; display_name: string; monday_user_id: string | null }[]) {
    const list = membersByGroup.get(row.group_id) ?? []
    list.push({ display_name: row.display_name, monday_user_id: row.monday_user_id ?? undefined })
    membersByGroup.set(row.group_id, list)
  }

  return groupRows.map((row) => ({
    id: row.id,
    label: row.name,
    iconType: (row.icon_type === 'briefcase' || row.icon_type === 'usercog' ? row.icon_type : 'users') as GroupData['iconType'],
    members: membersByGroup.get(row.id) ?? [],
  }))
}

/** Create a group for the current user and return its id. Pass boardId when your DB has board_id NOT NULL (e.g. from getEffectiveBoardId). */
export async function createGroupInSupabase(
  userId: string,
  name: string,
  iconType: string = 'users',
  boardId?: string | null
): Promise<string | null> {
  if (!isSupabaseConfigured() || !supabase) return null
  const { data, error } = await supabase
    .from('groups')
    .insert({
      user_id: userId,
      board_id: boardId ?? '0',
      name,
      icon_type: iconType,
    })
    .select('id')
    .single()
  if (error) {
    if (error.code === 'PGRST301' || (error as { status?: number }).status === 401) {
      console.error('[supabase-groups] 401 Unauthorized: Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY in .env.local, then run npm run build and redeploy.')
    }
    console.error('[supabase-groups] create error:', error.message, error)
    return null
  }
  return (data as { id: string })?.id ?? null
}

/** Update group name and icon_type. Only runs if groupId is a valid UUID. */
export async function updateGroupInSupabase(
  groupId: string,
  name: string,
  iconType: string = 'users'
): Promise<boolean> {
  if (!isSupabaseConfigured() || !supabase) return false
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(groupId)
  if (!isUuid) return false
  const { error } = await supabase
    .from('groups')
    .update({ name, icon_type: iconType, updated_at: new Date().toISOString() })
    .eq('id', groupId)
  if (error) {
    console.error('[supabase-groups] update error:', error)
    return false
  }
  return true
}

/** Delete a group (cascade deletes members). Only runs if groupId is a valid UUID. */
export async function deleteGroupInSupabase(groupId: string): Promise<boolean> {
  if (!isSupabaseConfigured() || !supabase) return false
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(groupId)
  if (!isUuid) return false
  const { error } = await supabase.from('groups').delete().eq('id', groupId)
  if (error) {
    console.error('[supabase-groups] delete error:', error)
    return false
  }
  return true
}

/** Replace all members of a group (delete existing, insert new). Only runs if groupId is a valid UUID (DB group_id type). */
export async function setGroupMembersInSupabase(
  groupId: string,
  members: { display_name: string; monday_user_id?: string }[]
): Promise<boolean> {
  if (!isSupabaseConfigured() || !supabase) return false
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(groupId)
  if (!isUuid) return true
  const { error: delErr } = await supabase.from('group_members').delete().eq('group_id', groupId)
  if (delErr) {
    console.error('[supabase-groups] delete members error:', delErr.message, delErr)
    return false
  }
  if (members.length === 0) return true
  const now = new Date().toISOString()
  const rows = members.map(m => ({
    group_id: groupId,
    display_name: m.display_name,
    monday_user_id: m.monday_user_id ?? null,
    created_at: now,
  }))
  const { data, error: insErr } = await supabase
    .from('group_members')
    .insert(rows)
    .select('id')
  if (insErr) {
    if (insErr.code === 'PGRST301' || (insErr as { status?: number }).status === 401) {
      console.error('[supabase-groups] 401 Unauthorized: Set NEXT_PUBLIC_SUPABASE_ANON_KEY at build time and redeploy.')
    }
    console.error('[supabase-groups] insert members error:', insErr.message, insErr.code, insErr.details, insErr)
    return false
  }
  if (data && data.length !== members.length) {
    console.warn('[supabase-groups] insert count mismatch:', data.length, 'vs', members.length)
  }
  return true
}

export { isSupabaseConfigured as isSupabaseGroupsConfigured }
