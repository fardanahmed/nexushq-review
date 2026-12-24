# Facts that can be checked

What the readers really say, with the exact places. Every number here is in a file of this repository or in a public file linked below.

## Google: 100 % outside, 0.9 % inside

Google's own sample of an invoice, in its toolbox for Document AI (Apache 2.0, the repository is archived):
[toolbox_invoice_test-0.json](https://github.com/googleapis/python-documentai-toolbox/blob/87d2fc160db3d9d5c3306f7e607f148462747aec/tests/unit/resources/0/toolbox_invoice_test-0.json)

| Place                                                        | Text      | Confidence   |
| ------------------------------------------------------------ | --------- | ------------ |
| `entities[0]` (type `vat`), line 4                           | `$140.00` | 1            |
| `entities[0].properties[0]` (type `vat/tax_amount`), line 35 | `$140.00` | 0.0085300114 |

The same text, read once. The outer number belongs to the group, the inner one to the part that was read. In this file all four groups say 1: `entities[0]`, `[19]`, `[20]` and `[21]`. The parts of the other three go from 0.176 to 0.927. A program that looks only at the outer number sees four sure fields.

In this repository: `tests/samples/google-invoice.json`, same places. The reader takes the inner number: `src/lib/readers/google.ts`, test "Google: the outer value says 100 %, the part that was read says 1 %".

This is one sample file. It does not say how often it happens.

## Our demo forms

Six made-up forms, filled in with fonts that look like handwriting (no person wrote on them), read by Tesseract.js 7.0.0 with its English data. `scripts/make-forms.mjs` makes and reads them, `src/demo/forms.json` holds what it read and, in `written`, what is really there.

|                                                                |                                       |
| -------------------------------------------------------------- | ------------------------------------- |
| Fields                                                         | 58, on six forms: 11, 9, 10, 9, 10, 9 |
| Read exactly right                                             | 28                                    |
| Read differently                                               | 26                                    |
| Empty, without a number                                        | 4                                     |
| By font: typewriter, Kalam, Caveat, Homemade Apple (joined up) | 13 of 15, 9 of 16, 6 of 17, 0 of 10   |
| Below 80 %, or without a number                                | 32 fields to check, 4 mistakes pass   |
| Below 90 %, or without a number                                | 42 fields to check, none passes       |

"Exactly right" is strict: "From a friend" instead of "from a friend" counts as wrong. The desk asks for more than the limit does: nothing found, dates that can be read both ways, values that cannot be what the field is for, and spot checks. With the kinds in `src/demo/kinds.ts` and without spot checks it asks for 36 of 58 fields at 80 %, and two of the four mistakes pass (Parcels 29, and Tomds Rivera). At 90 % it is 42, and none passes.

The four empty fields. Tesseract found no word there, so there is no number either:

| Form           | Place in `forms.json` | Field              | Written there                |
| -------------- | --------------------- | ------------------ | ---------------------------- |
| Visitor survey | `forms[1].fields[4]`  | What was missing?  | More places to sit down      |
| Visitor survey | `forms[1].fields[5]`  | Marks from 1 to 10 | 8                            |
| Visitor survey | `forms[1].fields[6]`  | Come again?        | maybe                        |
| Repair ticket  | `forms[5].fields[6]`  | Fault              | Rear brake rubs, chain skips |

The four mistakes that a limit of 80 % lets through:

| Form           | Place                | Field   | Written      | Read         | Confidence |
| -------------- | -------------------- | ------- | ------------ | ------------ | ---------- |
| Delivery note  | `forms[0].fields[3]` | Parcels | 24           | 29           | 0.89       |
| Delivery note  | `forms[0].fields[8]` | Time    | 09:40        | 09:90        | 0.89       |
| Visitor survey | `forms[1].fields[7]` | Age     | 41           | al           | 0.89       |
| Sign-up sheet  | `forms[2].fields[2]` | Name 2  | Tomás Rivera | Tomds Rivera | 0.84       |

These forms are few and our own. They say nothing about how good a reader is on other pages.

## What a reader does not give

| Reader                              | Not there                                                                                                                 | What happens here                                                                                                                  |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Amazon Textract, forms              | The size of the page. One number for a field: there is one on the value and one on every word.                            | Places are shares of the page, so the size is not needed. The lowest number counts.                                                |
| Azure Document Intelligence 3 and 4 | Places in pixels: they are in inches for a PDF. A text for typed values such as `Locale`.                                 | Divided by the page size in the same file. The typed value is shown.                                                               |
| Azure 2.x (Form Recognizer)         | The format of today. Many of Microsoft's samples still have it.                                                           | Refused, with a sentence that says why.                                                                                            |
| Google Document AI                  | Everything that is zero is left out: x, y, the page, the start of a text. A confidence of 0 can look like no confidence.  | Places and pages are filled in. A missing confidence stays "not given".                                                            |
| Tesseract                           | Fields: it knows words and lines. In Tesseract.js also the size of the picture, and it cuts the number to whole percents. | Every word is a field. Places are shown when the picture is there and they fit on it. A larger copy of the picture is not noticed. |
| Plain JSON                          | Whatever was not written                                                                                                  | Shown as "not given". Such a field always goes to a person.                                                                        |

A field that is `null` or empty in the file is shown as "not found" and goes to a person, in every format. A field that the reader leaves out altogether cannot be seen in its answer: write the names that have to be there into the settings of the desk, and it asks for them.
