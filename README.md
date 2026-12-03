# Poker Hand Recorder

A clean, tap-only Texas Hold'em hand-history recorder. Everything is a selection — no typing.

## 本地使用 / Run locally

直接用浏览器打开 `index.html` 即可记牌和回放，无需安装依赖或构建。如需 PWA 安装和稳定的浏览器存储，请在仓库根目录运行以下命令。

Open `index.html` directly to record and replay hands without a build or dependencies. For PWA installation and stable browser storage, run the following command from the repository root.

```sh
python3 -m http.server 3000
```

访问 [http://localhost:3000/](http://localhost:3000/)。在 HTTPS 网站或本机 `localhost` 上首次成功加载后，应用可离线使用。支持安装的浏览器可以点击页面上的「安装」或使用浏览器菜单。iPhone 可通过 Safari 的「分享」→「添加到主屏幕」安装。

Visit [http://localhost:3000/](http://localhost:3000/). After the first successful load over HTTPS or on `localhost`, the app works offline. Use the page's **Install** button or your browser's install menu. On iPhone, use Safari's **Share** → **Add to Home Screen**.

牌谱保存在当前浏览器的 `localStorage`。在牌谱页导出 JSON 或纯文本文件，可备份及导入到其他浏览器或网址。分享纯文本时，请保留其中的牌谱数据行以便重新导入。直接打开文件时，存储是否可用取决于浏览器的 `file://` 支持。

Hands are stored in the current browser's `localStorage`. The history screen exports JSON and plain text for backup and transfer between browsers or origins. Keep the hand data lines intact when sharing plain text for re-import. Storage for directly opened files depends on the browser's `file://` support.

摊牌时，已知手牌和完整公共牌可用于自动计算赢家。手牌未知时，可点选主池和各边池的赢家，应用自动算出 Hero 净输赢。

At showdown, the app calculates winners from known hole cards and a complete board. When hole cards are missing, tap the winners of the main pot and any side pots so the app can calculate Hero's net result.

## 测试 / Tests

在仓库根目录用 Node.js 20+ 运行。测试覆盖位置、行动顺序、后手和底池计算。

Run from the repository root with Node.js 20+. The tests cover positions, action order, stacks, and pots.

```sh
node --test
```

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
