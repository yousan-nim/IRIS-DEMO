import assert from "node:assert/strict";
import test from "node:test";
import {
  handleGetLineShippingAddressRequest,
  type LiffShippingAddressHandlerDependencies,
} from "./shipping-address-handler.ts";
import type { LiffShippingAddress } from "./shipping-address.ts";

const origin = "https://iris.yousan-nim.com";
const lineUserId = "U66666666666666666666666666666666";
const address: LiffShippingAddress = {
  recipientName: "สมชาย ใจดี",
  phone: "0812345678",
  addressLine1: "99 ถนนสุขุมวิท",
  addressLine2: null,
  subdistrict: "คลองเตย",
  district: "คลองเตย",
  province: "กรุงเทพมหานคร",
  postalCode: "10110",
};

function request(cookie?: string): Request {
  const headers = new Headers();
  if (cookie) {
    headers.set("cookie", cookie);
  }
  return new Request(`${origin}/api/v1/shipping-address`, { headers });
}

function dependencies(
  overrides: Partial<LiffShippingAddressHandlerDependencies> = {},
): LiffShippingAddressHandlerDependencies {
  return {
    readSession: () => lineUserId,
    getShippingAddress: async () => address,
    ...overrides,
  };
}

async function errorCode(response: Response): Promise<string> {
  const body = (await response.json()) as { error: { code: string } };
  return body.error.code;
}

test("GET shipping address derives the owner from the signed LINE session", async () => {
  let sessionToken = "";
  let requestedUser = "";
  const response = await handleGetLineShippingAddressRequest(
    request("iris_line_session=signed-session"),
    dependencies({
      readSession: (token) => {
        sessionToken = token;
        return lineUserId;
      },
      getShippingAddress: async (userId) => {
        requestedUser = userId;
        return address;
      },
    }),
  );

  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(sessionToken, "signed-session");
  assert.equal(requestedUser, lineUserId);
  assert.deepEqual(await response.json(), { data: { address } });
});

test("GET shipping address returns null for a new LINE customer", async () => {
  const response = await handleGetLineShippingAddressRequest(
    request("iris_line_session=signed-session"),
    dependencies({ getShippingAddress: async () => null }),
  );

  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { data: { address: null } });
});

test("GET shipping address rejects unsigned requests and hides database failures", async () => {
  const unsigned = await handleGetLineShippingAddressRequest(
    request(),
    dependencies(),
  );
  const failed = await handleGetLineShippingAddressRequest(
    request("iris_line_session=signed-session"),
    dependencies({
      getShippingAddress: async () => {
        throw new Error("private database detail");
      },
    }),
  );

  assert.equal(unsigned.status, 401);
  assert.equal(await errorCode(unsigned), "UNAUTHORIZED");
  assert.equal(failed.status, 500);
  const failedText = await failed.text();
  assert.match(failedText, /ADDRESS_READ_FAILED/);
  assert.doesNotMatch(failedText, /private database detail/);
});
