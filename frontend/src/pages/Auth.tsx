import { useState } from 'react';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import { ShieldCheck, Mail, Lock, ArrowRight, Loader2, Check, Leaf } from 'lucide-react';
import {
  signInWithEmail,
  signUpWithEmail,
  sendPasswordReset,
  signInWithGoogle,
} from '../lib/firebaseAuth';
import RenewixLogo from '../components/RenewixLogo';

export default function Auth() {
  const navigate = useNavigate();
  const location = useLocation();

  // Mode: 'login' | 'register' | 'forgot'
  const [authMode, setAuthMode] = useState<'login' | 'register' | 'forgot'>('login');

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const redirectAfterLogin = () => {
    localStorage.removeItem('renewix_guest_user');
    const state = location.state as any;
    const from = state?.from ? `${state.from.pathname}${state.from.search}` : '/dashboard';
    navigate(from, { replace: true });
  };

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    setSuccessMsg('');

    try {
      if (authMode === 'login') {
        await signInWithEmail(email, password);
        redirectAfterLogin();
      } else if (authMode === 'register') {
        if (password !== confirmPassword) {
          setError('Passwords do not match.');
          setLoading(false);
          return;
        }
        if (password.length < 6) {
          setError('Password must be at least 6 characters.');
          setLoading(false);
          return;
        }
        await signUpWithEmail(email, password);
        redirectAfterLogin();
      } else if (authMode === 'forgot') {
        await sendPasswordReset(email);
        setSuccessMsg('Password reset link sent to your email! Check your inbox.');
        setAuthMode('login');
      }
    } catch (err: any) {
      console.error(err);
      const code = err?.code || '';
      if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
        setError('Invalid email or password.');
      } else if (code === 'auth/email-already-in-use') {
        setError('An account with this email already exists. Try signing in.');
      } else if (code === 'auth/operation-not-allowed') {
        setError('Email/Password sign-in is not yet enabled in Firebase Authentication settings.');
      } else {
        setError(err.message || 'An error occurred during authentication.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setLoading(true);
    setError('');
    try {
      await signInWithGoogle();
      redirectAfterLogin();
    } catch (err: any) {
      console.error(err);
      setError(err.message || 'Google sign-in could not be completed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-6xl w-full mx-auto py-6 flex items-center justify-center animate-in fade-in slide-in-from-bottom-3 duration-500">
      {/* Split-Screen Editorial Card Container */}
      <div className="w-full bg-[#F9EBDD] rounded-4xl border border-[#103D29]/15 shadow-editorial-lg overflow-hidden grid grid-cols-1 lg:grid-cols-12 min-h-[640px]">
        {/* Left Column: Forest Green Editorial Brand Showcase (5 Cols) */}
        <div className="lg:col-span-5 bg-gradient-to-b from-[#0B2D20] via-[#103D29] to-[#071F16] text-white p-8 sm:p-12 flex flex-col justify-between relative overflow-hidden">
          {/* Ambient Lighting */}
          <div className="absolute top-0 right-0 w-64 h-64 bg-[#F9C49B]/10 rounded-full blur-[90px] pointer-events-none" />
          <div className="absolute bottom-0 left-0 w-64 h-64 bg-[#174C32]/40 rounded-full blur-[80px] pointer-events-none" />

          <div className="space-y-6 relative z-10">
            <Link to="/" className="inline-block">
              <RenewixLogo theme="light" size="lg" />
            </Link>

            <div className="space-y-3 pt-4">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#174C32] border border-[#D9E5C4]/20 text-[#D9E5C4] text-xs font-semibold">
                <Leaf className="w-3.5 h-3.5 text-[#F9C49B]" />
                <span>Circular Electronics</span>
              </div>
              <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight leading-snug">
                Before You Replace It.{' '}
                <span className="font-editorial italic font-normal text-[#F9C49B]">
                  Give It a Second Thought.
                </span>
              </h2>
              <p className="text-xs sm:text-sm text-white/75 leading-relaxed">
                Join thousands of conscious consumers saving up to 80% on gadget costs while keeping toxic e-waste out of landfills.
              </p>
            </div>
          </div>

          {/* Bottom Guarantee */}
          <div className="pt-8 border-t border-white/10 relative z-10 space-y-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#D9E5C4]">
              <ShieldCheck className="w-4 h-4 text-[#F9C49B]" />
              <span>Zero Sales Bias Guarantee</span>
            </div>
            <p className="text-[11px] text-white/60">
              We never recommend replacement when repair is financially and technically viable.
            </p>
          </div>
        </div>

        {/* Right Column: Clean Form Container (7 Cols) */}
        <div className="lg:col-span-7 p-8 sm:p-12 flex flex-col justify-center space-y-6 bg-[#F9EBDD]">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-2xl sm:text-3xl font-extrabold text-[#17251D]">
                {authMode === 'login' && 'Welcome Back'}
                {authMode === 'register' && 'Create Your Account'}
                {authMode === 'forgot' && 'Reset Password'}
              </h3>

              {authMode === 'login' && (
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('register');
                    setError('');
                  }}
                  className="text-xs font-bold text-[#103D29] hover:underline"
                >
                  New user? Sign up
                </button>
              )}
              {authMode === 'register' && (
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('login');
                    setError('');
                  }}
                  className="text-xs font-bold text-[#103D29] hover:underline"
                >
                  Have an account? Log in
                </button>
              )}
            </div>

            <p className="text-xs sm:text-sm text-[#68736A]">
              {authMode === 'login' && 'Sign in with Firebase Auth to sync your devices, quotes, and repair history.'}
              {authMode === 'register' && 'Create a free account to unlock clinical diagnostics and repairability telemetry.'}
              {authMode === 'forgot' && "Enter your email address and we'll send a Firebase password reset link."}
            </p>
          </div>

          {/* Error & Success Alerts */}
          {error && (
            <div className="p-3.5 rounded-2xl bg-red-500/10 border border-red-500/30 text-xs text-red-700 font-semibold flex items-center gap-2">
              <span>⚠️ {error}</span>
            </div>
          )}
          {successMsg && (
            <div className="p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-[#103D29] font-semibold flex items-center gap-2">
              <Check className="w-4 h-4 text-[#10B981]" />
              <span>{successMsg}</span>
            </div>
          )}

          {/* Authentication Form */}
          <form onSubmit={handleAuth} className="space-y-4">
            {/* Email Input */}
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-[#17251D] block">Email Address</label>
              <div className="relative">
                <Mail className="w-4 h-4 text-[#68736A] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com"
                  className="w-full bg-white border border-[#103D29]/15 rounded-2xl pl-10 pr-4 py-3 text-sm text-[#17251D] focus:outline-none focus:border-[#103D29] focus:ring-1 focus:ring-[#103D29] transition-all"
                  required
                />
              </div>
            </div>

            {/* Password Input (for Login & Register) */}
            {(authMode === 'login' || authMode === 'register') && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-[#17251D]">Password</label>
                  {authMode === 'login' && (
                    <button
                      type="button"
                      onClick={() => {
                        setAuthMode('forgot');
                        setError('');
                      }}
                      className="text-xs text-[#68736A] hover:text-[#103D29] transition-colors"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#68736A] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full bg-white border border-[#103D29]/15 rounded-2xl pl-10 pr-4 py-3 text-sm text-[#17251D] focus:outline-none focus:border-[#103D29] focus:ring-1 focus:ring-[#103D29] transition-all"
                    required
                  />
                </div>
              </div>
            )}

            {/* Confirm Password (for Register) */}
            {authMode === 'register' && (
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-[#17251D] block">Confirm Password</label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#68736A] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full bg-white border border-[#103D29]/15 rounded-2xl pl-10 pr-4 py-3 text-sm text-[#17251D] focus:outline-none focus:border-[#103D29] focus:ring-1 focus:ring-[#103D29] transition-all"
                    required
                  />
                </div>
              </div>
            )}

            {/* Submit Button */}
            <button
              type="submit"
              disabled={loading}
              className="btn-peach w-full !py-3.5 !text-sm justify-center shadow-md disabled:opacity-50 cursor-pointer flex items-center gap-2"
            >
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin text-[#16301F]" />
                  <span>Processing...</span>
                </>
              ) : (
                <>
                  <span>
                    {authMode === 'login' && 'Sign In to Renewix'}
                    {authMode === 'register' && 'Create Account'}
                    {authMode === 'forgot' && 'Send Reset Link'}
                  </span>
                  <ArrowRight className="w-4 h-4 text-[#16301F]" />
                </>
              )}
            </button>

            {authMode !== 'forgot' && (
              <div className="pt-2 space-y-3">
                <div className="relative flex py-1 items-center">
                  <div className="flex-grow border-t border-[#103D29]/10" />
                  <span className="flex-shrink mx-3 text-[11px] font-bold uppercase tracking-wider text-[#68736A]">
                    Or continue with
                  </span>
                  <div className="flex-grow border-t border-[#103D29]/10" />
                </div>

                <button
                  type="button"
                  onClick={handleGoogleSignIn}
                  disabled={loading}
                  className="w-full py-3 rounded-2xl bg-white border border-[#103D29]/15 hover:bg-white/80 text-xs sm:text-sm font-bold text-[#17251D] flex items-center justify-center gap-2.5 transition-all cursor-pointer shadow-xs"
                >
                  <svg className="w-4 h-4" viewBox="0 0 24 24">
                    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
                    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
                  </svg>
                  <span>Continue with Google</span>
                </button>
              </div>
            )}

            {/* Back to Login Link for secondary modes */}
            {authMode !== 'login' && (
              <div className="text-center pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('login');
                    setError('');
                    setSuccessMsg('');
                  }}
                  className="text-xs font-semibold text-[#68736A] hover:text-[#103D29] transition-colors"
                >
                  ← Back to Login
                </button>
              </div>
            )}
          </form>
        </div>
      </div>
    </div>
  );
}
