import type { RpcInvoker } from "../supabase/rpc.ts";

const LINE_USER_ID_PATTERN = /^U[0-9a-f]{32}$/;
const PHONE_PATTERN = /^[0-9+() -]{8,32}$/;
const POSTAL_CODE_PATTERN = /^[0-9]{5}$/;

export type LiffShippingAddress = {
  recipientName: string;
  phone: string;
  addressLine1: string;
  addressLine2: string | null;
  subdistrict: string;
  district: string;
  province: string;
  postalCode: string;
};

export class LiffShippingAddressError extends Error {
  constructor() {
    super("LIFF shipping address operation failed.");
    this.name = "LiffShippingAddressError";
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function boundedText(value: unknown, maximum: number): value is string {
  return (
    typeof value === "string" &&
    value === value.trim() &&
    value.length >= 1 &&
    value.length <= maximum
  );
}

function isAddress(value: LiffShippingAddress): boolean {
  return (
    boundedText(value.recipientName, 120) &&
    PHONE_PATTERN.test(value.phone) &&
    value.phone === value.phone.trim() &&
    boundedText(value.addressLine1, 250) &&
    (value.addressLine2 === null || boundedText(value.addressLine2, 250)) &&
    boundedText(value.subdistrict, 120) &&
    boundedText(value.district, 120) &&
    boundedText(value.province, 120) &&
    POSTAL_CODE_PATTERN.test(value.postalCode)
  );
}

function mapAddressRow(value: unknown): LiffShippingAddress {
  if (
    !isRecord(value) ||
    !boundedText(value.recipient_name, 120) ||
    typeof value.phone !== "string" ||
    !PHONE_PATTERN.test(value.phone) ||
    value.phone !== value.phone.trim() ||
    !boundedText(value.address_line1, 250) ||
    !(value.address_line2 === null || boundedText(value.address_line2, 250)) ||
    !boundedText(value.subdistrict, 120) ||
    !boundedText(value.district, 120) ||
    !boundedText(value.province, 120) ||
    typeof value.postal_code !== "string" ||
    !POSTAL_CODE_PATTERN.test(value.postal_code)
  ) {
    throw new LiffShippingAddressError();
  }

  return {
    recipientName: value.recipient_name,
    phone: value.phone,
    addressLine1: value.address_line1,
    addressLine2: value.address_line2,
    subdistrict: value.subdistrict,
    district: value.district,
    province: value.province,
    postalCode: value.postal_code,
  };
}

async function invoke(
  rpc: RpcInvoker,
  name: string,
  args: Record<string, unknown>,
): Promise<unknown> {
  try {
    const result = await rpc(name, args);
    if (result.error) {
      throw new LiffShippingAddressError();
    }
    return result.data;
  } catch (error) {
    if (error instanceof LiffShippingAddressError) {
      throw error;
    }
    throw new LiffShippingAddressError();
  }
}

export async function getLineShippingAddress(
  rpc: RpcInvoker,
  lineUserId: string,
): Promise<LiffShippingAddress | null> {
  if (!LINE_USER_ID_PATTERN.test(lineUserId)) {
    throw new LiffShippingAddressError();
  }

  const data = await invoke(rpc, "get_line_shipping_address_for_liff", {
    p_line_user_id: lineUserId,
  });
  if (!Array.isArray(data) || data.length > 1) {
    throw new LiffShippingAddressError();
  }
  return data.length === 0 ? null : mapAddressRow(data[0]);
}

export async function saveLineShippingAddress(
  rpc: RpcInvoker,
  lineUserId: string,
  address: LiffShippingAddress,
): Promise<LiffShippingAddress> {
  if (!LINE_USER_ID_PATTERN.test(lineUserId) || !isAddress(address)) {
    throw new LiffShippingAddressError();
  }

  const data = await invoke(rpc, "save_line_shipping_address_for_liff", {
    p_line_user_id: lineUserId,
    p_recipient_name: address.recipientName,
    p_phone: address.phone,
    p_address_line1: address.addressLine1,
    p_address_line2: address.addressLine2,
    p_subdistrict: address.subdistrict,
    p_district: address.district,
    p_province: address.province,
    p_postal_code: address.postalCode,
  });
  if (!Array.isArray(data) || data.length !== 1) {
    throw new LiffShippingAddressError();
  }
  return mapAddressRow(data[0]);
}
