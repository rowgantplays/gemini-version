// ─── Saved Player Preferences (Audio Volumes & Default Camera) ───

export type PreferredCameraMode = 'tpp' | 'fpp' | 'cinematic'

export interface PlayerAudioAndCamPrefs {
  soundVolume: number // 0..1
  musicVolume: number // 0..1
  preferredCam: PreferredCameraMode
  navVoiceEnabled: boolean
  navVoiceVolume: number // 0..1
  showGpsStats: boolean
  orderSoundEnabled: boolean
}

export const PREFS_STORAGE_KEY = 'blr-player-prefs-v1'

export const DEFAULT_PLAYER_PREFS: PlayerAudioAndCamPrefs = {
  soundVolume: 0.75,
  musicVolume: 0.35,
  preferredCam: 'tpp',
  navVoiceEnabled: true,
  navVoiceVolume: 0.85,
  showGpsStats: false,
  orderSoundEnabled: true,
}

export function loadPlayerPrefs(): PlayerAudioAndCamPrefs {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return { ...DEFAULT_PLAYER_PREFS }
    const raw = window.localStorage.getItem(PREFS_STORAGE_KEY)
    if (!raw) return { ...DEFAULT_PLAYER_PREFS }
    const p = JSON.parse(raw) as Partial<PlayerAudioAndCamPrefs>
    const cam: PreferredCameraMode =
      p.preferredCam === 'fpp' || p.preferredCam === 'cinematic' || p.preferredCam === 'tpp'
        ? p.preferredCam
        : DEFAULT_PLAYER_PREFS.preferredCam
    return {
      soundVolume: typeof p.soundVolume === 'number' ? Math.max(0, Math.min(1, p.soundVolume)) : DEFAULT_PLAYER_PREFS.soundVolume,
      musicVolume: typeof p.musicVolume === 'number' ? Math.max(0, Math.min(1, p.musicVolume)) : DEFAULT_PLAYER_PREFS.musicVolume,
      preferredCam: cam,
      navVoiceEnabled: typeof p.navVoiceEnabled === 'boolean' ? p.navVoiceEnabled : DEFAULT_PLAYER_PREFS.navVoiceEnabled,
      navVoiceVolume: typeof p.navVoiceVolume === 'number' ? Math.max(0, Math.min(1, p.navVoiceVolume)) : DEFAULT_PLAYER_PREFS.navVoiceVolume,
      showGpsStats: typeof p.showGpsStats === 'boolean' ? p.showGpsStats : DEFAULT_PLAYER_PREFS.showGpsStats,
      orderSoundEnabled: typeof p.orderSoundEnabled === 'boolean' ? p.orderSoundEnabled : DEFAULT_PLAYER_PREFS.orderSoundEnabled,
    }
  } catch {
    return { ...DEFAULT_PLAYER_PREFS }
  }
}

export function savePlayerPrefs(prefs: PlayerAudioAndCamPrefs): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return
    window.localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs))
  } catch {
    // ignore storage errors
  }
}
