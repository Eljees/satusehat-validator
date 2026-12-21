#!/usr/bin/env node
import { readFile } from "node:fs/promises";
import { explainOperationOutcome, validateResource } from "../src/index.js";

const args = process.argv.slice(2);
const jsonOutput = args.includes("--json");
const explainMode = args.includes("--explain");
const files = args.filter((arg) => !arg.startsWith("--"));

if (files.length === 0 || args.includes("--help")) {
  console.log(`satusehat-validator: periksa payload FHIR SATUSEHAT sebelum dikirim.

Pakai:
  satusehat-validator <file.json> [file-lain.json]
  satusehat-validator --json <file.json>
  satusehat-validator --explain <operation-outcome.json>

Keluar dengan kode 1 bila ada error, 0 bila bersih atau hanya peringatan.`);
  process.exit(files.length === 0 && !args.includes("--help") ? 1 : 0);
}

let exitCode = 0;
const report = [];

for (const file of files) {
  let payload;
  try {
    payload = JSON.parse(await readFile(file, "utf8"));
  } catch (error) {
    exitCode = 1;
    report.push({ file, error: `Tidak bisa membaca JSON: ${error.message}` });
    continue;
  }

  if (explainMode || payload?.resourceType === "OperationOutcome") {
    report.push({ file, explanation: explainOperationOutcome(payload) });
    continue;
  }

  const issues = validateResource(payload);
  if (issues.some((item) => item.severity === "error")) exitCode = 1;
  report.push({ file, issues });
}

if (jsonOutput) {
  console.log(JSON.stringify(report, null, 2));
} else {
  for (const entry of report) {
    console.log(entry.file);
    if (entry.error) {
      console.log(`  ERROR ${entry.error}`);
    } else if (entry.explanation) {
      console.log(`  ${entry.explanation.summary}`);
      for (const item of entry.explanation.items) {
        const rule = item.ruleNumber ? ` (RuleNumber ${item.ruleNumber})` : "";
        console.log(`  [${item.severity}] ${item.title}${rule}`);
        console.log(`    ${item.diagnostics}`);
        console.log(`    Perbaikan: ${item.hint}`);
      }
      console.log(`  Rujukan resmi: ${entry.explanation.reference}`);
    } else if (entry.issues.length === 0) {
      console.log("  Bersih. Tidak ada masalah yang ditemukan checker ini.");
    } else {
      for (const item of entry.issues) {
        console.log(`  [${item.severity}] ${item.path}: ${item.message}`);
        console.log(`    Perbaikan: ${item.hint}`);
      }
    }
  }
}

process.exit(exitCode);
