import { describe, expect, it } from 'vitest';
import { computeFloatingPosition } from '../src/utils/floatingPosition';

const viewport = { viewportWidth: 1000, viewportHeight: 700 };

describe('computeFloatingPosition', () => {
  it('positions bottom-start and bottom-end relative to anchor rect', () => {
    const anchorRect = { top: 40, right: 260, bottom: 64, left: 200 };
    expect(
      computeFloatingPosition({
        anchorRect,
        placement: 'bottom-start',
        offset: 4,
        menuWidth: 200,
        menuHeight: 150,
        ...viewport,
      }),
    ).toEqual({ top: 68, left: 200 });

    expect(
      computeFloatingPosition({
        anchorRect,
        placement: 'bottom-end',
        offset: 4,
        menuWidth: 200,
        menuHeight: 150,
        ...viewport,
      }),
    ).toEqual({ top: 68, left: 60 });
  });

  it('clamps left edge inside margin when sidebar anchor is narrower than menu', () => {
    const anchorRect = { top: 40, right: 170, bottom: 64, left: 150 };
    const pos = computeFloatingPosition({
      anchorRect,
      placement: 'bottom-end',
      offset: 4,
      menuWidth: 240,
      menuHeight: 160,
      ...viewport,
    });
    expect(pos.left).toBe(8);
    expect(pos.top).toBe(68);
  });

  it('flips vertically when bottom space is insufficient', () => {
    const anchorRect = { top: 620, right: 300, bottom: 650, left: 200 };
    const pos = computeFloatingPosition({
      anchorRect,
      placement: 'bottom-start',
      offset: 4,
      menuWidth: 200,
      menuHeight: 180,
      ...viewport,
    });
    expect(pos.top).toBe(436);
  });

  it('prefers above for top-start and flips below when near top edge', () => {
    const nearBottom = { top: 500, right: 300, bottom: 530, left: 200 };
    expect(
      computeFloatingPosition({
        anchorRect: nearBottom,
        placement: 'top-start',
        offset: 6,
        menuWidth: 240,
        menuHeight: 200,
        ...viewport,
      }),
    ).toEqual({ top: 294, left: 200 });

    const nearTop = { top: 40, right: 300, bottom: 70, left: 200 };
    expect(
      computeFloatingPosition({
        anchorRect: nearTop,
        placement: 'top-start',
        offset: 6,
        menuWidth: 240,
        menuHeight: 200,
        ...viewport,
      }),
    ).toEqual({ top: 76, left: 200 });
  });

  it('flips right-start horizontally when overflowing the right viewport edge', () => {
    const anchorRect = { top: 100, right: 980, bottom: 130, left: 940 };
    const pos = computeFloatingPosition({
      anchorRect,
      placement: 'right-start',
      offset: 4,
      menuWidth: 200,
      menuHeight: 160,
      ...viewport,
    });
    expect(pos.left).toBe(736);
    expect(pos.top).toBe(100);
  });

  it('flips and clamps point-anchored context menus near viewport edges', () => {
    expect(
      computeFloatingPosition({
        anchorPoint: { x: 960, y: 660 },
        menuWidth: 200,
        menuHeight: 220,
        ...viewport,
      }),
    ).toEqual({ left: 760, top: 440 });
  });

  it('clamps oversized menus to the viewport margin', () => {
    const pos = computeFloatingPosition({
      anchorPoint: { x: 50, y: 50 },
      menuWidth: 1200,
      menuHeight: 900,
      ...viewport,
    });
    expect(pos).toEqual({ left: 8, top: 8 });
  });
});
