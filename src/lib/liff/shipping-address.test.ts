import assert from "node:assert/strict";
import test from "node:test";
import type { RpcInvoker } from "../supabase/rpc.ts";
import {
  getLineShippingAddress,
  LiffShippingAddressError,
  saveLineShippingAddress,
  type LiffShippingAddress,
} from "./shipping-address.ts";

const lineUserId = "U66666666666666666666666666666666";
const address: LiffShippingAddress = {
  recipientName: "สมชาย ใจดี",
  phone: "0812345678",
  addressLine1: "99 ถนนสุขุมวิท",
  addressLine2: "อาคาร A ชั้น 2",
  subdistrict: "คลองเตย",
  district: "คลองเตย",
  province: "กรุงเทพมหานคร",
  postalCode: "10110",
};
const addressRow = {
  recipient_name: address.recipientName,
  phone: address.phone,
  address_line1: address.addressLine1,
  address_line2: address.addressLine2,
  subdistrict: address.subdistrict,
  district: address.district,
  province: address.province,
  postal_code: address.postalCode,
};

test("getLineShippingAddress reads only the verified LINE owner's address", async () => {
  let rpcName = "";
  let rpcArguments: Record<string, unknown> | undefined;
  const rpc: RpcInvoker = async (name, args) => {
    rpcName = name;
    rpcArguments = args;
    return { data: [addressRow], error: null };
  };

  assert.deepEqual(await getLineShippingAddress(rpc, lineUserId), address);
  assert.equal(rpcName, "get_line_shipping_address_for_liff");
  assert.deepEqual(rpcArguments, { p_line_user_id: lineUserId });
});

test("getLineShippingAddress returns null when the LINE owner has no address", async () => {
  const rpc: RpcInvoker = async () => ({ data: [], error: null });
  assert.equal(await getLineShippingAddress(rpc, lineUserId), null);
});

test("saveLineShippingAddress persists normalized owner-bound address fields", async () => {
  let rpcName = "";
  let rpcArguments: Record<string, unknown> | undefined;
  const rpc: RpcInvoker = async (name, args) => {
    rpcName = name;
    rpcArguments = args;
    return { data: [addressRow], error: null };
  };

  assert.deepEqual(await saveLineShippingAddress(rpc, lineUserId, address), address);
  assert.equal(rpcName, "save_line_shipping_address_for_liff");
  assert.deepEqual(rpcArguments, {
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
});

test("shipping address operations reject unverified identities and malformed rows", async () => {
  let calls = 0;
  const shouldNotRun: RpcInvoker = async () => {
    calls += 1;
    return { data: [], error: null };
  };

  await assert.rejects(
    getLineShippingAddress(shouldNotRun, "attacker"),
    LiffShippingAddressError,
  );
  await assert.rejects(
    saveLineShippingAddress(shouldNotRun, lineUserId, {
      ...address,
      postalCode: "invalid",
    }),
    LiffShippingAddressError,
  );
  await assert.rejects(
    getLineShippingAddress(async () => ({
      data: [{ ...addressRow, phone: "<script>" }],
      error: null,
    }), lineUserId),
    LiffShippingAddressError,
  );
  assert.equal(calls, 0);
});
