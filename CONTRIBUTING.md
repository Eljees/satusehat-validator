# Contributing

Terima kasih sudah mau membantu. Alat ini kecil dan sengaja dijaga tetap kecil: pemeriksaan offline yang cepat dibaca tim SIMRS Indonesia.

## Aturan main

- Setiap aturan validasi baru wajib menyebut sumbernya: spesifikasi HL7 FHIR R4, dokumentasi resmi SATUSEHAT Kemenkes, atau IG ID Core. Tulis sumbernya di pull request.
- Aturan dari pengalaman lapangan tanpa sumber resmi ditandai `satusehat-practice` dan levelnya peringatan, bukan error.
- Setiap aturan baru datang dengan test di `test/` dan, bila berguna, contoh payload fiktif di `examples/`.
- Jangan pernah memasukkan data pasien, NIK asli, kredensial, atau payload produksi ke issue, contoh, atau test. Semua contoh harus fiktif.
- Kode dan nama file full English. Pesan untuk pengguna boleh bahasa Indonesia sederhana.
- Tanpa dependensi runtime baru kecuali ada alasan kuat yang dibahas di issue dulu.

## Cara mulai

1. Cari issue berlabel `good first issue`, atau buka issue untuk aturan resource yang belum dicakup.
2. Jalankan `npm test` sebelum dan sesudah perubahan.
3. Buka pull request kecil yang fokus pada satu aturan atau satu resource.

## Good first issue yang dicari

- Aturan field wajib dan enum untuk resource use-case berikutnya, dengan sumber resmi.
- Contoh payload fiktif valid dan tidak valid per resource.
- Pola penolakan OperationOutcome yang sering ditemui di lapangan, tanpa data asli.
- Perbaikan kalimat hint agar lebih mudah dipahami tim SIMRS.
