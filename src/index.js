import {
  CODING_SYSTEMS,
  CONDITION_CLINICAL_CODES,
  ENCOUNTER_CLASS_CODES,
  ENUMS,
  EXPECTED,
  IDENTIFIER_SYSTEMS,
  KNOWN_RESOURCES,
  REFERENCE_TARGETS,
  REQUIRED,
  REQUIRED_CHOICE,
} from "./rules.js";

export { explainOperationOutcome } from "./explain.js";

const REFERENCE_PATTERN = /^[A-Z][A-Za-z]+\/[A-Za-z0-9\-.]{1,64}$/;
const UUID_REFERENCE_PATTERN = /^urn:uuid:[0-9a-fA-F-]{36}$/;
const DATETIME_WITH_ZONE =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/;

function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isEmpty(value) {
  return (
    value === undefined ||
    value === null ||
    value === "" ||
    (Array.isArray(value) && value.length === 0)
  );
}

function issue(severity, code, path, message, hint, source) {
  return { severity, code, path, message, hint, source };
}

/**
 * Validate one FHIR resource (or a Bundle) before sending it to SATUSEHAT.
 * Returns a list of issues; an empty list means no problem was found by the
 * rules in this checker. It is a pre-flight check, not a replacement for the
 * platform validation or a full ID Core profile validation.
 */
export function validateResource(resource, options = {}) {
  const issues = [];
  validateInto(resource, resource?.resourceType ?? "(root)", issues, options);
  return issues;
}

function validateInto(resource, basePath, issues, options) {
  if (!isObject(resource)) {
    issues.push(
      issue(
        "error",
        "not-an-object",
        basePath,
        "Payload bukan objek JSON.",
        "Kirim satu resource FHIR sebagai objek JSON dengan field resourceType.",
        "fhir-r4",
      ),
    );
    return;
  }

  const type = resource.resourceType;
  if (isEmpty(type)) {
    issues.push(
      issue(
        "error",
        "required",
        `${basePath}.resourceType`,
        "resourceType wajib ada.",
        "Isi resourceType, misalnya \"Encounter\" atau \"Patient\".",
        "fhir-r4",
      ),
    );
    return;
  }

  if (!KNOWN_RESOURCES.has(type)) {
    issues.push(
      issue(
        "warning",
        "unknown-resource",
        basePath,
        `Resource ${type} belum dicakup checker ini.`,
        "Checker hanya memeriksa subset resource inti SATUSEHAT. Resource lain tetap bisa valid, periksa manual ke dokumentasi SATUSEHAT.",
        "satusehat-practice",
      ),
    );
  }

  for (const field of REQUIRED[type] ?? []) {
    if (isEmpty(resource[field])) {
      issues.push(
        issue(
          "error",
          "required",
          `${basePath}.${field}`,
          `${type}.${field} wajib ada menurut FHIR R4.`,
          `Tambahkan ${field} sebelum payload dikirim.`,
          "fhir-r4",
        ),
      );
    }
  }

  for (const choices of REQUIRED_CHOICE[type] ?? []) {
    if (choices.every((field) => isEmpty(resource[field]))) {
      issues.push(
        issue(
          "error",
          "required-choice",
          basePath,
          `${type} wajib punya salah satu dari: ${choices.join(", ")}.`,
          `Isi salah satu dari ${choices.join(" atau ")}.`,
          "fhir-r4",
        ),
      );
    }
  }

  for (const field of EXPECTED[type] ?? []) {
    if (isEmpty(resource[field])) {
      issues.push(
        issue(
          "warning",
          "expected",
          `${basePath}.${field}`,
          `${type}.${field} kosong. Alur SATUSEHAT umumnya mengharapkan field ini.`,
          `Periksa use-case SATUSEHAT untuk ${type}; field ini sering jadi penyebab penolakan.`,
          "satusehat-practice",
        ),
      );
    }
  }

  for (const [path, allowed] of Object.entries(ENUMS)) {
    const [enumType, field] = path.split(".");
    if (enumType !== type) continue;
    const value = resource[field];
    if (!isEmpty(value) && !allowed.includes(value)) {
      issues.push(
        issue(
          "error",
          "invalid-enum",
          `${basePath}.${field}`,
          `Nilai "${value}" tidak dikenal untuk ${type}.${field}.`,
          `Nilai yang diterima: ${allowed.join(", ")}.`,
          "fhir-r4",
        ),
      );
    }
  }

  if (resource.id !== undefined && !/^[A-Za-z0-9\-.]{1,64}$/.test(String(resource.id))) {
    issues.push(
      issue(
        "error",
        "invalid-id",
        `${basePath}.id`,
        `id "${resource.id}" tidak sesuai format id FHIR.`,
        "id FHIR hanya huruf, angka, tanda hubung, dan titik, maksimal 64 karakter.",
        "fhir-r4",
      ),
    );
  }

  checkIdentifiers(resource, basePath, issues);
  checkReferences(resource, basePath, issues, options);
  checkReferenceTargets(resource, basePath, issues);
  checkPeriods(resource, basePath, issues);
  checkCoding(resource, basePath, issues);
  checkClinicalDates(resource, basePath, issues);
  if (type === "Encounter") checkEncounter(resource, basePath, issues);
  if (type === "Observation") checkObservation(resource, basePath, issues);
  if (type === "Patient") checkPatient(resource, basePath, issues);
  if (type === "Procedure" && isEmpty(resource.performedDateTime) && isEmpty(resource.performedPeriod)) {
    issues.push(
      issue(
        "warning",
        "expected",
        `${basePath}.performedDateTime`,
        "Procedure belum punya waktu tindakan (performedDateTime atau performedPeriod).",
        "Isi waktu tindakan dilakukan; alur SATUSEHAT mencatatnya sebagai bagian dari laporan tindakan.",
        "satusehat-practice",
      ),
    );
  }
  if (
    type === "Observation" &&
    isEmpty(resource.effectiveDateTime) &&
    isEmpty(resource.effectivePeriod)
  ) {
    issues.push(
      issue(
        "warning",
        "expected",
        `${basePath}.effectiveDateTime`,
        "Observation belum punya waktu pemeriksaan (effectiveDateTime atau effectivePeriod).",
        "Isi waktu hasil pemeriksaan diambil, bukan waktu payload dikirim.",
        "satusehat-practice",
      ),
    );
  }

  if (type === "Bundle") {
    checkBundle(resource, basePath, issues, options);
  }
}

function checkIdentifiers(resource, basePath, issues) {
  const identifiers = resource.identifier;
  if (!Array.isArray(identifiers)) return;

  identifiers.forEach((identifier, index) => {
    const path = `${basePath}.identifier[${index}]`;
    if (!isObject(identifier) || isEmpty(identifier.system) || isEmpty(identifier.value)) {
      issues.push(
        issue(
          "warning",
          "identifier-incomplete",
          path,
          "Identifier tanpa system atau value.",
          "Identifier SATUSEHAT perlu system dan value, misalnya system NIK dengan value 16 digit.",
          "satusehat-practice",
        ),
      );
      return;
    }
    if (
      identifier.system === IDENTIFIER_SYSTEMS.nik &&
      !/^\d{16}$/.test(String(identifier.value))
    ) {
      issues.push(
        issue(
          "error",
          "invalid-nik",
          `${path}.value`,
          "Value identifier NIK harus 16 digit angka.",
          "Periksa NIK pasien atau nakes, jangan kirim nomor kartu atau nomor rekam medis di system NIK.",
          "satusehat-practice",
        ),
      );
    }
  });

  if (
    (resource.resourceType === "Patient" || resource.resourceType === "Practitioner") &&
    identifiers.length > 0 &&
    !identifiers.some((identifier) => identifier?.system === IDENTIFIER_SYSTEMS.nik)
  ) {
    issues.push(
      issue(
        "warning",
        "missing-nik-identifier",
        `${basePath}.identifier`,
        `${resource.resourceType} belum punya identifier NIK.`,
        `Tambahkan identifier dengan system ${IDENTIFIER_SYSTEMS.nik} agar bisa dicocokkan dengan nomor IHS.`,
        "satusehat-practice",
      ),
    );
  }
}

function collectReferences(value, path, found) {
  if (Array.isArray(value)) {
    value.forEach((item, index) => collectReferences(item, `${path}[${index}]`, found));
    return;
  }
  if (!isObject(value)) return;
  if (typeof value.reference === "string") {
    found.push({ reference: value.reference, path: `${path}.reference` });
  }
  for (const [key, child] of Object.entries(value)) {
    if (key === "reference") continue;
    collectReferences(child, `${path}.${key}`, found);
  }
}

function checkReferences(resource, basePath, issues, options) {
  const found = [];
  collectReferences(resource, basePath, found);
  for (const { reference, path } of found) {
    if (reference.startsWith("#")) continue;
    if (UUID_REFERENCE_PATTERN.test(reference)) {
      if (options.bundleFullUrls && !options.bundleFullUrls.has(reference)) {
        issues.push(
          issue(
            "error",
            "unresolved-reference",
            path,
            `Referensi ${reference} tidak menunjuk entry mana pun di Bundle ini.`,
            "Samakan reference dengan fullUrl salah satu entry, atau ganti dengan referensi Resource/id yang sudah terdaftar di SATUSEHAT.",
            "fhir-r4",
          ),
        );
      }
      continue;
    }
    if (!REFERENCE_PATTERN.test(reference)) {
      issues.push(
        issue(
          "error",
          "invalid-reference",
          path,
          `Format referensi "${reference}" tidak dikenal.`,
          "Gunakan format Resource/id, misalnya Patient/100000030009, atau urn:uuid: untuk referensi di dalam Bundle yang sama.",
          "fhir-r4",
        ),
      );
    }
  }
}

function checkPeriods(value, path, issues) {
  if (Array.isArray(value)) {
    value.forEach((item, index) => checkPeriods(item, `${path}[${index}]`, issues));
    return;
  }
  if (!isObject(value)) return;

  for (const [key, child] of Object.entries(value)) {
    const childPath = `${path}.${key}`;
    if (
      (key === "start" || key === "end" || key.endsWith("DateTime")) &&
      typeof child === "string" &&
      child.includes("T") &&
      !DATETIME_WITH_ZONE.test(child)
    ) {
      issues.push(
        issue(
          "warning",
          "datetime-without-zone",
          childPath,
          `Tanggal-waktu "${child}" tidak punya zona waktu.`,
          "Tulis dengan offset, misalnya 2026-12-21T09:00:00+07:00, agar tidak bergeser saat dibaca server.",
          "satusehat-practice",
        ),
      );
    }
    checkPeriods(child, childPath, issues);
  }

  if (typeof value.start === "string" && typeof value.end === "string") {
    const start = Date.parse(value.start);
    const end = Date.parse(value.end);
    if (!Number.isNaN(start) && !Number.isNaN(end) && end < start) {
      issues.push(
        issue(
          "error",
          "period-inverted",
          path,
          "Period.end lebih awal dari Period.start.",
          "Periksa urutan waktu mulai dan selesai kunjungan atau tindakan.",
          "fhir-r4",
        ),
      );
    }
  }
}

function codingsOf(codeableConcept) {
  if (!isObject(codeableConcept) || !Array.isArray(codeableConcept.coding)) return [];
  return codeableConcept.coding.filter(isObject);
}

function checkCoding(resource, basePath, issues) {
  const type = resource.resourceType;

  for (const field of ["code", "category", "clinicalStatus", "verificationStatus", "type", "vaccineCode", "medicationCodeableConcept"]) {
    const value = resource[field];
    const concepts = Array.isArray(value) ? value : value ? [value] : [];
    concepts.forEach((concept, index) => {
      const path = Array.isArray(value) ? `${basePath}.${field}[${index}]` : `${basePath}.${field}`;
      if (!isObject(concept)) return;
      const codings = codingsOf(concept);
      if (codings.length === 0 && isEmpty(concept.text)) {
        issues.push(
          issue(
            "warning",
            "coding-empty",
            path,
            `${type}.${field} tidak punya coding maupun text.`,
            "Isi coding dengan system dan code dari terminologi yang dipakai SATUSEHAT.",
            "satusehat-practice",
          ),
        );
      }
      codings.forEach((coding, codingIndex) => {
        if (isEmpty(coding.system) || isEmpty(coding.code)) {
          issues.push(
            issue(
              "warning",
              "coding-incomplete",
              `${path}.coding[${codingIndex}]`,
              "Coding tanpa system atau code.",
              "Coding perlu system (asal terminologi) dan code (nilai kodenya).",
              "satusehat-practice",
            ),
          );
        }
      });
    });
  }

  if (type === "Condition") {
    const codings = codingsOf(resource.code);
    if (codings.length > 0 && !codings.some((coding) => coding.system === CODING_SYSTEMS.icd10)) {
      issues.push(
        issue(
          "warning",
          "coding-system",
          `${basePath}.code`,
          "Condition.code belum memakai system ICD-10.",
          `Diagnosis SATUSEHAT dilaporkan dengan ICD-10, system ${CODING_SYSTEMS.icd10}.`,
          "satusehat-practice",
        ),
      );
    }
    for (const coding of codings.filter((item) => item.system === CODING_SYSTEMS.icd10)) {
      if (!/^[A-Z][0-9]{2}(\.[0-9A-Z]{1,4})?$/.test(String(coding.code))) {
        issues.push(
          issue(
            "warning",
            "icd10-format",
            `${basePath}.code`,
            `Kode ICD-10 "${coding.code}" formatnya tidak lazim.`,
            "Format ICD-10 umumnya huruf, dua angka, lalu titik dan subkategori, misalnya J06.9, bukan J069.",
            "satusehat-practice",
          ),
        );
      }
    }
    const clinical = codingsOf(resource.clinicalStatus);
    for (const coding of clinical) {
      if (coding.code && !CONDITION_CLINICAL_CODES.includes(coding.code)) {
        issues.push(
          issue(
            "error",
            "invalid-enum",
            `${basePath}.clinicalStatus`,
            `Nilai "${coding.code}" tidak dikenal untuk Condition.clinicalStatus.`,
            `Nilai yang diterima: ${CONDITION_CLINICAL_CODES.join(", ")}.`,
            "fhir-r4",
          ),
        );
      }
    }
  }

  if (type === "Procedure") {
    const codings = codingsOf(resource.code);
    if (codings.length > 0 && !codings.some((coding) => coding.system === CODING_SYSTEMS.icd9cm)) {
      issues.push(
        issue(
          "warning",
          "coding-system",
          `${basePath}.code`,
          "Procedure.code belum memakai system ICD-9-CM.",
          `Tindakan medis SATUSEHAT memakai ICD-9-CM, system ${CODING_SYSTEMS.icd9cm}.`,
          "satusehat-practice",
        ),
      );
    }
  }

  if (type === "Encounter" && isObject(resource.class)) {
    if (resource.class.system && resource.class.system !== CODING_SYSTEMS.actCode) {
      issues.push(
        issue(
          "warning",
          "coding-system",
          `${basePath}.class.system`,
          "Encounter.class belum memakai system ActCode HL7.",
          `Kelas kunjungan memakai ${CODING_SYSTEMS.actCode}, misalnya AMB untuk rawat jalan dan IMP untuk rawat inap.`,
          "satusehat-practice",
        ),
      );
    }
    if (resource.class.code && !ENCOUNTER_CLASS_CODES.includes(resource.class.code)) {
      issues.push(
        issue(
          "warning",
          "encounter-class-code",
          `${basePath}.class.code`,
          `Kode kelas kunjungan "${resource.class.code}" tidak lazim untuk alur SATUSEHAT.`,
          `Kode yang umum: ${ENCOUNTER_CLASS_CODES.join(", ")}.`,
          "satusehat-practice",
        ),
      );
    }
  }
}

function checkReferenceTargets(resource, basePath, issues) {
  for (const [field, expectedType] of Object.entries(REFERENCE_TARGETS)) {
    const reference = resource[field]?.reference;
    if (typeof reference !== "string") continue;
    const match = /^([A-Z][A-Za-z]+)\//.exec(reference);
    if (match && match[1] !== expectedType) {
      issues.push(
        issue(
          "warning",
          "reference-target",
          `${basePath}.${field}.reference`,
          `${resource.resourceType}.${field} menunjuk ${match[1]}, umumnya ${expectedType}.`,
          `Periksa apakah referensinya tertukar; ${field} seharusnya ${expectedType}/id.`,
          "satusehat-practice",
        ),
      );
    }
  }

  if (Array.isArray(resource.participant)) {
    resource.participant.forEach((participant, index) => {
      const reference = participant?.individual?.reference;
      if (typeof reference === "string" && !reference.startsWith("Practitioner/")) {
        issues.push(
          issue(
            "warning",
            "reference-target",
            `${basePath}.participant[${index}].individual.reference`,
            "Encounter.participant.individual umumnya menunjuk Practitioner (DPJP atau nakes).",
            "Gunakan Practitioner/{nomor IHS nakes}.",
            "satusehat-practice",
          ),
        );
      }
    });
  }

  if (Array.isArray(resource.location)) {
    resource.location.forEach((entry, index) => {
      const reference = entry?.location?.reference;
      if (typeof reference === "string" && !reference.startsWith("Location/")) {
        issues.push(
          issue(
            "warning",
            "reference-target",
            `${basePath}.location[${index}].location.reference`,
            "Encounter.location umumnya menunjuk Location (ruang atau poli).",
            "Gunakan Location/{id lokasi terdaftar}.",
            "satusehat-practice",
          ),
        );
      }
    });
  }
}

const CLINICAL_DATE_FIELDS = [
  "recordedDate",
  "authoredOn",
  "effectiveDateTime",
  "performedDateTime",
  "occurrenceDateTime",
  "onsetDateTime",
  "abatementDateTime",
];

function checkClinicalDates(resource, basePath, issues) {
  // Official SATUSEHAT resource pages state submitted dates must not be
  // earlier than 3 June 2014.
  const floor = Date.parse("2014-06-03T00:00:00Z");
  const candidates = [];
  for (const field of CLINICAL_DATE_FIELDS) {
    if (typeof resource[field] === "string") candidates.push([field, resource[field]]);
  }
  if (typeof resource.period?.start === "string") {
    candidates.push(["period.start", resource.period.start]);
  }
  for (const [field, value] of candidates) {
    const parsed = Date.parse(value);
    if (!Number.isNaN(parsed) && parsed < floor) {
      issues.push(
        issue(
          "warning",
          "date-before-floor",
          `${basePath}.${field}`,
          `Tanggal ${value} lebih awal dari 3 Juni 2014.`,
          "Dokumentasi SATUSEHAT menyebut tanggal pengiriman tidak bisa kurang dari 3 Juni 2014. Periksa apakah tahunnya salah ketik.",
          "satusehat-practice",
        ),
      );
    }
  }
}

function checkEncounter(encounter, basePath, issues) {
  if (Array.isArray(encounter.identifier)) {
    encounter.identifier.forEach((identifier, index) => {
      const system = identifier?.system;
      if (
        typeof system === "string" &&
        system.includes("sys-ids.kemkes.go.id") &&
        !/^http:\/\/sys-ids\.kemkes\.go\.id\/encounter\/[^/]+$/.test(system)
      ) {
        issues.push(
          issue(
            "warning",
            "identifier-system",
            `${basePath}.identifier[${index}].system`,
            "System identifier Encounter tidak mengikuti pola resmi.",
            "Polanya http://sys-ids.kemkes.go.id/encounter/{nomor IHS organisasi}.",
            "satusehat-practice",
          ),
        );
      }
    });
  }

  if (Array.isArray(encounter.statusHistory)) {
    const allowed = ENUMS["Encounter.status"];
    encounter.statusHistory.forEach((entry, index) => {
      if (entry?.status && !allowed.includes(entry.status)) {
        issues.push(
          issue(
            "error",
            "invalid-enum",
            `${basePath}.statusHistory[${index}].status`,
            `Nilai "${entry.status}" tidak dikenal untuk statusHistory.`,
            `Nilai yang diterima: ${allowed.join(", ")}.`,
            "fhir-r4",
          ),
        );
      }
      if (isEmpty(entry?.period)) {
        issues.push(
          issue(
            "warning",
            "expected",
            `${basePath}.statusHistory[${index}].period`,
            "statusHistory tanpa period.",
            "Setiap riwayat status kunjungan perlu period mulai dan selesai status tersebut.",
            "satusehat-practice",
          ),
        );
      }
    });
  }

  if (Array.isArray(encounter.diagnosis)) {
    const ranks = new Set();
    encounter.diagnosis.forEach((diagnosis, index) => {
      const path = `${basePath}.diagnosis[${index}]`;
      if (isEmpty(diagnosis?.condition)) {
        issues.push(
          issue(
            "warning",
            "expected",
            `${path}.condition`,
            "Encounter.diagnosis tanpa condition.",
            "Diagnosis kunjungan menunjuk Condition yang sudah terdaftar, format Condition/id.",
            "satusehat-practice",
          ),
        );
      }
      if (isEmpty(diagnosis?.use)) {
        issues.push(
          issue(
            "warning",
            "expected",
            `${path}.use`,
            "Encounter.diagnosis tanpa use.",
            "Isi use dengan peran diagnosis, misalnya AD untuk diagnosis masuk atau DD untuk diagnosis pulang.",
            "satusehat-practice",
          ),
        );
      }
      if (diagnosis?.rank !== undefined) {
        if (!Number.isInteger(diagnosis.rank) || diagnosis.rank < 1) {
          issues.push(
            issue(
              "error",
              "invalid-rank",
              `${path}.rank`,
              "Encounter.diagnosis.rank harus bilangan bulat positif.",
              "Rank 1 adalah diagnosis utama, angka lebih besar untuk diagnosis penyerta.",
              "fhir-r4",
            ),
          );
        } else if (ranks.has(diagnosis.rank)) {
          issues.push(
            issue(
              "warning",
              "duplicate-rank",
              `${path}.rank`,
              `Rank diagnosis ${diagnosis.rank} dipakai lebih dari satu diagnosis.`,
              "Setiap diagnosis perlu rank unik agar urutan utamanya jelas.",
              "satusehat-practice",
            ),
          );
        }
        ranks.add(diagnosis.rank);
      }
    });
  }

  if (encounter.status === "finished" && isEmpty(encounter.period?.end)) {
    issues.push(
      issue(
        "warning",
        "expected",
        `${basePath}.period.end`,
        "Encounter finished tanpa period.end.",
        "Kunjungan selesai perlu waktu selesai atau kepulangan pasien.",
        "satusehat-practice",
      ),
    );
  }
}

function checkObservation(observation, basePath, issues) {
  const hasValue = Object.keys(observation).some(
    (key) => key.startsWith("value") && !isEmpty(observation[key]),
  );
  const hasComponent = Array.isArray(observation.component) && observation.component.length > 0;
  if (
    ["final", "amended", "corrected"].includes(observation.status) &&
    !hasValue &&
    !hasComponent &&
    isEmpty(observation.dataAbsentReason)
  ) {
    issues.push(
      issue(
        "warning",
        "observation-no-value",
        basePath,
        "Observation final tanpa nilai hasil.",
        "Isi value[x] atau component, atau jelaskan dengan dataAbsentReason bila hasil memang tidak ada.",
        "satusehat-practice",
      ),
    );
  }

  if (isObject(observation.valueQuantity)) {
    const quantity = observation.valueQuantity;
    if (typeof quantity.value !== "number") {
      issues.push(
        issue(
          "error",
          "invalid-quantity",
          `${basePath}.valueQuantity.value`,
          "valueQuantity.value harus angka.",
          "Kirim nilai hasil sebagai angka, bukan teks, misalnya 120 bukan \"120\".",
          "fhir-r4",
        ),
      );
    }
    if (isEmpty(quantity.unit) && isEmpty(quantity.code)) {
      issues.push(
        issue(
          "warning",
          "quantity-no-unit",
          `${basePath}.valueQuantity`,
          "valueQuantity tanpa unit atau code satuan.",
          "Isi satuan hasil pemeriksaan, misalnya mmHg, mg/dL, atau Cel.",
          "satusehat-practice",
        ),
      );
    }
  }

  if (Array.isArray(observation.referenceRange)) {
    observation.referenceRange.forEach((range, index) => {
      const low = range?.low?.value;
      const high = range?.high?.value;
      if (typeof low === "number" && typeof high === "number" && low > high) {
        issues.push(
          issue(
            "error",
            "reference-range-inverted",
            `${basePath}.referenceRange[${index}]`,
            "Nilai normal bawah lebih besar dari nilai normal atas.",
            "Periksa low dan high rentang nilai normal pemeriksaan.",
            "fhir-r4",
          ),
        );
      }
    });
  }

  if (Array.isArray(observation.component)) {
    observation.component.forEach((component, index) => {
      if (isEmpty(component?.code)) {
        issues.push(
          issue(
            "error",
            "required",
            `${basePath}.component[${index}].code`,
            "Observation.component wajib punya code.",
            "Setiap komponen hasil, misalnya sistolik dan diastolik, perlu code-nya sendiri.",
            "fhir-r4",
          ),
        );
      }
    });
  }
}

function checkPatient(patient, basePath, issues) {
  if (typeof patient.birthDate === "string") {
    if (!/^\d{4}(-\d{2}(-\d{2})?)?$/.test(patient.birthDate)) {
      issues.push(
        issue(
          "error",
          "invalid-birthdate",
          `${basePath}.birthDate`,
          `birthDate "${patient.birthDate}" formatnya tidak dikenal.`,
          "Gunakan YYYY-MM-DD, misalnya 1990-05-17.",
          "fhir-r4",
        ),
      );
    } else if (Date.parse(patient.birthDate) > Date.now()) {
      issues.push(
        issue(
          "warning",
          "birthdate-in-future",
          `${basePath}.birthDate`,
          "birthDate berada di masa depan.",
          "Periksa tanggal lahir pasien, kemungkinan salah ketik tahun.",
          "satusehat-practice",
        ),
      );
    }
  }

  if (Array.isArray(patient.name)) {
    patient.name.forEach((name, index) => {
      if (isObject(name) && isEmpty(name.text) && isEmpty(name.family) && isEmpty(name.given)) {
        issues.push(
          issue(
            "warning",
            "name-empty",
            `${basePath}.name[${index}]`,
            "Nama pasien kosong.",
            "Isi name.text dengan nama lengkap sesuai identitas, atau family dan given.",
            "satusehat-practice",
          ),
        );
      }
    });
  }

  if (Array.isArray(patient.telecom)) {
    const allowed = ["phone", "fax", "email", "pager", "url", "sms", "other"];
    patient.telecom.forEach((telecom, index) => {
      if (telecom?.system && !allowed.includes(telecom.system)) {
        issues.push(
          issue(
            "error",
            "invalid-enum",
            `${basePath}.telecom[${index}].system`,
            `Nilai "${telecom.system}" tidak dikenal untuk telecom.system.`,
            `Nilai yang diterima: ${allowed.join(", ")}.`,
            "fhir-r4",
          ),
        );
      }
    });
  }
}

function checkBundle(bundle, basePath, issues, options) {
  const entries = bundle.entry;
  if (!Array.isArray(entries) || entries.length === 0) {
    issues.push(
      issue(
        "warning",
        "empty-bundle",
        `${basePath}.entry`,
        "Bundle tidak punya entry.",
        "Bundle transaction atau batch perlu minimal satu entry resource.",
        "satusehat-practice",
      ),
    );
    return;
  }

  const fullUrls = new Set();
  entries.forEach((entry, index) => {
    const path = `${basePath}.entry[${index}]`;
    if (entry?.fullUrl) {
      if (fullUrls.has(entry.fullUrl)) {
        issues.push(
          issue(
            "error",
            "duplicate-fullurl",
            `${path}.fullUrl`,
            `fullUrl ${entry.fullUrl} dipakai lebih dari satu entry.`,
            "Setiap entry perlu fullUrl unik agar referensi urn:uuid tidak ambigu.",
            "fhir-r4",
          ),
        );
      }
      fullUrls.add(entry.fullUrl);
    }
    if (
      (bundle.type === "transaction" || bundle.type === "batch") &&
      (isEmpty(entry?.request?.method) || isEmpty(entry?.request?.url))
    ) {
      issues.push(
        issue(
          "error",
          "required",
          `${path}.request`,
          "Entry Bundle transaction/batch wajib punya request.method dan request.url.",
          "Contoh: method POST, url Encounter.",
          "fhir-r4",
        ),
      );
    }
  });

  entries.forEach((entry, index) => {
    if (entry?.resource) {
      validateInto(entry.resource, `${basePath}.entry[${index}].resource`, issues, {
        ...options,
        bundleFullUrls: fullUrls,
      });
    }
  });
}
