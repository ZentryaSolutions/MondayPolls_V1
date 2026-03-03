import type { Poll } from './types'

export const mockPolls: Poll[] = [
  {
    id: '1',
    title: 'Q1 Team Building Activity',
    description: 'Vote for your preferred team building activity for Q1',
    type: 'multiple-choice',
    status: 'active',
    creator: 'Sarah Chen',
    createdAt: '2026-01-28T10:00:00Z',
    lastActivity: '2026-01-31T14:30:00Z',
    totalResponses: 24,
    options: [
      { id: 'opt1', text: 'Escape Room Challenge', votes: 8 },
      { id: 'opt2', text: 'Cooking Class', votes: 6 },
      { id: 'opt3', text: 'Outdoor Adventure', votes: 7 },
      { id: 'opt4', text: 'Game Night', votes: 3 },
    ],
  },
  {
    id: '2',
    title: 'Sprint Retrospective Satisfaction',
    description: 'Rate your satisfaction with our sprint processes',
    type: 'rating',
    status: 'active',
    creator: 'Mike Johnson',
    createdAt: '2026-01-25T09:00:00Z',
    lastActivity: '2026-01-31T16:00:00Z',
    totalResponses: 18,
    maxRating: 5,
    ratingOptions: [
      { id: 'r1', label: 'Sprint Planning', ratings: [4, 5, 3, 4, 5, 4, 4, 5, 3, 4, 5, 4, 4, 5, 3, 4, 5, 4], averageRating: 4.2 },
      { id: 'r2', label: 'Daily Standups', ratings: [5, 5, 4, 5, 4, 5, 5, 4, 5, 5, 4, 5, 5, 4, 5, 5, 4, 5], averageRating: 4.7 },
      { id: 'r3', label: 'Code Reviews', ratings: [3, 4, 4, 3, 4, 3, 4, 4, 3, 4, 3, 4, 4, 3, 4, 3, 4, 4], averageRating: 3.6 },
      { id: 'r4', label: 'Documentation', ratings: [2, 3, 3, 2, 3, 2, 3, 3, 2, 3, 2, 3, 3, 2, 3, 2, 3, 3], averageRating: 2.6 },
    ],
  },
  {
    id: '3',
    title: 'Feature Priority Ranking',
    description: 'Rank the upcoming features by priority',
    type: 'ranking',
    status: 'active',
    creator: 'Emily Davis',
    createdAt: '2026-01-20T11:00:00Z',
    lastActivity: '2026-01-30T09:15:00Z',
    totalResponses: 12,
    rankingOptions: [
      { id: 'rank1', text: 'Dark Mode Support', averageRank: 1.8, totalResponses: 12 },
      { id: 'rank2', text: 'Mobile App', averageRank: 2.3, totalResponses: 12 },
      { id: 'rank3', text: 'API Integration', averageRank: 2.9, totalResponses: 12 },
      { id: 'rank4', text: 'Export to PDF', averageRank: 3.5, totalResponses: 12 },
      { id: 'rank5', text: 'Custom Themes', averageRank: 4.5, totalResponses: 12 },
    ],
  },
  {
    id: '4',
    title: 'Office Lunch Day',
    description: 'Choose the best day for our weekly team lunch',
    type: 'multiple-choice',
    status: 'closed',
    creator: 'Alex Thompson',
    createdAt: '2026-01-15T08:00:00Z',
    lastActivity: '2026-01-22T17:00:00Z',
    totalResponses: 31,
    options: [
      { id: 'opt1', text: 'Monday', votes: 3 },
      { id: 'opt2', text: 'Wednesday', votes: 15 },
      { id: 'opt3', text: 'Friday', votes: 13 },
    ],
  },
  {
    id: '5',
    title: 'New Project Codename',
    description: 'Vote for the codename of our new project',
    type: 'multiple-choice',
    status: 'draft',
    creator: 'Sarah Chen',
    createdAt: '2026-01-30T14:00:00Z',
    lastActivity: '2026-01-30T14:00:00Z',
    totalResponses: 0,
    options: [
      { id: 'opt1', text: 'Phoenix', votes: 0 },
      { id: 'opt2', text: 'Aurora', votes: 0 },
      { id: 'opt3', text: 'Titan', votes: 0 },
      { id: 'opt4', text: 'Nova', votes: 0 },
    ],
  },
  {
    id: '6',
    title: 'Meeting Tool Satisfaction',
    description: 'Rate our current meeting and collaboration tools',
    type: 'rating',
    status: 'closed',
    creator: 'Mike Johnson',
    createdAt: '2026-01-10T10:00:00Z',
    lastActivity: '2026-01-17T12:00:00Z',
    totalResponses: 28,
    maxRating: 5,
    ratingOptions: [
      { id: 'r1', label: 'Video Quality', ratings: Array(28).fill(0).map(() => Math.floor(Math.random() * 2) + 4), averageRating: 4.5 },
      { id: 'r2', label: 'Screen Sharing', ratings: Array(28).fill(0).map(() => Math.floor(Math.random() * 2) + 3), averageRating: 3.8 },
      { id: 'r3', label: 'Chat Features', ratings: Array(28).fill(0).map(() => Math.floor(Math.random() * 2) + 4), averageRating: 4.3 },
    ],
  },
]

export function formatDate(dateString: string): string {
  const date = new Date(dateString)
  const now = new Date()
  const diffMs = now.getTime() - date.getTime()
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24))
  
  if (diffDays === 0) {
    return 'Today'
  } else if (diffDays === 1) {
    return 'Yesterday'
  } else if (diffDays < 7) {
    return `${diffDays} days ago`
  } else {
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
  }
}

export function getStatusColor(status: string): string {
  switch (status) {
    case 'active':
      return 'bg-emerald-100 text-emerald-700'
    case 'closed':
      return 'bg-muted text-muted-foreground'
    case 'draft':
      return 'bg-amber-100 text-amber-700'
    default:
      return 'bg-muted text-muted-foreground'
  }
}

export function getPollTypeIcon(type: string): string {
  switch (type) {
    case 'multiple-choice':
      return 'list'
    case 'rating':
      return 'star'
    case 'ranking':
      return 'bars'
    default:
      return 'list'
  }
}
