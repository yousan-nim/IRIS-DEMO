import type { messagingApi } from "@line/bot-sdk";
import type { Product } from "../../app/api/llm/tools/search-products.ts";
import { buildProductFlexMessage } from "./product-flex.ts";

export type ProductReply = {
  text: string;
  products: Product[];
};

export type LineReplyClient = {
  replyMessage(request: messagingApi.ReplyMessageRequest): Promise<unknown>;
};

type LineReplyOptions = {
  supabaseUrl: string;
};

export function createLineReply(
  client: LineReplyClient,
  options: LineReplyOptions,
) {
  return async (replyToken: string, reply: ProductReply): Promise<void> => {
    const message: messagingApi.Message =
      reply.products.length > 0
        ? buildProductFlexMessage(reply.products, options)
        : { type: "text", text: reply.text };
    await client.replyMessage({
      replyToken,
      messages: [message],
    });
  };
}
