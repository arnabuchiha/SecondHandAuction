import { PrismaClient } from "@prisma/client";
import * as dotenv from "dotenv";
dotenv.config();

const prisma = new PrismaClient();
const TEST_PREFIX = process.env.TEST_PREFIX ?? "TEST_";

async function main() {
  const testAuctions = await prisma.auction.findMany({
    where: { title: { startsWith: TEST_PREFIX } },
    select: { id: true },
  });
  const auctionIds = testAuctions.map((a) => a.id);

  if (!auctionIds.length) {
    console.log("No test auctions found.");
    return;
  }

  const { count: deletedOrders } = await prisma.order.deleteMany({
    where: { product: { ubnNumber: { startsWith: TEST_PREFIX } } },
  });
  const productIdsInTestAuctions = await prisma.auctionItem.findMany({
    where: { auctionId: { in: auctionIds } },
    select: { productId: true },
  });
  const productIdsToDelete = [
    ...new Set(productIdsInTestAuctions.map((ai) => ai.productId)),
  ];
  const { count: deletedItems } = await prisma.auctionItem.deleteMany({
    where: { auctionId: { in: auctionIds } },
  });

  const { count: deletedAuctions } = await prisma.auction.deleteMany({
    where: { id: { in: auctionIds } },
  });

  const { count: deletedProducts } = await prisma.product.deleteMany({
    where: { id: { in: productIdsToDelete } },
  });

  console.log(
    `Deleted ${deletedOrders} orders, ${deletedItems} items, ${deletedAuctions} auctions, and ${deletedProducts} dummy products.`,
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
