import { useState } from 'react'
import {
  isSupabaseConfigured,
  requestPasswordReset,
  signInAsGuest,
  signInWithEmail,
  signInWithGoogle,
  signUpWithEmail,
} from './supabaseClient'
import { createLocalGuestProfile, type PlayerProfile } from './company'
import type { User } from '@supabase/supabase-js'

type Mode = 'login' | 'register' | 'forgot'

export function userToProfile(user: User, existingCode?: string): PlayerProfile {
  const isAnon = Boolean(user.is_anonymous)
  const providerRaw = user.app_metadata?.provider
  const provider: PlayerProfile['provider'] = isAnon
    ? 'supabase_guest'
    : providerRaw === 'google'
      ? 'google'
      : 'email'
  const displayName =
    (user.user_metadata?.display_name as string | undefined) ||
    (user.user_metadata?.full_name as string | undefined) ||
    (user.user_metadata?.name as string | undefined) ||
    (isAnon ? 'Guest Driver' : user.email?.split('@')[0] || 'Bengaluru Driver')
  const username =
    (user.user_metadata?.username as string | undefined) ||
    displayName.toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 18) ||
    'driver'
  const short = user.id.replace(/-/g, '').slice(0, 8).toUpperCase()
  return {
    id: user.id,
    playerCode: existingCode || `BLR-${short}`,
    username,
    displayName,
    email: user.email,
    avatarUrl: user.user_metadata?.avatar_url as string | undefined,
    isGuest: isAnon,
    provider,
    registeredAt: user.created_at || new Date().toISOString(),
  }
}

export function AuthScreen({
  onAuthenticated,
}: {
  onAuthenticated: (profile: PlayerProfile, fromCloud: boolean) => void
}) {
  const [mode, setMode] = useState<Mode>('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [username, setUsername] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ kind: 'error' | 'info'; text: string } | null>(null)

  const handleGuest = async () => {
    setBusy(true)
    setMsg(null)
    if (isSupabaseConfigured) {
      const res = await signInAsGuest()
      setBusy(false)
      if (res.user) {
        onAuthenticated(userToProfile(res.user), true)
        return
      }
      if (res.error && res.error !== 'SUPABASE_NOT_CONFIGURED') {
        setMsg({ kind: 'error', text: res.error })
        return
      }
    }
    setBusy(false)
    onAuthenticated(createLocalGuestProfile(), false)
  }

  const handleGoogle = async () => {
    setBusy(true)
    setMsg(null)
    const res = await signInWithGoogle()
    setBusy(false)
    if (res.error) setMsg({ kind: 'error', text: res.error })
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setMsg(null)
    if (!email.trim()) {
      setMsg({ kind: 'error', text: 'Please enter your email address.' })
      return
    }
    setBusy(true)
    if (mode === 'forgot') {
      const res = await requestPasswordReset(email)
      setBusy(false)
      if (res.error) setMsg({ kind: 'error', text: res.error })
      else setMsg({ kind: 'info', text: 'Password recovery email sent. Check your inbox.' })
      return
    }
    if (password.length < 6) {
      setBusy(false)
      setMsg({ kind: 'error', text: 'Password must be at least 6 characters.' })
      return
    }
    if (mode === 'login') {
      const res = await signInWithEmail(email, password)
      setBusy(false)
      if (res.error) setMsg({ kind: 'error', text: res.error })
      else if (res.user) onAuthenticated(userToProfile(res.user), true)
      return
    }
    const res = await signUpWithEmail(email, password, displayName || 'Driver', username || 'driver')
    setBusy(false)
    if (res.error) {
      setMsg({ kind: 'error', text: res.error })
    } else if (res.needsVerification) {
      setMsg({ kind: 'info', text: 'Account created! Verify your email address, then sign in.' })
      setMode('login')
    } else if (res.user) {
      onAuthenticated(userToProfile(res.user), true)
    }
  }

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center overflow-y-auto bg-gradient-to-t from-emerald-950/92 via-black/50 to-emerald-950/75 p-4 text-white backdrop-blur-[2px]">
      <div className="w-full max-w-md rounded-2xl border border-amber-400/35 bg-emerald-950/94 p-5 shadow-2xl">
        <div className="mb-4 text-center">
          <div className="mb-1 inline-block rounded-full border border-amber-400/45 bg-black/40 px-3 py-0.5 text-[10px] font-bold uppercase tracking-widest text-amber-300">
            Bengaluru Open-World Driving & Fleet Sim
          </div>
          <h1 className="text-2xl font-black tracking-tight text-amber-400">
            Bengaluru Vehicle Simulator
          </h1>
          <p className="mt-0.5 text-xs text-emerald-100/80">
            {mode === 'login'
              ? 'Sign in to sync your profile, garage & transport company'
              : mode === 'register'
                ? 'Create your driver account & player ID'
                : 'Recover access to your account'}
          </p>
        </div>

        {!isSupabaseConfigured && (
          <div className="mb-3 rounded-xl border border-amber-400/35 bg-amber-500/12 px-3 py-2 text-[11px] leading-snug text-amber-200">
            Cloud sign-in is offline until <span className="font-bold">VITE_SUPABASE_URL</span> and{' '}
            <span className="font-bold">VITE_SUPABASE_ANON_KEY</span> are set in <code>.env</code>. You can click{' '}
            <strong>Continue as Guest</strong> below to play and test the entire Transport Company system immediately.
          </div>
        )}

        {/* Primary Quick Actions */}
        <div className="mb-3 grid grid-cols-1 gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={handleGuest}
            className="w-full rounded-xl bg-amber-400 px-4 py-2.5 text-sm font-black text-black shadow transition hover:bg-amber-300 active:scale-[0.98] disabled:opacity-50"
          >
            Continue as Guest
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={handleGoogle}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/25 bg-white/10 px-4 py-2 text-sm font-bold text-white transition hover:bg-white/20 disabled:opacity-50"
          >
            <svg viewBox="0 0 24 24" className="h-4 w-4">
              <path fill="#EA4335" d="M12 10.2v3.9h5.4c-.2 1.2-1.5 3.6-5.4 3.6-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.1 14.6 2.2 12 2.2 6.6 2.2 2.2 6.6 2.2 12s4.4 9.8 9.8 9.8c5.7 0 9.4-4 9.4-9.5 0-.6-.1-1.1-.2-1.6H12z" />
            </svg>
            Sign in with Google
          </button>
        </div>

        <div className="my-3 flex items-center gap-2 text-[10px] font-bold uppercase tracking-wider text-emerald-200/60">
          <div className="h-px flex-1 bg-white/15" />
          <span>Or with email</span>
          <div className="h-px flex-1 bg-white/15" />
        </div>

        <form onSubmit={handleSubmit} className="space-y-2.5">
          {mode === 'register' && (
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                placeholder="Display Name"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                required
                className="w-full rounded-lg border border-white/20 bg-black/40 px-3 py-2 text-xs text-white placeholder-white/45 outline-none focus:border-amber-400"
              />
              <input
                type="text"
                placeholder="Username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                required
                className="w-full rounded-lg border border-white/20 bg-black/40 px-3 py-2 text-xs text-white placeholder-white/45 outline-none focus:border-amber-400"
              />
            </div>
          )}

          <input
            type="email"
            placeholder="Email address"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            className="w-full rounded-lg border border-white/20 bg-black/40 px-3 py-2 text-xs text-white placeholder-white/45 outline-none focus:border-amber-400"
          />

          {mode !== 'forgot' && (
            <input
              type="password"
              placeholder="Password (min 6 characters)"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              className="w-full rounded-lg border border-white/20 bg-black/40 px-3 py-2 text-xs text-white placeholder-white/45 outline-none focus:border-amber-400"
            />
          )}

          {msg && (
            <div
              className={`rounded-lg px-3 py-2 text-[11px] font-medium ${
                msg.kind === 'error'
                  ? 'border border-rose-400/40 bg-rose-950/60 text-rose-200'
                  : 'border border-emerald-400/40 bg-emerald-900/50 text-emerald-100'
              }`}
            >
              {msg.text}
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-xl bg-emerald-700 px-4 py-2 text-sm font-bold text-white transition hover:bg-emerald-600 disabled:opacity-50"
          >
            {busy
              ? 'Please wait...'
              : mode === 'login'
                ? 'Sign in with Email'
                : mode === 'register'
                  ? 'Create New Account'
                  : 'Send Recovery Email'}
          </button>
        </form>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold text-amber-300">
          {mode !== 'register' ? (
            <button type="button" onClick={() => { setMode('register'); setMsg(null) }} className="hover:underline">
              Create a new account
            </button>
          ) : (
            <button type="button" onClick={() => { setMode('login'); setMsg(null) }} className="hover:underline">
              Back to Sign In
            </button>
          )}
          {mode !== 'forgot' ? (
            <button type="button" onClick={() => { setMode('forgot'); setMsg(null) }} className="hover:underline">
              Forgot Password?
            </button>
          ) : (
            <button type="button" onClick={() => { setMode('login'); setMsg(null) }} className="hover:underline">
              Back to Sign In
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
