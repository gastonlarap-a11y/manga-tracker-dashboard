import type { AgentName } from "../api/types";

/** Every AI agent as the person knows it: the next one is a type error here. */
export const AGENT_LABELS: Record<AgentName, string> = {
  claude: "Claude Code",
  codex: "Codex",
};
