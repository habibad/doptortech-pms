export const siteConfig = {
  name: process.env.NEXT_PUBLIC_APP_NAME?.trim() || "DoptorTech PMS",
  description:
    "Centralized agency Project Management System foundation built with Next.js App Router, TypeScript, Tailwind CSS, and Prisma ORM 7.",
  version: "0.1.0",
} as const;
