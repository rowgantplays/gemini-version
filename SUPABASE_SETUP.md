# Supabase Setup Guide — Bengaluru Vehicle Simulator

This project uses `@supabase/supabase-js` with Row Level Security (RLS) for Player Auth, cross-device cloud saves, Transport Company data, Fleet management, AI Employees, Contracts, Financial Transactions, and a multiplayer-ready schema.

## 1. Create a Supabase Project
1. Sign in at https://supabase.com and create a new project.
2. Open **Project Settings → API** and copy:
   - **Project URL** (`https://<project-ref>.supabase.co`)
   - **anon public key** (SAFE for browser/mobile clients — NEVER use `service_role` in frontend code!)

## 2. Configure Authentication Providers
In **Authentication → Providers**:
- **Anonymous Sign-Ins**: Enable (`Continue as Guest` + later link Google without losing progress).
- **Email**: Enable Email/Password signup, login, and password recovery.
- **Google**: Enable and paste your Google OAuth Client ID & Secret from Google Cloud Console.
- In **Authentication → URL Configuration**, add your site URL and redirect URLs:
  - `http://localhost:3000`
  - Your deployed Netlify / web URL
  - For Android APK deep-linking: `com.bengalururickshaw.sim://auth-callback`
- In **Authentication → Settings → Manual Linking**, enable **Allow manual linking** so guest players can link Google via `supabase.auth.linkIdentity({ provider: 'google' })` while preserving their exact `auth.uid()` and progress.

## 3. Run the Database Migration
1. Open **SQL Editor** in Supabase.
2. Paste and run the entire contents of:
   `supabase/migrations/001_player_and_company_schema.sql`
3. Verify all tables have **RLS Enabled**:
   - `player_profiles`
   - `companies`
   - `company_members` (multiplayer-ready)
   - `company_invites` (multiplayer-ready)
   - `company_vehicles`
   - `company_employees`
   - `company_contracts`
   - `financial_transactions`
   - `trip_history`
   - `player_cloud_saves`
   - View: `company_leaderboard`

## 4. Configure Environment Variables
Copy `.env.example` to `.env` (do NOT commit `.env` to Git):
```env
VITE_SUPABASE_URL=https://<project-ref>.supabase.co
VITE_SUPABASE_ANON_KEY=<your-anon-public-key>
```
Restart the dev server or rebuild (`npm run android:sync`) after setting `.env`.

## 5. Verification Checklist
- **Guest Login**: Click *Continue as Guest* → profile created with unique `BLR-XXXXXXXX` Player ID.
- **Email Sign Up / Login / Recovery**: Register, log out, log back in, test Forgot Password email.
- **Google Login & Guest Linking**: From a guest profile, click *Link Google Account* to preserve cash, garage, career, and company data.
- **Cloud Sync**: Play on Device A, save/progress, log into the same account on Device B → progress loads automatically.
- **RLS Isolation**: Sign in as User A and User B; confirm neither can query or edit the other's rows.
- **Transport Company & Finances**: Establish company, buy fleet vehicles, hire drivers, assign vehicles/contracts, transfer between Personal Cash / Personal Bank / Company Bank, and verify every transaction is logged.
