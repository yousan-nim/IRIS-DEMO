export type RpcResult = {
  data: unknown;
  error: unknown;
};

export type RpcInvoker = (
  name: string,
  args: Record<string, unknown>,
) => PromiseLike<RpcResult>;
