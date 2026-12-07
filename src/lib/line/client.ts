export type LineReplyClient = {
  replyMessage(request: {
    replyToken: string;
    messages: Array<{ type: "text"; text: string }>;
  }): Promise<unknown>;
};

export function createLineReply(client: LineReplyClient) {
  return async (replyToken: string, text: string): Promise<void> => {
    await client.replyMessage({
      replyToken,
      messages: [{ type: "text", text }],
    });
  };
}
