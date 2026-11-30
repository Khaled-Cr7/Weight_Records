import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { ensureConversation, postMessage } from "../lib/chat.js";
import { prisma } from "../lib/prisma.js";
import { blockedIdsFor, isBlockedEitherWay, publicUserSelect, relationBetween, sortedPair, UUID_RE } from "../lib/social.js";

const router = Router();

const PAGE = 30;

const sendLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: process.env.NODE_ENV === "test" ? 10000 : 40,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: "You are sending messages too fast. Please wait a moment." },
});

const bodySchema = z.object({
  body: z
    .string({ error: "Write a message" })
    .transform((value) => value.trim())
    .pipe(z.string().min(1, "Write a message").max(2000, "That message is too long")),
});

// What a chat list or the chat itself shows for one message
const messageSelect = {
  id: true,
  kind: true,
  body: true,
  senderId: true,
  createdAt: true,
  deletedAt: true,
  share: { select: { id: true, kind: true, title: true, snapshot: true } },
} as const;

type MessageRow = {
  id: string;
  kind: "TEXT" | "SHARE";
  body: string | null;
  senderId: string;
  createdAt: Date;
  deletedAt: Date | null;
  share: { id: string; kind: "PROGRAM" | "ROUTINE"; title: string; snapshot: unknown } | null;
};

function shape(row: MessageRow, me: string) {
  const deleted = row.deletedAt !== null;
  return {
    id: row.id,
    kind: row.kind,
    mine: row.senderId === me,
    createdAt: row.createdAt,
    deleted,
    body: deleted ? null : row.body,
    share:
      row.kind === "SHARE" && !deleted
        ? row.share
          ? {
              id: row.share.id,
              kind: row.share.kind,
              title: row.share.title,
              routineCount: ((row.share.snapshot as { routines?: unknown[] }).routines ?? []).length,
            }
          : { id: null, kind: null, title: null, routineCount: 0 } // taken back by its sender
        : null,
  };
}

function preview(row: MessageRow, me: string): string {
  const prefix = row.senderId === me ? "You: " : "";
  if (row.deletedAt) return `${prefix}Message deleted`;
  if (row.kind === "SHARE") return `${prefix}Shared ${row.share ? (row.share.kind === "PROGRAM" ? "a program" : "a routine") : "something"}`;
  return `${prefix}${row.body ?? ""}`;
}

// Friends the user may chat with (not blocked)
async function chatFriendIds(me: string): Promise<string[]> {
  const rows = await prisma.friendship.findMany({
    where: { status: "ACCEPTED", OR: [{ userAId: me }, { userBId: me }] },
    select: { userAId: true, userBId: true },
  });
  const blocked = new Set(await blockedIdsFor(me));
  return rows.map((row) => (row.userAId === me ? row.userBId : row.userAId)).filter((id) => !blocked.has(id));
}

async function unreadIn(conversation: { id: string; userAId: string; lastReadAtA: Date | null; lastReadAtB: Date | null }, me: string): Promise<number> {
  const readAt = conversation.userAId === me ? conversation.lastReadAtA : conversation.lastReadAtB;
  return prisma.message.count({
    where: { conversationId: conversation.id, senderId: { not: me }, deletedAt: null, ...(readAt ? { createdAt: { gt: readAt } } : {}) },
  });
}

// GET /api/messages/conversations -> chats with friends, newest first, with unread counts
router.get("/conversations", async (req, res) => {
  try {
    const me = req.userId as string;
    const friendIds = await chatFriendIds(me);
    if (friendIds.length === 0) {
      res.json({ items: [], unread: 0 });
      return;
    }
    const conversations = await prisma.conversation.findMany({
      where: { lastMessageAt: { not: null }, OR: friendIds.map((id) => sortedPair(me, id)) },
      orderBy: { lastMessageAt: "desc" },
      take: 100,
      select: {
        id: true,
        userAId: true,
        userBId: true,
        lastReadAtA: true,
        lastReadAtB: true,
        userA: { select: publicUserSelect },
        userB: { select: publicUserSelect },
        messages: { orderBy: { createdAt: "desc" }, take: 1, select: messageSelect },
      },
    });

    const items = await Promise.all(
      conversations.map(async (conversation) => {
        const last = conversation.messages[0] as MessageRow | undefined;
        return {
          user: conversation.userAId === me ? conversation.userB : conversation.userA,
          lastMessage: last ? { preview: preview(last, me), mine: last.senderId === me, createdAt: last.createdAt } : null,
          unread: await unreadIn(conversation, me),
        };
      })
    );
    res.json({ items, unread: items.reduce((sum, item) => sum + item.unread, 0) });
  } catch (error) {
    console.error("GET /api/messages/conversations failed:", error);
    res.status(500).json({ error: "Could not load your messages" });
  }
});

// GET /api/messages/unread -> { unread } (for the badge)
router.get("/unread", async (req, res) => {
  try {
    const me = req.userId as string;
    const friendIds = await chatFriendIds(me);
    if (friendIds.length === 0) {
      res.json({ unread: 0 });
      return;
    }
    const conversations = await prisma.conversation.findMany({
      where: { lastMessageAt: { not: null }, OR: friendIds.map((id) => sortedPair(me, id)) },
      select: { id: true, userAId: true, lastReadAtA: true, lastReadAtB: true },
    });
    const counts = await Promise.all(conversations.map((conversation) => unreadIn(conversation, me)));
    res.json({ unread: counts.reduce((sum, n) => sum + n, 0) });
  } catch (error) {
    console.error("GET /api/messages/unread failed:", error);
    res.status(500).json({ error: "Could not load your messages" });
  }
});

// Checks that `other` is a friend the user may chat with; sends the error itself otherwise
async function requireChatFriend(me: string, other: string, res: import("express").Response): Promise<boolean> {
  if (!UUID_RE.test(other) || other === me) {
    res.status(404).json({ error: "User not found" });
    return false;
  }
  if ((await relationBetween(me, other)) !== "friend" || (await isBlockedEitherWay(me, other))) {
    res.status(403).json({ error: "You can only message your friends" });
    return false;
  }
  return true;
}

// GET /api/messages/with/:userId?afterId=&beforeId=  -> messages oldest first
//   no cursor: the latest page; afterId: newer than that message; beforeId: older (scroll up)
router.get("/with/:userId", async (req, res) => {
  try {
    const me = req.userId as string;
    const other = String(req.params.userId);
    if (!(await requireChatFriend(me, other, res))) return;

    const afterId = typeof req.query.afterId === "string" && UUID_RE.test(req.query.afterId) ? req.query.afterId : null;
    const beforeId = typeof req.query.beforeId === "string" && UUID_RE.test(req.query.beforeId) ? req.query.beforeId : null;

    const conversation = await ensureConversation(prisma, me, other);
    const where = { conversationId: conversation.id };
    let rows: MessageRow[];
    let hasMore = false;

    if (afterId) {
      rows = (await prisma.message.findMany({
        where,
        cursor: { id: afterId },
        skip: 1,
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        take: 100,
        select: messageSelect,
      })) as MessageRow[];
    } else {
      const page = (await prisma.message.findMany({
        where,
        ...(beforeId ? { cursor: { id: beforeId }, skip: 1 } : {}),
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: PAGE + 1,
        select: messageSelect,
      })) as MessageRow[];
      hasMore = page.length > PAGE;
      rows = page.slice(0, PAGE).reverse();
    }

    const otherReadAt = conversation.userAId === me ? conversation.lastReadAtB : conversation.lastReadAtA;
    const user = await prisma.user.findUnique({ where: { id: other }, select: publicUserSelect });
    res.json({ user, messages: rows.map((row) => shape(row, me)), hasMore, otherReadAt });
  } catch (error) {
    console.error("GET /api/messages/with/:userId failed:", error);
    res.status(500).json({ error: "Could not load the chat" });
  }
});

// POST /api/messages/with/:userId  { body }  -> the new message
router.post("/with/:userId", sendLimiter, async (req, res) => {
  const parsed = bodySchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid input" });
    return;
  }
  try {
    const me = req.userId as string;
    const other = String(req.params.userId);
    if (!(await requireChatFriend(me, other, res))) return;

    const created = await postMessage(prisma, me, other, { kind: "TEXT", body: parsed.data.body });
    const row = (await prisma.message.findUniqueOrThrow({ where: { id: created.id }, select: messageSelect })) as MessageRow;
    res.status(201).json(shape(row, me));
  } catch (error) {
    console.error("POST /api/messages/with/:userId failed:", error);
    res.status(500).json({ error: "Could not send the message" });
  }
});

// POST /api/messages/with/:userId/read  -> marks the chat as read
router.post("/with/:userId/read", async (req, res) => {
  try {
    const me = req.userId as string;
    const other = String(req.params.userId);
    if (!(await requireChatFriend(me, other, res))) return;
    const conversation = await ensureConversation(prisma, me, other);
    await prisma.conversation.update({
      where: { id: conversation.id },
      data: conversation.userAId === me ? { lastReadAtA: new Date() } : { lastReadAtB: new Date() },
    });
    res.json({ ok: true });
  } catch (error) {
    console.error("POST /api/messages/with/:userId/read failed:", error);
    res.status(500).json({ error: "Could not update the chat" });
  }
});

// DELETE /api/messages/:id  -> deletes your own message for both of you
router.delete("/:id", async (req, res) => {
  try {
    const me = req.userId as string;
    if (!UUID_RE.test(req.params.id)) {
      res.status(404).json({ error: "Message not found" });
      return;
    }
    const message = await prisma.message.findUnique({ where: { id: req.params.id }, select: { id: true, senderId: true, deletedAt: true } });
    if (!message || message.senderId !== me) {
      res.status(404).json({ error: "Message not found" });
      return;
    }
    if (!message.deletedAt) await prisma.message.update({ where: { id: message.id }, data: { deletedAt: new Date(), body: null } });
    res.json({ ok: true });
  } catch (error) {
    console.error("DELETE /api/messages/:id failed:", error);
    res.status(500).json({ error: "Could not delete the message" });
  }
});

export default router;