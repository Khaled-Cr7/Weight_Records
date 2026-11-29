import type { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "./prisma.js";
import { blockedIdsFor, publicUserSelect } from "./social.js";

export const DAY_MS = 24 * 3600 * 1000;

export type Metric = "WORKOUTS" | "VOLUME" | "SETS" | "DURATION" | "REPS";
export type LiftMeasure = "HEAVIEST" | "ONE_RM" | "MOST_REPS";

export const coreSelect = {
  id: true,
  name: true,
  kind: true,
  metric: true,
  exerciseId: true,
  muscle: true,
  targetValue: true,
  targetReps: true,
  liftMeasure: true,
  perWeek: true,
  weeks: true,
  lives: true,
  tzOffsetMinutes: true,
  startAt: true,
  endAt: true,
  endedAt: true,
  creatorId: true,
  exercise: { select: { id: true, name: true } },
} satisfies Prisma.ChallengeSelect;

export type Core = Prisma.ChallengeGetPayload<{ select: typeof coreSelect }>;

type PublicUser = { id: string; username: string; displayName: string | null; avatarKey: string | null };

export type Row = {
  user: PublicUser;
  value: number;
  rank: number;
  label: string; // main text on the right, e.g. "1,200 kg"
  sub: string | null; // small text under the name
  at: Date | null; // when it happened (confirmed / reached)
  badge: "WINNER" | "OUT" | "SAFE" | "ON_TRACK" | "AT_RISK" | "REACHED" | "CONFIRMED" | "MVP" | null;
  progress: number | null; // 0..1
};

export type StreakMember = {
  userId: string;
  trained: number[]; // day numbers (0 = the first day) the member trained
  weekResults: ("hit" | "miss" | "excused" | "out" | "pending")[];
  outWeek: number | null;
  misses: number;
};

export type Board = {
  rows: Row[];
  ended: boolean;
  endedAt: Date | null;
  team: { total: number; goal: number; progress: number; reached: boolean; label: string } | null;
  streak: {
    perWeek: number;
    weeks: number;
    lives: number;
    todayIndex: number;
    currentWeek: number | null;
    totalDays: number;
    members: StreakMember[];
  } | null;
};

// ---------- small helpers ----------

const num = (v: { toString(): string } | null | undefined): number => (v === null || v === undefined ? 0 : Number(v));
const round2 = (n: number) => Math.round(n * 100) / 100;
const grouped = (n: number) => Math.round(n).toLocaleString("en-US");

export function fmtKg(value: number): string {
  return `${round2(value).toLocaleString("en-US")} kg`;
}

function fmtDuration(totalSeconds: number): string {
  if (totalSeconds < 60) return totalSeconds === 0 ? "0m" : `${totalSeconds}s`;
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  return h > 0 ? `${h}h ${String(m).padStart(2, "0")}m` : `${m}m`;
}

export function fmtMetric(metric: Metric, value: number): string {
  switch (metric) {
    case "WORKOUTS":
      return `${grouped(value)} ${value === 1 ? "workout" : "workouts"}`;
    case "SETS":
      return `${grouped(value)} ${value === 1 ? "set" : "sets"}`;
    case "REPS":
      return `${grouped(value)} ${value === 1 ? "rep" : "reps"}`;
    case "VOLUME":
      return fmtKg(value);
    case "DURATION":
      return fmtDuration(value);
  }
}

const METRIC_TITLE: Record<Metric, string> = {
  WORKOUTS: "Most workouts",
  VOLUME: "Most weight lifted",
  SETS: "Most sets",
  REPS: "Most reps",
  DURATION: "Most time training",
};

const MEASURE_TITLE: Record<LiftMeasure, string> = {
  HEAVIEST: "Heaviest weight",
  ONE_RM: "Best estimated 1RM",
  MOST_REPS: "Most reps in one set",
};

// One line that explains the challenge
export function ruleOf(ch: Core): string {
  const filter = ch.exercise ? ` · ${ch.exercise.name}` : ch.muscle ? ` · ${ch.muscle}` : "";
  const metric = ch.metric as Metric | null;
  switch (ch.kind) {
    case "RACE":
      return `${metric ? METRIC_TITLE[metric] : ""}${filter}`;
    case "TARGET_RACE":
      return `First to ${metric ? fmtMetric(metric, num(ch.targetValue)) : ""}${filter}`;
    case "TEAM_GOAL":
      return `Together: ${metric ? fmtMetric(metric, num(ch.targetValue)) : ""}${filter}`;
    case "STREAK": {
      const lives = ch.lives ?? 0;
      return `${ch.perWeek} days a week · ${ch.weeks} ${ch.weeks === 1 ? "week" : "weeks"} · ${lives === 0 ? "no lives" : `${lives} ${lives === 1 ? "life" : "lives"}`}`;
    }
    case "FIRST_TO_LIFT":
      return `${ch.exercise?.name ?? ""} · ${num(ch.targetValue) > 0 ? `${fmtKg(num(ch.targetValue))} x ${ch.targetReps}` : `${ch.targetReps} reps, bodyweight`}`;
    case "BEST_LIFT":
      return `${ch.exercise?.name ?? ""} · ${ch.liftMeasure ? MEASURE_TITLE[ch.liftMeasure as LiftMeasure] : ""}`;
  }
}

// Epley estimate; a single rep is the weight itself
export function liftValue(measure: LiftMeasure, weightKg: number, reps: number): number {
  if (measure === "HEAVIEST") return round2(weightKg);
  if (measure === "MOST_REPS") return reps;
  return round2(reps === 1 ? weightKg : weightKg * (1 + reps / 30));
}

function rankSorted<T>(items: T[], same: (a: T, b: T) => boolean): number[] {
  const ranks: number[] = [];
  items.forEach((item, i) => ranks.push(i > 0 && same(items[i - 1], item) ? ranks[i - 1] : i + 1));
  return ranks;
}

// ---------- counting workouts ----------

export type Contribution = { userId: string; at: Date; amount: number };

// What is counted and over which time (a challenge, or a leaderboard period)
export type Counting = Pick<Core, "metric" | "exerciseId" | "muscle" | "startAt" | "endAt">;

// What each finished workout adds to the metric (oldest first)
export async function contributions(ch: Counting, userIds: string[]): Promise<Contribution[]> {
  if (userIds.length === 0 || !ch.metric) return [];
  const metric = ch.metric as Metric;
  const base = { userId: { in: userIds }, status: "COMPLETED" as const, finishedAt: { gte: ch.startAt, lt: ch.endAt } };
  const filter: Prisma.SessionExerciseWhereInput = ch.exerciseId
    ? { exerciseId: ch.exerciseId }
    : ch.muscle
      ? { exercise: { primaryMuscles: { has: ch.muscle } } }
      : {};
  const filtered = Boolean(ch.exerciseId || ch.muscle);

  if (!filtered && (metric === "WORKOUTS" || metric === "DURATION")) {
    const sessions = await prisma.workoutSession.findMany({
      where: base,
      orderBy: { finishedAt: "asc" },
      select: { userId: true, finishedAt: true, durationSeconds: true },
    });
    return sessions.map((s) => ({
      userId: s.userId,
      at: s.finishedAt as Date,
      amount: metric === "WORKOUTS" ? 1 : s.durationSeconds ?? 0,
    }));
  }

  const sessions = await prisma.workoutSession.findMany({
    where: base,
    orderBy: { finishedAt: "asc" },
    select: {
      userId: true,
      finishedAt: true,
      exercises: {
        where: filter,
        select: { sets: { where: { isCompleted: true, setType: { not: "WARMUP" } }, select: { weightKg: true, reps: true } } },
      },
    },
  });

  const result: Contribution[] = [];
  for (const session of sessions) {
    const sets = session.exercises.flatMap((exercise) => exercise.sets);
    let amount = 0;
    if (metric === "WORKOUTS") amount = sets.length > 0 ? 1 : 0;
    else if (metric === "SETS") amount = sets.length;
    else if (metric === "REPS") amount = sets.reduce((sum, set) => sum + (set.reps ?? 0), 0);
    else if (metric === "VOLUME") amount = sets.reduce((sum, set) => sum + num(set.weightKg) * (set.reps ?? 0), 0);
    if (amount > 0) result.push({ userId: session.userId, at: session.finishedAt as Date, amount });
  }
  return result;
}

// ---------- the leaderboards ----------

type Member = { user: PublicUser; joinedAt: Date | null };

async function visibleMembers(ch: Core, viewerId: string): Promise<Member[]> {
  const hidden = new Set(await blockedIdsFor(viewerId));
  const rows = await prisma.challengeMember.findMany({
    where: { challengeId: ch.id, status: "JOINED" },
    select: { joinedAt: true, user: { select: publicUserSelect } },
  });
  return rows.filter((row) => !hidden.has(row.user.id)).map((row) => ({ user: row.user, joinedAt: row.joinedAt }));
}

const byName = (a: Row, b: Row) => a.user.username.localeCompare(b.user.username);

export async function computeBoard(ch: Core, viewerId: string): Promise<Board> {
  const now = new Date();
  const members = await visibleMembers(ch, viewerId);
  const ids = members.map((m) => m.user.id);
  const timeUp = ch.endAt <= now;
  const empty = { team: null, streak: null };

  switch (ch.kind) {
    case "RACE": {
      const metric = ch.metric as Metric;
      const totals = new Map<string, number>(ids.map((id) => [id, 0]));
      for (const c of await contributions(ch, ids)) totals.set(c.userId, (totals.get(c.userId) ?? 0) + c.amount);
      const rows: Row[] = members
        .map((m) => ({ user: m.user, value: round2(totals.get(m.user.id) ?? 0) }))
        .sort((a, b) => b.value - a.value || a.user.username.localeCompare(b.user.username))
        .map((r) => ({ ...r, rank: 0, label: fmtMetric(metric, r.value), sub: null, at: null, badge: null, progress: null }));
      const ranks = rankSorted(rows, (a, b) => a.value === b.value);
      const max = rows[0]?.value ?? 0;
      rows.forEach((row, i) => {
        row.rank = ranks[i];
        row.progress = max > 0 ? row.value / max : 0;
        if (timeUp && row.rank === 1 && row.value > 0) row.badge = "WINNER";
      });
      return { rows, ended: timeUp, endedAt: timeUp ? ch.endAt : null, ...empty };
    }

    case "TARGET_RACE": {
      const metric = ch.metric as Metric;
      const target = num(ch.targetValue);
      const all = await contributions(ch, ids);
      // The race is over the moment someone gets there, so later workouts do not count
      const running = new Map<string, number>();
      let freezeAt: Date | null = null;
      for (const c of all) {
        const total = (running.get(c.userId) ?? 0) + c.amount;
        running.set(c.userId, total);
        if (total >= target) {
          freezeAt = c.at;
          break;
        }
      }
      const totals = new Map<string, number>(ids.map((id) => [id, 0]));
      const reached = new Map<string, Date>();
      for (const c of all) {
        if (freezeAt && c.at > freezeAt) break;
        const total = (totals.get(c.userId) ?? 0) + c.amount;
        totals.set(c.userId, total);
        if (total >= target && !reached.has(c.userId)) reached.set(c.userId, c.at);
      }
      const rows: Row[] = members
        .map((m) => ({ user: m.user, value: round2(totals.get(m.user.id) ?? 0), at: reached.get(m.user.id) ?? null }))
        .sort((a, b) => {
          if (a.at && b.at) return a.at.getTime() - b.at.getTime();
          if (a.at) return -1;
          if (b.at) return 1;
          return b.value - a.value || a.user.username.localeCompare(b.user.username);
        })
        .map((r) => ({
          ...r,
          rank: 0,
          label: r.at ? "Reached it" : `${fmtMetric(metric, r.value)}`,
          sub: r.at ? null : `of ${fmtMetric(metric, target)}`,
          badge: r.at ? ("REACHED" as const) : null,
          progress: Math.min(1, target > 0 ? r.value / target : 0),
        }));
      const ranks = rankSorted(rows, (a, b) => !a.at && !b.at && a.value === b.value);
      rows.forEach((row, i) => (row.rank = ranks[i]));
      const first = rows[0]?.at ?? null;
      if (first) rows[0].badge = "WINNER";
      return { rows, ended: Boolean(first) || timeUp, endedAt: first ?? (timeUp ? ch.endAt : null), ...empty };
    }

    case "TEAM_GOAL": {
      const metric = ch.metric as Metric;
      const goal = num(ch.targetValue);
      const totals = new Map<string, number>(ids.map((id) => [id, 0]));
      let total = 0;
      let reachedAt: Date | null = null;
      for (const c of await contributions(ch, ids)) {
        if (reachedAt && c.at > reachedAt) break; // the goal is done, later workouts do not count
        totals.set(c.userId, (totals.get(c.userId) ?? 0) + c.amount);
        total += c.amount;
        if (!reachedAt && total >= goal) reachedAt = c.at;
      }
      const rows: Row[] = members
        .map((m) => ({ user: m.user, value: round2(totals.get(m.user.id) ?? 0) }))
        .sort((a, b) => b.value - a.value || a.user.username.localeCompare(b.user.username))
        .map((r) => ({
          ...r,
          rank: 0,
          label: fmtMetric(metric, r.value),
          sub: total > 0 ? `${Math.round((r.value / total) * 100)}% of the team total` : null,
          at: null,
          badge: null,
          progress: null,
        }));
      const ranks = rankSorted(rows, (a, b) => a.value === b.value);
      const max = rows[0]?.value ?? 0;
      const ended = Boolean(reachedAt) || timeUp;
      rows.forEach((row, i) => {
        row.rank = ranks[i];
        row.progress = max > 0 ? row.value / max : 0;
        if (ended && row.rank === 1 && row.value > 0) row.badge = "MVP";
      });
      return {
        rows,
        ended,
        endedAt: reachedAt ?? (timeUp ? ch.endAt : null),
        team: {
          total: round2(total),
          goal,
          progress: Math.min(1, goal > 0 ? total / goal : 0),
          reached: Boolean(reachedAt),
          label: `${fmtMetric(metric, round2(total))} of ${fmtMetric(metric, goal)}`,
        },
        streak: null,
      };
    }

    case "FIRST_TO_LIFT":
    case "BEST_LIFT": {
      const measure = (ch.liftMeasure ?? "HEAVIEST") as LiftMeasure;
      const claims = ids.length
        ? await prisma.challengeClaim.findMany({
            where: { challengeId: ch.id, status: "CONFIRMED", userId: { in: ids } },
            orderBy: { createdAt: "asc" },
            select: { userId: true, weightKg: true, reps: true, value: true, createdAt: true },
          })
        : [];

      // First to lift: the earliest confirmation per user. Best lift: the highest value per user.
      const chosen = new Map<string, (typeof claims)[number]>();
      for (const claim of claims) {
        const current = chosen.get(claim.userId);
        if (!current) chosen.set(claim.userId, claim);
        else if (ch.kind === "BEST_LIFT" && num(claim.value) > num(current.value)) chosen.set(claim.userId, claim);
      }

      const describe = (claim: (typeof claims)[number]) => {
        const w = num(claim.weightKg);
        if (ch.kind === "FIRST_TO_LIFT") return { label: w > 0 ? `${fmtKg(w)} x ${claim.reps}` : `${claim.reps} reps`, sub: w > 0 ? null : "bodyweight" };
        if (measure === "ONE_RM") return { label: `~${fmtKg(num(claim.value))}`, sub: `${fmtKg(w)} x ${claim.reps}` };
        if (measure === "MOST_REPS") return { label: `${claim.reps} reps`, sub: w > 0 ? `at ${fmtKg(w)}` : "bodyweight" };
        return { label: fmtKg(w), sub: `x ${claim.reps}` };
      };

      const rows: Row[] = members
        .map((m) => ({ user: m.user, claim: chosen.get(m.user.id) ?? null }))
        .sort((a, b) => {
          if (a.claim && b.claim) {
            if (ch.kind === "FIRST_TO_LIFT") return a.claim.createdAt.getTime() - b.claim.createdAt.getTime();
            return num(b.claim.value) - num(a.claim.value) || a.claim.createdAt.getTime() - b.claim.createdAt.getTime();
          }
          if (a.claim) return -1;
          if (b.claim) return 1;
          return a.user.username.localeCompare(b.user.username);
        })
        .map(({ user, claim }) => {
          const text = claim ? describe(claim) : { label: "Nothing confirmed yet", sub: null };
          return {
            user,
            value: claim ? num(claim.value) : 0,
            rank: 0,
            label: text.label,
            sub: text.sub,
            at: claim?.createdAt ?? null,
            badge: claim ? ("CONFIRMED" as const) : null,
            progress: claim ? 1 : 0,
          };
        });
      const confirmed = rows.filter((r) => r.at).length;
      rows.forEach((row, i) => (row.rank = row.at ? i + 1 : confirmed + 1));

      const ended = ch.endedAt !== null || timeUp;
      if (ended && confirmed > 0) rows[0].badge = "WINNER";
      return { rows, ended, endedAt: ch.endedAt ?? (timeUp ? ch.endAt : null), ...empty };
    }

    case "STREAK":
      return streakBoard(ch, members, now);
  }
}

async function streakBoard(ch: Core, members: Member[], now: Date): Promise<Board> {
  const weeks = ch.weeks ?? 1;
  const perWeek = ch.perWeek ?? 1;
  const lives = ch.lives ?? 0;
  const start = ch.startAt.getTime();
  const nowMs = now.getTime();
  const ids = members.map((m) => m.user.id);

  const sessions = ids.length
    ? await prisma.workoutSession.findMany({
        where: { userId: { in: ids }, status: "COMPLETED", finishedAt: { gte: ch.startAt, lt: ch.endAt } },
        select: { userId: true, finishedAt: true },
      })
    : [];
  const days = new Map<string, Set<number>>(ids.map((id) => [id, new Set<number>()]));
  for (const session of sessions) {
    days.get(session.userId)?.add(Math.floor(((session.finishedAt as Date).getTime() - start) / DAY_MS));
  }
  const inWeek = (userId: string, w: number) => {
    let count = 0;
    for (const day of days.get(userId) ?? []) if (day >= w * 7 && day < w * 7 + 7) count++;
    return count;
  };

  // Go through every finished week: miss the weekly target and you lose a life; no lives left and you are out
  const state = new Map<string, StreakMember>(
    ids.map((id) => [id, { userId: id, trained: [...(days.get(id) ?? [])].sort((a, b) => a - b), weekResults: [], outWeek: null, misses: 0 }])
  );
  let endedMs: number | null = null;
  for (let w = 0; w < weeks; w++) {
    const weekEnd = start + (w + 1) * 7 * DAY_MS;
    if (weekEnd > nowMs) break;
    for (const member of members) {
      const st = state.get(member.user.id) as StreakMember;
      if (st.outWeek !== null) st.weekResults.push("out");
      else if (member.joinedAt && member.joinedAt.getTime() >= weekEnd) st.weekResults.push("excused");
      else if (inWeek(member.user.id, w) >= perWeek) st.weekResults.push("hit");
      else {
        st.misses++;
        st.weekResults.push("miss");
        if (st.misses > lives) st.outWeek = w;
      }
    }
    const alive = [...state.values()].filter((st) => st.outWeek === null).length;
    if (members.length >= 2 && alive <= 1) {
      endedMs = weekEnd;
      break;
    }
  }
  for (const st of state.values()) while (st.weekResults.length < weeks) st.weekResults.push("pending");

  const timeUp = nowMs >= ch.endAt.getTime();
  const ended = endedMs !== null || timeUp;
  const todayIndex = Math.floor((nowMs - start) / DAY_MS);
  const currentWeek = ended ? null : Math.min(weeks - 1, Math.floor(todayIndex / 7));

  const rows: (Row & { _out: number | null; _misses: number })[] = members.map((member) => {
    const st = state.get(member.user.id) as StreakMember;
    const total = st.trained.length;
    const livesLeft = Math.max(0, lives - st.misses);
    const livesText = lives > 0 ? `${livesLeft} ${livesLeft === 1 ? "life" : "lives"} left` : null;
    const hits = st.weekResults.filter((r) => r === "hit").length;

    let label: string;
    let sub: string | null;
    let badge: Row["badge"];
    let progress: number;

    if (st.outWeek !== null) {
      label = `Out in week ${st.outWeek + 1}`;
      sub = `${total} days trained`;
      badge = "OUT";
      progress = 0;
    } else if (ended) {
      label = `${hits} of ${weeks} ${weeks === 1 ? "week" : "weeks"} done`;
      sub = livesText;
      badge = "WINNER";
      progress = hits / weeks;
    } else {
      const week = currentWeek as number;
      const trained = inWeek(member.user.id, week);
      const daysLeft = 7 * (week + 1) - todayIndex;
      const need = perWeek - trained;
      label = `Week ${week + 1}: ${Math.min(trained, perWeek)}/${perWeek} days`;
      sub = livesText;
      badge = need <= 0 ? "SAFE" : need >= daysLeft ? "AT_RISK" : "ON_TRACK";
      progress = Math.min(1, trained / perWeek);
    }

    return { user: member.user, value: total, rank: 0, label, sub, at: null, badge, progress, _out: st.outWeek, _misses: st.misses };
  });

  rows.sort((a, b) => {
    const aAlive = a._out === null;
    const bAlive = b._out === null;
    if (aAlive !== bAlive) return aAlive ? -1 : 1;
    if (!aAlive && a._out !== b._out) return (b._out as number) - (a._out as number);
    return a._misses - b._misses || b.value - a.value || a.user.username.localeCompare(b.user.username);
  });
  const ranks = rankSorted(rows, (a, b) => (a._out === null) === (b._out === null) && a._out === b._out && a._misses === b._misses && a.value === b.value);
  rows.forEach((row, i) => (row.rank = ranks[i]));

  return {
    rows: rows.map(({ _out, _misses, ...row }) => row),
    ended,
    endedAt: endedMs !== null ? new Date(endedMs) : timeUp ? ch.endAt : null,
    team: null,
    streak: { perWeek, weeks, lives, todayIndex, currentWeek, totalDays: weeks * 7, members: [...state.values()] },
  };
}

// ---------- confirming lifts ----------

export type Candidate = {
  setId: string;
  weightKg: number;
  reps: number;
  value: number;
  performedAt: Date;
  workoutId: string;
  workoutName: string;
};

// The set a member should be asked about: a lift that meets the goal (first to lift) or beats their confirmed best (best lift)
export async function candidateFor(ch: Core, userId: string): Promise<Candidate | null> {
  if ((ch.kind !== "FIRST_TO_LIFT" && ch.kind !== "BEST_LIFT") || !ch.exerciseId) return null;
  if (ch.endedAt !== null || ch.endAt <= new Date()) return null;
  const measure = (ch.liftMeasure ?? "HEAVIEST") as LiftMeasure;

  const sets = await prisma.sessionSet.findMany({
    where: {
      isCompleted: true,
      setType: { not: "WARMUP" },
      reps: { gte: 1 },
      sessionExercise: {
        exerciseId: ch.exerciseId,
        session: { userId, status: "COMPLETED", finishedAt: { gte: ch.startAt, lt: ch.endAt } },
      },
      challengeClaims: { none: { challengeId: ch.id, userId } },
    },
    select: {
      id: true,
      weightKg: true,
      reps: true,
      sessionExercise: { select: { session: { select: { id: true, name: true, finishedAt: true } } } },
    },
  });

  let bestSoFar = -1;
  if (ch.kind === "BEST_LIFT") {
    const mine = await prisma.challengeClaim.findMany({ where: { challengeId: ch.id, userId, status: "CONFIRMED" }, select: { value: true } });
    bestSoFar = mine.reduce((max, claim) => Math.max(max, num(claim.value)), 0);
  }

  const target = num(ch.targetValue);
  const targetReps = ch.targetReps ?? 1;
  let best: Candidate | null = null;

  for (const set of sets) {
    const weight = num(set.weightKg);
    const reps = set.reps ?? 0;
    const session = set.sessionExercise.session;
    const candidate: Candidate = {
      setId: set.id,
      weightKg: weight,
      reps,
      value: liftValue(measure, weight, reps),
      performedAt: session.finishedAt as Date,
      workoutId: session.id,
      workoutName: session.name,
    };

    if (ch.kind === "FIRST_TO_LIFT") {
      if (weight < target || reps < targetReps) continue;
      if (!best || candidate.performedAt < best.performedAt) best = candidate;
    } else {
      if (candidate.value <= bestSoFar || candidate.value <= 0) continue;
      if (!best || candidate.value > best.value || (candidate.value === best.value && candidate.performedAt < best.performedAt)) best = candidate;
    }
  }
  return best;
}