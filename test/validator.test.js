import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { explainOperationOutcome, validateResource } from "../src/index.js";

async function example(name) {
  return JSON.parse(await readFile(new URL(`../examples/${name}`, import.meta.url), "utf8"));
}

test("valid Encounter passes clean", async () => {
  assert.deepEqual(validateResource(await example("encounter-valid.json")), []);
});

test("invalid Encounter reports enum, class, reference, and period problems", async () => {
  const issues = validateResource(await example("encounter-invalid.json"));
  const codes = issues.map((item) => item.code);
  assert.ok(codes.includes("invalid-enum"));
  assert.ok(codes.includes("required"));
  assert.ok(codes.includes("invalid-reference"));
  assert.ok(codes.includes("period-inverted"));
  assert.ok(codes.includes("datetime-without-zone"));
});

test("transaction Bundle with resolved urn:uuid reference passes clean", async () => {
  assert.deepEqual(validateResource(await example("bundle-transaction.json")), []);
});

test("unresolved urn:uuid reference inside a Bundle is an error", () => {
  const issues = validateResource({
    resourceType: "Bundle",
    type: "transaction",
    entry: [
      {
        fullUrl: "urn:uuid:11111111-1111-4111-8111-111111111111",
        resource: {
          resourceType: "Condition",
          subject: { reference: "Patient/1" },
          encounter: { reference: "urn:uuid:99999999-9999-4999-8999-999999999999" },
        },
        request: { method: "POST", url: "Condition" },
      },
    ],
  });
  assert.ok(issues.some((item) => item.code === "unresolved-reference"));
});

test("Patient NIK identifier must be 16 digits", () => {
  const issues = validateResource({
    resourceType: "Patient",
    identifier: [{ system: "https://fhir.kemkes.go.id/id/nik", value: "123" }],
    name: [{ text: "Pasien Contoh" }],
  });
  assert.ok(issues.some((item) => item.code === "invalid-nik" && item.severity === "error"));
});

test("Organization without name is a warning, not an error", () => {
  const issues = validateResource({ resourceType: "Organization" });
  assert.ok(issues.some((item) => item.path === "Organization.name" && item.severity === "warning"));
  assert.ok(!issues.some((item) => item.severity === "error"));
});

test("Condition with bad ICD-10 format and clinical status warns", () => {
  const issues = validateResource({
    resourceType: "Condition",
    clinicalStatus: { coding: [{ system: "http://terminology.hl7.org/CodeSystem/condition-clinical", code: "aktif" }] },
    category: [{ coding: [{ system: "http://terminology.hl7.org/CodeSystem/condition-category", code: "encounter-diagnosis" }] }],
    code: { coding: [{ system: "http://hl7.org/fhir/sid/icd-10", code: "J069" }] },
    subject: { reference: "Patient/1" },
    encounter: { reference: "Encounter/1" },
  });
  assert.ok(issues.some((item) => item.code === "icd10-format"));
  assert.ok(issues.some((item) => item.code === "invalid-enum" && item.path.includes("clinicalStatus")));
});

test("Procedure without ICD-9-CM system warns", () => {
  const issues = validateResource({
    resourceType: "Procedure",
    status: "completed",
    code: { coding: [{ system: "http://example.org/local", code: "OP1" }] },
    subject: { reference: "Patient/1" },
    encounter: { reference: "Encounter/1" },
    performedDateTime: "2026-12-21T10:00:00+07:00",
  });
  assert.ok(issues.some((item) => item.code === "coding-system"));
});

test("Encounter diagnosis rank must be positive and unique", () => {
  const issues = validateResource({
    resourceType: "Encounter",
    identifier: [{ system: "http://sys-ids.kemkes.go.id/encounter/10000004", value: "P1" }],
    status: "finished",
    statusHistory: [{ status: "finished", period: { start: "2026-12-21T09:00:00+07:00" } }],
    class: { system: "http://terminology.hl7.org/CodeSystem/v3-ActCode", code: "AMB" },
    subject: { reference: "Patient/1" },
    period: { start: "2026-12-21T09:00:00+07:00", end: "2026-12-21T10:00:00+07:00" },
    location: [{ location: { reference: "Location/1" } }],
    serviceProvider: { reference: "Organization/1" },
    diagnosis: [
      { condition: { reference: "Condition/1" }, use: { coding: [{ code: "DD" }] }, rank: 1 },
      { condition: { reference: "Condition/2" }, use: { coding: [{ code: "DD" }] }, rank: 1 },
      { condition: { reference: "Condition/3" }, rank: 0 },
    ],
  });
  assert.ok(issues.some((item) => item.code === "duplicate-rank"));
  assert.ok(issues.some((item) => item.code === "invalid-rank"));
  assert.ok(issues.some((item) => item.path.endsWith("diagnosis[2].use")));
});

test("Encounter identifier system pattern is checked", () => {
  const issues = validateResource({
    resourceType: "Encounter",
    identifier: [{ system: "http://sys-ids.kemkes.go.id/visit/10000004", value: "P1" }],
    status: "arrived",
    class: { system: "http://terminology.hl7.org/CodeSystem/v3-ActCode", code: "AMB" },
  });
  assert.ok(issues.some((item) => item.code === "identifier-system"));
});

test("finished Encounter without period end warns", () => {
  const issues = validateResource({
    resourceType: "Encounter",
    status: "finished",
    class: { code: "AMB" },
    period: { start: "2026-12-21T09:00:00+07:00" },
  });
  assert.ok(issues.some((item) => item.path === "Encounter.period.end"));
});

test("Observation final without value warns, quantity must be numeric", () => {
  const noValue = validateResource({
    resourceType: "Observation",
    status: "final",
    category: [{ coding: [{ code: "vital-signs" }] }],
    code: { coding: [{ system: "http://loinc.org", code: "8480-6" }] },
    subject: { reference: "Patient/1" },
    encounter: { reference: "Encounter/1" },
    effectiveDateTime: "2026-12-21T09:15:00+07:00",
  });
  assert.ok(noValue.some((item) => item.code === "observation-no-value"));

  const badQuantity = validateResource({
    resourceType: "Observation",
    status: "final",
    category: [{ coding: [{ code: "vital-signs" }] }],
    code: { coding: [{ system: "http://loinc.org", code: "8480-6" }] },
    subject: { reference: "Patient/1" },
    encounter: { reference: "Encounter/1" },
    effectiveDateTime: "2026-12-21T09:15:00+07:00",
    valueQuantity: { value: "120" },
    referenceRange: [{ low: { value: 140 }, high: { value: 90 } }],
  });
  assert.ok(badQuantity.some((item) => item.code === "invalid-quantity"));
  assert.ok(badQuantity.some((item) => item.code === "quantity-no-unit"));
  assert.ok(badQuantity.some((item) => item.code === "reference-range-inverted"));
});

test("reference target mismatch warns", () => {
  const issues = validateResource({
    resourceType: "Condition",
    code: { coding: [{ system: "http://hl7.org/fhir/sid/icd-10", code: "J06.9" }] },
    clinicalStatus: { coding: [{ code: "active" }] },
    category: [{ coding: [{ code: "encounter-diagnosis" }] }],
    subject: { reference: "Organization/1" },
    encounter: { reference: "Encounter/1" },
  });
  assert.ok(issues.some((item) => item.code === "reference-target"));
});

test("clinical dates before 3 June 2014 warn", () => {
  const issues = validateResource({
    resourceType: "Condition",
    code: { coding: [{ system: "http://hl7.org/fhir/sid/icd-10", code: "J06.9" }] },
    clinicalStatus: { coding: [{ code: "active" }] },
    category: [{ coding: [{ code: "encounter-diagnosis" }] }],
    subject: { reference: "Patient/1" },
    encounter: { reference: "Encounter/1" },
    recordedDate: "2010-01-01T00:00:00+07:00",
  });
  assert.ok(issues.some((item) => item.code === "date-before-floor"));
});

test("Patient birthDate format and future date are checked", () => {
  const issues = validateResource({
    resourceType: "Patient",
    identifier: [{ system: "https://fhir.kemkes.go.id/id/nik", value: "3201234567890001" }],
    name: [{ text: "Pasien Contoh" }],
    gender: "female",
    birthDate: "2999-01-01",
    telecom: [{ system: "whatsapp", value: "081200000000" }],
  });
  assert.ok(issues.some((item) => item.code === "birthdate-in-future"));
  assert.ok(issues.some((item) => item.code === "invalid-enum" && item.path.includes("telecom")));
});

test("OperationOutcome explainer extracts rule numbers and hints", async () => {
  const explained = explainOperationOutcome(await example("operation-outcome.json"));
  assert.equal(explained.items.length, 2);
  assert.equal(explained.items[0].ruleNumber, "10401");
  assert.match(explained.items[0].title, /Referensi/);
  assert.match(explained.items[1].title, /wajib/);
});
