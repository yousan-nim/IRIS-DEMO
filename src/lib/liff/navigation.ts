export function liffDestination(liffState: string | null): string {
  if (liffState === "/checkout") {
    return "/liff/checkout";
  }
  if (liffState === "/products") {
    return "/liff/products";
  }
  return "/liff/cart";
}
