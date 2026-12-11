export const inr = (n: number) => "₹" + Math.round(n).toLocaleString("en-IN");

export const shortDay = (iso: string) =>
  new Date(iso + "T00:00:00Z").toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
