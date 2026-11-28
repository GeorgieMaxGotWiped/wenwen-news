export const REACTIONS = [
  { key: "good", label: "好文" },
  { key: "scoop", label: "大新闻！" },
  { key: "resonate", label: "共鸣" },
] as const;

export type ReactionKey = (typeof REACTIONS)[number]["key"];

export type ReactionSummary = {
  counts: Record<ReactionKey, number>;
  mine: ReactionKey[];
};

const VALID_REACTIONS = new Set<string>(REACTIONS.map((item) => item.key));

export function isReactionKey(value: string): value is ReactionKey {
  return VALID_REACTIONS.has(value);
}
