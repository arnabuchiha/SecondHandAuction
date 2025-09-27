import {
    PrismaClient,
    AuctionStatus,
    Gender,
    ProductStatus,
    ProductQualification,
    Product,
    AnimalKind,
    Category,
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
    const sellerUserId = "67961a50104b710d5b9efb95";
    const gender = faker.helpers.enumValue(Gender);
    // create one TEST auction
    const auction = await prisma.auction.create({
        data: {
            title: TEST_PREFIX + faker.lorem.words(3),
            description: TEST_PREFIX + faker.lorem.sentence(),
            startTime: faker.date.soon({ days: 7 }),
            // auctionCategory: gender,
            operationalCost: faker.number.int({ min: 50, max: 100 }),
            decrementInterval: faker.number.int({ min: 5, max: 10 }),
            decrementPrice: faker.number.int({ min: 10, max: 50 }),
            initialPrice: faker.number.int({ min: 200, max: 1000 }),
            additionalPrice: faker.number.int({ min: 0, max: 100 }),
            intervalBetweenProducts: faker.number.int({ min: 2, max: 5 }),
            intervalBetweenSections: faker.number.int({ min: 2, max: 10 }),
            intervalBetweenRounds:faker.number.int({ min: 2, max: 10 }),
            status: AuctionStatus.SCHEDULED,
        },
    });
    console.log(` Created test auction ${auction.id}`);

    // decide how many dummy products to create
    const numProducts = faker.number.int({ min: 10, max: 20 });
    const products: Product[] = [];

    // grab one breed name
    const breeds = await prisma.breed.findMany({ select: { name: true } });
    if (!breeds.length) throw new Error("No breeds in DB");

    for (let i = 0; i < numProducts; i++) {
        const product = await prisma.product.create({
            data: {
                sellerUserId,
                ubnNumber: TEST_PREFIX + faker.string.uuid().slice(0, 10),
                inrNumber: TEST_PREFIX + faker.string.uuid().slice(0, 10),
                landCode:'test',
                birthDate: faker.date.past({ years: 2 }),
                gender: gender,
                animalKind:AnimalKind.OLD,
                category:Category.OOI,
                breed:"Sheep",
                qualification: faker.helpers.enumValue(ProductQualification),
                minPrice1: faker.number.int({ min: 10, max: 30 }),
                minPrice2:faker.number.int({ min: 5, max: 9 }),
                estimatedWeight: faker.number.int({ min: 10, max: 40 }),
                unit: "kg",
                // province: faker.helpers.enumValue(Province),
                // countryCode: "NL",
                status: ProductStatus.IN_AUCTION,
                finalWeight:faker.number.int({ min: 4, max: 10 }),
            },
        });
        products.push(product);
    }
    console.log(` Created ${products.length} dummy products`);

    // create one AuctionItem per dummy product
    const itemsData = products.map((p) => ({
        auctionId: auction.id,
        productId: p.id,
        decrementIteration: 0,
        startingPrice:
            p.minPrice1 +
            auction.operationalCost / 100 +
            auction.initialPrice / 100,
        endingPrice: p.minPrice1 + auction.operationalCost / 100,
    }));
    await prisma.product.updateMany({
        where: { id: { in: products.map((p) => p.id) } },
        data: { status: ProductStatus.IN_AUCTION, auctionId: auction.id }, // ✅ Set auctionId
    });
    await prisma.auctionItem.createMany({ data: itemsData });
    console.log(
        ` Created ${itemsData.length} listings for auction ${auction.id}`
    );
}

main()
    .catch((e) => {
        console.error(e);
        process.exit(1);
    })
    .finally(() => prisma.$disconnect());
