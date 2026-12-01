import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { ensureConversation, postMessage } from "../lib/chat.js";
import { imageUrls } from "../lib/exerciseImages.js";
import { prisma } from "../lib/prisma.js";
import { blockedIdsFor, isBlockedEitherWay, publicUserSelect, relationBetween, sortedPair, UUID_RE } from "../lib/social.js";

const router = Router();

const PAGE = 30;
const EDIT_WINDOW_MS = 15 * 60 * 1000; // a message can be edited for 15 minutes
const MAX_FORWARD = 10;

const sendLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: process.env.NODE_ENV === "test" ? 10000 : 40,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: "You are sending messages too fast. Please wait a moment." },
});

const text = z
  .string({ error: "Write a message" })
  .transform((value) => value.trim())
  .pipe(z.string().min(1, "Write a message").max(2000, "That message is too long"));

const bodySchema = z.object({ body: text });

// A new message is either text or an exercise
const sendSchema = z.union([z.object({ body: text }), z.object({ exerciseId: z.string().min(1).max(100) })], { error: "Write a message" });

const forwardSchema = z.object({
  messageId: z.string().regex(UUID_RE, "Invalid message"),
  recipientIds: z.array(z.string().regex(UUID_RE, "Invalid friend")).min(1, "Choose a friend").max(MAX_FORWARD, `You can forward to at most ${MAX_FORWARD} friends`),
});

// What a chat list or the chat itself shows for one message
const messageSelect = {
  id: true,
  kind: true,
  body: true,
  senderId: true,
  createdAt: true,
  deletedAt: true,
  editedAt: true,
  share: { select: { id: true, kind: true, title: true, snapshot: true } },
  exercise: { select: { id: true, name: true, equipment: true, primaryMuscles: true, images: true } },
} as const;

type MessageRow = {
  id: string;
  kind: "TEXT" | "SHARE" | "EXERCISE";
  body: string | null;
  senderId: string;
  createdAt: Date;
  deletedAt: Date | null;
  editedAt: Date | null;
  share: { id: string; kind: "PROGRAM" | "ROUTINE"; title: string; snapshot: unknown } | null;
  exercise: { id: string; name: string; equipment: string | null; primaryMuscles: string[]; images: string[] } | null;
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
    edited: !deleted && row.editedAt !== null,
    exercise:
      row.kind === "EXERCISE" && !deleted && row.exercise
        ? {
            id: row.exercise.id,
            name: row.exercise.name,
            equipment: row.exercise.equipment,
            muscle: row.exercise.primaryMuscles[0] ?? null,
            image: imageUrls(row.exercise.id, row.exercise.images)[0] ?? null,
          }
        : null,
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
  if (row.deletedAt) return row.senderId === me ? "You deleted this message" : "This message was deleted";
  if (row.kind === "EXERCISE") return `${prefix}Shared an exercise`;
  if (row.kind === "SHARE") return `${prefix}Shared ${row.share ? (row.share.kind === "PROGRAM" ? "a program" : "a routine") : "something"}`;
  return `${prefix}${row.body ?? ""}`;
}

// Where a chat stands: normal, or read-only because you are no longer friends / someone blocked
type ChatState = "OK" | "NOT_FRIENDS" | "BLOCKED_BY_ME" | "BLOCKED_BY_THEM";

async function statesFor(me: string, others: string[]): Promise<Map<string, ChatState>> {
  const result = new Map<string, ChatState>();
  if (others.length === 0) return result;
  const [friendRows, blocks] = await Promise.all([
    prisma.friendship.findMany({
      where: { status: "ACCEPTED", OR: others.map((id) => sortedPair(me, id)) },
      select: { userAId: true, userBId: true },
    }),
    prisma.userBlock.findMany({
      where: { OR: [{ blockerId: me, blockedId: { in: others } }, { blockedId: me, blockerId: { in: others } }] },
      select: { blockerId: true, blockedId: true },
    }),
  ]);
  const friends = new Set(friendRows.map((row) => (row.userAId === me ? row.userBId : row.userAId)));
  const blockedByMe = new Set(blocks.filter((b) => b.blockerId === me).map((b) => b.blockedId));
  const blockedByThem = new Set(blocks.filter((b) => b.blockedId === me).map((b) => b.blockerId));
  for (const id of others) {
    result.set(id, blockedByMe.has(id) ? "BLOCKED_BY_ME" : blockedByThem.has(id) ? "BLOCKED_BY_THEM" : friends.has(id) ? "OK" : "NOT_FRIENDS");
  }
  return result;
}

type ConvCounts = { id: string; userAId: string; lastReadAtA: Date | null; lastReadAtB: Date | null; clearedAtA: Date | null; clearedAtB: Date | null };

// Messages before this moment are hidden for `me` (they deleted the chat) 
function clearedFor(conversation: { userAId: string; clearedAtA: Date | null; clearedAtB: Date | null }, me: string): Date | null {
  return conversation.userAId === me ? conversation.clearedAtA : conversation.clearedAtB;
}

async function unreadIn(conversation: ConvCounts, me: string): Promise<number> {
  const readAt = conversation.userAId === me ? conversation.lastReadAtA : conversation.lastReadAtB;
  const clearedAt = clearedFor(conversation, me);
  const floor = readAt && clearedAt ? (readAt > clearedAt ? readAt : clearedAt) : readAt ?? clearedAt;
  return prisma.message.count({
    where: { conversationId: conversation.id, senderId: { not: me }, deletedAt: null, ...(floor ? { createdAt: { gt: floor } } : {}) },
  });
}

// Chats of this user that still have something to show (nothing after a "delete chat" = hidden)
async function myConversations(me: string) {
  const rows = await prisma.conversation.findMany({
    where: { lastMessageAt: { not: null }, OR: [{ userAId: me }, { userBId: me }] },
    orderBy: { lastMessageAt: "desc" },
    take: 100,
    select: {
      id: true,
      userAId: true,
      userBId: true,
      lastMessageAt: true,
      lastReadAtA: true,
      lastReadAtB: true,
      clearedAtA: true,
      clearedAtB: true,
      userA: { select: publicUserSelect },
      userB: { select: publicUserSelect },
    },
  });
  return rows.filter((row) => {
    const cleared = clearedFor(row, me);
    return !cleared || (row.lastMessageAt as Date) > cleared;
  });
}

// GET /api/messages/conversations -> chats, newest first, with unread counts
router.get("/conversations", async (req, res) => {
  try {
    const me = req.userId as string;
    const conversations = await myConversations(me);
    const states = await statesFor(
      me,
      conversations.map((c) => (c.userAId === me ? c.userBId : c.userAId))
    );

    const items = await Promise.all(
      conversations.map(async (conversation) => {
        const cleared = clearedFor(conversation, me);
        const last = (await prisma.message.findFirst({
          where: { conversationId: conversation.id, ...(cleared ? { createdAt: { gt: cleared } } : {}) },
          orderBy: { createdAt: "desc" },
          select: messageSelect,
        })) as MessageRow | null;
        const other = conversation.userAId === me ? conversation.userB : conversation.userA;
        return {
          user: other,
          state: states.get(other.id) ?? "NOT_FRIENDS",
          lastMessage: last ? { preview: preview(last, me), mine: last.senderId === me, createdAt: last.createdAt } : null,
          unread: await unreadIn(conversation, me),
        };
      })
    );
    const shown = items.filter((item) => item.lastMessage !== null);
    res.json({ items: shown, unread: shown.reduce((sum, item) => sum + item.unread, 0) });
  } catch (error) {
    console.error("GET /api/messages/conversations failed:", error);
    res.status(500).json({ error: "Could not load your messages" });
  }
});

// GET /api/messages/unread -> { unread } (for the badge)
router.get("/unread", async (req, res) => {
  try {
    const me = req.userId as string;
    const conversations = await myConversations(me);
    const counts = await Promise.all(conversations.map((conversation) => unreadIn(conversation, me)));
    res.json({ unread: counts.reduce((sum, n) => sum + n, 0) });
  } catch (error) {
    console.error("GET /api/messages/unread failed:", error);
    res.status(500).json({ error: "Could not load your messages" });
  }
});

// Friends the user may chat with (not blocked)
async function chatFriendIds(me: string): Promise<string[]> {
  const rows = await prisma.friendship.findMany({
    where: { status: "ACCEPTED", OR: [{ userAId: me }, { userBId: me }] },
    select: { userAId: true, userBId: true },
  });
  const blocked = new Set(await blockedIdsFor(me));
  return rows.map((row) => (row.userAId === me ? row.userBId : row.userAId)).filter((id) => !blocked.has(id));
}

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
    if (!UUID_RE.test(other) || other === me) {
      res.status(404).json({ error: "User not found" });
      return;
    }

    const afterId = typeof req.query.afterId === "string" && UUID_RE.test(req.query.afterId) ? req.query.afterId : null;
    const beforeId = typeof req.query.beforeId === "string" && UUID_RE.test(req.query.beforeId) ? req.query.beforeId : null;

    // Old chats stay readable after unfriending or blocking, but a brand-new chat needs a friend
    const existing = await prisma.conversation.findUnique({ where: { userAId_userBId: sortedPair(me, other) } });
    const state = (await statesFor(me, [other])).get(other) ?? "NOT_FRIENDS";
    if (!existing && state !== "OK") {
      res.status(403).json({ error: "You can only message your friends" });
      return;
    }
    const conversation = existing ?? (await ensureConversation(prisma, me, other));
    const cleared = clearedFor(conversation, me);
    const where = { conversationId: conversation.id, ...(cleared ? { createdAt: { gt: cleared } } : {}) };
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
    res.json({ user, state, messages: rows.map((row) => shape(row, me)), hasMore, otherReadAt });
  } catch (error) {
    console.error("GET /api/messages/with/:userId failed:", error);
    res.status(500).json({ error: "Could not load the chat" });
  }
});

// POST /api/messages/with/:userId  { body } or { exerciseId }  -> the new message
router.post("/with/:userId", sendLimiter, async (req, res) => {
  const parsed = sendSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid input" });
    return;
  }
  try {
    const me = req.userId as string;
    const other = String(req.params.userId);
    if (!(await requireChatFriend(me, other, res))) return;

    let created: { id: string };
    if ("exerciseId" in parsed.data) {
      const exercise = await prisma.exercise.findUnique({ where: { id: parsed.data.exerciseId }, select: { id: true } });
      if (!exercise) {
        res.status(400).json({ error: "Exercise not found" });
        return;
      }
      created = await postMessage(prisma, me, other, { kind: "EXERCISE", exerciseId: exercise.id });
    } else {
      created = await postMessage(prisma, me, other, { kind: "TEXT", body: parsed.data.body });
    }
    const row = (await prisma.message.findUniqueOrThrow({ where: { id: created.id }, select: messageSelect })) as MessageRow;
    res.status(201).json(shape(row, me));
  } catch (error) {
    console.error("POST /api/messages/with/:userId failed:", error);
    res.status(500).json({ error: "Could not send the message" });
  }
});

// POST /api/messages/forward  { messageId, recipientIds }  -> sends a copy to those friends
router.post("/forward", sendLimiter, async (req, res) => {
  const parsed = forwardSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid input" });
    return;
  }
  try {
    const me = req.userId as string;
    const recipientIds = [...new Set(parsed.data.recipientIds)];
    const message = await prisma.message.findUnique({
      where: { id: parsed.data.messageId },
      select: {
        kind: true,
        body: true,
        exerciseId: true,
        deletedAt: true,
        share: { select: { kind: true, title: true, snapshot: true } },
        conversation: { select: { userAId: true, userBId: true } },
      },
    });
    // Only messages from your own chats can be forwarded
    if (!message || (message.conversation.userAId !== me && message.conversation.userBId !== me)) {
      res.status(404).json({ error: "Message not found" });
      return;
    }
    if (message.deletedAt || (message.kind === "SHARE" && !message.share)) {
      res.status(400).json({ error: "This message is no longer available" });
      return;
    }
    const friendIds = new Set(await chatFriendIds(me));
    if (recipientIds.some((id) => id === me || !friendIds.has(id))) {
      res.status(403).json({ error: "You can only message your friends" });
      return;
    }

    await prisma.$transaction(async (tx) => {
      for (const recipientId of recipientIds) {
        if (message.kind === "TEXT") {
          await postMessage(tx, me, recipientId, { kind: "TEXT", body: message.body ?? "" });
        } else if (message.kind === "EXERCISE") {
          await postMessage(tx, me, recipientId, { kind: "EXERCISE", exerciseId: message.exerciseId as string });
        } else if (message.share) {
          const copy = await tx.share.create({
            data: { senderId: me, recipientId, kind: message.share.kind, title: message.share.title, snapshot: message.share.snapshot as object },
            select: { id: true },
          });
          await postMessage(tx, me, recipientId, { kind: "SHARE", shareId: copy.id });
        }
      }
    });
    res.json({ sent: recipientIds.length });
  } catch (error) {
    console.error("POST /api/messages/forward failed:", error);
    res.status(500).json({ error: "Could not forward the message" });
  }
});

// POST /api/messages/with/:userId/read  -> marks the chat as read
router.post("/with/:userId/read", async (req, res) => {
  try {
    const me = req.userId as string;
    const other = String(req.params.userId);
    if (!UUID_RE.test(other) || other === me) {
      res.status(404).json({ error: "User not found" });
      return;
    }
    const conversation = await prisma.conversation.findUnique({ where: { userAId_userBId: sortedPair(me, other) } });
    if (conversation) {
      await prisma.conversation.update({
        where: { id: conversation.id },
        data: conversation.userAId === me ? { lastReadAtA: new Date() } : { lastReadAtB: new Date() },
      });
    }
    res.json({ ok: true });
  } catch (error) {
    console.error("POST /api/messages/with/:userId/read failed:", error);
    res.status(500).json({ error: "Could not update the chat" });
  }
});

// DELETE /api/messages/with/:userId  -> deletes the chat for you only (a new message brings it back, without the old ones)
router.delete("/with/:userId", async (req, res) => {
  try {
    const me = req.userId as string;
    const other = String(req.params.userId);
    if (!UUID_RE.test(other) || other === me) {
      res.status(404).json({ error: "User not found" });
      return;
    }
    const conversation = await prisma.conversation.findUnique({ where: { userAId_userBId: sortedPair(me, other) } });
    if (conversation) {
      const now = new Date();
      await prisma.conversation.update({
        where: { id: conversation.id },
        data: conversation.userAId === me ? { clearedAtA: now, lastReadAtA: now } : { clearedAtB: now, lastReadAtB: now },
      });
    }
    res.json({ ok: true });
  } catch (error) {
    console.error("DELETE /api/messages/with/:userId failed:", error);
    res.status(500).json({ error: "Could not delete the chat" });
  }
});

// PATCH /api/messages/:id  { body }  -> edits your own text message (for 15 minutes)
router.patch("/:id", async (req, res) => {
  const parsed = bodySchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid input" });
    return;
  }
  try {
    const me = req.userId as string;
    const id = String(req.params.id);
    const message = UUID_RE.test(id)
      ? await prisma.message.findUnique({ where: { id }, select: { id: true, senderId: true, kind: true, deletedAt: true, createdAt: true, body: true } })
      : null;
    if (!message || message.senderId !== me || message.deletedAt) {
      res.status(404).json({ error: "Message not found" });
      return;
    }
    if (message.kind !== "TEXT") {
      res.status(400).json({ error: "Only text messages can be edited" });
      return;
    }
    if (Date.now() - message.createdAt.getTime() > EDIT_WINDOW_MS) {
      res.status(403).json({ error: "You can only edit a message within 15 minutes" });
      return;
    }
    if (message.body !== parsed.data.body) {
      await prisma.message.update({ where: { id: message.id }, data: { body: parsed.data.body, editedAt: new Date() } });
    }
    const row = (await prisma.message.findUniqueOrThrow({ where: { id: message.id }, select: messageSelect })) as MessageRow;
    res.json(shape(row, me));
  } catch (error) {
    console.error("PATCH /api/messages/:id failed:", error);
    res.status(500).json({ error: "Could not edit the message" });
  }
});

// DELETE /api/messages/:id  -> deletes your own message for both of you
//   (a shared program/routine is taken back too; what the friend already saved stays)
router.delete("/:id", async (req, res) => {
  try {
    const me = req.userId as string;
    const id = String(req.params.id);
    if (!UUID_RE.test(id)) {
      res.status(404).json({ error: "Message not found" });
      return;
    }
    const message = await prisma.message.findUnique({ where: { id }, select: { id: true, senderId: true, deletedAt: true, shareId: true } });
    if (!message || message.senderId !== me) {
      res.status(404).json({ error: "Message not found" });
      return;
    }
    if (!message.deletedAt) {
      await prisma.$transaction(async (tx) => {
        await tx.message.update({ where: { id: message.id }, data: { deletedAt: new Date(), body: null, shareId: null, exerciseId: null } });
        if (message.shareId) await tx.share.deleteMany({ where: { id: message.shareId, senderId: me } });
      });
    }
    res.json({ ok: true });
  } catch (error) {
    console.error("DELETE /api/messages/:id failed:", error);
    res.status(500).json({ error: "Could not delete the message" });
  }
});

export default router;