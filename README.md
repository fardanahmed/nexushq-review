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

## Run it

```
pnpm install
pnpm dev            # http://localhost:4321
pnpm test           # readers, limit, review
ARTICLES_UNTIL=2100-01-01 pnpm build   # with the articles whose date is still to come
pnpm test:browser   # needs that build, and: pnpm exec playwright install chromium
```

`node scripts/pictures.mjs` makes the picture above and the PNG icon again, from the built page.

`node scripts/make-forms.mjs` makes the six demo forms again and reads them with Tesseract. The numbers in `FACTS.md` come from the forms as they are, so they change with it.

## Where things are

|                                 |                                                                               |
| ------------------------------- | ----------------------------------------------------------------------------- |
| `src/lib/readers/`              | One file for each reader, all to one shape. What was not given stays `null`.  |
| `src/lib/review.ts`             | Who is asked, when a field is done, what leaves the desk                      |
| `src/lib/threshold.ts`          | What a limit costs and what it lets through, also for each kind of field      |
| `src/components/ReviewDesk.tsx` | The desk. Give it a `reading` and pictures, `onChange` tells what people did. |
| `src/content/articles/`         | One file for each article. It appears on its date.                            |
| `src/styles/desk.css`           | All colours are named at the top. Amber means doubt and nothing else.         |
| `FACTS.md`                      | What the readers really say, with the exact places                            |

## What it does not do

- No storage: close the tab, and answers that were not downloaded are gone. The viewer warns before that.
- Textract: forms only, not its answers for invoices and identity cards. Azure: not the old 2.x format.
- PDFs: the first 20 pages. TIFF and HEIC pictures only where the browser can show them.
- The names of the people are what they type. This is a record of work, not a proof of who did it.

The typeface is [Atkinson Hyperlegible Next](https://github.com/googlefonts/atkinson-hyperlegible-next) (SIL Open Font License 1.1), served from our own address.
