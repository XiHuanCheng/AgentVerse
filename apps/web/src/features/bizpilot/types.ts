export type BizRoleId = "sales_b2b" | "supply_chain" | "logistics_wms" | "finance_ops";

export type RiskLevel = "R1" | "R2" | "R3";

export type McpServerId = "erp" | "wms" | "tms" | "finance" | "crm";

export type RoleMcpBinding = {
  id: McpServerId;
  name: string;
  endpoint: string;
  tools: string[];
  latency: string;
};

export type RoleSubAgent = {
  id: string;
  name: string;
  protocol: "A2A";
  role: string;
  status: "ready" | "active";
};

export type RoleSkill = {
  id: string;
  slug: string;
  name: string;
  description: string;
  risk: RiskLevel;
  scenarioId: string;
  prompt: string;
};

export type RoleConfig = {
  id: BizRoleId;
  name: string;
  badge: string;
  userGroup: string;
  persona: string;
  summary: string;
  allowedServers: McpServerId[];
  allowedTools: string[];
  deniedScopes: string[];
  mcpBindings: RoleMcpBinding[];
  subAgents: RoleSubAgent[];
  skills: RoleSkill[];
  kpis: Array<{
    label: string;
    value: string;
    sub: string;
    tone?: "neutral" | "warn" | "good";
  }>;
};

export type AlertItem = {
  id: string;
  role: BizRoleId;
  severity: "high" | "medium";
  tag: string;
  title: string;
  detail: string;
  impact: string;
  scenarioId: string;
  actionLabel: string;
  recordId: string;
};

export type TableColumn = {
  key: string;
  label: string;
  maskedForRoles?: BizRoleId[];
  maskedHint?: string;
};

export type BusinessRecord = {
  id: string;
  role: BizRoleId;
  status: string;
  statusTone: "warn" | "info" | "good";
  fields: Record<string, string>;
};

export type McpTraceStep = {
  id: string;
  server: McpServerId;
  tool: string;
  durationMs: number;
  summary: string;
  status: "ok" | "denied";
};

export type A2UIField = {
  key: string;
  label: string;
  type: "number" | "text" | "select";
  value: string;
  unit?: string;
  min?: number;
  max?: number;
  options?: string[];
  readOnly?: boolean;
};

export type A2UIFormSpec = {
  formId: string;
  recordId: string;
  kind: "quote" | "po" | "transfer" | "claim";
  title: string;
  subtitle: string;
  risk: RiskLevel;
  riskReason: string;
  idempotencyKey: string;
  fields: A2UIField[];
  submitLabel: string;
  status: "draft" | "pending_approval" | "submitted";
  submittedAt?: string;
  approvedBy?: string;
  computedNote?: (values: Record<string, string>) => {
    headline: string;
    detail: string;
    requiresApproval: boolean;
    tone: "good" | "warn";
  };
};

export type AclDenyPayload = {
  code: "403 ACL_DENIED";
  userGroup: string;
  requiredScope: string;
  attemptedTool: string;
  reason: string;
  safeAlternative: string;
};

export type CopilotMessage = {
  id: string;
  sender: "user" | "assistant";
  time: string;
  requestId?: string;
  text: string;
  aclStatus?: "ALLOW" | "DENY";
  aclDeny?: AclDenyPayload;
  riskLevel?: RiskLevel;
  traces?: McpTraceStep[];
  form?: A2UIFormSpec;
};

export type QuickPrompt = {
  id: string;
  role: BizRoleId;
  label: string;
  prompt: string;
  kind: "workflow" | "acl_test";
  scenarioId: string;
};
