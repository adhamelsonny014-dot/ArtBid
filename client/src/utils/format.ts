const egp = new Intl.NumberFormat("en-EG", { style: "currency", currency: "EGP", maximumFractionDigits: 0 });

export const formatEGP = (n: number) => egp.format(n);
export const formatKB = (bytes: number) => `${(bytes / 1024).toFixed(1)} KB`;
export const formatDateTime = (d: string | Date) =>
  new Date(d).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

/** Date → value for <input type="datetime-local"> in the user's local time. */
export const toLocalInput = (d: string | Date) => {
  const date = new Date(d);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};
