import { Brush, Gavel, Loader2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { errorMessage } from "../api/client";
import { useAuth } from "../hooks/useAuth";
import { AuthCard, FormError } from "./AuthForm";

const ROLES = [
  { value: "buyer", label: "Buyer", hint: "Bid on artworks", Icon: Gavel },
  { value: "artist", label: "Artist", hint: "Upload and sell your art", Icon: Brush },
] as const;

export function RegisterPage() {
  const { user, register } = useAuth();
  const navigate = useNavigate();
  const [role, setRole] = useState<"buyer" | "artist">("buyer");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const from = (useLocation().state as { from?: string } | null)?.from;

  if (user && !busy) return <Navigate to={from ?? "/dashboard"} replace />;

  async function submit(e: FormEvent) {
    e.preventDefault();
    // Same rules as the server (which stays the authority); this just answers instantly.
    if (name.trim().length < 2) return setError("Your name must be at least 2 characters");
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setError("Enter a valid email address");
    if (password.length < 8) return setError("Your password must be at least 8 characters");
    setBusy(true);
    setError(null);
    try {
      const created = await register({ name: name.trim(), email: email.trim(), password, role });
      navigate(from ?? (created.role === "artist" ? "/upload" : "/dashboard"), { replace: true });
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <AuthCard
      title="Create your account"
      subtitle="Join ArtBid as a buyer or as an artist."
      footer={<>Already have an account? <Link to="/login" state={{ from }} className="text-gold hover:underline">Log in</Link></>}
    >
      <form onSubmit={submit} className="space-y-4" noValidate>
        <FormError message={error} />
        <fieldset>
          <legend className="label">I want to</legend>
          <div className="grid grid-cols-2 gap-3">
            {ROLES.map(({ value, label, hint, Icon }) => (
              <label
                key={value}
                className={`cursor-pointer rounded-xl border p-3 text-center transition has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-gold ${
                  role === value ? "border-gold bg-gold/10" : "border-line hover:border-gold/60"
                }`}
              >
                <input type="radio" name="role" value={value} checked={role === value} onChange={() => setRole(value)} className="sr-only" />
                <Icon size={20} className={`mx-auto ${role === value ? "text-gold" : "text-muted"}`} aria-hidden />
                <span className="mt-1 block font-medium">{label}</span>
                <span className="block text-xs text-muted">{hint}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <div>
          <label htmlFor="name" className="label">Name</label>
          <input id="name" autoComplete="name" className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} />
        </div>
        <div>
          <label htmlFor="email" className="label">Email</label>
          <input id="email" type="email" autoComplete="email" className="input" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
        </div>
        <div>
          <label htmlFor="password" className="label">Password</label>
          <input id="password" type="password" autoComplete="new-password" className="input" value={password} onChange={(e) => setPassword(e.target.value)} />
          <p className="mt-1 text-xs text-muted">At least 8 characters.</p>
        </div>
        <button type="submit" className="btn-gold w-full" disabled={busy}>
          {busy && <Loader2 size={16} className="animate-spin" aria-hidden />} Create account
        </button>
      </form>
    </AuthCard>
  );
}
