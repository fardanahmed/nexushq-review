# Where these files come from

`scripts/samples.mjs` cut the originals down to the parts the readers look at. No value was changed.

| File | From | Licence |
|---|---|---|
| `textract-intake.json` | aws-samples/amazon-textract-response-parser, `src-python/tests/data/patient_intake_form_sample.json` | Apache 2.0 |
| `azure-invoice.json` | Azure/azure-rest-api-specs, `DocumentIntelligence/examples/2024-11-30/GetAnalyzeDocumentResult.json` | MIT |
| `azure-old.json` | Azure-Samples/document-intelligence-code-samples, `Data/invoice/sample-invoice-output.json` | MIT |
| `google-invoice.json` | googleapis/python-documentai-toolbox, `tests/unit/resources/0/toolbox_invoice_test-0.json` | Apache 2.0 |
| `google-form.json` | googleapis/python-documentai-toolbox, `tests/unit/resources/form_parser/pretrained-form-parser-v1.0-2020-09-23_full-output.json` | Apache 2.0 |
| `tesseract.json`, `tesseract.tsv` | our own: what Tesseract read on the made-up delivery note, `scripts/make-forms.mjs` | |
| `fw9.pdf` | irs.gov/pub/irs-pdf/fw9.pdf, the empty form W-9 of March 2024, the whole file | public domain, a work of the US government |
| `grants/` | our own: six made-up grant applications, `scripts/make-grants.mjs` | |
| `locked.pdf` | our own: a made-up order form with a password | |

The people and companies in them are made up by those who published them.
