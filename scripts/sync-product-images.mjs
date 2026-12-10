import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";

const BUCKET_NAME = "product-images";
const MAX_FILE_SIZE = 1_048_576;
const bucketOptions = {
  public: true,
  fileSizeLimit: MAX_FILE_SIZE,
  allowedMimeTypes: ["image/jpeg"],
};
const products = [
  {
    sku: "IRIS-WATER-001",
    objectPath: "products/iris-water-001.jpg",
    fileName: "iris-water-001.jpg",
  },
  {
    sku: "IRIS-TEA-001",
    objectPath: "products/iris-tea-001.jpg",
    fileName: "iris-tea-001.jpg",
  },
  {
    sku: "IRIS-COFFEE-001",
    objectPath: "products/iris-coffee-001.jpg",
    fileName: "iris-coffee-001.jpg",
  },
  {
    sku: "IRIS-JUICE-001",
    objectPath: "products/iris-juice-001.jpg",
    fileName: "iris-juice-001.jpg",
  },
  {
    sku: "IRIS-SNACK-001",
    objectPath: "products/iris-snack-001.jpg",
    fileName: "iris-snack-001.jpg",
  },
];

function requiredEnvironment(name) {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`Missing ${name}.`);
  }
  return value;
}

function assertJpeg(file, fileName) {
  if (
    file.byteLength === 0 ||
    file.byteLength > MAX_FILE_SIZE ||
    file[0] !== 0xff ||
    file[1] !== 0xd8 ||
    file.at(-2) !== 0xff ||
    file.at(-1) !== 0xd9
  ) {
    throw new Error(`${fileName} is not a valid JPEG under 1 MB.`);
  }
}

async function ensureBucket(supabase) {
  const { data: buckets, error: listError } =
    await supabase.storage.listBuckets();
  if (listError) {
    throw new Error(`Could not list Storage buckets: ${listError.message}`);
  }

  const exists = buckets.some((bucket) => bucket.id === BUCKET_NAME);
  const { error } = exists
    ? await supabase.storage.updateBucket(BUCKET_NAME, bucketOptions)
    : await supabase.storage.createBucket(BUCKET_NAME, bucketOptions);
  if (error) {
    throw new Error(`Could not configure ${BUCKET_NAME}: ${error.message}`);
  }
}

async function assertDatabasePaths(supabase) {
  const expected = new Map(
    products.map((product) => [product.sku, product.objectPath]),
  );
  const { data, error } = await supabase
    .from("products")
    .select("sku,image_path")
    .in("sku", [...expected.keys()]);
  if (error) {
    throw new Error(`Could not verify product rows: ${error.message}`);
  }
  if (
    !Array.isArray(data) ||
    data.length !== expected.size ||
    data.some((row) => expected.get(row.sku) !== row.image_path)
  ) {
    throw new Error("Product image paths do not match the migration.");
  }
}

async function uploadAndVerify(supabase, product) {
  const localUrl = new URL(
    `../assets/product-images/${product.fileName}`,
    import.meta.url,
  );
  const file = await readFile(fileURLToPath(localUrl));
  assertJpeg(file, product.fileName);

  const { error: uploadError } = await supabase.storage
    .from(BUCKET_NAME)
    .upload(product.objectPath, file, {
      cacheControl: "31536000",
      contentType: "image/jpeg",
      upsert: true,
    });
  if (uploadError) {
    throw new Error(
      `Could not upload ${product.objectPath}: ${uploadError.message}`,
    );
  }

  const { data } = supabase.storage
    .from(BUCKET_NAME)
    .getPublicUrl(product.objectPath);
  const response = await fetch(`${data.publicUrl}?verify=${Date.now()}`, {
    cache: "no-store",
    headers: { Range: "bytes=0-1" },
  });
  if (
    !response.ok ||
    !response.headers.get("content-type")?.startsWith("image/jpeg")
  ) {
    throw new Error(`Public image verification failed for ${product.sku}.`);
  }

  console.log(`Uploaded ${product.sku}: ${data.publicUrl}`);
}

async function main() {
  const supabaseUrl = requiredEnvironment("NEXT_PUBLIC_SUPABASE_URL");
  const supabaseSecretKey = requiredEnvironment("SUPABASE_SECRET_KEY");
  const supabase = createClient(supabaseUrl, supabaseSecretKey, {
    auth: {
      autoRefreshToken: false,
      detectSessionInUrl: false,
      persistSession: false,
    },
  });

  await ensureBucket(supabase);
  await assertDatabasePaths(supabase);
  for (const product of products) {
    await uploadAndVerify(supabase, product);
  }
  console.log("All five product images are public and verified.");
}

await main();
