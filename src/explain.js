// Explain a SATUSEHAT OperationOutcome response in plain Indonesian.
//
// The platform rejection text changes between releases, so this explainer
// works from stable signals only: severity, issue code, the RuleNumber when
// present, and well-known message patterns. It never claims to know the full
// rule dictionary; the official list stays the reference.

const PATTERNS = [
  {
    test: /duplicate/i,
    title: "Resource duplikat",
    hint: "Resource dengan identifier yang sama sudah terdaftar. Cari dulu resource yang ada (GET berdasarkan identifier), lalu pakai id-nya atau update, jangan POST ulang.",
  },
  {
    test: /code not found|not in.*value ?set|invalid code/i,
    title: "Kode terminologi tidak dikenal",
    hint: "Kode atau system coding tidak ada di value set SATUSEHAT. Periksa system dan code, misalnya ICD-10 untuk Condition dan LOINC untuk Observation, ke dokumentasi terminologi SATUSEHAT.",
  },
  {
    test: /is required|mandatory|cannot be empty|missing/i,
    title: "Field wajib kosong",
    hint: "Ada elemen wajib yang belum dikirim. Path field biasanya disebut di pesan; lengkapi field itu lalu kirim ulang.",
  },
  {
    test: /could not be resolved|not found.*reference|reference.*not found/i,
    title: "Referensi tidak ditemukan",
    hint: "Resource yang dirujuk belum terdaftar di SATUSEHAT. Daftarkan dulu resource prasyaratnya, misalnya Encounter sebelum Observation, lalu pakai id hasil pendaftaran.",
  },
  {
    test: /date|time/i,
    title: "Format tanggal-waktu ditolak",
    hint: "Periksa format tanggal-waktu dan zona waktunya. Tulis lengkap dengan offset, misalnya 2026-12-21T09:00:00+07:00.",
  },
  {
    test: /nik/i,
    title: "NIK ditolak",
    hint: "Periksa NIK 16 digit dan pastikan identifier memakai system https://fhir.kemkes.go.id/id/nik.",
  },
];

const OFFICIAL_REFERENCE =
  "https://satusehat.kemkes.go.id/platform/docs/id/api-catalogue/validasi/list-response/";

/**
 * Turn an OperationOutcome into readable explanations.
 * Returns { summary, items: [{ severity, code, ruleNumber, title, hint, diagnostics }] }.
 */
export function explainOperationOutcome(outcome) {
  if (!outcome || outcome.resourceType !== "OperationOutcome" || !Array.isArray(outcome.issue)) {
    return {
      summary: "Bukan OperationOutcome yang dikenal.",
      items: [],
      reference: OFFICIAL_REFERENCE,
    };
  }

  const items = outcome.issue.map((entry) => {
    const diagnostics = entry.diagnostics ?? entry.details?.text ?? "";
    const ruleMatch = /RuleNumber[:\s]*([0-9]+)/i.exec(diagnostics);
    const pattern = PATTERNS.find((candidate) => candidate.test.test(diagnostics));
    return {
      severity: entry.severity ?? "error",
      code: entry.code ?? null,
      ruleNumber: ruleMatch ? ruleMatch[1] : null,
      title: pattern?.title ?? "Penolakan belum dikenal pola-nya",
      hint:
        pattern?.hint ??
        "Baca diagnostics apa adanya, lalu cocokkan RuleNumber-nya ke daftar resmi SATUSEHAT.",
      diagnostics,
    };
  });

  const errors = items.filter((item) => item.severity === "error" || item.severity === "fatal");
  return {
    summary:
      errors.length > 0
        ? `SATUSEHAT menolak payload dengan ${errors.length} error.`
        : "Tidak ada error, hanya peringatan atau informasi.",
    items,
    reference: OFFICIAL_REFERENCE,
  };
}
