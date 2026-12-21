// Rule data for the pre-flight checker.
//
// Two sources are kept apart on purpose:
// - "fhir-r4": cardinality and value sets from the HL7 FHIR R4 specification.
//   A violation is an error, the payload is not valid FHIR.
// - "satusehat-practice": elements the SATUSEHAT use-case flows expect in
//   practice (for example Organization.name, which the platform rejects when
//   empty even though base FHIR makes it optional). A violation is a warning,
//   because the ID Core profiles are still a working draft and official
//   example payloads do not always send every profile-mandatory element.

export const KNOWN_RESOURCES = new Set([
  "Patient",
  "Practitioner",
  "PractitionerRole",
  "Organization",
  "Location",
  "Encounter",
  "Condition",
  "Observation",
  "Procedure",
  "MedicationRequest",
  "MedicationDispense",
  "ServiceRequest",
  "DiagnosticReport",
  "AllergyIntolerance",
  "Immunization",
  "Composition",
  "Bundle",
  "OperationOutcome",
]);

// FHIR R4 required elements (cardinality 1..1 or 1..*), core subset.
export const REQUIRED = {
  Encounter: ["status", "class"],
  Observation: ["status", "code"],
  Condition: ["subject"],
  Procedure: ["status", "code", "subject"],
  MedicationRequest: ["status", "intent", "subject"],
  MedicationDispense: ["status", "medicationCodeableConcept", "subject"],
  ServiceRequest: ["status", "intent", "code", "subject"],
  DiagnosticReport: ["status", "code"],
  AllergyIntolerance: ["patient"],
  Immunization: ["status", "vaccineCode", "patient", "occurrenceDateTime"],
  Composition: ["status", "type", "date", "author", "title"],
  Bundle: ["type"],
};

// Choice elements where at least one variant must be present.
export const REQUIRED_CHOICE = {
  MedicationRequest: [["medicationCodeableConcept", "medicationReference"]],
  Immunization: [["occurrenceDateTime", "occurrenceString"]],
};

// Elements SATUSEHAT flows expect in practice. Warning level only.
// Encounter identifier, statusHistory, location, and serviceProvider are
// marked mandatory on the official SATUSEHAT Encounter page, but mandatory
// status depends on the use case, so they stay warnings here.
export const EXPECTED = {
  Organization: ["name"],
  Location: ["name", "managingOrganization"],
  Patient: ["identifier", "name", "gender", "birthDate"],
  Practitioner: ["identifier", "name"],
  PractitionerRole: ["practitioner", "organization"],
  Encounter: ["identifier", "subject", "serviceProvider", "period", "location", "statusHistory"],
  Condition: ["code", "encounter", "clinicalStatus", "category"],
  Observation: ["subject", "encounter", "category"],
  Procedure: ["encounter"],
  MedicationRequest: ["encounter", "authoredOn", "requester"],
  ServiceRequest: ["encounter", "authoredOn"],
  DiagnosticReport: ["subject", "encounter"],
  Immunization: ["encounter"],
};

// FHIR R4 required value sets for the fields this checker inspects.
export const ENUMS = {
  "Patient.gender": ["male", "female", "other", "unknown"],
  "Encounter.status": [
    "planned",
    "arrived",
    "triaged",
    "in-progress",
    "onleave",
    "finished",
    "cancelled",
    "entered-in-error",
    "unknown",
  ],
  "Observation.status": [
    "registered",
    "preliminary",
    "final",
    "amended",
    "corrected",
    "cancelled",
    "entered-in-error",
    "unknown",
  ],
  "Procedure.status": [
    "preparation",
    "in-progress",
    "not-done",
    "on-hold",
    "stopped",
    "completed",
    "entered-in-error",
    "unknown",
  ],
  "MedicationRequest.status": [
    "active",
    "on-hold",
    "cancelled",
    "completed",
    "entered-in-error",
    "stopped",
    "draft",
    "unknown",
  ],
  "MedicationRequest.intent": [
    "proposal",
    "plan",
    "order",
    "original-order",
    "reflex-order",
    "filler-order",
    "instance-order",
    "option",
  ],
  "ServiceRequest.status": [
    "draft",
    "active",
    "on-hold",
    "revoked",
    "completed",
    "entered-in-error",
    "unknown",
  ],
  "ServiceRequest.intent": [
    "proposal",
    "plan",
    "directive",
    "order",
    "original-order",
    "reflex-order",
    "filler-order",
    "instance-order",
    "option",
  ],
  "DiagnosticReport.status": [
    "registered",
    "partial",
    "preliminary",
    "final",
    "amended",
    "corrected",
    "appended",
    "cancelled",
    "entered-in-error",
    "unknown",
  ],
  "Immunization.status": ["completed", "entered-in-error", "not-done"],
  "Location.status": ["active", "suspended", "inactive"],
  "Composition.status": ["preliminary", "final", "amended", "entered-in-error"],
  "MedicationDispense.status": [
    "preparation",
    "in-progress",
    "cancelled",
    "on-hold",
    "completed",
    "entered-in-error",
    "stopped",
    "declined",
    "unknown",
  ],
  "Bundle.type": [
    "document",
    "message",
    "transaction",
    "transaction-response",
    "batch",
    "batch-response",
    "history",
    "searchset",
    "collection",
  ],
};

// Identifier systems published by Kemenkes for SATUSEHAT.
export const IDENTIFIER_SYSTEMS = {
  nik: "https://fhir.kemkes.go.id/id/nik",
  ihsNumber: "https://fhir.kemkes.go.id/id/ihs-number",
};

// Coding systems SATUSEHAT documentation points at for the core resources:
// Condition diagnosis uses ICD-10, Procedure uses ICD-9-CM, Encounter class
// uses the HL7 ActCode code system.
export const CODING_SYSTEMS = {
  icd10: "http://hl7.org/fhir/sid/icd-10",
  icd9cm: "http://hl7.org/fhir/sid/icd-9-cm",
  loinc: "http://loinc.org",
  actCode: "http://terminology.hl7.org/CodeSystem/v3-ActCode",
  conditionClinical: "http://terminology.hl7.org/CodeSystem/condition-clinical",
  conditionCategory: "http://terminology.hl7.org/CodeSystem/condition-category",
};

// ActEncounterCode values seen in SATUSEHAT visit flows.
export const ENCOUNTER_CLASS_CODES = [
  "AMB",
  "IMP",
  "EMER",
  "HH",
  "VR",
  "OBSENC",
  "PRENC",
  "SS",
  "ACUTE",
  "NONAC",
];

export const CONDITION_CLINICAL_CODES = [
  "active",
  "recurrence",
  "relapse",
  "inactive",
  "remission",
  "resolved",
];

// Reference fields and the resource type they should point at. A mismatch is
// a warning: FHIR allows some fields to point at more than one type.
export const REFERENCE_TARGETS = {
  subject: "Patient",
  patient: "Patient",
  encounter: "Encounter",
  serviceProvider: "Organization",
  managingOrganization: "Organization",
  organization: "Organization",
  practitioner: "Practitioner",
};
