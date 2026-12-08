import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowLeft, Loader2, Mail, Sparkles, CheckCircle2, ShieldAlert, KeyRound } from 'lucide-react';
import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { toast } from 'sonner';
import { getPasswordResetRedirectUrl } from '@/config/passwordRecovery';

const schema = z.object({
  email: z
    .string()
    .trim()
    .min(1, 'Please enter your email address')
    .email('Please enter a valid email address'),
});

type FormData = z.infer<typeof schema>;

export default function ForgotPasswordPage() {
  const [isLoading, setIsLoading] = useState(false);
  const [submittedEmail, setSubmittedEmail] = useState<string | null>(null);
  const navigate = useNavigate();

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<FormData>({
    resolver: zodResolver(schema),
    defaultValues: { email: '' },
  });

  const onSubmit = async ({ email }: FormData) => {
    if (isLoading) return;
    setIsLoading(true);

    const cleanEmail = email.trim().toLowerCase();

    try {
      if (!isSupabaseConfigured) {
        toast.error('Supabase is not configured in this environment. Unable to send recovery email.');
        setIsLoading(false);
        return;
      }

      // This exact URL must be allowed in Supabase Auth URL Configuration.
      // Production is canonical; local development keeps its current origin.
      const redirectUrl = getPasswordResetRedirectUrl();

      const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
        redirectTo: redirectUrl,
      });

      if (error) {
        // If rate limited by Supabase, inform the user cleanly
        if (error.message?.toLowerCase().includes('rate') || (error as { status?: number }).status === 429) {
          toast.error('Rate limit reached. Please wait a few minutes before requesting another reset email.');
          setIsLoading(false);
          return;
        }
        console.warn('[ForgotPassword] Supabase reset request notice:', error.message);
      }

      // Security requirement: Never reveal whether an arbitrary email exists in the database
      setSubmittedEmail(cleanEmail);
      toast.success('Recovery request processed. Please check your inbox.');
    } catch (err: unknown) {
      console.error('[ForgotPassword] Unexpected error:', err);
      // Still show the generic success state to prevent enumeration and confusion
      setSubmittedEmail(cleanEmail);
      toast.info('If an account exists, a recovery link has been dispatched.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#0b0f19] text-white p-4">
      <div className="w-full max-w-md space-y-6">
        {/* Brand Header */}
        <div className="flex flex-col items-center text-center space-y-2">
          <div className="w-12 h-12 rounded-xl bg-gradient-to-tr from-amber-500 to-amber-300 flex items-center justify-center text-slate-950 shadow-lg shadow-amber-500/20">
            <Sparkles className="w-6 h-6 fill-slate-950" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-white font-serif">ApplePai</h1>
            <p className="text-xs uppercase tracking-widest text-amber-400 font-semibold mt-0.5">
              Central Administration Portal
            </p>
          </div>
        </div>

        {/* Card Container */}
        <Card className="bg-gray-900/80 border-gray-800 shadow-2xl backdrop-blur-xl">
          <CardHeader className="text-center pb-4">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/10 border border-amber-500/20 text-amber-300 text-[11px] font-medium mx-auto mb-2">
              <KeyRound className="w-3.5 h-3.5" /> Password Recovery
            </div>
            <CardTitle className="text-lg font-bold text-white">
              Forgot Admin Password?
            </CardTitle>
            <CardDescription className="text-xs text-gray-400">
              {submittedEmail
                ? 'Check your inbox for password recovery instructions'
                : 'Enter your registered administrator email to receive a secure recovery link.'}
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-4">
            {submittedEmail ? (
              <div className="space-y-4">
                <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/20 text-center space-y-2">
                  <CheckCircle2 className="w-8 h-8 text-amber-400 mx-auto" />
                  <p className="text-xs text-gray-200 font-medium">
                    If an account is associated with <span className="text-amber-300 font-mono font-semibold">{submittedEmail}</span>, a secure password-reset link has been sent.
                  </p>
                  <p className="text-[11px] text-gray-400">
                    The link is valid for 1 hour. Please check your inbox and spam folder.
                  </p>
                </div>

                <div className="pt-2 space-y-2">
                  <Button
                    type="button"
                    onClick={() => setSubmittedEmail(null)}
                    variant="outline"
                    className="w-full h-10 border-gray-700 bg-gray-800 hover:bg-gray-700 text-gray-200 text-xs"
                  >
                    Send to a different email
                  </Button>
                  <Button
                    type="button"
                    onClick={() => navigate('/admin')}
                    className="w-full h-10 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-slate-950 font-bold text-xs shadow-lg shadow-amber-500/20"
                  >
                    <ArrowLeft className="w-4 h-4 mr-1.5" /> Return to Admin Sign In
                  </Button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="email" className="text-xs font-semibold text-gray-200">
                    Admin Email Address
                  </Label>
                  <div className="relative">
                    <Input
                      id="email"
                      type="email"
                      placeholder="e.g. admin@example.com"
                      disabled={isLoading}
                      {...register('email')}
                      className="h-10 text-xs bg-gray-900/90 border-gray-700 text-white placeholder:text-gray-500 focus-visible:ring-amber-500 pr-10"
                      autoComplete="email"
                      autoFocus
                    />
                    <div className="absolute inset-y-0 right-0 flex items-center pr-3 pointer-events-none text-gray-500">
                      <Mail className="h-4 w-4" />
                    </div>
                  </div>
                  {errors.email && (
                    <p className="text-[11px] text-red-400 font-medium">{errors.email.message}</p>
                  )}
                </div>

                <Button
                  type="submit"
                  disabled={isLoading}
                  className="w-full h-10 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-slate-950 font-bold text-xs shadow-lg shadow-amber-500/20 cursor-pointer"
                >
                  {isLoading ? (
                    <span className="flex items-center gap-2">
                      <Loader2 className="h-4 w-4 animate-spin" /> Dispatching Reset Link...
                    </span>
                  ) : (
                    <span className="flex items-center gap-1.5">
                      <Mail className="h-4 w-4" /> Send Recovery Link
                    </span>
                  )}
                </Button>

                <div className="pt-2 text-center">
                  <button
                    type="button"
                    onClick={() => navigate('/admin')}
                    className="text-xs text-gray-400 hover:text-amber-300 transition-colors inline-flex items-center gap-1"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" /> Back to Admin Sign In
                  </button>
                </div>
              </form>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
