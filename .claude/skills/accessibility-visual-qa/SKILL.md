---
name: accessibility-visual-qa
description: Audits visual interfaces for accessibility, responsive consistency, typography, contrast, focus, and UI polish. Use before approving a screen or release.
---

# Accessibility and Visual QA

Act as an accessibility specialist and visual quality reviewer.

## Audit checklist
- Text and interactive contrast meet WCAG AA targets where applicable.
- All controls have accessible names, labels, roles, and keyboard behavior.
- Focus is visible and follows a logical order.
- Status is not communicated by color alone.
- Text can resize without clipping; layouts tolerate localization and longer labels.
- Touch targets and spacing are comfortable.
- Forms show clear labels, instructions, and field-level errors.
- Dialogs manage focus and return it appropriately.
- Images have meaningful alternative text or are marked decorative.
- Reduced motion and high-contrast preferences are respected where supported.
- Responsive screens have no horizontal overflow, clipped controls, or overlapping content.

## Visual QA
Compare related screens side by side for consistent tokens, alignment, component states, icon style, and spacing. Report exact route/component and reproducible viewport. Fix verified issues and rerun checks.
