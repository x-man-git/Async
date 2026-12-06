# Vendor notice: open-claude-ui (CDS)

This directory vendors design tokens and motion presets from
[open-claude-ui](https://github.com/Caho1/open-claude-ui) (MIT).

- Source of truth in that project: `AGENTS.md` (+ `CLAUDE.md` pointer)
- Files here:
  - `cds-theme.css` ← `code-examples/cds-theme.css`
  - Motion preset constants are re-exported from `src/styles/cdsMotionPresets.ts`
    as plain objects (no Framer Motion / proprietary font or audio binaries)

Do **not** copy proprietary Claude fonts, audio, or Anthropic-owned assets.
Only MIT-licensed clean-room tokens / component APIs from open-claude-ui.
