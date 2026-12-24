# NexusHQ review desk

![A delivery note with one marked date. The question under it: not sure, 03/04/2026, which date is it?](public/og.png)

Your AI reads the document. A person checks only what it wasn't sure about.

A page that opens the answer of a document reader (Amazon Textract, Azure Document Intelligence, Google Document AI, Tesseract, or plain JSON) beside the page it came from. It asks a person only for the fields that need one, keeps a record of every answer, and gives the result back as JSON or CSV. It runs in the browser: no server, no account, nothing is uploaded.

Try it: https://nexushq-review.vercel.app

## Who is asked for what

A field goes to a person when

- the reader is less sure than the limit, or gave no number. A kind of field can have a limit of its own,
- nothing was found there, or the field has to be there and the reader says nothing about it,
- the value cannot be what the field is for (09:90 is no time), if somebody has said what it is for: a date, a time, an amount, a number, a code or an email address,
- it is a date that can be read both ways, such as 03/04/2026,
- somebody marked it for two people: then two different people have to give the same answer,
- it is a spot check: a random share of the sure fields. A reader can be sure and wrong, most of all when the pages change.

A field that still waits is in the download without a value.

## Many filled PDF forms into one table

The engine is there, no page uses it yet. `readForms(files)` reads the form fields in the browser, `toTables(forms)` gives one row for each file, `tableCsv` and `xlsx` write the download. Several kinds of forms get a table each.

It looks at the whole column before it asks. A person is asked when

- a date has two meanings and no other form in the stack settles it: 24/03 in one says how 03/04 is meant,
- an amount has two meanings, 1.234, and the rest of the column doesn't tell,
- the field says one thing and the page shows another,
- one value is no date, or no amount, and at least half of the column is,
- the weekday is wrong: Mon 3 April 2026 is a Friday.

Empty fields are a list: where, and in which files. Dates become 2026-04-03 and amounts 1050.00, everything else stays as it was typed. A cell that waits for an answer is empty in the download, and the last column says why.

A column is called what the form calls the field. If that says nothing, `f1_01[0]` or `Text1`, the words printed left of the field or directly above are taken, for a tick box also those to its right. If it is not clear which words belong to it, the form's own name stays. `names` has the form's own names for all columns.

Several filled forms joined into one PDF give a row each when their pages repeat evenly. Otherwise the file is refused, with a sentence that asks for the single files.

100 forms of 6 fields took 0.7 seconds, and 100 filled forms W-9 (6 pages, 23 fields) 2.6 seconds, in Chromium on one Windows PC.

## Run it

```
pnpm install
pnpm dev            # http://localhost:4321
pnpm test           # readers, limit, review, forms
pnpm build
pnpm test:browser   # needs the build, and: pnpm exec playwright install chromium
```

`node scripts/pictures.mjs` makes the picture above and the PNG icon again, from the built page.

`node scripts/make-forms.mjs` makes the six demo forms again and reads them with Tesseract. The numbers in `FACTS.md` come from the forms as they are, so they change with it.

## Where things are

|                                           |                                                                               |
| ----------------------------------------- | ----------------------------------------------------------------------------- |
| `src/lib/readers/`                        | One file for each reader, all to one shape. What was not given stays `null`.  |
| `src/lib/review.ts`                       | Who is asked, when a field is done, what leaves the desk                      |
| `src/lib/forms.ts`, `table.ts`, `xlsx.ts` | Filled PDF forms, the table with its questions, the Excel file                |
| `src/lib/labels.ts`                       | The words printed beside a field, for forms that give it no real name         |
| `src/lib/threshold.ts`                    | What a limit costs and what it lets through, also for each kind of field      |
| `src/components/ReviewDesk.tsx`           | The desk. Give it a `reading` and pictures, `onChange` tells what people did. |
| `src/styles/desk.css`                     | All colours are named at the top. Amber means doubt and nothing else.         |
| `FACTS.md`                                | What the readers really say, with the exact places                            |

## What it does not do

- Forms: only PDFs with form fields. No scans, no printed PDFs, no password, no forms of Adobe LiveCycle that have no normal fields.
- Forms: the page is compared for text fields, not for lists. A date needs an English month name or numbers. Two digits for a year are read as Excel does: 29 is 2029, 30 is 1930.
- Forms: a wrong name that looks like a name gets through.
- Forms: names are found for some fields only. On the W-9, 13 of the 23 get one and ten keep names such as `f1_03[0]`.
- Forms: joined files are known by their field names. A page added by hand, or forms joined in a way that renames the fields differently, can still be taken for one form.
- Excel drops the zeros of 00417 when it opens a CSV. The .xlsx keeps them.
- No storage: close the tab, and answers that were not downloaded are gone. The viewer warns before that.
- Textract: forms only, not its answers for invoices and identity cards. Azure: not the old 2.x format.
- PDFs: the first 20 pages. TIFF and HEIC pictures only where the browser can show them.
- The names of the people are what they type. This is a record of work, not a proof of who did it.

The typeface is [Atkinson Hyperlegible Next](https://github.com/googlefonts/atkinson-hyperlegible-next) (SIL Open Font License 1.1), served from our own address.
