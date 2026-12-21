export interface ValidationIssue {
  severity: "error" | "warning";
  code: string;
  path: string;
  message: string;
  hint: string;
  source: "fhir-r4" | "satusehat-practice";
}

export function validateResource(
  resource: unknown,
  options?: Record<string, unknown>,
): ValidationIssue[];

export interface ExplainedIssue {
  severity: string;
  code: string | null;
  ruleNumber: string | null;
  title: string;
  hint: string;
  diagnostics: string;
}

export function explainOperationOutcome(outcome: unknown): {
  summary: string;
  items: ExplainedIssue[];
  reference: string;
};
