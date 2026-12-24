import { describe, expect, it } from "vitest";
import { wholeBox } from "../crop";
import { newPicture, type Box, type Picture } from "../model";
import { dragFrame, dragUnder, replacedBy, uncropped, withMask } from "./crop";

/** 400 by 200 pixels, shown at half their size with its corner at 100, 100. */
const shape = (own: Partial<Picture> = {}, box: Partial<Box> = {}) =>
  newPicture(
    { src: "data:image/png;base64,AAAA", width: 400, height: 200, ...own },
    { x: 100, y: 100, width: 200, height: 100, ...box },
  );
const boxOf = ({ x, y, width, height }: Box) => [x, y, width, height];

describe("cropping", () => {
  it("cuts a side off and leaves the picture where it was", () => {
    const next = dragFrame(shape(), [1, 0], { x: -50, y: 9 });
    expect(boxOf(next)).toEqual([100, 100, 150, 100]);
    expect(next.picture.crop).toEqual({ x: 0, y: 0, width: 300, height: 200 });
    expect(wholeBox(next)).toEqual(wholeBox(shape()));
    const again = dragFrame(next, [-1, -1], { x: 20, y: 30 });
    expect(boxOf(again)).toEqual([120, 130, 130, 70]);
    expect(wholeBox(again)).toEqual(wholeBox(shape()));
  });

  it("stops at the picture's edge and before nothing is left", () => {
    const small = dragFrame(shape(), [1, 1], { x: -500, y: -500 });
    expect(boxOf(small)).toEqual([100, 100, 16, 16]);
    const back = dragFrame(small, [1, 1], { x: 900, y: 900 });
    expect(boxOf(back)).toEqual([100, 100, 200, 100]);
    expect(back.picture.crop).toBeNull();
  });

  it("keeps a ratio when asked, also at the edge", () => {
    const half = dragFrame(shape(), [1, 1], { x: -100, y: 0 }, true);
    expect(half.width / half.height).toBeCloseTo(2);
    const wide = dragFrame(half, [1, 0], { x: 500, y: 0 }, true);
    expect(boxOf(wide)).toEqual([100, 100, 200, 100]);
  });

  it("moves the picture under its frame, as far as there is picture", () => {
    const next = dragFrame(shape(), [1, 0], { x: -100, y: 0 });
    const moved = dragUnder(next, { x: -30, y: 50 });
    expect(boxOf(moved)).toEqual(boxOf(next));
    expect(moved.picture.crop).toEqual({ x: 60, y: 0, width: 200, height: 200 });
    expect(dragUnder(next, { x: -999, y: 0 }).picture.crop!.x).toBe(200);
    expect(dragUnder(shape(), { x: 9, y: 9 }).picture.crop).toBeNull();
  });

  it("to a circle takes the square in the middle, and stays round", () => {
    const round = withMask(shape(), "circle");
    expect(boxOf(round)).toEqual([150, 100, 100, 100]);
    expect(round.picture.crop).toEqual({ x: 100, y: 0, width: 200, height: 200 });
    const smaller = dragFrame(round, [-1, 0], { x: 40, y: 0 });
    expect(boxOf(smaller)).toEqual([190, 100, 60, 60]);
    expect(boxOf(uncropped(smaller))).toEqual([150, 100, 100, 100]);
    expect(boxOf(uncropped(withMask(smaller, "rounded")))).toEqual([
      100, 100, 200, 100,
    ]);
  });

  it("keeps the crop for another picture of the same ratio only", () => {
    const cropped = dragFrame(shape(), [1, 0], { x: -100, y: 0 });
    const same = replacedBy(cropped, { src: "b", width: 800, height: 400 });
    expect(same.picture.crop).toEqual({ x: 0, y: 0, width: 400, height: 400 });
    expect(boxOf(same)).toEqual(boxOf(cropped));
    const other = replacedBy(cropped, { src: "b", width: 300, height: 600 });
    expect(other.picture.crop).toBeNull();
    expect(boxOf(other)).toEqual([100, 100, 100, 200]);
    const round = replacedBy(withMask(shape(), "circle"), {
      src: "b",
      width: 300,
      height: 600,
    });
    expect(boxOf(round)).toEqual([150, 100, 100, 100]);
    expect(round.picture.crop).toEqual({ x: 0, y: 150, width: 300, height: 300 });
  });
});
