'use client'

import React from "react"

import { useState, useEffect } from 'react'
import Image from 'next/image'
import { X, Plus, LayoutGrid, Users, Briefcase, UserCog, UserPlus, Trash2, ChevronRight, Save, Check, Pencil, ChevronDown } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command'
import { getMondayStorage, setMondayStorage, showMondayNotice, getMondayContext, getBoardUsersForPicker, sendMondayNotification, clearMondaySDKCache } from '@/lib/monday-sdk'
import {
  isSupabaseGroupsConfigured,
  fetchGroupsFromSupabase,
  createGroupInSupabase,
  updateGroupInSupabase,
  deleteGroupInSupabase,
  setGroupMembersInSupabase,
  type GroupMember,
} from '@/lib/supabase-groups'

interface AudienceSelectorProps {
  onClose: () => void
  /** audience = group ID (or empty string for no group); participantIds = individual Monday user IDs to notify after poll is created */
  onSelect: (audience: string, participantIds: string[]) => void
  onCreateNew: () => void
}

interface GroupData {
  id: string
  label: string
  iconType: 'users' | 'briefcase' | 'usercog'
  members: GroupMember[]
}

interface Group extends Omit<GroupData, 'iconType'> {
  icon: React.ElementType
  iconType: 'users' | 'briefcase' | 'usercog'
}

const STORAGE_KEY = 'polls-audience-groups'
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
function isUuid(id: string) { return UUID_REGEX.test(id) }

const iconMap: Record<string, React.ElementType> = {
  users: Users,
  briefcase: Briefcase,
  usercog: UserCog,
}

// No static default groups — groups come from Supabase or we seed defaults on first load
const defaultGroupsData: GroupData[] = []

const DEFAULT_GROUP_NAMES = ['HR', 'Marketing', 'Managers'] as const

function getDefaultGroupsForUI(): Group[] {
  return DEFAULT_GROUP_NAMES.map((label, i) => ({
    id: `default-${label.toLowerCase()}-${i}`,
    label,
    iconType: 'users' as const,
    icon: Users,
    members: [],
  }))
}

const hydrateGroups = (data: GroupData[]): Group[] => {
  return data.map(g => ({
    ...g,
    icon: iconMap[g.iconType] || Users,
  }))
}

const dehydrateGroups = (groups: Group[]): GroupData[] => {
  return groups.map(g => ({
    id: g.id,
    label: g.label,
    iconType: g.iconType,
    members: g.members,
  }))
}

export function AudienceSelector({ onClose, onSelect, onCreateNew }: AudienceSelectorProps) {
  const [groups, setGroups] = useState<Group[]>(() => hydrateGroups(defaultGroupsData))
  const [savedMessage, setSavedMessage] = useState(false)

  // Effective user_id for groups (user-scoped; one person cannot see another's groups)
  const getEffectiveUserId = async (): Promise<string | null> => {
    const ctx = await getMondayContext()
    if (ctx?.user?.id != null) return String(ctx.user.id)
    if (isSupabaseGroupsConfigured()) return 'local-dev'
    return null
  }

  // Legacy: board id still used for Monday user picker and storage key context
  const getEffectiveBoardId = async (): Promise<string | null> => {
    const ctx = await getMondayContext()
    if (ctx?.boardId != null) return String(ctx.boardId)
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search)
      const fromUrl = params.get('board_id') || params.get('boardId')
      if (fromUrl) return fromUrl
    }
    if (isSupabaseGroupsConfigured()) return 'local-dev'
    return null
  }

  // Load groups: Supabase first; if DB has 0 members, merge with localStorage so UI shows added members
  useEffect(() => {
    const loadGroups = async () => {
      let savedLocal: GroupData[] = []
      const saved = await getMondayStorage(STORAGE_KEY) || localStorage.getItem(STORAGE_KEY)
      if (saved) {
        try {
          const parsed = JSON.parse(saved) as GroupData[]
          if (Array.isArray(parsed)) savedLocal = parsed
        } catch (_) {}
      }
      if (isSupabaseGroupsConfigured()) {
        const userId = await getEffectiveUserId()
        if (userId) {
          let fromDb = await fetchGroupsFromSupabase(userId)
          if (fromDb.length === 0) {
            const boardId = await getEffectiveBoardId()
            for (const name of ['HR', 'Marketing', 'Managers']) {
              await createGroupInSupabase(userId, name, 'users', boardId)
            }
            fromDb = await fetchGroupsFromSupabase(userId)
          }
          if (fromDb.length > 0) {
            const byId = new Map(savedLocal.map(g => [g.id, g]))
            const toMember = (m: GroupMember | string): GroupMember =>
              typeof m === 'string' ? { display_name: m } : m
            const merged = fromDb.map(g => {
              const local = byId.get(g.id)
              const raw = (g.members?.length ? g.members : local?.members) ?? []
              const members = raw.map(toMember)
              return { ...g, members }
            })
            setGroups(hydrateGroups(merged))
            return
          }
          setGroups(getDefaultGroupsForUI())
          return
        }
      }
      if (savedLocal.length > 0) {
        const normalized = savedLocal.map(g => ({
          ...g,
          members: (g.members || []).map((m: GroupMember | string) =>
            typeof m === 'string' ? { display_name: m } : m
          ),
        }))
        setGroups(hydrateGroups(normalized))
      } else {
        setGroups(getDefaultGroupsForUI())
      }
    }
    loadGroups()
  }, [])
  const [selectedGroup, setSelectedGroup] = useState<string | null>(null)
  const [editingGroup, setEditingGroup] = useState<string | null>(null)
  const [showGroupMembers, setShowGroupMembers] = useState(false)
  const [showCreateGroup, setShowCreateGroup] = useState(false)
  const [newGroupName, setNewGroupName] = useState('')
  const [inputValue, setInputValue] = useState('')
  const [showParticipants, setShowParticipants] = useState(false)
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null)
  const [participants, setParticipants] = useState<string[]>([])
  const [showMondayUserPicker, setShowMondayUserPicker] = useState(false)
  const [mondayUsers, setMondayUsers] = useState<{ id: string; name: string }[]>([])
  const [loadingMondayUsers, setLoadingMondayUsers] = useState(false)
  const [participantPickerOpen, setParticipantPickerOpen] = useState(false)
  const [selectedToAdd, setSelectedToAdd] = useState<{ id: string; name: string }[]>([])
  const [groupMemberPickerOpen, setGroupMemberPickerOpen] = useState(false)

  const handleGroupClick = (groupId: string) => {
    setSelectedGroup(groupId)
    setShowGroupMembers(true)
  }

  const handleSelectGroup = async (groupId: string) => {
    // Pass group members' Monday user IDs so they get saved to poll_participants at creation time
    const grp = groups.find(g => g.id === groupId)
    const memberIds = (grp?.members ?? [])
      .map(m => m.monday_user_id)
      .filter((id): id is string => !!id)
    onSelect(groupId, memberIds)
    try {
      await showMondayNotice('Group selected as poll audience.', 'success')
    } catch (e) {
      console.warn('[audience] showMondayNotice failed:', e)
    }
  }

  const handleAddMember = async (groupId: string, mondayUserId?: string) => {
    const name = inputValue.trim()
    if (!name) return
    const newMember: GroupMember = { display_name: name, monday_user_id: mondayUserId ?? undefined }
    setGroups(groups.map(g =>
      g.id === groupId
        ? { ...g, members: [...g.members, newMember] }
        : g
    ))
    setInputValue('')
    try {
      await showMondayNotice(`Added: ${name}`, 'success')
    } catch (e) {
      console.warn('[audience] showMondayNotice failed:', e)
    }
  }

  const handleOpenMondayPicker = async () => {
    const boardId = await getEffectiveBoardId()
    if (!boardId || boardId === 'local-dev') {
      await showMondayNotice('Add from Monday is available when the app is opened from a Monday board.', 'info')
      return
    }
    setLoadingMondayUsers(true)
    setShowMondayUserPicker(true)
    setMondayUsers([])
    try {
      const users = await getBoardUsersForPicker(boardId)
      setMondayUsers(users)
      if (users.length === 0) {
        await showMondayNotice('No users found. In Developer Center → OAuth & permissions enable boards:read and users:read, then save.', 'info')
      }
    } catch (e) {
      console.warn('[audience] Monday picker error:', e)
      await showMondayNotice('Could not load Monday users. Check OAuth: enable boards:read and users:read.', 'error')
    } finally {
      setLoadingMondayUsers(false)
    }
  }

  // Auto-load Monday users when Add participants or Group Members view is open (no extra click)
  useEffect(() => {
    if (!showParticipants && !showGroupMembers) return
    const load = async () => {
      const boardId = await getEffectiveBoardId()
      if (!boardId || boardId === 'local-dev') return
      setLoadingMondayUsers(true)
      try {
        const users = await getBoardUsersForPicker(boardId)
        setMondayUsers(users)
      } catch (e) {
        console.warn('[audience] Load users error:', e)
      } finally {
        setLoadingMondayUsers(false)
      }
    }
    load()
  }, [showParticipants, showGroupMembers])

  const handleAddMemberFromMonday = async (groupId: string, user: { id: string; name: string }) => {
    setShowMondayUserPicker(false)
    setMondayUsers([])
    const grp = groups.find(g => g.id === groupId)
    if (!grp) return
    const newMember: GroupMember = { display_name: user.name, monday_user_id: user.id }
    setGroups(groups.map(g =>
      g.id === groupId ? { ...g, members: [...g.members, newMember] } : g
    ))
    try {
      await showMondayNotice(`${user.name} added to the group.`, 'success')
    } catch (e) {
      console.warn('[audience] showMondayNotice failed:', e)
    }
  }

  const handleAddParticipantFromMonday = async (user: { id: string; name: string }) => {
    setShowMondayUserPicker(false)
    setMondayUsers([])
    setParticipants(prev => (prev.includes(user.name) ? prev : [...prev, user.name]))
    // Pass participant ID up — notification sent after poll is created (so we have the poll URL)
    onSelect('', [user.id])
    await showMondayNotice(`${user.name} added as participant. They will be notified when the poll is created.`, 'success')
  }

  const handleAddSelectedParticipants = async () => {
    if (selectedToAdd.length === 0) return
    const names = selectedToAdd.map(u => u.name)
    const ids = selectedToAdd.map(u => u.id)
    setParticipants(prev => {
      const next = [...prev]
      names.forEach(n => { if (!next.includes(n)) next.push(n) })
      return next
    })
    // Pass participant IDs up — notifications sent after poll is created (so we have the poll URL)
    onSelect('', ids)
    setSelectedToAdd([])
    setParticipantPickerOpen(false)
    await showMondayNotice(
      selectedToAdd.length === 1
        ? `${selectedToAdd[0].name} added. They will be notified when the poll is created.`
        : `${selectedToAdd.length} participants added. They will be notified when the poll is created.`,
      'success'
    )
  }

  const toggleParticipantSelection = (user: { id: string; name: string }) => {
    setSelectedToAdd(prev =>
      prev.some(u => u.id === user.id)
        ? prev.filter(u => u.id !== user.id)
        : [...prev, user]
    )
  }

  const handleRemoveMember = async (groupId: string, memberIndex: number) => {
    const nextGroups = groups.map(g =>
      g.id === groupId ? { ...g, members: g.members.filter((_, i) => i !== memberIndex) } : g
    )
    setGroups(nextGroups)
    const grp = nextGroups.find(g => g.id === groupId)
    if (grp && isSupabaseGroupsConfigured()) {
      await setGroupMembersInSupabase(groupId, grp.members.map(m => ({ display_name: m.display_name, monday_user_id: m.monday_user_id ?? undefined })))
    }
  }

  /** Add one user to current group immediately (no notification). Notifications go when poll is created. */
  const addGroupMemberImmediate = async (user: { id: string; name: string }) => {
    if (!currentGroup) return
    const alreadyIn = currentGroup.members.some(m => m.monday_user_id === user.id)
    if (alreadyIn) return
    const newMember: GroupMember = { display_name: user.name, monday_user_id: user.id }
    const updatedMembers = [...currentGroup.members, newMember]
    setGroups(groups.map(g => g.id === currentGroup.id ? { ...g, members: updatedMembers } : g))
    setGroupMemberPickerOpen(false)
    try {
      if (isSupabaseGroupsConfigured()) {
        await setGroupMembersInSupabase(currentGroup.id, updatedMembers.map(m => ({ display_name: m.display_name, monday_user_id: m.monday_user_id ?? undefined })))
      }
      await showMondayNotice(`${user.name} added to the group.`, 'success')
    } catch (e) {
      console.warn('[audience] addGroupMemberImmediate failed:', e)
      try {
        await showMondayNotice('Member added. If sync failed, try again.', 'info')
      } catch (_) {}
    }
  }

  const handleCreateGroup = async () => {
    const name = newGroupName.trim()
    if (!name) return
    if (isSupabaseGroupsConfigured()) {
      const userId = await getEffectiveUserId()
      if (userId) {
        const boardId = await getEffectiveBoardId()
        const id = await createGroupInSupabase(userId, name, 'users', boardId)
        if (id) {
          const newGroup: Group = {
            id,
            label: name,
            icon: Users,
            iconType: 'users',
            members: [],
          }
          setGroups([...groups, newGroup])
          setNewGroupName('')
          setShowCreateGroup(false)
          setSelectedGroup(newGroup.id)
          setShowGroupMembers(true)
          const fromDb = await fetchGroupsFromSupabase(userId)
          if (fromDb.length > 0) {
            const merged = fromDb.map(g => ({
              ...g,
              icon: iconMap[g.iconType] || Users,
              members: g.members ?? [],
            }))
            setGroups(merged)
          }
          await showMondayNotice('Group created and saved to database.', 'success')
          return
        }
      }
    }
    const newGroup: Group = {
      id: name.toLowerCase().replace(/\s+/g, '-') + '-' + Date.now(),
      label: name,
      icon: Users,
      iconType: 'users',
      members: [],
    }
    setGroups([...groups, newGroup])
    setNewGroupName('')
    setShowCreateGroup(false)
    setSelectedGroup(newGroup.id)
    setShowGroupMembers(true)
  }

  const handleSaveGroups = async () => {
    const data = dehydrateGroups(groups)
    if (isSupabaseGroupsConfigured()) {
      const userId = await getEffectiveUserId()
      if (userId) {
        let ok = true
        for (const g of data) {
          if (isUuid(g.id)) {
            await updateGroupInSupabase(g.id, g.label, g.iconType)
            const membersOk = await setGroupMembersInSupabase(g.id, g.members.map(m => ({ display_name: m.display_name, monday_user_id: m.monday_user_id ?? undefined })))
            if (!membersOk) {
              console.error('[audience] Failed to save members for group', g.id, g.label, g.members)
              ok = false
            } else {
              ok = ok && true
            }
          } else {
            const id = await createGroupInSupabase(userId, g.label, g.iconType, await getEffectiveBoardId())
            if (id) {
              const membersOk = await setGroupMembersInSupabase(id, g.members.map(m => ({ display_name: m.display_name, monday_user_id: m.monday_user_id ?? undefined })))
              if (!membersOk) {
                console.error('[audience] Failed to save members for new group', id, g.label, g.members)
                ok = false
              }
              setGroups(prev => prev.map(gr => gr.id === g.id ? { ...gr, id } : gr))
            } else ok = false
          }
        }
        if (ok) {
          const fromDb = await fetchGroupsFromSupabase(userId)
          if (fromDb.length > 0) {
            const merged = fromDb.map(g => ({
              ...g,
              icon: iconMap[g.iconType] || Users,
              members: g.members ?? [],
            }))
            setGroups(merged)
            const prevSelected = groups.find(g => g.id === selectedGroup)
            if (prevSelected) {
              const next = fromDb.find(m => m.label === prevSelected.label)
              if (next) setSelectedGroup(next.id)
            }
            try {
              localStorage.setItem(STORAGE_KEY, JSON.stringify(fromDb))
              await setMondayStorage(STORAGE_KEY, JSON.stringify(fromDb))
            } catch (_) {}
          }
          await showMondayNotice('Group saved successfully!', 'success')
          setSavedMessage(true)
          setTimeout(() => setSavedMessage(false), 2000)
        } else {
          await showMondayNotice('Could not save group or members to database. Run docs/supabase-group-members-rls.sql in Supabase SQL Editor, then retry.', 'error')
        }
        return
      }
    }
    const json = JSON.stringify(data)
    localStorage.setItem(STORAGE_KEY, json)
    await setMondayStorage(STORAGE_KEY, json)
    await showMondayNotice('Group saved successfully!', 'success')
    setSavedMessage(true)
    setTimeout(() => setSavedMessage(false), 2000)
  }

  const handleDeleteGroup = async (groupId: string) => {
    if (isSupabaseGroupsConfigured() && isUuid(groupId)) {
      await deleteGroupInSupabase(groupId)
      const userId = await getEffectiveUserId()
      if (userId) {
        const fromDb = await fetchGroupsFromSupabase(userId)
        if (fromDb.length > 0) {
          setGroups(fromDb.map(g => ({ ...g, icon: iconMap[g.iconType] || Users, members: g.members ?? [] })))
        } else {
          setGroups(groups.filter(g => g.id !== groupId))
        }
      } else {
        setGroups(groups.filter(g => g.id !== groupId))
      }
    } else {
      setGroups(groups.filter(g => g.id !== groupId))
    }
    if (selectedGroup === groupId) {
      setSelectedGroup(null)
      setShowGroupMembers(false)
    }
  }

  const handleKeyDown = (e: React.KeyboardEvent, action: () => void) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      action()
    }
  }

  const handleCategoryClick = (categoryId: string) => {
    setSelectedCategory(categoryId)
  }

  const handleAddParticipant = () => {
    if (inputValue.trim()) {
      setParticipants([...participants, inputValue.trim()])
      setInputValue('')
    }
  }

  const handleRemoveParticipant = (participantIndex: number) => {
    setParticipants(participants.filter((_, i) => i !== participantIndex))
  }

  const currentGroup = groups.find(g => g.id === selectedGroup)
  const [editingGroupName, setEditingGroupName] = useState(false)
  const [editGroupNameValue, setEditGroupNameValue] = useState('')

  return (
    <div className="fixed inset-0 bg-black/50 flex items-end sm:items-center justify-center z-50 p-0 sm:p-4">
      <div className="bg-card w-full sm:max-w-lg rounded-t-xl sm:rounded-lg shadow-2xl border border-border overflow-hidden max-h-[90dvh] sm:max-h-[85vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-4 sm:px-5 py-3 sm:py-4 border-b border-border flex-shrink-0">
          <div className="flex items-center gap-3">
            <Image
              src="/logo.png"
              alt="Polls"
              width={32}
              height={32}
              className="rounded-lg"
            />
            <div>
              <h2 className="text-sm font-semibold text-foreground">Polls</h2>
              <p className="text-xs text-muted-foreground">Authoring</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-muted-foreground hover:text-foreground hover:bg-muted rounded transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content - Scrollable */}
        <div className="p-4 sm:p-6 overflow-y-auto flex-1">
          {showParticipants ? (
            <>
              {/* Add Individual Participants View */}
              <button
                onClick={() => setShowParticipants(false)}
                className="text-sm text-muted-foreground hover:text-foreground mb-4 flex items-center gap-1"
              >
                <ChevronRight className="w-4 h-4 rotate-180" />
                Back
              </button>

              <h1 className="text-xl font-semibold text-foreground mb-4">
                Add participants
              </h1>

              {/* Selected users (chips) */}
              {selectedToAdd.length > 0 && (
                <div className="flex flex-wrap gap-1.5 mb-3 p-2 rounded-lg bg-muted/40 border border-border min-h-[44px]">
                  {selectedToAdd.map((u) => (
                    <span
                      key={u.id}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-primary/15 text-primary text-sm"
                    >
                      {u.name}
                      <button
                        type="button"
                        onClick={() => toggleParticipantSelection(u)}
                        className="rounded hover:bg-primary/20 p-0.5"
                        aria-label={`Remove ${u.name}`}
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </span>
                  ))}
                </div>
              )}

              {/* Searchable combobox: all Monday users */}
              <Popover open={participantPickerOpen} onOpenChange={setParticipantPickerOpen}>
                <PopoverTrigger asChild>
                  <Button
                    variant="outline"
                    className="w-full justify-between text-left font-normal h-10"
                    disabled={loadingMondayUsers}
                  >
                    <span className={cn(!mondayUsers.length && !loadingMondayUsers && 'text-muted-foreground')}>
                      {loadingMondayUsers ? 'Loading users…' : mondayUsers.length === 0 ? 'No users (open app from a Monday board)' : 'Search users…'}
                    </span>
                    <ChevronDown className="w-4 h-4 opacity-50" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-[var(--radix-popover-trigger-width)] p-0" align="start">
                  <Command>
                    <CommandInput placeholder="Search by name..." />
                    <CommandList>
                      <CommandEmpty>No users found.</CommandEmpty>
                      <CommandGroup>
                        {mondayUsers.map((u) => {
                          const selected = selectedToAdd.some(x => x.id === u.id)
                          return (
                            <CommandItem
                              key={u.id}
                              onSelect={() => toggleParticipantSelection(u)}
                              className="flex items-center gap-2"
                            >
                              <div className="w-6 h-6 rounded-full bg-primary/20 flex items-center justify-center text-xs font-medium text-primary">
                                {u.name.charAt(0).toUpperCase()}
                              </div>
                              {u.name}
                              {selected && <Check className="w-4 h-4 ml-auto text-primary" />}
                            </CommandItem>
                          )
                        })}
                      </CommandGroup>
                    </CommandList>
                  </Command>
                </PopoverContent>
              </Popover>

              {/* Single button: Add selected users, or Continue when no selection but participants exist */}
              <Button
                className="w-full mt-3"
                onClick={selectedToAdd.length > 0 ? handleAddSelectedParticipants : onCreateNew}
                disabled={selectedToAdd.length === 0 && participants.length === 0}
              >
                Add
              </Button>

              {/* Participants List */}
              {participants.length > 0 && (
                <div className="space-y-1 mb-6 max-h-48 overflow-y-auto">
                  {participants.map((participant, index) => (
                    <div
                      key={index}
                      className="flex items-center justify-between px-3 py-2 bg-muted/50 rounded-lg group"
                    >
                      <div className="flex items-center gap-2">
                        <div className="w-7 h-7 rounded-full bg-primary/20 flex items-center justify-center text-xs font-medium text-primary">
                          {participant.charAt(0).toUpperCase()}
                        </div>
                        <span className="text-sm text-foreground">{participant}</span>
                      </div>
                      <button
                        onClick={() => handleRemoveParticipant(index)}
                        className="text-red-500 hover:text-red-600 transition-colors"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </>
          ) : showCreateGroup ? (
            <>
              {/* Create New Group View */}
              <button
                onClick={() => setShowCreateGroup(false)}
                className="text-sm text-muted-foreground hover:text-foreground mb-4 flex items-center gap-1"
              >
                <ChevronRight className="w-4 h-4 rotate-180" />
                Back
              </button>

              <h1 className="text-xl font-semibold text-foreground mb-2">
                Create new group
              </h1>
              <p className="text-sm text-muted-foreground mb-6">
                Enter a name for your new audience group.
              </p>

              <div className="flex gap-2 mb-4">
                <input
                  type="text"
                  value={newGroupName}
                  onChange={(e) => setNewGroupName(e.target.value)}
                  onKeyDown={(e) => handleKeyDown(e, handleCreateGroup)}
                  placeholder="Group name..."
                  className="flex-1 px-3 py-2 text-sm bg-muted border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/50 focus:border-primary text-foreground placeholder:text-muted-foreground"
                />
                <Button onClick={handleCreateGroup} disabled={!newGroupName.trim()}>
                  Create
                </Button>
              </div>
            </>
          ) : showGroupMembers && currentGroup ? (
            <>
              {/* Group Members View */}
              <button
                onClick={() => {
                  setShowGroupMembers(false)
                  setSelectedGroup(null)
                }}
                className="text-sm text-muted-foreground hover:text-foreground mb-4 flex items-center gap-1"
              >
                <ChevronRight className="w-4 h-4 rotate-180" />
                Back
              </button>

              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  {editingGroupName ? (
                    <div className="flex items-center gap-2 flex-1">
                      <input
                        type="text"
                        value={editGroupNameValue}
                        onChange={(e) => setEditGroupNameValue(e.target.value)}
                        onKeyDown={async (e) => {
                          if (e.key === 'Enter' && editGroupNameValue.trim()) {
                            const name = editGroupNameValue.trim()
                            setGroups(groups.map(g => g.id === currentGroup.id ? { ...g, label: name } : g))
                            setEditingGroupName(false)
                            if (isSupabaseGroupsConfigured() && isUuid(currentGroup.id)) {
                              await updateGroupInSupabase(currentGroup.id, name, currentGroup.iconType)
                            }
                          } else if (e.key === 'Escape') {
                            setEditingGroupName(false)
                          }
                        }}
                        autoFocus
                        className="flex-1 text-xl font-semibold bg-muted border border-border rounded px-2 py-0.5 focus:outline-none focus:ring-2 focus:ring-primary/50 focus:border-primary text-foreground"
                      />
                      <button
                        onClick={async () => {
                          const name = editGroupNameValue.trim()
                          if (name) {
                            setGroups(groups.map(g => g.id === currentGroup.id ? { ...g, label: name } : g))
                            setEditingGroupName(false)
                            if (isSupabaseGroupsConfigured() && isUuid(currentGroup.id)) {
                              await updateGroupInSupabase(currentGroup.id, name, currentGroup.iconType)
                            }
                          }
                        }}
                        className="p-1 rounded hover:bg-muted text-primary transition-colors"
                        aria-label="Save group name"
                      >
                        <Check className="w-4 h-4" />
                      </button>
                    </div>
                  ) : (
                    <>
                      <h1 className="text-xl font-semibold text-foreground truncate">
                        {currentGroup.label}
                      </h1>
                      <button
                        onClick={() => {
                          setEditGroupNameValue(currentGroup.label)
                          setEditingGroupName(true)
                        }}
                        className="p-1 rounded hover:bg-muted text-muted-foreground hover:text-foreground transition-colors flex-shrink-0"
                        aria-label="Edit group name"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                </div>
                <span className="text-xs text-muted-foreground bg-muted px-2 py-1 rounded flex-shrink-0 ml-2">
                  {currentGroup.members.length} members
                </span>
              </div>
              <p className="text-sm text-muted-foreground mb-4">
                Manage members in this group.
              </p>

              {/* Searchable combobox: select user → added to group immediately (no notification until "Select this group") */}
              <Popover open={groupMemberPickerOpen} onOpenChange={setGroupMemberPickerOpen}>
                <PopoverTrigger asChild>
                  <Button
                    variant="outline"
                    className="w-full justify-between text-left font-normal h-10"
                    disabled={loadingMondayUsers}
                  >
                    <span className={cn(!mondayUsers.length && !loadingMondayUsers && 'text-muted-foreground')}>
                      {loadingMondayUsers ? 'Loading users…' : mondayUsers.length === 0 ? 'No users (open app from a Monday board)' : 'Search users…'}
                    </span>
                    <ChevronDown className="w-4 h-4 opacity-50" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-[var(--radix-popover-trigger-width)] p-0" align="start">
                  <Command>
                    <CommandInput placeholder="Search by name..." />
                    <CommandList>
                      <CommandEmpty>No users found.</CommandEmpty>
                      <CommandGroup>
                        {mondayUsers.map((u) => {
                          const alreadyInGroup = currentGroup.members.some(m => m.monday_user_id === u.id)
                          return (
                            <CommandItem
                              key={u.id}
                              onSelect={() => !alreadyInGroup && addGroupMemberImmediate(u)}
                              className={cn('flex items-center gap-2', alreadyInGroup && 'opacity-50')}
                              disabled={alreadyInGroup}
                            >
                              <div className="w-6 h-6 rounded-full bg-primary/20 flex items-center justify-center text-xs font-medium text-primary">
                                {u.name.charAt(0).toUpperCase()}
                              </div>
                              {u.name}
                              {alreadyInGroup && <span className="text-xs text-muted-foreground ml-auto">In group</span>}
                            </CommandItem>
                          )
                        })}
                      </CommandGroup>
                    </CommandList>
                  </Command>
                </PopoverContent>
              </Popover>

              {/* Members List */}
              <div className="space-y-1 mb-6 max-h-48 overflow-y-auto">
                {currentGroup.members.length > 0 ? (
                  currentGroup.members.map((member, index) => (
                    <div
                      key={index}
                      className="flex items-center justify-between px-3 py-2 bg-muted/50 rounded-lg group"
                    >
                      <div className="flex items-center gap-2">
                        <div className="w-7 h-7 rounded-full bg-primary/20 flex items-center justify-center text-xs font-medium text-primary">
                          {member.display_name.charAt(0).toUpperCase()}
                        </div>
                        <span className="text-sm text-foreground">{member.display_name}</span>
                      </div>
                      <button
                        onClick={() => handleRemoveMember(currentGroup.id, index)}
                        className="text-red-500 hover:text-red-600 transition-colors"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  ))
                ) : (
                  <p className="text-sm text-muted-foreground text-center py-4">
                    No members yet. Add some above.
                  </p>
                )}
              </div>

              <Button
                className="w-full mt-2"
                onClick={() => handleSelectGroup(currentGroup.id)}
              >
                Select this group ({currentGroup.members.length} members)
              </Button>
            </>
          ) : (
            <>
              {/* Main View - Groups */}
              <h1 className="text-lg sm:text-xl font-semibold text-foreground mb-4 sm:mb-6">
                Who is your audience?
              </h1>

              {/* Groups */}
              <div className="mb-4">
                <p className="text-[10px] sm:text-xs text-muted-foreground mb-2 sm:mb-3 uppercase tracking-wide">Groups</p>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 sm:gap-3">
                  {groups.length === 0 && (
                    <p className="col-span-full text-sm text-muted-foreground py-4 text-center">
                      No groups yet. Create one below or add individual participants.
                    </p>
                  )}
                  {groups.map((group) => {
                    const Icon = group.icon
                    return (
                      <div
                        key={group.id}
                        className={cn(
                          "relative flex flex-col items-center gap-1.5 sm:gap-2 p-3 sm:p-4 rounded-lg border-2 transition-all cursor-pointer group touch-manipulation active:scale-[0.98]",
                          "hover:border-primary hover:bg-primary/5",
                          selectedGroup === group.id
                            ? "border-primary bg-primary/5"
                            : "border-border bg-card"
                        )}
                        onClick={() => handleGroupClick(group.id)}
                      >
                        {/* Edit/Delete buttons */}
                        <div className="absolute top-1 right-1 flex gap-0.5 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                          <button
                            onClick={(e) => {
                              e.stopPropagation()
                              handleDeleteGroup(group.id)
                            }}
                            className="p-1.5 sm:p-1 text-muted-foreground hover:text-destructive rounded transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5 sm:w-3 sm:h-3" />
                          </button>
                        </div>
                        
                        <Icon className="w-6 h-6 sm:w-7 sm:h-7 text-foreground" />
                        <span className="text-[11px] sm:text-xs font-medium text-foreground text-center leading-tight">
                          {group.label}
                        </span>
                        <span className="text-[9px] sm:text-[10px] text-muted-foreground">
                          {group.members.length} members
                        </span>
                      </div>
                    )
                  })}
                </div>
              </div>

              {/* Add Individual Participants */}
              <button
                onClick={() => setShowParticipants(true)}
                className="w-full flex items-center justify-center gap-2 py-3 text-sm text-primary hover:text-primary/80 hover:bg-primary/5 rounded-lg transition-colors border border-dashed border-primary/30 mb-4"
              >
                <UserPlus className="w-4 h-4" />
                <span>Add individual participants</span>
              </button>

              {/* Divider */}
              <div className="flex items-center gap-4 my-4">
                <div className="flex-1 h-px bg-border" />
                <span className="text-xs text-muted-foreground">Or</span>
                <div className="flex-1 h-px bg-border" />
              </div>

              {/* Action Buttons */}
              <div className="flex items-center gap-3">
                <Button
                  variant="outline"
                  className="flex-1 h-10 gap-2 bg-transparent"
                  onClick={() => setShowCreateGroup(true)}
                >
                  <Plus className="w-4 h-4" />
                  Create New
                </Button>
                <Button
                  variant="ghost"
                  className="flex-1 h-10 gap-2 text-muted-foreground"
                >
                  <LayoutGrid className="w-4 h-4" />
                  All templates
                </Button>
              </div>

              {!isSupabaseGroupsConfigured() && (
                <p className="mt-4 text-xs text-muted-foreground text-center">
                  Groups are saved locally. To save to Supabase, set <strong>NEXT_PUBLIC_SUPABASE_URL</strong> and <strong>NEXT_PUBLIC_SUPABASE_ANON_KEY</strong> before <code className="bg-muted px-1 rounded">npm run build</code>, then redeploy.
                </p>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  )
}
