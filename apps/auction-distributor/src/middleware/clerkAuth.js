"use strict";
var __awaiter = (this && this.__awaiter) || function (thisArg, _arguments, P, generator) {
    function adopt(value) { return value instanceof P ? value : new P(function (resolve) { resolve(value); }); }
    return new (P || (P = Promise))(function (resolve, reject) {
        function fulfilled(value) { try { step(generator.next(value)); } catch (e) { reject(e); } }
        function rejected(value) { try { step(generator["throw"](value)); } catch (e) { reject(e); } }
        function step(result) { result.done ? resolve(result.value) : adopt(result.value).then(fulfilled, rejected); }
        step((generator = generator.apply(thisArg, _arguments || [])).next());
    });
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.roleMiddleware = exports.clerkAuth = void 0;
const clerk_sdk_node_1 = require("@clerk/clerk-sdk-node");
const client_1 = require("@prisma/client");
const prisma = new client_1.PrismaClient();
// Middleware to check Clerk authentication and user role
exports.clerkAuth = (0, clerk_sdk_node_1.ClerkExpressRequireAuth)();
const roleMiddleware = (requiredRole) => {
    return (req, res, next) => __awaiter(void 0, void 0, void 0, function* () {
        // @ts-ignore
        const clerkUserId = req.auth.userId; // Clerk's userId from the authentication middleware
        const roles = requiredRole.split("|");
        try {
            // Fetch the user from the database using the clerkUserId
            const user = yield prisma.user.findUnique({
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
        }
        catch (error) {
            console.error("Error fetching user role:", error);
            return res.status(500).json({ message: "Internal server error." });
        }
    });
};
exports.roleMiddleware = roleMiddleware;
