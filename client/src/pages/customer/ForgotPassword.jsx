import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  CheckCircle2,
  Mail,
  Eye,
  EyeOff,
  ShieldCheck
} from "lucide-react";
import { Button } from "../../components/common/Button";
import { Input } from "../../components/common/Input";
import { authService } from "../../services/authService";
import { isValidEmail, isValidIndianPhone } from "../../utils/validators";
import toast from "react-hot-toast";
const ForgotPassword = () => {
  const [step, setStep] = useState("form");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const navigate = useNavigate();
  const handleResetPassword = async (e) => {
    e.preventDefault();
    const cleanEmail = email.trim().toLowerCase();
    const cleanPhone = phone.replace(/\D/g, "").slice(-10);
    if (!isValidEmail(cleanEmail)) {
      toast.error("Please enter your registered email address");
      return;
    }
    if (!isValidIndianPhone(cleanPhone)) {
      toast.error("Please enter your registered 10-digit mobile number");
      return;
    }
    if (newPassword.length < 6) {
      toast.error("New password must be at least 6 characters long");
      return;
    }
    if (newPassword !== confirmPassword) {
      toast.error("Passwords do not match");
      return;
    }
    setIsLoading(true);
    try {
      const res = await authService.resetPassword(cleanEmail, cleanPhone, newPassword);
      if (res.success) {
        setStep("success");
        toast.success("Password updated successfully! You can now sign in.");
      }
    } catch (err) {
      const msg = err.response?.data?.error || "Registered email and mobile number do not match our records.";
      toast.error(msg);
    } finally {
      setIsLoading(false);
    }
  };
  return <div className="min-h-[85vh] flex items-center justify-center py-12 px-4 sm:px-6 lg:px-8 bg-gradient-to-b from-[#FCF9F5] to-stone-100">
      <div className="max-w-md w-full bg-white p-8 rounded-2xl border border-stone-200 shadow-xl space-y-6">
        <div>
          <Link
    to="/login"
    className="inline-flex items-center gap-1.5 text-xs text-stone-500 hover:text-stone-900 mb-4 transition-colors"
  >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Sign In</span>
          </Link>

          <span className="text-xs font-semibold uppercase tracking-widest text-[#a07817] block">
            Account Password Recovery
          </span>
          <h1 className="font-serif text-2xl font-bold text-stone-900 mt-1">
            {step === "form" ? "Reset Your Password" : "Password Updated"}
          </h1>
          <p className="text-xs text-stone-500 mt-1">
            {step === "form" ? "Verify your registered email address and mobile number to create a new password." : "Your new password has been saved. You can sign in immediately."}
          </p>
        </div>

        {step === "form" ? <form onSubmit={handleResetPassword} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1.5">
                Registered Email Address <span className="text-rose-600">*</span>
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
    type="email"
    required
    autoFocus
    autoComplete="email"
    placeholder="Enter your registered email"
    value={email}
    onChange={(e) => setEmail(e.target.value)}
    className="w-full pl-9 pr-3.5 py-2.5 bg-stone-50 border border-stone-300 rounded-xl text-xs sm:text-sm text-stone-900 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-[#881930]/20 focus:border-[#881930] transition-all"
  />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1.5">
                Registered 10-Digit Mobile Number <span className="text-rose-600">*</span>
              </label>
              <div className="relative flex rounded-xl shadow-2xs">
                <span className="inline-flex items-center px-3 rounded-l-xl border border-r-0 border-stone-300 bg-stone-100 text-stone-800 text-xs font-bold">
                  +91
                </span>
                <input
    type="tel"
    required
    maxLength={10}
    autoComplete="tel"
    placeholder="Enter 10-digit mobile number"
    value={phone}
    onChange={(e) => setPhone(e.target.value.replace(/\D/g, "").slice(0, 10))}
    className="w-full px-3.5 py-2.5 bg-stone-50 border border-stone-300 rounded-r-xl text-xs sm:text-sm text-stone-900 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-[#881930]/20 focus:border-[#881930] transition-all"
  />
              </div>
            </div>

            <div className="relative">
              <Input
    label="New Password"
    type={showPassword ? "text" : "password"}
    required
    minLength={6}
    placeholder="Minimum 6 characters"
    value={newPassword}
    onChange={(e) => setNewPassword(e.target.value)}
  />
              <button
    type="button"
    onClick={() => setShowPassword(!showPassword)}
    className="absolute right-3 top-8 text-stone-400 hover:text-stone-600 cursor-pointer"
    aria-label={showPassword ? "Hide password" : "Show password"}
  >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>

            <Input
    label="Confirm New Password"
    type={showPassword ? "text" : "password"}
    required
    minLength={6}
    placeholder="Re-type new password"
    value={confirmPassword}
    onChange={(e) => setConfirmPassword(e.target.value)}
  />

            <div className="p-3 bg-stone-50 rounded-lg border border-stone-200 text-xs text-stone-600 space-y-1">
              <div className="flex items-center gap-1.5 font-medium text-stone-800">
                <ShieldCheck className="w-4 h-4 text-emerald-700" />
                <span>Direct Password Recovery</span>
              </div>
              <p className="text-[11px] text-stone-500">
                Password must be at least 6 characters long. No OTP required.
              </p>
            </div>

            <Button type="submit" size="lg" className="w-full" isLoading={isLoading}>
              Reset Password
            </Button>
          </form> : <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-6 text-center space-y-4">
            <CheckCircle2 className="w-12 h-12 text-emerald-600 mx-auto" />
            <h3 className="font-serif text-lg font-bold text-emerald-950">
              Password Updated Successfully!
            </h3>
            <p className="text-xs text-emerald-800 leading-relaxed">
              Your new password for <strong>{email.trim().toLowerCase()}</strong> is ready. You can now sign in.
            </p>
            <Button onClick={() => navigate("/login")} size="lg" className="w-full mt-2">
              Sign In with Password
            </Button>
          </div>}
      </div>
    </div>;
};
var ForgotPassword_default = ForgotPassword;
export {
  ForgotPassword,
  ForgotPassword_default as default
};
