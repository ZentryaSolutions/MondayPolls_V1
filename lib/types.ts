export type PollType = 'multiple-choice' | 'rating' | 'ranking'

export type PollStatus = 'active' | 'closed' | 'draft'

export interface PollOption {
  id: string
  text: string
  votes: number
}

export interface RatingOption {
  id: string
  label: string
  ratings: number[]
  averageRating: number
}

export interface RankingOption {
  id: string
  text: string
  averageRank: number
  totalResponses: number
}

export interface Poll {
  id: string
  title: string
  description?: string
  type: PollType
  status: PollStatus
  creator: string
  createdAt: string
  lastActivity: string
  totalResponses: number
  options?: PollOption[]
  ratingOptions?: RatingOption[]
  rankingOptions?: RankingOption[]
  maxRating?: number
}

export interface PollResponse {
  userId: string
  selectedOptionId?: string
  rating?: number
  ranking?: string[]
  timestamp: string
}
