import React, { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext-Loginpage";
import Layout from "@/components/Layout";
import Dashboard from "@/pages/Index";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  KeyRound,
  Loader2,
  ShieldCheck,
  Sparkles,
  Eye,
  EyeOff,
  Store,
  Lock,
  Zap,
} from "lucide-react";
import { toast } from "sonner";
import { PwaInstallButton } from "@/components/PwaInstallButton";
import { isStandaloneDisplayMode } from "@/hooks/usePwaInstall";
import { shopService, ShopRecord } from "@/services/shopService";

export default function ManagerDashboard() {
  const { user, isAuthenticated, login, isLoading: authLoading } = useAuth();
  const navigate = useNavigate();

  const [userName, setUserName] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [shopsWithManagers, setShopsWithManagers] = useState<ShopRecord[]>([]);

  useEffect(() => {
    void shopService.getShopsList().then((list) => {
      const activeWithManagers = list.filter(s => s.manager && s.manager.userName);
      setShopsWithManagers(activeWithManagers);
    });
  }, []);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userName.trim() || !password) {
      toast.error("Please enter your 10-digit mobile number and password.");
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await login(userName.trim(), password);
      if (res.success) {
        toast.success(res.message || `Welcome back, Manager ${userName}!`);
      } else {
        toast.error(res.message || res.error || "Invalid manager credentials");
      }
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "An unexpected error occurred during login");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleFillDemo = async (demoUser: string, demoPass: string, instantLogin: boolean = false) => {
    setUserName(demoUser);
    setPassword(demoPass);
    if (instantLogin) {
      setIsSubmitting(true);
      try {
        const res = await login(demoUser, demoPass);
        if (res.success) {
          toast.success(res.message || `Welcome back, Manager ${demoUser}!`);
        } else {
          toast.error(res.message || res.error || "Invalid manager credentials");
        }
      } catch (err: unknown) {
        toast.error(err instanceof Error ? err.message : "Login failed");
      } finally {
        setIsSubmitting(false);
      }
    } else {
      toast.info("Manager credentials loaded! Click Sign In or use 1-Click Login.");
    }
  };

  if (authLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#0b0f19] text-white">
        <Loader2 className="h-8 w-8 animate-spin text-amber-500" />
      </div>
    );
  }

  // If user is authenticated as Manager or Admin, render the actual Admin Dashboard UI wrapped in Layout
  if (isAuthenticated && user && (user.role === 'MANAGER' || user.role === 'ADMIN')) {
    return (
      <Layout>
        <Dashboard />
      </Layout>
    );
  }

  // Dedicated ApplePai Manager Login Portal
  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-background p-4 text-foreground relative overflow-hidden">
      <div className="absolute inset-x-0 top-0 h-1 bg-amber-500" aria-hidden="true" />
      <div className="absolute -left-24 top-24 h-72 w-72 rounded-full bg-amber-500/10 blur-3xl" aria-hidden="true" />
      <div className="w-full max-w-md space-y-6">
        {/* Brand Header */}
        <div className="text-center space-y-2">
          <div className="inline-flex h-16 w-16 rounded-2xl bg-amber-500 items-center justify-center shadow-lg shadow-amber-500/20 text-amber-950 font-bold mb-2">
            <Sparkles className="h-9 w-9 fill-current" />
          </div>
          <h1 className="text-3xl font-extrabold tracking-tight text-foreground">
            ApplePai
          </h1>
          <p className="text-xs uppercase tracking-widest text-amber-600 dark:text-amber-400 font-semibold">
            Branch Manager Portal
          </p>
        </div>

        {/* Login Card */}
        <Card className="bg-card border border-border shadow-card text-card-foreground rounded-2xl">
          <CardHeader className="space-y-1.5 pb-4 text-center">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/10 text-amber-700 dark:text-amber-300 text-xs font-semibold mx-auto">
              <ShieldCheck className="h-3.5 w-3.5" />
              Branch Level Access
            </div>
            <CardTitle className="text-xl font-bold tracking-tight text-card-foreground">
              Manager Sign In
            </CardTitle>
            <CardDescription className="text-muted-foreground text-xs">
              Enter credentials set by Admin on the Admin Dashboard to access your assigned branch
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-4">
            <form onSubmit={handleLogin} className="space-y-4">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-foreground">
                  Username (Mobile Number)
                </Label>
                <Input
                  type="tel"
                  inputMode="numeric"
                  autoComplete="username"
                  maxLength={10}
                  placeholder="Enter 10-digit mobile number"
                  value={userName}
                  onChange={(e) => setUserName(e.target.value.replace(/\D/g, '').slice(0, 10))}
                  className="h-10 text-sm bg-background border-input text-foreground placeholder:text-muted-foreground focus-visible:ring-amber-500"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-semibold text-foreground">
                    Password
                  </Label>
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="text-[11px] text-amber-600 dark:text-amber-400 hover:text-amber-700 dark:hover:text-amber-300 flex items-center gap-1 cursor-pointer font-semibold"
                  >
                    {showPassword ? (
                      <>
                        <EyeOff className="h-3 w-3" /> Hide
                      </>
                    ) : (
                      <>
                        <Eye className="h-3 w-3" /> Show
                      </>
                    )}
                  </button>
                </div>
                <div className="relative">
                  <Input
                    type={showPassword ? "text" : "password"}
                    placeholder="Enter manager password set by Admin"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="h-10 text-sm bg-background border-input text-foreground placeholder:text-muted-foreground focus-visible:ring-amber-500 pr-10"
                    required
                  />
                  <div className="absolute inset-y-0 right-0 flex items-center pr-3 pointer-events-none text-muted-foreground">
                    <Lock className="h-4 w-4" />
                  </div>
                </div>
              </div>

              <Button
                type="submit"
                disabled={isSubmitting}
                className="w-full h-10 bg-amber-500 hover:bg-amber-600 text-amber-950 font-bold text-xs shadow-md shadow-amber-500/20 cursor-pointer"
              >
                {isSubmitting ? (
                  <span className="flex items-center gap-2">
                    <Loader2 className="h-4 w-4 animate-spin" /> Authenticating...
                  </span>
                ) : (
                  <span className="flex items-center gap-1.5">
                    <KeyRound className="h-4 w-4" /> Open Branch Dashboard
                  </span>
                )}
              </Button>
            </form>



            {/* PWA Installation Button for Manager App */}
            <div className="pt-2">
              <PwaInstallButton
                kind="manager"
                className="w-full h-10 bg-amber-500/10 hover:bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-500/30 font-bold shadow-none"
              />
            </div>

            {/* Portal switching belongs in the browser, not the installed Manager PWA. */}
            {!isStandaloneDisplayMode() && <div className="pt-2 text-center text-xs text-muted-foreground flex items-center justify-between font-semibold">
              <button
                type="button"
                onClick={() => navigate("/")}
                className="hover:text-amber-400 transition-colors cursor-pointer"
              >
                Public Website
              </button>
              <button
                type="button"
                onClick={() => navigate("/admin")}
                className="hover:text-amber-400 transition-colors cursor-pointer"
              >
                Admin Portal â†’
              </button>
            </div>}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
