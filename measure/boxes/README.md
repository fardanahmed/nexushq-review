# Where is the word?

One word on nine pages. The writing never changes, only how the file says the page is to be shown: turned, cropped, with another corner, with another unit. Four libraries say where the word is. PDFium, the engine of Chrome, draws the page, and the real place is measured on that picture.

What most code does is divide the place by the size of the page. This is how far that is off, in hundredths of the page, 25 December 2026:

| Page                | PDF.js               | PyMuPDF              | pdfplumber          | pypdf               |
| ------------------- | -------------------- | -------------------- | ------------------- | ------------------- |
| plain               | right                | right                | right               | right               |
| turned 90           | 52 % left, 35 % up   | 52 % left, 7 % down  | right               | 43 % left, 4 % up   |
| turned 180          | 39 % left, 48 % up   | 39 % left, 47 % up   | right               | 39 % left, 47 % up  |
| turned 270          | 5 % left, 75 % up    | 5 % left, 33 % up    | right               | 4 % right, 44 % up  |
| cropped             | 12 % right, 13 % up  | right                | 6 % right, 1 % down | 6 % right, 1 % down |
| cropped, turned 90  | 49 % left, 49 % up   | 58 % left, 12 % down | 1 % left, 6 % down  | 44 % left, 2 % down |
| cropped, turned 270 | 101 % up             | 8 % left, 40 % up    | 1 % right, 6 % up   | 5 % right, 50 % up  |
| corner is not 0, 0  | 17 % left, 6 % down  | right                | 17 % left, 6 % down | 17 % left, 6 % down |
| unit is 2           | 15 % left, 37 % down | right                | right               | right               |

Every library has a right way, and with it all 36 places are right. `boxes.py` has them for Python, `pdfjs.mjs` for PDF.js. `on_page()` works from the plain numbers in the file and needs no library.

```bash
pnpm install                       # in the repository, for PDF.js
pip install -r requirements.txt
python boxes.py                    # makes the pages, prints the table, stops with an error if a right way is wrong
```

Measured with PDF.js 6.5.438, PyMuPDF 2.3, pdfplumber 0.11.11 and pypdf 7.4.2.

- The size of the page is what each library calls it: the viewport in PDF.js, `page.rect` in PyMuPDF, `page.width` and `page.height` in pdfplumber, the media box in pypdf.
- For pypdf it is the rectangle of a link around the word. Form fields and comments keep theirs in the same way.
- "right" means that the box holds the whole word, with 0.6 hundredths of the page to spare.
- Not measured: Amazon Textract, Azure and Google. They need an account.
