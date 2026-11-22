/** Kiểu dữ liệu theo phần "API nội bộ" trong docs_server/API.md. */

export type RiskLevel = 'low' | 'medium' | 'high';

export type RiskReason = {
  code: string;
  message: string;
  evidence?: string;
};

export type ScamMatch = {
  id: string;
  title: string;
  source: string;
  url?: string | null;
};

export type Party = { account: string; bank: string; name: string };

export type ExplainRiskInput = {
  riskScore: number;
  level: RiskLevel;
  reasons: RiskReason[];
  transfer: {
    amount?: number | null;
    recipient?: Partial<Party> | null;
    note?: string | null;
    sourceUrl?: string | null;
  };
};

export type ExplainRiskOutput = { explanation: string; scamMatch?: ScamMatch };

export type ExtractKind = 'transaction_history' | 'invitation' | 'payment_page';

export type ExtractInput = {
  kind: ExtractKind;
  imageBase64?: string;
  url?: string;
  text?: string;
};

/** Kết quả theo `kind`; backend chỉ đọc vài trường nên để mở. */
export type ExtractOutput = { kind: ExtractKind } & Record<string, unknown>;

export type ClassifyInput = {
  transactions: {
    id: string;
    counterparty: string;
    note: string;
    amount: number;
  }[];
};
export type ClassifyOutput = {
  results: { id: string; category: string; confidence: number }[];
};

export type MonthStats = {
  month: string;
  totalOut: number;
  totalIn: number;
  monthlyBudget: number;
  budgetRemaining: number | null;
  byCategory: { category: string; amount: number; changePct: number | null }[];
  changeVsLastMonth: number | null;
};

export type ChatTurn = { role: 'user' | 'assistant'; content: string };
export type ChatInput = {
  message: string;
  history: ChatTurn[];
  context: Record<string, unknown>;
};
