import { useState } from 'react';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import type { ConfirmationResult } from 'firebase/auth';
import {
  ShieldCheck,
  Mail,
  Lock,
  Phone,
  User,
  ArrowRight,
  Loader2,
  Check,
  Leaf,
  UserCheck,
  Eye,
  EyeOff,
  KeyRound,
} from 'lucide-react';
import {
  signInWithEmail,
  signUpWithEmail,
  sendPasswordReset,
  signInWithGoogle,
  sendPhoneOtp,
  verifyPhoneOtp,
} from '../lib/firebaseAuth';
import RenewixLogo from '../components/RenewixLogo';

function mapFirebaseAuthError(err: any, mode: 'login' | 'register' | 'forgot'): { message: string; suggestSignUp?: boolean } {
  const code = err?.code || '';
  if (code === 'auth/configuration-not-found') {
    return {
      message:
        'Firebase Sign-In is not enabled in the Firebase Console yet. You can click "Continue Without Login" below to use all Renewix features right away.',
    };
  }
  if (code === 'auth/unregistered-google') {
    return {
      message: 'This Google account has not signed up on Renewix yet. Please sign up first to create your account.',
      suggestSignUp: true,
    };
  }
  if (code === 'auth/unregistered-phone') {
    return {
      message: 'This phone number has not signed up on Renewix yet. Please switch to Sign Up first to register.',
      suggestSignUp: true,
    };
  }
  if (code === 'auth/user-not-found' || code === 'auth/invalid-credential' || code === 'auth/wrong-password') {
    return {
      message:
        mode === 'login'
          ? 'No account found with this email (or password is incorrect). Please sign up first to create an account.'
          : 'Invalid credentials provided.',
      suggestSignUp: mode === 'login',
    };
  }
  if (code === 'auth/email-already-in-use') {
    return {
      message: 'An account with this email already exists. Please log in instead.',
    };
  }
  if (code === 'auth/weak-password') {
    return {
      message: 'Please choose a stronger password (at least 6 characters).',
    };
  }
  if (code === 'auth/invalid-email') {
    return {
      message: 'Please enter a valid email address.',
    };
  }
  if (code === 'auth/invalid-phone-number') {
    return {
      message: 'Please enter a valid 10-digit mobile number or include country code (e.g. +91 9876543210).',
    };
  }
  if (code === 'auth/invalid-verification-code') {
    return {
      message: 'Incorrect SMS OTP code. Please check the 6-digit code and try again.',
    };
  }
  if (code === 'auth/code-expired') {
    return {
      message: 'That OTP code expired. Please request a fresh SMS OTP.',
    };
  }
  if (code === 'auth/quota-exceeded') {
    return {
      message: 'Daily SMS OTP quota reached on Firebase free tier. Please sign in with Email/Password or Google.',
    };
  }
  if (code === 'auth/too-many-requests') {
    return {
      message: 'Too many attempts. Please wait a moment or click "Forgot password?" to reset.',
    };
  }
  if (code === 'auth/popup-closed-by-user') {
    return {
      message: 'Google sign-in popup was closed before completing.',
    };
  }
  return {
    message: err?.message || 'Unable to complete authentication. Please try again.',
  };
}

export default function Auth() {
  const navigate = useNavigate();
  const location = useLocation();

  // Mode: 'login' | 'register' | 'forgot'
  const [authMode, setAuthMode] = useState<'login' | 'register' | 'forgot'>('login');
  // Method: 'email' | 'phone'
  const [authMethod, setAuthMethod] = useState<'email' | 'phone'>('email');

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  // Phone OTP State
  const [otpCode, setOtpCode] = useState('');
  const [otpConfirmation, setOtpConfirmation] = useState<ConfirmationResult | null>(null);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [suggestSignUp, setSuggestSignUp] = useState(false);
  const [successMsg, setSuccessMsg] = useState('');

  const resetMessages = () => {
    setError('');
    setSuggestSignUp(false);
    setSuccessMsg('');
  };

  const redirectAfterLogin = () => {
    localStorage.removeItem('renewix_guest_user');
    const state = location.state as any;
    const from = state?.from ? `${state.from.pathname}${state.from.search}` : '/dashboard';
    navigate(from, { replace: true });
  };

  const handleContinueAsGuest = () => {
    localStorage.setItem('renewix_guest_user', 'true');
    const state = location.state as any;
    const from = state?.from ? `${state.from.pathname}${state.from.search}` : '/device';
    navigate(from, { replace: true });
  };

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    resetMessages();

    try {
      if (authMode === 'login') {
        await signInWithEmail(email.trim(), password);
        redirectAfterLogin();
      } else if (authMode === 'register') {
        if (password !== confirmPassword) {
          setError('Passwords do not match. Please re-enter them.');
          setLoading(false);
          return;
        }
        if (password.length < 6) {
          setError('Password must be at least 6 characters.');
          setLoading(false);
          return;
        }
        if (phoneNumber.trim()) {
          const digits = phoneNumber.replace(/\D/g, '');
          if (digits.length < 10 || digits.length > 15) {
            setError('Please enter a valid 10–15 digit phone number (or leave blank).');
            setLoading(false);
            return;
          }
        }
        await signUpWithEmail(email.trim(), password, fullName.trim(), phoneNumber.trim());
        redirectAfterLogin();
      } else if (authMode === 'forgot') {
        await sendPasswordReset(email.trim());
        setSuccessMsg('Password reset link sent to your email! Check your inbox.');
        setAuthMode('login');
      }
    } catch (err: any) {
      console.error(err);
      const mapped = mapFirebaseAuthError(err, authMode);
      setError(mapped.message);
      setSuggestSignUp(!!mapped.suggestSignUp);
    } finally {
      setLoading(false);
    }
  };

  const handlePhoneOtpAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    resetMessages();

    try {
      if (!otpConfirmation) {
        const confirmation = await sendPhoneOtp(phoneNumber.trim(), 'recaptcha-container');
        setOtpConfirmation(confirmation);
        setSuccessMsg('6-digit OTP sent via SMS! Please enter it below.');
      } else {
        await verifyPhoneOtp(
          otpConfirmation,
          otpCode,
          authMode === 'register' ? 'register' : 'login',
          fullName.trim(),
          email.trim()
        );
        redirectAfterLogin();
      }
    } catch (err: any) {
      console.error(err);
      const mapped = mapFirebaseAuthError(err, authMode);
      setError(mapped.message);
      setSuggestSignUp(!!mapped.suggestSignUp);
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setLoading(true);
    resetMessages();
    const effectiveMode = authMode === 'register' ? 'register' : 'login';
    try {
      await signInWithGoogle(effectiveMode);
      redirectAfterLogin();
    } catch (err: any) {
      console.error(err);
      const mapped = mapFirebaseAuthError(err, authMode);
      setError(mapped.message);
      setSuggestSignUp(!!mapped.suggestSignUp);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-6xl w-full mx-auto py-6 flex items-center justify-center animate-in fade-in slide-in-from-bottom-3 duration-500">
      <div className="w-full bg-[#F9EBDD] rounded-4xl border border-[#103D29]/15 shadow-editorial-lg overflow-hidden grid grid-cols-1 lg:grid-cols-12 min-h-[660px]">
        {/* Left Column: Forest Green Brand Showcase */}
        <div className="lg:col-span-5 bg-gradient-to-b from-[#0B2D20] via-[#103D29] to-[#071F16] text-white p-8 sm:p-12 flex flex-col justify-between relative overflow-hidden">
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
                Sign up with Email, Phone (SMS OTP), or Google to save your repair history and auto-fill alert notifications — or continue directly as a guest.
              </p>
            </div>
          </div>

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

        {/* Right Column: Clean Form Container */}
        <div className="lg:col-span-7 p-8 sm:p-12 flex flex-col justify-center space-y-5 bg-[#F9EBDD]">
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
                    setOtpConfirmation(null);
                    setOtpCode('');
                    resetMessages();
                  }}
                  className="text-xs font-bold text-[#103D29] hover:underline cursor-pointer"
                >
                  New user? Sign up
                </button>
              )}
              {authMode === 'register' && (
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('login');
                    setOtpConfirmation(null);
                    setOtpCode('');
                    resetMessages();
                  }}
                  className="text-xs font-bold text-[#103D29] hover:underline cursor-pointer"
                >
                  Have an account? Log in
                </button>
              )}
            </div>

            <p className="text-xs sm:text-sm text-[#68736A]">
              {authMode === 'login' && 'Log in with your registered Email, Phone OTP, or Google account.'}
              {authMode === 'register' && 'Sign up first to create your Renewix account and sync your phone number for notifications.'}
              {authMode === 'forgot' && "Enter your registered email address and we'll send a password reset link."}
            </p>
          </div>

          {/* Method Switcher: Email & Password vs Phone & SMS OTP */}
          {authMode !== 'forgot' && (
            <div className="grid grid-cols-2 gap-2 p-1 rounded-2xl bg-[#103D29]/10 border border-[#103D29]/15">
              <button
                type="button"
                onClick={() => {
                  setAuthMethod('email');
                  setOtpConfirmation(null);
                  setOtpCode('');
                  resetMessages();
                }}
                className={`py-2.5 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                  authMethod === 'email'
                    ? 'bg-[#103D29] text-white shadow-xs'
                    : 'text-[#17251D] hover:bg-white/50'
                }`}
              >
                <Mail className="w-3.5 h-3.5" />
                <span>Email & Password</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthMethod('phone');
                  setOtpConfirmation(null);
                  setOtpCode('');
                  resetMessages();
                }}
                className={`py-2.5 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                  authMethod === 'phone'
                    ? 'bg-[#103D29] text-white shadow-xs'
                    : 'text-[#17251D] hover:bg-white/50'
                }`}
              >
                <Phone className="w-3.5 h-3.5" />
                <span>Phone (SMS OTP)</span>
              </button>
            </div>
          )}

          {/* Friendly Error & Success Alerts */}
          {error && (
            <div className="p-3.5 rounded-2xl bg-red-500/10 border border-red-500/30 text-xs text-red-700 font-semibold space-y-2">
              <p>⚠️ {error}</p>
              {suggestSignUp && (
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('register');
                    setOtpConfirmation(null);
                    setOtpCode('');
                    resetMessages();
                  }}
                  className="text-xs font-extrabold text-[#103D29] underline hover:opacity-80 cursor-pointer"
                >
                  Switch to Sign Up to create an account first →
                </button>
              )}
            </div>
          )}
          {successMsg && (
            <div className="p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-[#103D29] font-semibold flex items-center gap-2">
              <Check className="w-4 h-4 text-[#10B981]" />
              <span>{successMsg}</span>
            </div>
          )}

          {/* ─── EMAIL & PASSWORD FORM ─── */}
          {authMethod === 'email' || authMode === 'forgot' ? (
            <form onSubmit={handleEmailAuth} className="space-y-3.5">
              {authMode === 'register' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-[#17251D] block">Full Name (Optional)</label>
                    <div className="relative">
                      <User className="w-4 h-4 text-[#68736A] absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="e.g. Anushka Yadav"
                        className="w-full bg-white border border-[#103D29]/15 rounded-2xl pl-10 pr-4 py-3 text-sm text-[#17251D] focus:outline-none focus:border-[#103D29] focus:ring-1 focus:ring-[#103D29] transition-all"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-[#17251D] block">Phone Number (For Alerts)</label>
                    <div className="relative">
                      <Phone className="w-4 h-4 text-[#68736A] absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="tel"
                        value={phoneNumber}
                        onChange={(e) => setPhoneNumber(e.target.value)}
                        placeholder="+91 98765 43210"
                        className="w-full bg-white border border-[#103D29]/15 rounded-2xl pl-10 pr-4 py-3 text-sm text-[#17251D] focus:outline-none focus:border-[#103D29] focus:ring-1 focus:ring-[#103D29] transition-all"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* Email Input */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-[#17251D] block">Email Address *</label>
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

              {/* Password Input with Show/Hide Eye Toggle */}
              {(authMode === 'login' || authMode === 'register') && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold text-[#17251D]">Password *</label>
                    {authMode === 'login' && (
                      <button
                        type="button"
                        onClick={() => {
                          setAuthMode('forgot');
                          resetMessages();
                        }}
                        className="text-xs text-[#68736A] hover:text-[#103D29] transition-colors cursor-pointer"
                      >
                        Forgot password?
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-[#68736A] absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full bg-white border border-[#103D29]/15 rounded-2xl pl-10 pr-11 py-3 text-sm text-[#17251D] focus:outline-none focus:border-[#103D29] focus:ring-1 focus:ring-[#103D29] transition-all"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[#68736A] hover:text-[#103D29] transition-colors cursor-pointer"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              )}

              {/* Confirm Password with Show/Hide Eye Toggle */}
              {authMode === 'register' && (
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-[#17251D] block">Confirm Password *</label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-[#68736A] absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type={showConfirmPassword ? 'text' : 'password'}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full bg-white border border-[#103D29]/15 rounded-2xl pl-10 pr-11 py-3 text-sm text-[#17251D] focus:outline-none focus:border-[#103D29] focus:ring-1 focus:ring-[#103D29] transition-all"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword((prev) => !prev)}
                      className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[#68736A] hover:text-[#103D29] transition-colors cursor-pointer"
                      aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                    >
                      {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              )}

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
            </form>
          ) : (
            /* ─── PHONE NUMBER + SMS OTP FORM ─── */
            <form onSubmit={handlePhoneOtpAuth} className="space-y-3.5">
              {authMode === 'register' && !otpConfirmation && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-[#17251D] block">Full Name (Optional)</label>
                    <div className="relative">
                      <User className="w-4 h-4 text-[#68736A] absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="e.g. Anushka Yadav"
                        className="w-full bg-white border border-[#103D29]/15 rounded-2xl pl-10 pr-4 py-3 text-sm text-[#17251D] focus:outline-none focus:border-[#103D29] focus:ring-1 focus:ring-[#103D29] transition-all"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-[#17251D] block">Email (Optional)</label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-[#68736A] absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="name@example.com"
                        className="w-full bg-white border border-[#103D29]/15 rounded-2xl pl-10 pr-4 py-3 text-sm text-[#17251D] focus:outline-none focus:border-[#103D29] focus:ring-1 focus:ring-[#103D29] transition-all"
                      />
                    </div>
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-[#17251D] block">Mobile Number *</label>
                <div className="relative">
                  <Phone className="w-4 h-4 text-[#68736A] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="tel"
                    value={phoneNumber}
                    onChange={(e) => setPhoneNumber(e.target.value)}
                    disabled={!!otpConfirmation}
                    placeholder="+91 98765 43210"
                    className="w-full bg-white border border-[#103D29]/15 rounded-2xl pl-10 pr-4 py-3 text-sm text-[#17251D] focus:outline-none focus:border-[#103D29] focus:ring-1 focus:ring-[#103D29] transition-all disabled:opacity-60"
                    required
                  />
                </div>
                <p className="text-[11px] text-[#68736A]">
                  10-digit Indian numbers default to +91 automatically, or include your country code.
                </p>
              </div>

              {otpConfirmation && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold text-[#17251D]">6-Digit SMS OTP *</label>
                    <button
                      type="button"
                      onClick={() => {
                        setOtpConfirmation(null);
                        setOtpCode('');
                        resetMessages();
                      }}
                      className="text-xs font-bold text-[#103D29] hover:underline cursor-pointer"
                    >
                      Change number
                    </button>
                  </div>
                  <div className="relative">
                    <KeyRound className="w-4 h-4 text-[#68736A] absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      value={otpCode}
                      onChange={(e) => setOtpCode(e.target.value)}
                      placeholder="123456"
                      className="w-full bg-white border border-[#103D29]/15 rounded-2xl pl-10 pr-4 py-3 text-sm font-mono tracking-widest text-[#17251D] focus:outline-none focus:border-[#103D29] focus:ring-1 focus:ring-[#103D29] transition-all"
                      required
                    />
                  </div>
                </div>
              )}

              <div id="recaptcha-container" />

              <button
                type="submit"
                disabled={loading}
                className="btn-peach w-full !py-3.5 !text-sm justify-center shadow-md disabled:opacity-50 cursor-pointer flex items-center gap-2"
              >
                {loading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin text-[#16301F]" />
                    <span>{otpConfirmation ? 'Verifying OTP...' : 'Sending SMS OTP...'}</span>
                  </>
                ) : (
                  <>
                    <span>
                      {otpConfirmation
                        ? authMode === 'register'
                          ? 'Verify OTP & Create Account'
                          : 'Verify OTP & Sign In'
                        : 'Send SMS OTP'}
                    </span>
                    <ArrowRight className="w-4 h-4 text-[#16301F]" />
                  </>
                )}
              </button>
            </form>
          )}

          {/* Secondary Actions: Google & Guest Mode */}
          {authMode !== 'forgot' && (
            <div className="pt-1 space-y-2.5">
              <div className="relative flex py-1 items-center">
                <div className="flex-grow border-t border-[#103D29]/10" />
                <span className="flex-shrink mx-3 text-[11px] font-bold uppercase tracking-wider text-[#68736A]">
                  Or continue with
                </span>
                <div className="flex-grow border-t border-[#103D29]/10" />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={handleGoogleSignIn}
                  disabled={loading}
                  className="w-full py-3 rounded-2xl bg-white border border-[#103D29]/15 hover:bg-white/80 text-xs font-bold text-[#17251D] flex items-center justify-center gap-2 transition-all cursor-pointer shadow-xs"
                >
                  <svg className="w-4 h-4" viewBox="0 0 24 24">
                    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
                    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
                  </svg>
                  <span>{authMode === 'register' ? 'Sign Up with Google' : 'Log In with Google'}</span>
                </button>

                <button
                  type="button"
                  onClick={handleContinueAsGuest}
                  className="w-full py-3 rounded-2xl bg-[#D9E5C4]/70 hover:bg-[#D9E5C4] border border-[#103D29]/20 text-xs font-extrabold text-[#103D29] flex items-center justify-center gap-1.5 transition-all cursor-pointer"
                >
                  <UserCheck className="w-4 h-4" />
                  <span>Continue Without Login</span>
                </button>
              </div>
            </div>
          )}

          {authMode !== 'login' && (
            <div className="text-center pt-1">
              <button
                type="button"
                onClick={() => {
                  setAuthMode('login');
                  setOtpConfirmation(null);
                  setOtpCode('');
                  resetMessages();
                }}
                className="text-xs font-semibold text-[#68736A] hover:text-[#103D29] transition-colors cursor-pointer"
              >
                ← Back to Login
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
