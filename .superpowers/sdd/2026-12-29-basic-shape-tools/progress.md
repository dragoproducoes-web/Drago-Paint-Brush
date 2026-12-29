# SDD ledger — plan: docs/superpowers/plans/2026-12-29-basic-shape-tools.md

Base: main @ 680f05cac97e1617cbcee4d0f0041320b46565e8
Branch: feat/basic-shape-tools

Pre-flight: shape engine consumes the existing DrawingEngine gesture snapshot and preview canvas; UI integration consumes the generic shape API. No independent tasks.

Ruling: Keep shapes as raster outlines, not editable vector objects — this keeps the change small and uses the current shared history; cost if wrong: later vector editing requires a separate document-layer design.
