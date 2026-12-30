export interface TicketLine {
  id: string;
  reds: number[];
  blues: number[];
}

export interface Ticket {
  id: string;
  issue: string;
  multiplier: number;
  lines: TicketLine[];
  source: "scan" | "manual";
  createdAt: string;
  photoThumb?: string;
  claimedAt?: string | null;
}

export interface AppSettings {
  notifyOnWin: boolean;
}

export interface AppState {
  version: 1;
  tickets: Ticket[];
  settings: AppSettings;
}

export interface PrizeLevel {
  tier: number;
  name: string;
  winners: number;
  amount: number;
}

export interface Draw {
  issue: string;
  drawDate: string;
  reds: number[];
  blue: number;
  sales: number;
  pool: number;
  prizeLevels: PrizeLevel[];
  content?: string;
  detailsLink?: string;
}

export interface DrawsMeta {
  source: "official" | "cache" | "seed" | string;
  stale: boolean;
  warning: string;
  fetchedAt: string;
  requestedAt?: string;
}

export interface DrawsPayload {
  draws: Draw[];
  meta: DrawsMeta;
}

export type TierEvaluation = {
  tier: number;
  name: string;
  count: number;
  unitAmount: number;
  amount: number;
  floating: boolean;
  amountUnknown: boolean;
};

export interface TicketResult {
  checkedIssue: string | null;
  isWinner: boolean;
  tiers: TierEvaluation[];
  winningBets: number;
  totalAmount: number;
  amountUnknown: boolean;
  baseCost: number;
}

export interface EvaluatedTicket {
  ticket: Ticket;
  draw: Draw | null;
  result: TicketResult | null;
}

export interface ReviewDraft {
  issue: string;
  multiplier: number;
  lines: TicketLine[];
  source: "scan" | "manual";
  photoThumb?: string;
  issueDetected: boolean;
  recognizedCount: number;
  notice?: string;
}

export type ToastTone = "default" | "success" | "win" | "error" | "info";

export interface ToastMessage {
  id: number;
  text: string;
  tone: ToastTone;
}

export type WalletFilter = "all" | "pending" | "won" | "lost";

export type TabKey = "home" | "wallet" | "draws";
