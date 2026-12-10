const PRODUCT_IMAGE_PATH =
  /^[a-z0-9][a-z0-9/_-]{0,490}\.(?:jpg|jpeg|png)$/;

export function isProductImagePath(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length <= 500 &&
    PRODUCT_IMAGE_PATH.test(value) &&
    !value.includes("//")
  );
}
