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
    // const seller = await prisma.seller.findFirst({ select: { userId: true } });
    // if (!seller) throw new Error("No sellers in DB");
    const sellerUserId = '67961a50104b710d5b9efb95';
  
    // create one TEST auction
    const auction = await prisma.auction.create({
      data: {
        title: TEST_PREFIX + faker.lorem.words(3),
        description: TEST_PREFIX + faker.lorem.sentence(),
        startTime: faker.date.soon({ days: 7 }),
        auctionCategory: faker.helpers.arrayElement([
          Gender.SHEEP_MALE,
          Gender.SHEEP_FEMALE,
          Gender.LAMB_MALE,
          Gender.LAMB_FEMALE,
        ]),
        operationalCost: faker.number.int({ min: 100, max: 1000 }),
        decrementInterval: faker.number.int({ min: 5, max: 60 }),
        decrementPrice: faker.number.int({ min: 100, max: 500 }),
        initialPrice:faker.number.int({ min: 1000, max: 5000 }),
        additionalPrice: faker.number.int({ min: 0, max: 1000 }),
        intervalBetweenProducts: faker.number.int({ min: 5, max: 30 }),
        intervalBetweenSections: faker.number.int({ min: 30, max: 120 }),
        status: AuctionStatus.SCHEDULED,
      },
    });
    console.log(` Created test auction ${auction.id}`);
  
    // decide how many dummy products to create
    const numProducts = faker.number.int({ min: 3, max: 7 });
    const products: Product[] = [];
  
    // grab one breed name
    const breed = await prisma.breed.findFirst({ select: { name: true } });
    if (!breed) throw new Error("No breeds in DB");
    const sampleBreed = breed.name;
  
    for (let i = 0; i < numProducts; i++) {
      const product = await prisma.product.create({
        data: {
          sellerUserId,
          ubnNumber: TEST_PREFIX + faker.string.uuid(),
          inrNumber: TEST_PREFIX + faker.string.uuid(),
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
          minPrice: faker.number.int({ min: 10, max: 100 }),
          estimatedWeight: faker.number.int({ min: 20, max: 200 }),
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
  