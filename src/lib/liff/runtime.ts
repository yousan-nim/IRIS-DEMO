import { createClient } from "@supabase/supabase-js";
import type { RpcInvoker } from "../supabase/rpc.ts";
import {
  ensureLineAccount,
  getLineCart,
  setLineCartItemQuantity,
} from "./cart.ts";
import { createLineOrderFromCart, type LiffCheckoutInput } from "./checkout.ts";
import { verifyLineIdToken } from "./line-auth.ts";
import { getProductCatalog } from "./product-catalog.ts";
import type { LiffRuntimeConfig } from "./runtime-config.ts";
import { createLineSession, readLineSession } from "./session.ts";
import {
  getLineShippingAddress,
  saveLineShippingAddress,
  type LiffShippingAddress,
} from "./shipping-address.ts";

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
    getShippingAddress: (lineUserId: string) =>
      getLineShippingAddress(rpc, lineUserId),
    saveShippingAddress: (
      lineUserId: string,
      address: LiffShippingAddress,
    ) => saveLineShippingAddress(rpc, lineUserId, address),
    setQuantity: (input: {
      lineUserId: string;
      sku: string;
      quantityCartons: number;
    }) => setLineCartItemQuantity(rpc, input),
    listProducts: () =>
      getProductCatalog(async () => {
        const { data, error } = await supabase
          .from("products")
          .select(
            "sku,name,brand,category,description,package_size,price_per_carton,stock_cartons,is_active",
          )
          .eq("is_active", true)
          .order("category", { ascending: true, nullsFirst: false })
          .order("name", { ascending: true })
          .order("sku", { ascending: true })
          .limit(101);

        return { data, error };
      }),
    createOrder: (lineUserId: string, input: LiffCheckoutInput) =>
      createLineOrderFromCart(rpc, lineUserId, input),
  };
}
