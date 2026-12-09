/** "S$ 4.00" / "US$ 3.05", as the app shows them; "60 ⭐" for a Telegram order paid in Stars (whole Stars). */
export const money = (currency: string, minor: number) =>
  currency === "xtr" ? `${minor.toLocaleString("en-US")} ⭐` : `${currency === "sgd" ? "S$" : "US$"} ${(minor / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
