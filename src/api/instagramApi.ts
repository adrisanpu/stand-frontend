import { api } from './api'

export type InstagramAccountOption = {
  id: string
  username: string | null
}

export type InstagramConnection = {
  configured: boolean
  connected: boolean
  status: 'disconnected' | 'pending_selection' | 'connected'
  igAccountId: string | null
  username: string | null
  accounts: InstagramAccountOption[]
  webhookSubscribed: boolean
  connectedAt: string | null
  lastError: string | null
}

export type InstagramEventAnalytics = {
  enabled: boolean
  username: string | null
  igAccountId: string | null
  activatedAt: string | null
  closedAt: string | null
  isClosed: boolean
  accountFollowers: {
    initial: number | null
    initialStatus: string | null
    initialAt: string | null
    current: number | null
    currentStatus: string | null
    currentAt: string | null
    final: number | null
    finalStatus: string | null
    finalAt: string | null
    netChange: number | null
    netChangeBasis: 'final' | 'current' | null
  }
  participants: {
    total: number
    linked: number
    verifiedFollowers: number
    notFollowing: number
    conflicts: number
  }
  linkedAccounts?: { username: string | null }[]
}

export const instagramApi = {
  async getConnection(): Promise<InstagramConnection> {
    const data = await api.get<{ ok: boolean; connection: InstagramConnection }>('/v2/instagram')
    if (data?.ok !== true || !data.connection || typeof data.connection.connected !== 'boolean') {
      throw new Error('Invalid Instagram connection response')
    }
    return data.connection
  },

  async startConnect(): Promise<string> {
    const data = await api.post<{ ok: boolean; authorizeUrl: string }>('/v2/instagram/connect', {})
    if (data?.ok !== true || typeof data.authorizeUrl !== 'string' || !data.authorizeUrl.startsWith('https://')) {
      throw new Error('Invalid Instagram authorizeUrl response')
    }
    return data.authorizeUrl
  },

  async completeConnect(code: string, state: string): Promise<{ connection: InstagramConnection; warning?: string }> {
    const data = await api.post<{ ok: boolean; connection: InstagramConnection; warning?: string }>(
      '/v2/instagram/connect',
      { code, state },
    )
    if (data?.ok !== true || !data.connection) {
      throw new Error('Instagram OAuth completion not confirmed')
    }
    return { connection: data.connection, ...(data.warning ? { warning: data.warning } : {}) }
  },

  async selectAccount(igAccountId: string): Promise<InstagramConnection> {
    const data = await api.put<{ ok: boolean; connection: InstagramConnection }>('/v2/instagram', { igAccountId })
    if (data?.ok !== true || !data.connection) {
      throw new Error('Instagram account selection not confirmed')
    }
    return data.connection
  },

  async disconnect(): Promise<{ connection: InstagramConnection; warning?: string }> {
    const data = await api.delete<{ ok: boolean; connection: InstagramConnection; warning?: string }>('/v2/instagram')
    if (data?.ok !== true || !data.connection) {
      throw new Error('Instagram disconnect not confirmed')
    }
    return { connection: data.connection, ...(data.warning ? { warning: data.warning } : {}) }
  },

  async getEventAnalytics(gameId: string): Promise<InstagramEventAnalytics> {
    const data = await api.get<{ ok: boolean; gameId: string; instagram: InstagramEventAnalytics }>(
      `/v2/events/${encodeURIComponent(gameId)}/instagram/analytics`,
    )
    if (data?.ok !== true || !data.instagram || typeof data.instagram.enabled !== 'boolean') {
      throw new Error('Invalid Instagram analytics response')
    }
    return data.instagram
  },
}
