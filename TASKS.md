# LitSift2 Implementation Checklist

# LitSift2 Implementation Checklist

## Current Task: Per-Cell Evidence Quotes

- [ ] Update structured extraction output to request an `_evidence` map keyed by grid column name, with one quote per populated cell.
- [ ] Keep extraction validation lightweight to observe model behavior; require only the expected evidence object shape, without strict document quote matching.
- [ ] Store each cell's quote in its own provenance anchor and remove row-level quote provenance/fallbacks from grid extraction, insertion, and readers.
- [ ] Preserve, clear, or discard cell evidence consistently when grid rows/cells are split, merged, or edited.
- [x] Verify type checking and production build; inspect extraction output and per-cell navigation behavior.
- [x] Show the selected cell's quote in a dismissible, scrollable three-line pill centered along the bottom of the reader area; preserve source navigation.

