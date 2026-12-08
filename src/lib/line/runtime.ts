import { messagingApi, validateSignature } from "@line/bot-sdk";
import { createClient } from "@supabase/supabase-js";
import { answerProductQuestion } from "../product-qa/answer-product-question.ts";
import { createRateLimiter } from "../product-qa/rate-limit.ts";
import type { RpcInvoker } from "../product-qa/search-products.ts";
import { addLineCartItem } from "./cart.ts";
import { createLineReply } from "./client.ts";
import { processLineProductQuestion } from "./process-product-question.ts";
import {
  createLineEventRepository,
  type LineDatabaseClient,
  type LineUpdateFilter,
} from "./repository.ts";
import type { LineRuntimeConfig } from "./runtime-config.ts";
import type { LineWebhookHandlerDependencies } from "./webhook-handler.ts";

const lineRateLimiter = createRateLimiter({ limit: 10, windowMs: 60_000 });

type RuntimeOptions = {
  schedule: (task: () => Promise<void>) => void;
};

export function createLineWebhookRuntime(
  config: LineRuntimeConfig,
  options: RuntimeOptions,
): LineWebhookHandlerDependencies {
  const supabase = createClient(config.supabaseUrl, config.supabaseSecretKey, {
    auth: {
      autoRefreshToken: false,
      detectSessionInUrl: false,
      persistSession: false,
    },
  });
  const rpc: RpcInvoker = (name, args) => supabase.rpc(name, args);
  const database: LineDatabaseClient = {
    rpc,
    from: (table) => ({
      update: (values) =>
        supabase.from(table).update(values) as unknown as LineUpdateFilter,
    }),
  };
  const repository = createLineEventRepository(database);
  const messagingClient = new messagingApi.MessagingApiClient({
    channelAccessToken: config.channelAccessToken,
  });
  const reply = createLineReply(messagingClient);

  return {
    channelSecret: config.channelSecret,
    verifySignature: validateSignature,
    claim: repository.claim,
    schedule: options.schedule,
    process: (event) =>
      processLineProductQuestion(event, {
        rateLimiter: lineRateLimiter,
        rpc,
        addToCart: (input) => addLineCartItem(rpc, input),
        answer: answerProductQuestion,
        reply,
        complete: repository.complete,
        fail: repository.fail,
      }),
  };
}
