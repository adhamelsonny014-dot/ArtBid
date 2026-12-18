import { avatarUrl } from "../../api/auction";

/** Profile picture served from MongoDB BinData (the server falls back to an initials image). */
export function UserAvatar({ userId, name, version, size = 40 }: { userId: string; name: string; version?: number | string; size?: number }) {
  return (
    <img
      src={avatarUrl(userId, version)}
      alt={`${name}'s profile picture`}
      width={size}
      height={size}
      className="shrink-0 rounded-full border border-line bg-panel object-cover"
      style={{ width: size, height: size }}
    />
  );
}
