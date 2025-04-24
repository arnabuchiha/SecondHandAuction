import {
    PrismaClient,
    AuctionStatus,
    Gender,
    ProductStatus,
    ProductQualification,
    Province,
    Product,
  } from "@prisma/client";
  import { faker } from "@faker-js/faker";
  import * as dotenv from "dotenv";
  dotenv.config();
  
  const prisma = new PrismaClient();
  const TEST_PREFIX = process.env.TEST_PREFIX ?? "TEST_";
  
  async function main() {
    // fetch one seller
    const seller = await prisma.seller.findFirst({ select: { userId: true } });
    if (!seller) throw new Error("No sellers in DB");
    const sellerUserId = seller.userId;
  
    // create one TEST auction
    const auction = await prisma.auction.create({
      data: {
        title: TEST_PREFIX + faker.lorem.words(3),
        description: TEST_PREFIX + faker.lorem.sentence(),
        startTime: faker.date.soon(7),
        auctionCategory: faker.helpers.arrayElement([
          Gender.SHEEP_MALE,
          Gender.SHEEP_FEMALE,
          Gender.LAMB_MALE,
          Gender.LAMB_FEMALE,
        ]),
        operationalCost: faker.datatype.number({ min: 100, max: 1000 }),
        decrementInterval: faker.datatype.number({ min: 5, max: 60 }),
        decrementPrice: faker.datatype.number({ min: 100, max: 500 }),
        initialPrice: faker.datatype.number({ min: 1000, max: 5000 }),
        additionalPrice: faker.datatype.number({ min: 0, max: 1000 }),
        intervalBetweenProducts: faker.datatype.number({ min: 5, max: 30 }),
        intervalBetweenSections: faker.datatype.number({ min: 30, max: 120 }),
        status: AuctionStatus.SCHEDULED,
      },
    });
    console.log(` Created test auction ${auction.id}`);
  
    // decide how many dummy products to create
    const numProducts = faker.datatype.number({ min: 3, max: 7 });
    const products: Product[] = [];
  
    // grab one breed name
    const breed = await prisma.breed.findFirst({ select: { name: true } });
    if (!breed) throw new Error("No breeds in DB");
    const sampleBreed = breed.name;
  
    for (let i = 0; i < numProducts; i++) {
      const product = await prisma.product.create({
        data: {
          sellerUserId,
          ubnNumber: TEST_PREFIX + faker.datatype.uuid(),
          inrNumber: TEST_PREFIX + faker.datatype.uuid(),
          birthDate: faker.date.past({ years: 2 }),
          gender: faker.helpers.arrayElement([
            Gender.SHEEP_MALE,
            Gender.SHEEP_FEMALE,
            Gender.LAMB_MALE,
            Gender.LAMB_FEMALE,
          ]),
          breed: sampleBreed,
          qualification: faker.helpers.arrayElement([
            ProductQualification.A,
            ProductQualification.B,
            ProductQualification.AX,
            ProductQualification.M,
            ProductQualification.VZW,
          ]),
          minPrice: faker.datatype.number({ min: 10, max: 100, precision: 0.01 }),
          estimatedWeight: faker.datatype.number({ min: 20, max: 200, precision: 0.01 }),
          unit: "kg",
          province: faker.helpers.arrayElement(Object.values(Province)),
          countryCode: "NL",
          status: ProductStatus.IN_AUCTION,
        },
      });
      products.push(product);
    }
    console.log(` Created ${products.length} dummy products`);
  
    // create one AuctionItem per dummy product
    const itemsData = products.map((p) => ({
      auctionId: auction.id,
      productId: p.id,
      roundNumber: 0,
      startingPrice: p.minPrice + auction.operationalCost / 100 + auction.initialPrice / 100,
      endingPrice: p.minPrice + auction.operationalCost / 100,
    }));
    await prisma.auctionItem.createMany({ data: itemsData });
    console.log(` Created ${itemsData.length} listings for auction ${auction.id}`);
  }
  
  main()
    .catch((e) => {
      console.error(e);
      process.exit(1);
    })
    .finally(() => prisma.$disconnect());
  