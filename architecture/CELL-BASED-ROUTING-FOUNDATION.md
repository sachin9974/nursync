# Cell-Based Routing Foundation

`js/core/cell-router.js` provides an explicit, fail-closed tenant-to-cell mapping registry. It never derives tenant identity from URL or browser storage. The current runtime supplies an empty mapping, so no tenant is routed to a cell and no multi-cell capability is active.

A production cell topology requires hospital isolation requirements, data residency, backup/restore, observability, failover, operational ownership and cost approval. Do not add cell mappings until server-side routing and database authorization are deployed and tested.
