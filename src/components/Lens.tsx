import type { Box } from '../lib/readers/shape.ts';

export type Picture = { src: string; width: number; height: number };

/**
 * The part of the page where a field stands, as large as there is room. The words are said beside it, so it has no text of its own.
 * Its height decides the size. Where the lens is wider than its part, more of the page is seen on the right.
 */
export function Lens({ picture, box }: { picture: Picture; box: Box }) {
  const [x, y] = [Math.max(0, box.x - 0.01), Math.max(0, box.y - 0.006)];
  const [w, h] = [Math.min(1 - x, box.w + 0.02), Math.min(1 - y, box.h + 0.012)];
  return (
    <span className="lens" style={{ aspectRatio: `${w * picture.width} / ${h * picture.height}` }}>
      <img
        src={picture.src}
        alt=""
        style={{
          height: `${100 / h}%`,
          transform: `translate(${-x * 100}%, ${-y * 100}%)`,
          // Where the middle of the part stands after the shift. Around it the picture grows under the mouse.
          transformOrigin: `${(w / 2) * 100}% ${(h / 2) * 100}%`,
        }}
      />
    </span>
  );
}
