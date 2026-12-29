import { createClient, type Session, type SupabaseClient, type User } from '@supabase/supabase-js'

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL ?? '').trim()
const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY ?? '').trim()

export const isSupabaseConfigured = Boolean(
  supabaseUrl &&
    supabaseAnonKey &&
    supabaseUrl.startsWith('https://') &&
    !supabaseUrl.includes('your-project'),
)

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null

const getRedirectUrl = () => {
  if (typeof window === 'undefined') return undefined
  return window.location.origin
}

export async function getActiveSession(): Promise<Session | null> {
  if (!supabase) return null
  const { data } = await supabase.auth.getSession()
  return data.session ?? null
}

export async function signInAsGuest(): Promise<{ user: User | null; error?: string }> {
  if (!supabase) return { user: null, error: 'SUPABASE_NOT_CONFIGURED' }
  const { data, error } = await supabase.auth.signInAnonymously()
  if (error) return { user: null, error: error.message }
  return { user: data.user }
}

export async function signInWithEmail(email: string, password: string): Promise<{ user: User | null; error?: string }> {
  if (!supabase) return { user: null, error: 'Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in .env to enable Email Sign-In.' }
  const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
  if (error) return { user: null, error: error.message }
  return { user: data.user }
}

export async function signUpWithEmail(
  email: string,
  password: string,
  displayName: string,
  username: string,
): Promise<{ user: User | null; needsVerification?: boolean; error?: string }> {
  if (!supabase) return { user: null, error: 'Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in .env to enable Account Registration.' }
  const cleanName = displayName.trim().slice(0, 48) || 'Driver'
  const cleanUser = username.trim().toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 24) || 'driver'
  const { data, error } = await supabase.auth.signUp({
    email: email.trim(),
    password,
    options: {
      emailRedirectTo: getRedirectUrl(),
      data: {
        display_name: cleanName,
        username: cleanUser,
      },
    },
  })
  if (error) return { user: null, error: error.message }
  return { user: data.user, needsVerification: !data.session }
}

export async function signInWithGoogle(): Promise<{ error?: string }> {
  if (!supabase) return { error: 'Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in .env to enable Google Sign-In.' }
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: getRedirectUrl() },
  })
  if (error) return { error: error.message }
  return {}
}

/** Link a Google OAuth identity to an existing anonymous Guest account without losing progress. */
export async function linkGoogleToGuest(): Promise<{ error?: string }> {
  if (!supabase) return { error: 'Configure Supabase credentials in .env to link a Google account.' }
  const { error } = await supabase.auth.linkIdentity({
    provider: 'google',
    options: { redirectTo: getRedirectUrl() },
  })
  if (error) return { error: error.message }
  return {}
}

export async function requestPasswordReset(email: string): Promise<{ error?: string }> {
  if (!supabase) return { error: 'Configure Supabase credentials in .env to send password reset emails.' }
  const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
    redirectTo: getRedirectUrl(),
  })
  if (error) return { error: error.message }
  return {}
}

export async function signOutAccount(): Promise<void> {
  if (!supabase) return
  await supabase.auth.signOut()
}

export interface CloudSavePayload {
  wallet: number
  personalBank: number
  garage: unknown
  career: unknown
  company: unknown
  built: unknown
  funds: number
  ownedZones: string[]
  cleared: string[]
  closed: string[]
  updatedAt: string
}

export async function pushCloudSave(
  userId: string,
  profile: {
    displayName: string
    username: string
    careerLevel: number
    reputation: number
    completedMissions: number
    ownedVehicles: string[]
    activeVehicleId: string
    isGuest: boolean
  },
  payload: CloudSavePayload,
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: 'Supabase not configured' }
  const { error: profErr } = await supabase
    .from('player_profiles')
    .upsert(
      {
        id: userId,
        display_name: profile.displayName.slice(0, 48),
        username: profile.username.slice(0, 40),
        is_guest: profile.isGuest,
        career_level: profile.careerLevel,
        reputation: profile.reputation,
        cash_wallet: Math.max(0, payload.wallet),
        personal_bank_balance: Math.max(0, payload.personalBank),
        completed_missions: Math.max(0, profile.completedMissions),
        owned_vehicles: profile.ownedVehicles,
        active_vehicle_id: profile.activeVehicleId,
        garage_state: payload.garage,
        career_state: payload.career,
      },
      { onConflict: 'id' },
    )
  if (profErr) return { ok: false, error: profErr.message }

  const { error: saveErr } = await supabase
    .from('player_cloud_saves')
    .upsert(
      {
        player_id: userId,
        save_version: 1,
        payload,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'player_id' },
    )
  if (saveErr) return { ok: false, error: saveErr.message }
  return { ok: true }
}

export async function loadCloudSave(
  userId: string,
): Promise<{ payload: CloudSavePayload | null; playerCode?: string; error?: string }> {
  if (!supabase) return { payload: null, error: 'Supabase not configured' }
  const [{ data: saveRow, error: saveErr }, { data: profRow }] = await Promise.all([
    supabase.from('player_cloud_saves').select('payload').eq('player_id', userId).maybeSingle(),
    supabase.from('player_profiles').select('player_code').eq('id', userId).maybeSingle(),
  ])
  if (saveErr) return { payload: null, error: saveErr.message }
  return {
    payload: (saveRow?.payload as CloudSavePayload | undefined) ?? null,
    playerCode: profRow?.player_code as string | undefined,
  }
}

export interface LeaderboardEntry {
  company_code: string
  name: string
  logo_id: string
  company_type: string
  reputation: number
  office_tier: number
}

export async function fetchCompanyLeaderboard(): Promise<LeaderboardEntry[]> {
  if (!supabase) return []
  const { data, error } = await supabase
    .from('company_leaderboard')
    .select('company_code, name, logo_id, company_type, reputation, office_tier')
    .limit(10)
  if (error || !data) return []
  return data as LeaderboardEntry[]
}
