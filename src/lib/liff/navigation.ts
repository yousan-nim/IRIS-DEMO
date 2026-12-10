export function liffDestination(liffState: string | null): string {
  return liffState === "/checkout" ? "/liff/checkout" : "/liff/cart";
}
