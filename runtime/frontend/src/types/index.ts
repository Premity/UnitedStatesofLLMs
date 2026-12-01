// Mirrors the Pydantic models in packages/council-core. Keep in sync — the API
// contract is documented in docs/api-contract.md.

export type Role =
  | "presenter"
  | "attacker_doctrinal"
  | "attacker_evidentiary"
  | "judge"
  | "retriever";

export type CitationType = "treaty" | "case" | "customary" | "resolution";

export type CitationStatus =
  | "resolved"
  | "unresolved"
  | "out_of_corpus"
  | "misquoted";

export type ObjectionSeverity = "fatal" | "material" | "minor";

export type ObjectionDisposition =
  | "sustained"
  | "overruled"
  | "partial"
  | "unaddressed";

export interface Citation {
  type: CitationType;
  instrument: string;
  article?: string | null;
  case_id?: string | null;
  paragraph?: string | null;
  rule_number?: number | null;
  quoted_text?: string | null;
}

export interface ResolvedCitation {
  citation: Citation;
  status: CitationStatus;
  corpus_text?: string | null;
  source_url?: string | null;
  note?: string | null;
}

export interface Argument {
  id: string;
  claim: string;
  reasoning: string;
  citations: Citation[];
  resolved_citations: ResolvedCitation[];
}

export interface Objection {
  id: string;
  raised_by: Role;
  target_argument_id: string;
  ground: string;
  reasoning: string;
  citations: Citation[];
  resolved_citations: ResolvedCitation[];
  /** Self-reported by the attacker. Absent on runs predating the field. */
  severity?: ObjectionSeverity | null;
  disposition: ObjectionDisposition;
  disposition_reasoning?: string | null;
}

export interface Turn {
  id: string;
  round_number: number;
  role: Role;
  model_id: string;
  prompt_id: string;
  prompt_hash: string;
  arguments: Argument[];
  objections: Objection[];
  raw_response: string;
  started_at: string;
  completed_at?: string | null;
  prompt_tokens?: number | null;
  completion_tokens?: number | null;
  error?: string | null;
}

export interface Verdict {
  conclusion: string;
  reasoning: string;
  confidence: number;
  confidence_reasoning: string;
  surviving_argument_ids: string[];
  dissent: Objection[];
}

export interface DebateConfig {
  question: string;
  facts: string;
  rounds: number | "auto";
  max_rounds: number;
  enabled_attackers: Role[];
  retrieval_enabled: boolean;
  top_k: number;
}

/**
 * A prepared case, as the picker gets it (`council_core.models.case.PublicCase`).
 * Question and facts only: the tribunal's holding and outcome never reach the
 * browser, so there is no field here to read them from.
 */
export interface PublicCase {
  id: string;
  title: string;
  court: string;
  year: number;
  question: string;
  facts: string;
  difficulty: string;
}

/** Which citation index scored a run (`council_core.models.corpus.CorpusIdentity`). */
export interface CorpusIdentity {
  instruments: number;
  locators: number;
  content_hash: string;
}

export interface RunMetadata {
  run_id: string;
  status: "pending" | "running" | "completed" | "failed";
  started_at: string;
  completed_at?: string | null;
  role_models: Record<string, string>;
  total_prompt_tokens: number;
  total_completion_tokens: number;
  duration_seconds?: number | null;
  error?: string | null;
  /** Absent or null on artifacts from before it was recorded: "not recorded", never a default. */
  corpus?: CorpusIdentity | null;
}

/** Phase of the courtroom animation state machine. */
/**
 * Where a replayed evaluation run came from: one arm on one case, as recorded
 * by the harness. Written by `evaluation/harness/pages.py`.
 */
export interface RecordingInfo {
  case_id: string;
  case_title: string;
  court: string | null;
  year: number | null;
  synthetic: boolean;
  arm: string;
  arm_letter: string;
  arm_label: string;
  truth: string;
  holding: string | null;
  predicted: string | null;
  correct: boolean | null;
  confidence: number | null;
  recorded_at: string | null;
}

export type CourtPhase =
  | "idle"
  | "retrieving"
  | "presenting"
  | "objecting"
  | "ruling"
  | "adjourned"
  | "error";
