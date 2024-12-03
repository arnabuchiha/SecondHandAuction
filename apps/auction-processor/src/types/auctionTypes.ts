import { AuctionItem, Product } from "@prisma/client";

export type LiveAuction = {
  auctionListingId: string;
  price: number;
  timer: number;
};

export type AuctionItemWithDetails = AuctionItem & {
  product: Product;
};
