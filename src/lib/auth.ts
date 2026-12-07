import NextAuth from "next-auth";
import Google from "next-auth/providers/google";
import Credentials from "next-auth/providers/credentials";
import { PrismaAdapter } from "@auth/prisma-adapter";
import type { Adapter } from "next-auth/adapters";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { env } from "@/config/env";
import { authConfig } from "@/lib/auth.config";
import { OtpService, type OtpChannelType } from "@/services/otp.service";

declare module "next-auth" {
  interface Session {
    user: {
      id: string;
      name?: string | null;
      email?: string | null;
      image?: string | null;
      role: string;
      permissions: string[];
    };
  }
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  adapter: PrismaAdapter(prisma as unknown as Adapter),
  providers: [
    ...(env.AUTH_GOOGLE_ID && env.AUTH_GOOGLE_SECRET
      ? [
          Google({
            clientId: env.AUTH_GOOGLE_ID,
            clientSecret: env.AUTH_GOOGLE_SECRET,
            allowDangerousEmailAccountLinking: false,
          }),
        ]
      : []),
    Credentials({
      id: "credentials",
      name: "Email & Password",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials) {
        const email =
          typeof credentials?.email === "string" ? credentials.email.trim().toLowerCase() : "";
        const password = typeof credentials?.password === "string" ? credentials.password : "";
        if (!email || !password) return null;

        const user = await prisma.user.findUnique({
          where: { email },
          include: { adminUser: { include: { role: true } } },
        });
        if (!user || !user.passwordHash || user.status !== "ACTIVE") {
          return null;
        }

        const valid = await bcrypt.compare(password, user.passwordHash);
        if (!valid) return null;

        const permissions =
          user.adminUser?.isActive && Array.isArray(user.adminUser.role.permissions)
            ? (user.adminUser.role.permissions as string[])
            : [];

        return {
          id: user.id,
          name: user.name,
          email: user.email,
          image: user.image,
          role: user.role,
          permissions,
        };
      },
    }),
    Credentials({
      id: "otp",
      name: "Email or Mobile OTP",
      credentials: {
        channel: { label: "Channel", type: "text" },
        target: { label: "Target", type: "text" },
        code: { label: "Code", type: "text" },
      },
      async authorize(credentials) {
        const channel = credentials?.channel === "SMS" ? "SMS" : ("EMAIL" as OtpChannelType);
        const target = typeof credentials?.target === "string" ? credentials.target : "";
        const code = typeof credentials?.code === "string" ? credentials.code : "";

        if (!target || !code) return null;

        const result = await OtpService.verifyOtp(channel, target, code);
        if (!result.verified) return null;

        const whereClause =
          channel === "EMAIL" ? { email: result.target } : { phone: result.target };
        let user = await prisma.user.findUnique({
          where: whereClause,
          include: { adminUser: { include: { role: true } } },
        });

        if (!user) {
          user = await prisma.user.create({
            data: {
              email: channel === "EMAIL" ? result.target : null,
              phone: channel === "SMS" ? result.target : null,
              emailVerified: channel === "EMAIL" ? new Date() : null,
              phoneVerified: channel === "SMS" ? new Date() : null,
              name:
                channel === "EMAIL"
                  ? result.target.split("@")[0]
                  : `Traveller ${result.target.slice(-4)}`,
              role: "CUSTOMER",
            },
            include: { adminUser: { include: { role: true } } },
          });
        }

        if (user.status !== "ACTIVE") return null;

        const permissions =
          user.adminUser?.isActive && Array.isArray(user.adminUser.role.permissions)
            ? (user.adminUser.role.permissions as string[])
            : [];

        return {
          id: user.id,
          name: user.name,
          email: user.email,
          image: user.image,
          role: user.role,
          permissions,
        };
      },
    }),
  ],
});
