# Poker Hand Recorder

A clean, tap-only Texas Hold'em hand-history recorder. Everything is a selection — no typing.

## Spec (for Codex)
- Static web app (HTML/CSS/JS, no build step, works offline, mobile-first, installable PWA). Data saved in localStorage; export/import JSON and plain-text hand history.
- Flow for a new hand:
  1. **Setup**: game type (Cash / MTT), table size (2–9 max), blinds & ante as preset chips + stepper (no keyboard needed).
  2. **Stacks**: per seat, pick effective stack in bb via quick buttons (10/15/20/25/30/40/50/75/100/150/200) and +/- stepper.
  3. **Positions**: tap which seat is Hero; positions (UTG…BTN/SB/BB) auto-labelled from table size and button.
  4. **Cards**: a 4×13 card grid picker (suit-colored, already-used cards disabled) for hero hole cards, villain cards (optional), flop/turn/river.
  5. **Actions** per street: tap player → Fold / Check / Call / Bet / Raise / All-in; sizes from preset buttons (⅓, ½, ⅔, pot, 2.5x, 3x, all-in) with stepper fine-tune. Pot and stacks update automatically; next-to-act is auto-advanced.
  6. **Result**: showdown / won / lost, amount auto-computed; optional tags (bluff, hero call, cooler, leak?).
- Hand list: chronological, filter by tag/position/game; tap to replay street by street; delete with confirm.
- Clean minimal UI, dark mode default, large touch targets, Chinese (简体) UI with English toggle.
- Tests for pot/stack/position logic (plain JS with node:test).
