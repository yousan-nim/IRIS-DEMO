import type { ProductCategory } from "@/lib/liff/product-catalog.ts";

type CategorySidebarProps = {
  categories: ProductCategory[];
  productCount: number;
  selectedCategory: string | null;
  onSelect: (category: string | null) => void;
};

export function CategorySidebar({
  categories,
  productCount,
  selectedCategory,
  onSelect,
}: CategorySidebarProps) {
  return (
    <nav aria-label="หมวดหมู่สินค้า">
      <p className="px-3 text-[0.68rem] font-bold tracking-[0.16em] text-[var(--muted)] uppercase">
        หมวดหมู่
      </p>
      <ul className="mt-3 space-y-1">
        <CategoryButton
          label="สินค้าทั้งหมด"
          count={productCount}
          selected={selectedCategory === null}
          onClick={() => onSelect(null)}
        />
        {categories.map((category) => (
          <CategoryButton
            key={category.name}
            label={category.name}
            count={category.productCount}
            selected={selectedCategory === category.name}
            onClick={() => onSelect(category.name)}
          />
        ))}
      </ul>
    </nav>
  );
}

function CategoryButton({
  label,
  count,
  selected,
  onClick,
}: {
  label: string;
  count: number;
  selected: boolean;
  onClick: () => void;
}) {
  return (
    <li>
      <button
        type="button"
        aria-current={selected ? "true" : undefined}
        onClick={onClick}
        className={`flex min-h-11 w-full items-center justify-between gap-3 border-l-2 px-3 py-2.5 text-left text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] ${
          selected
            ? "border-[var(--accent)] bg-[var(--accent-soft)] font-semibold text-[var(--accent)]"
            : "border-transparent text-[var(--muted)] hover:bg-[var(--background)] hover:text-[var(--foreground)]"
        }`}
      >
        <span>{label}</span>
        <span className="min-w-7 bg-[var(--background)] px-2 py-0.5 text-center text-xs font-semibold text-[var(--muted)]">
          {count}
        </span>
      </button>
    </li>
  );
}
