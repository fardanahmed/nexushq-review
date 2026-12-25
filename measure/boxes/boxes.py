"""One word on a page, and where four libraries say it is. python boxes.py

PDFium, the engine of Chrome, draws the page. The word is the only red thing on it, so its real place can be measured.
Every place is a share of the page as people see it: left, top, right, bottom, from 0 to 1."""
import io, json, pathlib, subprocess, sys, tempfile
import numpy, pdfplumber, pikepdf, pymupdf, pypdf, pypdfium2

WORD = 'INV-4711'
CROP = [60, 90, 560, 800]
# The page, and what is changed in the file. The writing on it never changes.
PAGES = {
    'plain': {},
    'turned 90': {'Rotate': 90},
    'turned 180': {'Rotate': 180},
    'turned 270': {'Rotate': 270},
    'cropped': {'CropBox': CROP},
    'cropped, turned 90': {'CropBox': CROP, 'Rotate': 90},
    'cropped, turned 270': {'CropBox': CROP, 'Rotate': 270},
    'corner is not 0, 0': {'MediaBox': [-100, -50, 495, 792]},
    'unit is 2': {'UserUnit': 2},
}


def on_page(rect, crop, turn):
    """A rectangle as it stands in the file (points, counted from the bottom left), as shares of the page people see."""
    left, bottom, right, top = map(float, crop)
    corners = [((float(x) - left) / (right - left), (top - float(y)) / (top - bottom)) for x, y in (rect[:2], rect[2:])]
    turned = [{0: (x, y), 90: (1 - y, x), 180: (1 - x, 1 - y), 270: (y, 1 - x)}[turn % 360] for x, y in corners]
    xs, ys = zip(*turned)
    return [min(xs), min(ys), max(xs), max(ys)]


def divided(box, width, height):
    """What most code does: divide by the size of the page."""
    return [box[0] / width, box[1] / height, box[2] / width, box[3] / height]


def make(folder):
    doc = pymupdf.open()
    page = doc.new_page(width=595, height=842)
    page.insert_text((130, 230), WORD, fontsize=24, color=(1, 0, 0))
    page.insert_link({'kind': pymupdf.LINK_URI, 'from': pymupdf.Rect(page.get_text('words')[0][:4]), 'uri': 'https://example.com'})
    plain = doc.tobytes()
    for name, change in PAGES.items():
        with pikepdf.open(io.BytesIO(plain)) as pdf:
            for key, value in change.items():
                pdf.pages[0].obj['/' + key] = pikepdf.Array(value) if isinstance(value, list) else value
            pdf.save(folder / f'{name}.pdf')


def draw(path):
    with pypdfium2.PdfDocument(path) as pdf:
        return pdf[0].render(scale=4, rev_byteorder=True).to_numpy()[:, :, :3].astype(int)


def seen(picture):
    ys, xs = numpy.nonzero(picture[:, :, 0] - picture[:, :, 1] > 100)
    height, width = picture.shape[:2]
    return [xs.min() / width, ys.min() / height, (xs.max() + 1) / width, (ys.max() + 1) / height]


def with_pymupdf(path):
    with pymupdf.open(path) as pdf:
        page = pdf[0]
        box = pymupdf.Rect(page.get_text('words')[0][:4])
        size = page.rect.width, page.rect.height
        return divided(box, *size), divided(box * page.rotation_matrix, *size)


def with_pdfplumber(path):
    with pdfplumber.open(path) as pdf:
        page = pdf.pages[0]
        word = page.extract_words()[0]
        box = [word['x0'], word['top'], word['x1'], word['bottom']]
        # The word is turned already, but it is counted on the whole sheet. So the crop goes on the same sheet.
        x, y = page.bbox[:2]
        whole = divided([box[0] - x, box[1] - y, box[2] - x, box[3] - y], page.width, page.height)
        media, crop = page.page_obj.mediabox, page.page_obj.cropbox
        a, b, c, d = on_page(crop, media, page.rotation)
        inside = [(whole[0] - a) / (c - a), (whole[1] - b) / (d - b), (whole[2] - a) / (c - a), (whole[3] - b) / (d - b)]
        return divided(box, page.width, page.height), inside


def with_pypdf(path):
    """The rectangle of a link. Form fields and comments keep theirs in the same way."""
    page = pypdf.PdfReader(path).pages[0]
    x0, y0, x1, y1 = map(float, page['/Annots'][0].get_object()['/Rect'])
    width, height = float(page.mediabox.width), float(page.mediabox.height)
    return divided([x0, height - y1, x1, height - y0], width, height), on_page([x0, y0, x1, y1], page.cropbox, page.rotation)


def holds(box, real, slack=0.006):
    return box[0] <= real[0] + slack and box[1] <= real[1] + slack and box[2] >= real[2] - slack and box[3] >= real[3] - slack


def words(box, real):
    if holds(box, real):
        return 'right'
    x, y = ((box[i] + box[i + 2] - real[i] - real[i + 2]) * 50 for i in (0, 1))
    return ', '.join(f'{abs(n):.0f} % {way[int(n > 0)]}' for n, way in ((x, ('left', 'right')), (y, ('up', 'down'))) if abs(n) >= 0.5)


if __name__ == '__main__':
    here = pathlib.Path(__file__).parent
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as folder:
        folder = pathlib.Path(folder)
        make(folder)
        js = json.loads(subprocess.run(['node', here / 'pdfjs.mjs', folder], capture_output=True, text=True, check=True).stdout)
        rows, wrong = [], []
        for name in PAGES:
            path = str(folder / f'{name}.pdf')
            picture = draw(path)
            real = seen(picture)
            found = {'PDF.js': js[name], 'PyMuPDF': with_pymupdf(path), 'pdfplumber': with_pdfplumber(path), 'pypdf': with_pypdf(path)}
            rows.append([name, *(words(guess, real) for guess, _ in found.values())])
            wrong += [f'{name}, {library}: {box} and not {real}' for library, (_, box) in found.items() if not holds(box, real)]
    print('| Page | ' + ' | '.join(found) + ' |\n|' + '---|' * (len(found) + 1))
    print('\n'.join('| ' + ' | '.join(row) + ' |' for row in rows))
    print('\nWith the right way for each library:', '\n'.join(wrong) or f'all {len(PAGES) * len(found)} right')
    sys.exit(bool(wrong))
