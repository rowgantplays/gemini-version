// ─── Free Browser Voice Navigation Announcements (Web Speech API) ───
// Uses zero external APIs or paid services. Gracefully no-ops if unavailable.

import type { NavManeuver } from './navigationEngine'

function phraseForManeuver(maneuver: NavManeuver, roadName?: string): string {
  const onto =
    roadName && roadName !== 'Bengaluru Road' && roadName !== 'Current Road'
      ? ` onto ${roadName}`
      : ''
  switch (maneuver) {
    case 'left':
      return `turn left${onto}`
    case 'right':
      return `turn right${onto}`
    case 'slight-left':
      return `keep slight left${onto}`
    case 'slight-right':
      return `keep slight right${onto}`
    case 'u-turn':
      return 'make a U-turn when safe'
    case 'arrive':
      return 'you have arrived at your destination'
    default:
      return `continue straight${onto}`
  }
}

export class NavigationVoiceCoach {
  private lastKey = ''
  private lastSpokeAt = 0
  private enabled = true
  private volume = 0.85

  setSettings(enabled: boolean, volume: number): void {
    this.enabled = enabled
    this.volume = Math.max(0, Math.min(1, volume))
    if (!enabled) this.cancel()
  }

  reset(): void {
    this.lastKey = ''
    this.cancel()
  }

  cancel(): void {
    try {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel()
      }
    } catch {
      // ignore speech errors
    }
  }

  speak(text: string, key: string, minCooldownMs = 2200): void {
    if (!this.enabled || this.volume <= 0.02) return
    const now = Date.now()
    if (key === this.lastKey) return
    if (now - this.lastSpokeAt < minCooldownMs) return
    this.lastKey = key
    this.lastSpokeAt = now
    try {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) return
      const utter = new SpeechSynthesisUtterance(text)
      utter.lang = 'en-IN'
      utter.rate = 1.02
      utter.pitch = 1.0
      utter.volume = this.volume
      window.speechSynthesis.cancel()
      window.speechSynthesis.speak(utter)
    } catch {
      // safely ignore unsupported WebView TTS
    }
  }

  announceStep(
    routeCreatedAt: number,
    stepId: number,
    maneuver: NavManeuver,
    distM: number,
    roadName?: string,
  ): void {
    if (!this.enabled || this.volume <= 0.02) return
    if (maneuver === 'arrive') {
      if (distM <= 22) {
        const destText = roadName ? `You have arrived at ${roadName}` : 'You have arrived at your destination'
        this.speak(destText, `arrive-${routeCreatedAt}`, 1500)
      }
      return
    }
    if (maneuver === 'straight') return

    const action = phraseForManeuver(maneuver, roadName)
    if (distM <= 26) {
      this.speak(`${action.charAt(0).toUpperCase()}${action.slice(1)} now`, `now-${routeCreatedAt}-${stepId}`, 1800)
    } else if (distM >= 38 && distM <= 72) {
      this.speak(`In 50 metres, ${action}`, `50-${routeCreatedAt}-${stepId}`, 2500)
    } else if (distM >= 165 && distM <= 240) {
      this.speak(`In 200 metres, ${action}`, `200-${routeCreatedAt}-${stepId}`, 3000)
    } else if (distM >= 450 && distM <= 540) {
      this.speak(`In 500 metres, ${action}`, `500-${routeCreatedAt}-${stepId}`, 3500)
    }
  }

  announceRecalculating(): void {
    this.speak('Off route. Recalculating route.', `recalc-${Math.floor(Date.now() / 6000)}`, 5500)
  }
}
