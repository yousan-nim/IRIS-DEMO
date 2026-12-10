import { createClient } from "@supabase/supabase-js";
import type { RpcInvoker } from "../product-qa/search-products.ts";
import {
  ensureLineAccount,
  getLineCart,
  setLineCartItemQuantity,
} from "./cart.ts";
import { createLineOrderFromCart, type LiffCheckoutInput } from "./checkout.ts";
import { verifyLineIdToken } from "./line-auth.ts";
import type { LiffRuntimeConfig } from "./runtime-config.ts";
import { createLineSession, readLineSession } from "./session.ts";

export function createLiffRuntime(config: LiffRuntimeConfig) {
  const supabase = createClient(config.supabaseUrl, config.supabaseSecretKey, {
    auth: {
      autoRefreshToken: false,
      detectSessionInUrl: false,
      persistSession: false,
    },
  });
  const rpc: RpcInvoker = (name, args) => supabase.rpc(name, args);

  return {
    verifyIdToken: (idToken: string) =>
      verifyLineIdToken(idToken, config.lineLoginChannelId),
    ensureAccount: (lineUserId: string) => ensureLineAccount(rpc, lineUserId),
    createSession: (lineUserId: string) =>
      createLineSession(lineUserId, config.sessionSecret),
    readSession: (token: string) => readLineSession(token, config.sessionSecret),
    getCart: (lineUserId: string) => getLineCart(rpc, lineUserId),
    setQuantity: (input: {
      lineUserId: string;
      sku: string;
      quantityCartons: number;
    }) => setLineCartItemQuantity(rpc, input),
    createOrder: (lineUserId: string, input: LiffCheckoutInput) =>
      createLineOrderFromCart(rpc, lineUserId, input),
  };
}
