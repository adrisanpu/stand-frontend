import type { Empareja2ControllerState } from './useEmpareja2Controller'

type RewardState = Pick<Empareja2ControllerState, 'prizes' | 'nativePrizes' | 'prizeNotification'
  | 'prizeOutcome' | 'prizeUnavailable' | 'prizesError' | 'prizeCatalog'>

// The ticket presents the server's decision. A raffle is always handled separately.
export function pairTicketReward(state: RewardState, emailOnly: boolean, english: boolean, fallbackName?: string) {
  const native = state.nativePrizes.find(p => p.state !== 'delivered' && p.condition !== 'raffle')
  if (native) {
    const channels = native.deliveryChannels ?? state.prizeNotification
    const byEmail = channels ? channels.email && !channels.play : emailOnly
    const available = native.state === 'available'
    const token = available && !byEmail && channels?.play !== false ? native.token : null
    return {
      prizeName: native.name,
      token,
      // Instagram actions and any additional prizes still belong to NativePrizeClaims.
      ticketAwardId: token || (available && byEmail) ? native.id : undefined,
      message: available && byEmail
        ? (english ? 'Check your email for your prize QR.' : 'Busca el QR de tu premio en tu correo.')
        : (english ? 'Follow the instructions below' : 'Sigue las instrucciones de abajo'),
    }
  }
  const validation = state.prizes.find(p => p.kind === 'validation' && !p.delivered)
  const name = state.prizeCatalog?.validation?.name || fallbackName
  if (validation) {
    const label = english ? 'Pair prize' : 'Premio por pareja'
    return { prizeName: name || label, qrLabel: 'QR ' + label, token: validation.token }
  }
  if (state.prizeUnavailable.some(p => p.condition === 'validation')
    || (state.prizeOutcome === 'lost' && !state.prizeUnavailable.length)) {
    return {
      prizeName: english ? 'No prize this time' : 'Sin premio esta vez',
      message: english ? 'Thanks for playing!' : '¡Gracias por participar!',
    }
  }
  if (state.prizeOutcome === 'pending' && !state.prizesError && name) {
    return {
      prizeName: english ? 'Checking prize…' : 'Comprobando premio…',
      message: english ? 'Waiting for confirmation' : 'Esperando confirmación',
    }
  }
  return null
}
