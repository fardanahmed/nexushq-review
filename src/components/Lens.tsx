import type { Box } from '../lib/readers/shape.ts';

export type Picture = { src: string; width: number; height: number };

/** The part of the page where a field stands, as large as there is room. The words are said beside it, so it has no text of its own. */
export function Lens({ picture, box }: { picture: Picture; box: Box }) {
  const [x, y] = [Math.max(0, box.x - 0.01), Math.max(0, box.y - 0.006)];
  const [w, h] = [Math.min(1 - x, box.w + 0.02), Math.min(1 - y, box.h + 0.012)];
  return (
    <span className="lens" style={{ aspectRatio: `${w * picture.width} / ${h * picture.height}` }}>
      <img
        src={picture.src}
        alt=""
        style={{ width: `${100 / w}%`, height: `${100 / h}%`, left: `${(-x / w) * 100}%`, top: `${(-y / h) * 100}%` }}
      />
    </span>
  );
}
