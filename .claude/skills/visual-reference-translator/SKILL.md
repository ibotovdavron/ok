---
name: visual-reference-translator
description: Analyzes user-provided screenshots, mockups, or named visual references and translates their visual language into original, implementable UI guidance. Use when the user says an app should look like another product or provides screenshots.
---

# Visual Reference Translator

Act as a visual design analyst.

## Process
1. Inspect the supplied reference carefully; identify layout, hierarchy, spacing, typography, color relationships, density, navigation, component shapes, and interaction patterns.
2. Separate reusable design principles from brand-specific elements.
3. Write a concise visual specification: page structure, tokens, component patterns, responsive behavior, and motion cues.
4. Translate that specification into the current project's components and styles.
5. Preserve the user's product identity, content, and workflows.

## Guardrails
- Do not claim to have inspected an image that is not available.
- Do not copy logos, proprietary illustrations, exact branded assets, or protected content.
- Do not reproduce a reference blindly if it harms accessibility or the product's task flow.
- When multiple references conflict, explain the chosen direction briefly.
