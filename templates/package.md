# Kitchen package: <product> · <init | stage>

<!-- kitchen-package: 1 -->

Import in Claude Code, in the product repository: `/kitchen:init <path to this file>`, then `/kitchen:run`.

Each file below is a whole file. A block is a `## File: <path>` heading and a fence of four backticks, so the files may contain ordinary code blocks. Allowed paths: `docs/roadmap.md`, `docs/product.md`, `docs/stages/<stage>/plan.md`.

## File: docs/product.md

````markdown
# Product: <product>

...
````

## File: docs/roadmap.md

````markdown
# Roadmap: <product>

...
````

## File: docs/stages/<stage>/plan.md

````markdown
# Plan: <product> · <stage>

...
````
