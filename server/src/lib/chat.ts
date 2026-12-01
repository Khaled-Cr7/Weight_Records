import type { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "./prisma.js";
import { sortedPair } from "./social.js";

type Db = Prisma.TransactionClient | typeof prisma;

// The chat between two friends (created the first time they talk)
export async function ensureConversation(db: Db, x: string, y: string) {
  const pair = sortedPair(x, y);
  return db.conversation.upsert({
    where: { userAId_userBId: pair },
    create: pair,
    update: {},
    select: { id: true, userAId: true, userBId: true, lastReadAtA: true, lastReadAtB: true, clearedAtA: true, clearedAtB: true },
  });
}

// Adds a message and marks the chat as read by its sender
export async function postMessage(
  db: Db,
  senderId: string,
  otherId: string,
  data: { kind: "TEXT"; body: string } | { kind: "SHARE"; shareId: string } | { kind: "EXERCISE"; exerciseId: string }
) {
  const conversation = await ensureConversation(db, senderId, otherId);
  const now = new Date();
  const message = await db.message.create({
    data: {
      conversationId: conversation.id,
      senderId,
      kind: data.kind,
      body: data.kind === "TEXT" ? data.body : null,
      shareId: data.kind === "SHARE" ? data.shareId : null,
      exerciseId: data.kind === "EXERCISE" ? data.exerciseId : null,
      createdAt: now,
    },
    select: { id: true },
  });
  await db.conversation.update({
    where: { id: conversation.id },
    data: { lastMessageAt: now, ...(conversation.userAId === senderId ? { lastReadAtA: now } : { lastReadAtB: now }) },
  });
  return message;
}