/** "S$ 4.00" / "US$ 3.05", as the app shows them. */
export const money = (currency: string, minor: number) =>
  `${currency === "sgd" ? "S$" : "US$"} ${(minor / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
