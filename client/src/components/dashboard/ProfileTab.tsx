import { Camera, Loader2 } from "lucide-react";
import { useRef, useState } from "react";
import toast from "react-hot-toast";
import { MAX_AVATAR_BYTES, uploadAvatar, type Profile } from "../../api/auction";
import { errorMessage } from "../../api/client";
import { formatDateTime } from "../../utils/format";
import { UserAvatar } from "../auction/UserAvatar";
import { Stat } from "./shared";

const TYPES = ["image/jpeg", "image/png", "image/webp"];

interface Props {
  profile: Profile;
  avatarVersion: number;
  onAvatarChanged: (version: number) => void;
}

/** Profile: name, role, picture. The picture is uploaded to PUT /api/users/me/avatar and stored as BinData. */
export function ProfileTab({ profile, avatarVersion, onAvatarChanged }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);

  async function onFile(file: File | undefined) {
    if (!file) return;
    if (!TYPES.includes(file.type)) return void toast.error("Please choose a JPEG, PNG or WebP image");
    if (file.size > MAX_AVATAR_BYTES) return void toast.error("Profile picture must be 2 MB or smaller");
    const url = URL.createObjectURL(file);
    setPreview(url);
    setBusy(true);
    try {
      const res = await uploadAvatar(file);
      onAvatarChanged(res.version);
      toast.success(profile.hasAvatar ? "Profile picture replaced" : "Profile picture added");
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
      setPreview(null);
      URL.revokeObjectURL(url);
      if (input.current) input.current.value = "";
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[320px_1fr]">
      <section className="flex flex-col items-center rounded-2xl border border-line bg-panel p-6 text-center" aria-labelledby="profile-picture">
        <h2 id="profile-picture" className="sr-only">Profile picture</h2>
        <div className="relative">
          {preview ? (
            <img src={preview} alt="" className="h-36 w-36 rounded-full border border-line object-cover opacity-60" />
          ) : (
            <UserAvatar userId={profile.id} name={profile.name} version={avatarVersion} size={144} />
          )}
          {busy && <Loader2 className="absolute inset-0 m-auto animate-spin text-gold" size={32} aria-label="Uploading" />}
          <button
            type="button"
            onClick={() => input.current?.click()}
            disabled={busy}
            className="absolute bottom-1 right-1 grid h-10 w-10 place-items-center rounded-full border border-gold/60 bg-ink text-gold shadow-lg transition hover:bg-gold hover:text-ink disabled:opacity-50"
            aria-label={profile.hasAvatar ? "Replace profile picture" : "Upload profile picture"}
          >
            <Camera size={18} />
          </button>
        </div>
        <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} />
        <button type="button" className="btn-ghost mt-5" disabled={busy} onClick={() => input.current?.click()}>
          {profile.hasAvatar ? "Replace picture" : "Upload picture"}
        </button>
        <p className="mt-2 text-xs text-muted">JPEG, PNG or WebP · up to 2 MB · stored in MongoDB as BinData</p>
      </section>

      <section className="space-y-5 rounded-2xl border border-line bg-panel p-6" aria-labelledby="profile-details">
        <h2 id="profile-details" className="font-display text-xl">Account</h2>
        <dl className="grid gap-4 sm:grid-cols-2">
          <div>
            <dt className="text-xs uppercase tracking-wider text-muted">Name</dt>
            <dd className="mt-1 text-lg">{profile.name}</dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wider text-muted">Role</dt>
            <dd className="mt-1"><span className="rounded-full border border-gold/40 bg-gold/10 px-3 py-0.5 text-sm capitalize text-gold">{profile.role}</span></dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wider text-muted">Email</dt>
            <dd className="mt-1 break-all">{profile.email}</dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wider text-muted">Member since</dt>
            <dd className="mt-1">{formatDateTime(profile.createdAt)}</dd>
          </div>
        </dl>
        <div className="grid grid-cols-3 gap-3">
          <Stat label="Bids placed" value={profile.stats.bidsPlaced} />
          <Stat label="Won" value={profile.stats.won} accent />
          <Stat label="Watching" value={profile.stats.watching} />
        </div>
      </section>
    </div>
  );
}
