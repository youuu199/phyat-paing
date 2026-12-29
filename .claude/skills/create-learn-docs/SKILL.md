---
name: create-learn-docs
description: >-
  Generates a structured `learn/` folder containing code-grounded study guides,
  architecture diagrams, walkthroughs, debugging lessons, and exercises for any
  repository in the user's requested language (including Burmese/Myanmar and
  English). Use this skill whenever the user asks to create a learn folder,
  study notes, onboarding docs, architecture guides, or markdown files explaining
  everything to learn from a codebase.
---

# Create Learn Docs Skill

Generate a practical, accurate, code-grounded `learn/` curriculum from the
actual repository so developers can study how the project works end-to-end.

## Phase 1: Codebase Discovery (Read-Only)

Inspect the repository before writing any documentation:

1. List the directory layout (excluding `node_modules`, `.git`, build outputs).
2. Read package/config manifests (`package.json`, `tsconfig.json`, `vite.config.*`,
   deploy files like `render.yaml` / `vercel.json` / `Dockerfile`, `.env.example`,
   `.gitignore`).
3. Read entry points and core modules:
   - Backend: server bootstrap, middleware pipeline, routes, controllers, models,
     external service clients, background jobs, logging, error handling.
   - Frontend: app shell, router, context/state stores, API client wrapper, custom
     hooks, key UI/feature pages, build optimization config.
4. Ground every explanation in **real files currently in the repository**.
   - Never describe deleted, planned, or imagined features as current behavior.
   - Note any known architectural evolution briefly only if helpful (clearly marked
     as historical context).
5. **Security rule:** Never read or copy real credentials, tokens, passwords, or
   connection strings from `.env` files into generated docs. Reference only variable
   names from `.env.example`.

## Phase 2: Curriculum Design

Create a `learn/` directory at the repository root with a `README.md` index plus
numbered topic chapters tailored to the project's actual stack (typically 6–8
chapters):

```text
learn/
├── README.md                              # Overview, stack table, study roadmap, links
├── 01-architecture-and-project-structure.md
├── 02-backend-express-and-api-design.md   # Or project's backend framework
├── 03-database-and-data-modeling.md       # Schema, indexes, queries/aggregations
├── 04-authentication-and-security.md      # Auth, RBAC/isolation, hardening
├── 05-core-pipeline-and-integrations.md   # AI, storage, payments, external APIs
├── 06-frontend-and-state-management.md    # UI architecture, hooks, state, bundling
├── 07-devops-environment-and-debugging.md # Env, deploy, real troubleshooting lessons
└── 08-exercises-and-interview-prep.md     # Hands-on tasks + interview Q&A
```

Adapt chapter titles to match the project's real stack (e.g., omit frontend for
CLI/API-only repos; add testing/CI or queues/workers if present).

## Phase 3: Authoring & Language Rules

1. **Language:** Write explanations in the language requested by the user (e.g.,
   Burmese/Myanmar Unicode, English, etc.). When writing in a non-English
   language, keep code snippets, file paths, package names, env var names, and
   standard technical terms in English for clarity and searchability.
2. **Chapter Template:** Structure each numbered chapter consistently:
   - **Title & Learning Goals** (3–5 bullet takeaways)
   - **Diagram** (Mermaid `flowchart`/`sequenceDiagram` or ASCII diagram)
   - **Code Walkthrough** referencing real file paths (e.g., `server/src/app.js`)
     with short, accurate snippets
   - **Why This Design? / Anti-Patterns Avoided** (trade-offs, gotchas, common bugs)
   - **Review Questions / Mini Practice** (2–4 concise items)
3. **Mermaid Safety:** Quote every node label containing parentheses, brackets,
   colons, or slashes (e.g., `A["Express API (Port 5000)"]`). Avoid HTML tags in
   labels. Stick to `flowchart`, `sequenceDiagram`, `stateDiagram-v2`,
   `classDiagram`, or `erDiagram`.
4. **Actionable Tone:** Prefer concrete examples from the codebase over generic
   textbook definitions.

## Phase 4: Verification Checklist

Before finishing, verify all of the following:

1. **Files exist:** List `learn/` and confirm `README.md` plus all planned chapters
   were written.
2. **Links resolve:** Every relative link inside `learn/README.md` points to an
   existing file in `learn/`.
3. **Paths accurate:** Every repository file path cited in `learn/*.md` exists in
   the codebase.
4. **No secret leaks:** Search `learn/` to confirm no actual API keys, secrets,
   passwords, or private connection strings from `.env` were copied in.
5. **Valid diagrams:** Check Mermaid blocks for unquoted special characters in
   node labels.
