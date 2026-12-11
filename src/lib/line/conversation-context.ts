import type { RpcInvoker } from "../supabase/rpc.ts";

const LINE_USER_ID_PATTERN = /^U[0-9a-f]{32}$/;
const SKU_PATTERN = /^IRIS-[A-Z0-9]+(?:-[A-Z0-9]+)*$/;
const INTENTS = new Set([
  "NONE",
  "PRODUCT_SEARCH",
  "PRODUCT_INFO",
  "CART_UPDATE",
  "CART_VIEW",
  "ADDRESS",
  "CHECKOUT",
] as const);
const PENDING_ACTIONS = new Set([
  "AWAITING_PRODUCT",
  "AWAITING_ADDRESS",
  "AWAITING_CHECKOUT_CONFIRMATION",
] as const);

export type LineConversationIntent =
  | "NONE"
  | "PRODUCT_SEARCH"
  | "PRODUCT_INFO"
  | "CART_UPDATE"
  | "CART_VIEW"
  | "ADDRESS"
  | "CHECKOUT";

export type LinePendingAction =
  | "AWAITING_PRODUCT"
  | "AWAITING_ADDRESS"
  | "AWAITING_CHECKOUT_CONFIRMATION";

export type LineConversationContext = {
  lastProductSkus: string[];
  lastIntent: LineConversationIntent;
  pendingAction: LinePendingAction | null;
};

export type LineConversationIdentity = {
  webhookEventId: string;
  lineUserId: string;
};

export class LineConversationContextError extends Error {
  constructor() {
    super("LINE conversation context failed.");
    this.name = "LineConversationContextError";
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function validateIdentity(identity: LineConversationIdentity): void {
  if (
    identity.webhookEventId.length < 1 ||
    identity.webhookEventId.length > 64 ||
    !LINE_USER_ID_PATTERN.test(identity.lineUserId)
  ) {
    throw new LineConversationContextError();
  }
}

function isIntent(value: unknown): value is LineConversationIntent {
  return typeof value === "string" && INTENTS.has(value as LineConversationIntent);
}

function isPendingAction(value: unknown): value is LinePendingAction | null {
  return (
    value === null ||
    (typeof value === "string" &&
      PENDING_ACTIONS.has(value as LinePendingAction))
  );
}

function validateContext(value: LineConversationContext): void {
  if (
    !Array.isArray(value.lastProductSkus) ||
    value.lastProductSkus.length > 5 ||
    new Set(value.lastProductSkus).size !== value.lastProductSkus.length ||
    value.lastProductSkus.some(
      (sku) => typeof sku !== "string" || !SKU_PATTERN.test(sku),
    ) ||
    !isIntent(value.lastIntent) ||
    !isPendingAction(value.pendingAction)
  ) {
    throw new LineConversationContextError();
  }
}

function mapRow(value: unknown): LineConversationContext {
  if (
    !isRecord(value) ||
    !Array.isArray(value.last_product_skus) ||
    !isIntent(value.last_intent) ||
    !isPendingAction(value.pending_action) ||
    typeof value.expires_at !== "string" ||
    !Number.isFinite(new Date(value.expires_at).getTime())
  ) {
    throw new LineConversationContextError();
  }
  const context: LineConversationContext = {
    lastProductSkus: [...value.last_product_skus] as string[],
    lastIntent: value.last_intent,
    pendingAction: value.pending_action,
  };
  validateContext(context);
  return context;
}

async function invoke(
  rpc: RpcInvoker,
  name: string,
  args: Record<string, unknown>,
): Promise<unknown> {
  try {
    const result = await rpc(name, args);
    if (result.error) {
      throw new LineConversationContextError();
    }
    return result.data;
  } catch (error) {
    if (error instanceof LineConversationContextError) {
      throw error;
    }
    throw new LineConversationContextError();
  }
}

function identityArguments(identity: LineConversationIdentity) {
  validateIdentity(identity);
  return {
    p_webhook_event_id: identity.webhookEventId,
    p_line_user_id: identity.lineUserId,
  };
}

export async function getLineConversationContext(
  rpc: RpcInvoker,
  identity: LineConversationIdentity,
): Promise<LineConversationContext> {
  const data = await invoke(
    rpc,
    "get_line_conversation_context",
    identityArguments(identity),
  );
  if (!Array.isArray(data) || data.length > 1) {
    throw new LineConversationContextError();
  }
  if (data.length === 0) {
    return { lastProductSkus: [], lastIntent: "NONE", pendingAction: null };
  }
  return mapRow(data[0]);
}

export async function saveLineConversationContext(
  rpc: RpcInvoker,
  identity: LineConversationIdentity,
  context: LineConversationContext,
): Promise<LineConversationContext> {
  validateContext(context);
  const data = await invoke(rpc, "save_line_conversation_context", {
    ...identityArguments(identity),
    p_last_product_skus: context.lastProductSkus,
    p_last_intent: context.lastIntent,
    p_pending_action: context.pendingAction,
  });
  if (!Array.isArray(data) || data.length !== 1) {
    throw new LineConversationContextError();
  }
  return mapRow(data[0]);
}
