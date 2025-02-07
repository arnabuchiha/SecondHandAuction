import { Socket } from "socket.io";
import { PrismaClient } from "@prisma/client";
import { verifyToken } from "@clerk/backend";
// Initialize Prisma client
const prisma = new PrismaClient();
let authorizedParties: string[] = [];
if (process.env.AUTHORIZED_PARTIES)
  authorizedParties = process.env.AUTHORIZED_PARTIES.split(",");
// Middleware to handle Clerk authentication in Socket.IO
export const clerkAuthSocketMiddleware = async (
  socket: Socket,
  next: Function,
) => {
  try {
    const token = socket.handshake.auth.token;
    const application = socket.handshake.auth.application;

    if (!token) {
      return next(new Error("Authorization token is missing"));
    }
    const verifiedToken = await verifyToken(token, {
      secretKey:
        application == "borenbaat"
          ? process.env.BORENBAAT_CLERK_SECRET_KEY
          : process.env.AGRIMEATWORLD_CLERK_SECRET_KEY,
      authorizedParties: authorizedParties, // Replace with your authorized parties
    });
    console.log("verifiedToken", verifiedToken);
    socket.data.user = verifiedToken.sub;
  } catch (err) {
    console.error(err);
  } finally {
    next();
  }
};

// Middleware to check the role of the user for Socket.IO
export const roleMiddleware = (requiredRole: string) => {
  return async (socket: Socket, next: Function) => {
    const user = socket.data.user;

    if (!user) {
      return next(new Error("User not authenticated"));
    }

    // Check if the user's role matches the required role
    if (!requiredRole.split("|").includes(user.role)) {
      return next(new Error("Unauthorized access"));
    }

    next(); // Proceed to the next middleware or event handler
  };
};
