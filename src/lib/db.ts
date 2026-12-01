import { PrismaClient } from "@prisma/client";

// log: [] on purpose. No query or error logging, so nothing about assignments can reach server logs.
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma = globalForPrisma.prisma ?? new PrismaClient({ log: [] });

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;
