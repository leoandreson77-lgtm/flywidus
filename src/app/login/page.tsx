"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { signIn } from "next-auth/react";
import { Mail, Lock, Smartphone, ArrowRight } from "lucide-react";
import { Navbar } from "@/components/layout/navbar";
import { Footer } from "@/components/layout/footer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export default function LoginPage() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // Password Sign-In / Sign-Up state
  const [mode, setMode] = useState<"LOGIN" | "REGISTER">("LOGIN");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  // OTP state
  const [otpChannel, setOtpChannel] = useState<"EMAIL" | "SMS">("EMAIL");
  const [otpTarget, setOtpTarget] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [otpSent, setOtpSent] = useState(false);

  async function handlePasswordAuth(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      if (mode === "REGISTER") {
        const regRes = await fetch("/api/v1/auth/register", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name, email, password }),
        });
        const regJson = (await regRes.json()) as { success: boolean; error?: { message: string } };
        if (!regRes.ok || !regJson.success) {
          throw new Error(regJson.error?.message ?? "Registration failed");
        }
      }

      const res = await signIn("credentials", {
        email,
        password,
        redirect: false,
      });
      if (res?.error) {
        throw new Error("Invalid email or password");
      }
      router.push("/dashboard");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setLoading(false);
    }
  }

  async function handleSendOtp() {
    setError(null);
    setInfo(null);
    setLoading(true);
    try {
      const res = await fetch("/api/v1/auth/otp/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ channel: otpChannel, target: otpTarget }),
      });
      const json = (await res.json()) as { success: boolean; error?: { message: string } };
      if (!res.ok || !json.success) {
        throw new Error(json.error?.message ?? "Failed to send OTP");
      }
      setOtpSent(true);
      setInfo(`A 6-digit verification code has been sent via ${otpChannel}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to send OTP");
    } finally {
      setLoading(false);
    }
  }

  async function handleVerifyOtp(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await signIn("otp", {
        channel: otpChannel,
        target: otpTarget,
        code: otpCode,
        redirect: false,
      });
      if (res?.error) {
        throw new Error("Invalid or expired OTP code");
      }
      router.push("/dashboard");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "OTP login failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />
      <main className="flex-1 flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-7 shadow-xl space-y-6">
          <div className="text-center space-y-1.5">
            <h1 className="text-2xl font-extrabold text-slate-900">Welcome to Flywidus</h1>
            <p className="text-sm text-slate-500">
              Manage your flights, e-tickets, saved travellers & refunds
            </p>
          </div>

          {error && (
            <div className="rounded-xl bg-red-50 border border-red-200 p-3 text-xs font-semibold text-red-700">
              {error}
            </div>
          )}
          {info && (
            <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs font-semibold text-emerald-700">
              {info}
            </div>
          )}

          <Tabs defaultValue="password">
            <TabsList className="grid w-full grid-cols-2">
              <TabsTrigger value="password">Password</TabsTrigger>
              <TabsTrigger value="otp">Email / Mobile OTP</TabsTrigger>
            </TabsList>

            <TabsContent value="password" className="space-y-4 pt-2">
              <form onSubmit={handlePasswordAuth} className="space-y-3">
                {mode === "REGISTER" && (
                  <Input
                    placeholder="Full Name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    required
                  />
                )}
                <div className="relative">
                  <Mail className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
                  <Input
                    type="email"
                    placeholder="Email address"
                    className="pl-9"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                  />
                </div>
                <div className="relative">
                  <Lock className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
                  <Input
                    type="password"
                    placeholder="Password (min 8 chars, 1 uppercase, 1 digit)"
                    className="pl-9"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                  />
                </div>
                <Button type="submit" variant="accent" className="w-full" disabled={loading}>
                  {loading
                    ? "Signing in..."
                    : mode === "LOGIN"
                    ? "Sign In"
                    : "Create Account"}
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </form>

              <div className="text-center text-xs text-slate-500">
                {mode === "LOGIN" ? (
                  <>
                    New to Flywidus?{" "}
                    <button
                      type="button"
                      onClick={() => setMode("REGISTER")}
                      className="font-bold text-blue-600 hover:underline cursor-pointer"
                    >
                      Create an account
                    </button>
                  </>
                ) : (
                  <>
                    Already have an account?{" "}
                    <button
                      type="button"
                      onClick={() => setMode("LOGIN")}
                      className="font-bold text-blue-600 hover:underline cursor-pointer"
                    >
                      Sign in
                    </button>
                  </>
                )}
              </div>
            </TabsContent>

            <TabsContent value="otp" className="space-y-4 pt-2">
              <div className="grid grid-cols-2 gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant={otpChannel === "EMAIL" ? "default" : "outline"}
                  onClick={() => {
                    setOtpChannel("EMAIL");
                    setOtpSent(false);
                  }}
                >
                  <Mail className="h-3.5 w-3.5" /> Email OTP
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={otpChannel === "SMS" ? "default" : "outline"}
                  onClick={() => {
                    setOtpChannel("SMS");
                    setOtpSent(false);
                  }}
                >
                  <Smartphone className="h-3.5 w-3.5" /> Mobile OTP
                </Button>
              </div>

              <form onSubmit={handleVerifyOtp} className="space-y-3">
                <Input
                  placeholder={otpChannel === "EMAIL" ? "you@example.com" : "+919876543210"}
                  value={otpTarget}
                  onChange={(e) => setOtpTarget(e.target.value)}
                  required
                />
                {!otpSent ? (
                  <Button
                    type="button"
                    variant="accent"
                    className="w-full"
                    disabled={loading || !otpTarget}
                    onClick={handleSendOtp}
                  >
                    Send 6-Digit OTP
                  </Button>
                ) : (
                  <>
                    <Input
                      placeholder="Enter 6-digit OTP"
                      maxLength={6}
                      value={otpCode}
                      onChange={(e) => setOtpCode(e.target.value)}
                      required
                    />
                    <Button type="submit" variant="accent" className="w-full" disabled={loading}>
                      Verify & Continue
                    </Button>
                  </>
                )}
              </form>
            </TabsContent>
          </Tabs>

          <div className="relative">
            <div className="absolute inset-0 flex items-center">
              <span className="w-full border-t border-slate-200" />
            </div>
            <div className="relative flex justify-center text-xs uppercase">
              <span className="bg-white px-2 text-slate-400 font-semibold">Or continue with</span>
            </div>
          </div>

          <Button
            type="button"
            variant="outline"
            className="w-full"
            onClick={() => signIn("google", { callbackUrl: "/dashboard" })}
          >
            Continue with Google
          </Button>
        </div>
      </main>
      <Footer />
    </div>
  );
}

