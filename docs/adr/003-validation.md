# ADR-003: Validate input with zod at the boundary

**Status:** accepted · 2026-12-15

## Decision

Every external input (request bodies, query parameters, form data) is parsed with a zod schema from `lib/validation/` before it reaches the repository layer. Invalid input returns HTTP `400` with `{ error: "invalid_input", issues }` where `issues` is zod's issue list.

## Why

- One consistent error shape for the UI and tests.
- The repository layer can trust its inputs.

## How the reviewer checks it

A route that reads input without a zod schema, or that returns a different error shape for bad input, is a finding.
