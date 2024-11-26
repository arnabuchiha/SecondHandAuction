import { ClerkExpressRequireAuth } from "@clerk/clerk-sdk-node";
import { Request, Response, NextFunction } from "express";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

// Middleware to check Clerk authentication and user role
export const clerkAuth = ClerkExpressRequireAuth();

export const roleMiddleware = (requiredRole: string): any => {
    return async (req: Request, res: Response, next: NextFunction) => {
        // @ts-ignore
        const clerkUserId = req.auth.userId; // Clerk's userId from the authentication middleware
        const roles = requiredRole.split("|");
        try {
            // Fetch the user from the database using the clerkUserId
            const user = await prisma.user.findUnique({
                where: { clerkId: clerkUserId },
            });

            if (!user) {
                return res.status(403).json({ message: "User not found." });
            }

            // Check if the user's role matches the required role
            if (!roles.includes(user.role)) {
                return res
                    .status(403)
                    .json({ message: "Unauthorized access." });
            }

            next();
        } catch (error) {
            console.error("Error fetching user role:", error);
            return res.status(500).json({ message: "Internal server error." });
        }
    };
};
