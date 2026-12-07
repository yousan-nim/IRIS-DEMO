type LiveTestProduct = {
  sku: string;
  name: string;
  pricePerCarton: number;
  stockCartons: number;
};

type LiveTestResult = {
  current: number;
  total: number;
  question: string;
  answer: string;
  product: LiveTestProduct;
  model: string;
  toolCalls: number;
};

function safeTerminalText(value: string): string {
  return [...value]
    .filter((character) => {
      const codePoint = character.codePointAt(0) ?? 0;
      return (
        codePoint === 10 ||
        (codePoint >= 32 && !(codePoint >= 127 && codePoint <= 159))
      );
    })
    .join("");
}

export function formatLiveTestResult(result: LiveTestResult): string {
  const sku = safeTerminalText(result.product.sku);
  return [
    `[${result.current}/${result.total}] PASS ${sku}`,
    `คำถาม: ${safeTerminalText(result.question)}`,
    `คำตอบ LLM: ${safeTerminalText(result.answer)}`,
    `สินค้าที่ตรวจ: ${safeTerminalText(result.product.name)} (${sku})`,
    `ราคา/สต็อก: ${result.product.pricePerCarton} บาทต่อลัง | ${result.product.stockCartons} ลัง`,
    `Model: ${safeTerminalText(result.model)} | Tool calls: ${result.toolCalls}`,
  ].join("\n");
}
