# Aturan dan sumbernya

Setiap aturan di checker ini punya sumber. Aturan tanpa sumber resmi tidak masuk sebagai error.

## Sumber

- Spesifikasi HL7 FHIR R4: kardinalitas elemen wajib dan value set tertutup. Pelanggaran jadi error, sumber `fhir-r4`.
- Dokumentasi resource SATUSEHAT Kemenkes: elemen bertanda asterik bersifat wajib, tetapi wajib atau tidaknya disesuaikan Panduan Interoperabilitas per use-case. Karena itu elemen tersebut jadi peringatan, sumber `satusehat-practice`, kecuali bila FHIR R4 sendiri sudah mewajibkannya.
- IG ID Core SATUSEHAT masih working draft, dan payload contoh resmi tidak selalu mengirim semua elemen wajib profil. Checker ini tidak menolak payload hanya karena profil.

Rujukan utama:

- Encounter: https://satusehat.kemkes.go.id/platform/docs/id/fhir/resources/encounter/
- Condition: https://satusehat.kemkes.go.id/platform/docs/id/fhir/resources/condition/
- Observation: https://satusehat.kemkes.go.id/platform/docs/id/fhir/resources/observation/
- Procedure: https://satusehat.kemkes.go.id/platform/docs/id/fhir/resources/procedure/
- Daftar respons validasi: https://satusehat.kemkes.go.id/platform/docs/id/api-catalogue/validasi/list-response/
- IG ID Core: https://ig.fhir-indonesia.org/

## Aturan per resource

### Encounter

- `status` dan `class` wajib menurut FHIR R4 dan ditandai wajib di dokumentasi SATUSEHAT.
- `identifier`, `statusHistory`, `location`, `serviceProvider`, `subject`, dan `period` ditandai wajib di dokumentasi SATUSEHAT, jadi peringatan bila kosong karena tergantung use-case dan tahap kunjungan.
- System identifier mengikuti pola `http://sys-ids.kemkes.go.id/encounter/{nomor IHS organisasi}`.
- `class` memakai system ActCode HL7, kode umum AMB, IMP, EMER, HH, VR.
- Setiap `diagnosis` perlu `condition`, `use`, dan `rank` bilangan bulat positif yang unik. Rank 1 adalah diagnosis utama.
- `statusHistory` perlu status yang dikenal dan period.
- Encounter `finished` perlu `period.end`.
- `participant.individual` umumnya Practitioner, `location.location` umumnya Location.

### Condition

- `subject` wajib menurut FHIR R4.
- Diagnosis dilaporkan dengan ICD-10, system `http://hl7.org/fhir/sid/icd-10`, format misalnya J06.9.
- `clinicalStatus` hanya menerima active, recurrence, relapse, inactive, remission, resolved.
- `code`, `encounter`, `clinicalStatus`, dan `category` diharapkan alur SATUSEHAT.

### Observation

- `status` dan `code` wajib menurut FHIR R4.
- `subject`, `encounter`, dan `category` diharapkan, `encounter` ditandai wajib di dokumentasi SATUSEHAT.
- Observation final perlu nilai hasil, component, atau dataAbsentReason.
- `valueQuantity.value` harus angka dan perlu satuan.
- Rentang nilai normal tidak boleh terbalik.
- Setiap component wajib punya code.
- Waktu pemeriksaan diharapkan ada di effectiveDateTime atau effectivePeriod.

### Procedure

- `status`, `code`, dan `subject` wajib menurut FHIR R4.
- Tindakan memakai ICD-9-CM, system `http://hl7.org/fhir/sid/icd-9-cm`.
- `encounter` ditandai wajib di dokumentasi SATUSEHAT, waktu tindakan diharapkan ada.

### Patient dan Practitioner

- Identifier NIK memakai system `https://fhir.kemkes.go.id/id/nik` dengan value 16 digit.
- Nama, jenis kelamin, dan tanggal lahir pasien diharapkan ada.
- birthDate format YYYY-MM-DD dan tidak di masa depan.
- telecom.system hanya menerima nilai FHIR R4.

### Umum

- Format referensi `Resource/id` atau `urn:uuid:` di dalam Bundle, dan referensi urn:uuid harus menunjuk entry yang ada.
- Field referensi yang tertukar tipe resource-nya diberi peringatan, misalnya subject menunjuk Organization.
- Tanggal klinis sebelum 3 Juni 2014 diberi peringatan, mengikuti catatan standar format tanggal di dokumentasi resource SATUSEHAT.
- Tanggal-waktu tanpa zona waktu diberi peringatan.
- Bundle transaction dan batch perlu request.method dan request.url per entry, fullUrl unik.
- id resource mengikuti format id FHIR.

## Batas yang disengaja

Checker ini tidak memvalidasi terminologi ke server, tidak memeriksa keberadaan resource rujukan di platform, dan tidak menggantikan validasi profil ID Core penuh. Ia menangkap kesalahan payload yang bisa diketahui offline sebelum POST.
