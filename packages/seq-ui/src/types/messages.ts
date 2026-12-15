export type Order = 'asc' | 'desc'

export type Message = {
  _id: string
  timestamp: string
  message: string
} & Record<string, unknown>

export type Log = Message
