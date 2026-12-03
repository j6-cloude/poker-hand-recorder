(function (root) {
  'use strict';

  const rules = typeof module === 'object' && module.exports ? require('./rules.js') : root.PokerRules;
  const { STREETS } = rules;
  const STORAGE_KEY = 'poker-hand-recorder.hands.v1';
  const FORMAT = 'poker-hand-recorder';
  const TEXT_HEADER = 'POKER HAND RECORDER 1';
  const TEXT_RECORD = '@@ HAND ';
  const TAGS = ['bluff', 'heroCall', 'cooler', 'leak'];
  const GAMES = ['cash', 'mtt'];
  const RESULTS = ['showdown', 'won', 'lost'];
  const SUITS = { s: '♠', h: '♥', d: '♦', c: '♣' };
  const BOARD_LENGTHS = [0, 3, 4, 5];
  const labels = {
    en: {
      history: 'Hand history', newHand: 'New hand', count: n => n === 1 ? '1 hand' : n + ' hands',
      cash: 'Cash', mtt: 'MTT', tag: 'Tag', position: 'Position', game: 'Game',
      all: 'All', bluff: 'Bluff', heroCall: 'Hero call', cooler: 'Cooler', leak: 'Leak?',
      importFile: 'Import file', exportJSON: 'Export JSON', exportText: 'Export text',
      noHands: 'No hands recorded yet', noMatches: 'No hands match these filters.',
      unshown: 'No cards recorded', noActions: 'No actions on this street.', pot: 'Pot',
      back: 'History', next: 'Next street', previous: 'Previous street', deleteHand: 'Delete hand',
      confirmTitle: 'Delete this hand?', confirmText: 'This hand will be removed from your history.',
      cancel: 'Cancel', confirmDelete: 'Delete', deleted: 'Hand deleted.', saved: 'Hand saved.',
      badImport: 'Could not import this file. Select a valid Poker Hand Recorder JSON or text export.',
      storageError: 'Could not access saved hands in this browser.',
      imported: (n, skipped) => 'Imported ' + n + (n === 1 ? ' hand.' : ' hands.') +
        (skipped ? ' Skipped ' + skipped + (skipped === 1 ? ' duplicate.' : ' duplicates.') : ''),
      preflop: 'Preflop', flop: 'Flop', turn: 'Turn', river: 'River',
      fold: 'Fold', check: 'Check', call: 'Call', bet: 'Bet', raise: 'Raise to',
      allIn: 'All-in', 'all-in': 'All-in', allin: 'All-in', refund: 'Uncalled amount returned', stack: 'Stacks',
      board: 'Board', actions: 'Actions', showdown: 'Showdown', won: 'Won', lost: 'Lost',
      result: 'Result', payout: 'Payout', heroNet: 'Hero net', hero: 'Hero', folded: 'Folded',
      unknown: 'Unknown', blinds: 'Blinds', ante: 'Ante', bigBlindAnte: 'BB ante',
      seatCount: n => n + '-max', holeCards: 'Hole cards',
      missingHand: 'This hand is no longer available.'
    },
    zh: {
      history: '牌谱列表', newHand: '开始记牌', count: n => n + ' 手牌谱',
      cash: '现金局', mtt: '锦标赛', tag: '标签', position: '位置', game: '游戏',
      all: '全部', bluff: '诈唬', heroCall: '英雄跟注', cooler: '冤家牌', leak: '打法漏洞？',
      importFile: '导入文件', exportJSON: '导出 JSON', exportText: '导出纯文本',
      noHands: '还没有保存的牌谱', noMatches: '没有符合筛选条件的牌谱。',
      unshown: '未记录牌面', noActions: '本街没有行动。', pot: '底池',
      back: '牌谱列表', next: '下一街', previous: '上一街', deleteHand: '删除牌谱',
      confirmTitle: '删除这手牌谱？', confirmText: '这手牌谱将从列表中删除。',
      cancel: '取消', confirmDelete: '删除', deleted: '已删除牌谱。', saved: '已保存牌谱。',
      badImport: '导入失败。请选择此应用导出的有效 JSON 或纯文本文件。',
      storageError: '无法访问此浏览器中保存的牌谱。',
      imported: (n, skipped) => '已导入 ' + n + ' 手牌谱。' +
        (skipped ? '已跳过 ' + skipped + ' 手重复牌谱。' : ''),
      preflop: '翻前', flop: '翻牌', turn: '转牌', river: '河牌',
      fold: '弃牌', check: '过牌', call: '跟注', bet: '下注', raise: '加注到',
      allIn: '全下', 'all-in': '全下', allin: '全下', refund: '退回未跟注筹码', stack: '后手',
      board: '公共牌', actions: '行动', showdown: '摊牌', won: '获胜', lost: '落败',
      result: '结果', payout: '派彩', heroNet: 'Hero 净输赢', hero: 'Hero', folded: '已弃牌',
      unknown: '未知', blinds: '盲注', ante: '前注', bigBlindAnte: '大盲前注',
      seatCount: n => n + ' 人桌', holeCards: '手牌',
      missingHand: '此牌谱已不存在。'
    }
  };

  function ensure(condition) {
    if (!condition) throw new TypeError('Invalid poker hand history');
  }

  function isObject(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
  }

  function normalizeCards(source, limit, used) {
    ensure(Array.isArray(source) && source.length <= limit);
    return source.map(card => {
      if (card === null) return null;
      ensure(typeof card === 'string' && /^[AKQJT2-9][shdc]$/.test(card) && !used.has(card));
      used.add(card);
      return card;
    });
  }

  function deriveReplay(config, actions) {
    const rounds = [];
    let state = rules.startHand(config);

    for (const street of STREETS) {
      if (state.street !== street) {
        ensure(!actions[street].length);
        continue;
      }
      const entries = [];
      for (const action of actions[street]) {
        state = rules.applyAction(state, action);
        entries.push(state.lastAction);
      }
      rounds.push({ street, state, entries, refunds: state.refunds.filter(refund => refund.street === street) });
      if (state.roundComplete && !state.complete) state = rules.advanceStreet(state);
    }
    ensure(state.complete);
    return { rounds, state };
  }

  function normalizeHand(input) {
    ensure(isObject(input) && GAMES.includes(input.game) && isObject(input.config));
    ensure(typeof input.id === 'string' && input.id.length > 0 && input.id.length <= 100);
    ensure(typeof input.createdAt === 'string' && Number.isFinite(Date.parse(input.createdAt)));
    const createdAt = new Date(input.createdAt).toISOString();
    const { button, stacks, smallBlind, bigBlind, ante = 0, anteType = 'none' } = input.config;
    ensure(Array.isArray(stacks) && stacks.length >= 2 && stacks.length <= 9);
    const config = { button, stacks: [...stacks], smallBlind, bigBlind, ante, anteType };
    const { hero } = input;
    ensure(Number.isInteger(hero) && hero >= 0 && hero < stacks.length);
    const used = new Set();
    ensure(Array.isArray(input.holes) && input.holes.length === stacks.length);
    const holes = input.holes.map(cards => normalizeCards(cards, 2, used));
    const board = normalizeCards(input.board, 5, used);
    ensure(isObject(input.actions));
    const actions = {};
    for (const street of STREETS) {
      const history = input.actions[street] ?? [];
      ensure(Array.isArray(history));
      actions[street] = history.map(action => {
        ensure(isObject(action) && Number.isInteger(action.seat) && typeof action.type === 'string');
        if (action.type === 'bet' || action.type === 'raise') {
          ensure(Number.isSafeInteger(action.amount));
          return { seat: action.seat, type: action.type, amount: action.amount };
        }
        return { seat: action.seat, type: action.type };
      });
    }
    const { state } = deriveReplay(config, actions);
    ensure(isObject(input.result) && RESULTS.includes(input.result.type));
    const { type } = input.result;
    let { winnersByPot } = input.result;
    if (winnersByPot === null || winnersByPot === undefined) {
      const pots = rules.getPots(state);
      winnersByPot = pots.every(pot => pot.eligible.length === 1)
        ? pots.map(pot => pot.eligible)
        : rules.showdownWinners(state, board, holes);
    }
    ensure(Array.isArray(winnersByPot));
    const { payouts, net } = rules.settle(state, winnersByPot);
    ensure(type === 'showdown' || (type === 'won' ? payouts[hero] > 0 : payouts[hero] === 0));
    ensure(Array.isArray(input.tags) && input.tags.every(tag => TAGS.includes(tag)));
    return {
      id: input.id, createdAt, game: input.game, config, hero, holes, board, actions,
      result: { type, winnersByPot, payouts, net }, tags: [...new Set(input.tags)]
    };
  }

  function parseJSON(input) {
    const value = JSON.parse(input);
    if (Array.isArray(value)) return value.map(normalizeHand);
    ensure(isObject(value) && value.format === FORMAT && value.version === 1 && Array.isArray(value.hands));
    return value.hands.map(normalizeHand);
  }

  function parseImport(input) {
    const content = input.trim();
    if (content.startsWith('{') || content.startsWith('[')) return parseJSON(content);
    const lines = content.split(/\r?\n/);
    ensure(lines[0] === TEXT_HEADER);
    const data = lines.filter(line => line.startsWith(TEXT_RECORD));
    ensure(data.length > 0 || lines.length === 1);
    return data.map(line => normalizeHand(JSON.parse(line.slice(TEXT_RECORD.length))));
  }

  function exportJSON(hands) {
    return JSON.stringify({ format: FORMAT, version: 1, hands }, null, 2);
  }

  function formatAmount(amount, signed = false) {
    const chips = (amount / 100).toFixed(2).replace(/\.?0+$/, '');
    return signed && amount > 0 ? '+' + chips : chips;
  }

  function actionDescription(action, strings) {
    const type = strings[action.type] || action.type;
    const amount = action.amount ?? action.paid;
    return amount > 0 ? type + ' ' + formatAmount(amount) : type;
  }

  function exportText(hands, strings = labels.en) {
    const output = [TEXT_HEADER];
    for (const hand of hands) {
      const { config, hero, holes, board, result } = hand;
      const { rounds } = deriveReplay(config, hand.actions);
      const positions = rules.positions(config.stacks.length, config.button);
      const blindText = config.ante ? ' · ' + (config.anteType === 'bb' ? strings.bigBlindAnte : strings.ante) +
        ' ' + formatAmount(config.ante) : '';
      output.push('', hand.createdAt + ' · ' + strings[hand.game] + ' · ' + strings.seatCount(config.stacks.length));
      output.push(strings.blinds + ' ' + formatAmount(config.smallBlind) + '/' + formatAmount(config.bigBlind) + blindText);
      output.push(strings.stack + ' · ' + positions.map((position, seat) => position + ' ' + formatAmount(config.stacks[seat])).join(' / '));
      for (const [seat, cards] of holes.entries()) {
        if (cards.some(Boolean)) {
          const player = seat === hero ? positionName(positions[seat], strings.hero) : positions[seat];
          output.push(player + ' [' + cards.map(card => card || '?').join(' ') + ']');
        }
      }
      for (const [index, round] of rounds.entries()) {
        const publicCards = board.slice(0, BOARD_LENGTHS[index]);
        const cardLine = publicCards.some(Boolean) ? ' [' + publicCards.map(card => card || '?').join(' ') + ']' : '';
        output.push('', '*** ' + strings[round.street].toUpperCase() + ' ***' + cardLine);
        for (const entry of round.entries) output.push(positions[entry.seat] + ' ' + actionDescription(entry, strings));
        for (const refund of round.refunds) {
          output.push(positions[refund.seat] + ' · ' + strings.refund + ' ' + formatAmount(refund.amount));
        }
        output.push(strings.pot + ' ' + formatAmount(round.state.pot));
      }
      output.push('', strings.result + ' · ' + strings[result.type] + ' · ' + strings.heroNet + ' ' + formatAmount(result.net[hero], true));
      for (const [seat, payout] of result.payouts.entries()) {
        if (payout > 0) output.push(positions[seat] + ' · ' + strings.payout + ' ' + formatAmount(payout));
      }
      if (hand.tags.length) output.push(strings.tag + ' · ' + hand.tags.map(tag => strings[tag]).join(', '));
      output.push(TEXT_RECORD + JSON.stringify(hand));
    }
    return output.join('\n') + '\n';
  }

  function readHands(storage = root.localStorage) {
    const value = storage.getItem(STORAGE_KEY);
    return value === null ? [] : parseJSON(value);
  }

  function storeHands(hands, storage = root.localStorage) {
    storage.setItem(STORAGE_KEY, exportJSON(hands));
  }

  function save(input, storage = root.localStorage) {
    const id = input.id ?? (root.crypto?.randomUUID?.() || Date.now() + '-' + Math.random().toString(36).slice(2));
    const hand = normalizeHand({ ...input, id, createdAt: input.createdAt ?? new Date().toISOString() });
    const hands = readHands(storage).filter(record => record.id !== hand.id);
    storeHands([...hands, hand], storage);
    return hand;
  }

  function mergeImported(input, storage = root.localStorage) {
    const imported = parseImport(input);
    const hands = readHands(storage);
    const ids = new Set(hands.map(hand => hand.id));
    let count = 0;
    for (const hand of imported) {
      if (ids.has(hand.id)) continue;
      ids.add(hand.id);
      hands.push(hand);
      count++;
    }
    if (count) storeHands(hands, storage);
    return { count, skipped: imported.length - count, hands };
  }

  function positionName(position, suffix) {
    return position + ' · ' + suffix;
  }

  const views = new WeakMap();

  function element(tag, className, content) {
    const node = root.document.createElement(tag);
    if (className) node.className = className;
    if (content !== undefined) node.textContent = content;
    return node;
  }

  function button(label, className, onClick) {
    const node = element('button', className, label);
    node.type = 'button';
    node.addEventListener('click', onClick);
    return node;
  }

  function cardsView(cards, strings) {
    const strip = element('span', 'archive-cards');
    if (!cards.some(Boolean)) {
      strip.append(element('span', 'archive-muted', strings.unshown));
      return strip;
    }
    for (const code of cards) {
      const card = element('span', 'archive-card');
      if (code) {
        card.dataset.suit = code[1];
        card.append(element('span', '', code[0]), element('span', '', SUITS[code[1]]));
        card.setAttribute('aria-label', code[0] + ' ' + SUITS[code[1]]);
      } else {
        card.classList.add('archive-card-unknown');
        card.textContent = '?';
        card.setAttribute('aria-label', strings.unknown);
      }
      strip.append(card);
    }
    return strip;
  }

  function tagsView(tags, strings) {
    const list = element('span', 'archive-tags');
    for (const tag of tags) list.append(element('span', 'archive-tag', strings[tag]));
    return list;
  }

  function amountView(amount, signed = false) {
    const value = element('span', 'archive-amount', formatAmount(amount, signed));
    if (signed && amount) value.classList.add(amount > 0 ? 'archive-positive' : 'archive-negative');
    return value;
  }

  function gameDetails(hand, strings) {
    const { config } = hand;
    const blinds = formatAmount(config.smallBlind) + '/' + formatAmount(config.bigBlind);
    const ante = config.ante ? ' · ' + (config.anteType === 'bb' ? strings.bigBlindAnte : strings.ante) + ' ' +
      formatAmount(config.ante) : '';
    return strings[hand.game] + ' · ' + strings.seatCount(config.stacks.length) + ' · ' + blinds + ante;
  }

  function download(data, extension, type) {
    const href = root.URL.createObjectURL(new Blob([data], { type }));
    const link = element('a');
    link.href = href;
    link.download = 'poker-hands-' + new Date().toISOString().slice(0, 10) + '.' + extension;
    root.document.body.append(link);
    link.click();
    link.remove();
    root.setTimeout(() => root.URL.revokeObjectURL(href), 1000);
  }

  function controls(view, strings) {
    const toolbar = element('div', 'archive-toolbar');
    const upload = element('input', 'archive-file-input');
    upload.type = 'file';
    upload.hidden = true;
    upload.accept = '.json,.txt,application/json,text/plain';
    upload.addEventListener('change', async () => {
      const file = upload.files[0];
      if (!file) return;
      try {
        const text = await file.text();
        const result = mergeImported(text);
        view.notice = ['imported', result.count, result.skipped];
      } catch (error) {
        view.notice = [error instanceof TypeError || error instanceof SyntaxError || error instanceof RangeError
          ? 'badImport' : 'storageError'];
      }
      upload.value = '';
      if (view.toolbar === toolbar && toolbar.isConnected) render(view.container, view.options);
    });
    const importButton = button(strings.importFile, 'button secondary', () => upload.click());
    const jsonButton = button(strings.exportJSON, 'button secondary', () => {
      download(exportJSON(view.hands), 'json', 'application/json;charset=utf-8');
    });
    const textButton = button(strings.exportText, 'button secondary', () => {
      download(exportText(view.hands, strings), 'txt', 'text/plain;charset=utf-8');
    });
    jsonButton.disabled = textButton.disabled = view.hands.length === 0;
    view.toolbar = toolbar;
    toolbar.append(importButton, jsonButton, textButton, upload);
    return toolbar;
  }

  function heading(title, text = '') {
    const header = element('div', 'archive-header');
    const group = element('div', 'archive-heading');
    const name = element('h1', '', title);
    name.tabIndex = -1;
    group.append(name);
    if (text) group.append(element('p', 'archive-muted', text));
    header.append(group);
    return header;
  }

  function showNotice(view, strings) {
    if (!view.notice) return;
    const [key, ...params] = view.notice;
    const label = strings[key];
    const message = element('p', 'archive-notice', typeof label === 'function' ? label(...params) : label);
    const isError = ['badImport', 'storageError', 'missingHand'].includes(key);
    message.setAttribute('role', isError ? 'alert' : 'status');
    if (isError) message.classList.add('archive-error');
    view.container.append(message);
  }

  function choose(view, key, entries, strings, onChange) {
    const label = element('label', 'archive-filter');
    label.append(element('span', '', strings[key]));
    const input = element('select');
    const values = [['', strings.all], ...entries];
    for (const [value, name] of values) {
      const option = element('option', '', name);
      option.value = value;
      input.append(option);
    }
    if (!values.some(([value]) => value === view.filters[key])) view.filters[key] = '';
    input.value = view.filters[key];
    input.addEventListener('change', () => {
      view.filters[key] = input.value;
      onChange();
    });
    label.append(input);
    return label;
  }

  function handButton(hand, position, strings, locale, onClick) {
    const row = button('', 'archive-hand panel', onClick);
    const main = element('span', 'archive-hand-main');
    const cards = cardsView(hand.holes[hand.hero], strings);
    const details = element('span', 'archive-hand-description');
    const title = element('strong', '', positionName(position, strings[hand.result.type]));
    const time = element('time', 'archive-muted', new Intl.DateTimeFormat(locale, {
      dateStyle: 'medium', timeStyle: 'short'
    }).format(new Date(hand.createdAt)));
    time.dateTime = hand.createdAt;
    details.append(title, element('span', 'archive-muted', gameDetails(hand, strings)), time);
    main.append(cards, details);
    const side = element('span', 'archive-hand-side');
    const value = amountView(hand.result.net[hand.hero], true);
    value.setAttribute('aria-label', strings.heroNet + ' ' + value.textContent);
    side.append(value);
    if (hand.tags.length) side.append(tagsView(hand.tags, strings));
    row.append(main, side);
    return row;
  }

  function renderList(view, strings, locale) {
    const top = heading(strings.history);
    if (typeof view.options.onNew === 'function') {
      top.append(button('＋ ' + strings.newHand, 'button primary', view.options.onNew));
    }
    view.container.append(top, controls(view, strings));
    showNotice(view, strings);

    const records = view.hands.map(hand => ({
      hand, position: rules.positions(hand.config.stacks.length, hand.config.button)[hand.hero]
    }));
    records.sort((a, b) => b.hand.createdAt.localeCompare(a.hand.createdAt));
    const positions = [...new Set(records.map(record => record.position))].sort();
    const matchList = element('div', 'archive-list');
    const count = element('p', 'archive-count archive-muted');
    count.setAttribute('aria-live', 'polite');
    const filterRecords = () => {
      const { tag, position, game } = view.filters;
      const matched = records.filter(record =>
        (!tag || record.hand.tags.includes(tag)) && (!position || record.position === position) &&
        (!game || record.hand.game === game)
      );
      count.textContent = strings.count(matched.length);
      matchList.replaceChildren();
      if (!matched.length) {
        matchList.append(element('p', 'archive-empty panel archive-muted', strings.noMatches));
      }
      for (const record of matched) {
        matchList.append(handButton(record.hand, record.position, strings, locale, () => {
          view.handId = record.hand.id;
          view.street = 0;
          view.notice = null;
          rerenderAndFocus(view);
        }));
      }
    };

    if (records.length) {
      const filters = element('div', 'archive-filters');
      filters.append(
        choose(view, 'tag', TAGS.map(tag => [tag, strings[tag]]), strings, filterRecords),
        choose(view, 'position', positions.map(position => [position, position]), strings, filterRecords),
        choose(view, 'game', GAMES.map(game => [game, strings[game]]), strings, filterRecords)
      );
      view.container.append(filters, count, matchList);
      filterRecords();
    } else {
      view.container.append(element('p', 'archive-empty panel archive-muted', strings.noHands));
    }
  }

  function replayPagination(view, strings, rounds) {
    const navigation = element('div', 'archive-pagination');
    const previous = button(strings.previous, 'button secondary', () => {
      view.street--;
      rerenderAndFocus(view, '[aria-current="step"]');
    });
    const next = button(strings.next, 'button secondary', () => {
      view.street++;
      rerenderAndFocus(view, '[aria-current="step"]');
    });
    previous.disabled = view.street === 0;
    next.disabled = view.street === rounds.length - 1;
    navigation.append(previous, next);
    return navigation;
  }

  function replayStreets(view, strings, rounds) {
    const controls = element('div', 'archive-streets');
    for (const [index, street] of STREETS.entries()) {
      const tab = button(strings[street], 'chip', () => {
        view.street = index;
        rerenderAndFocus(view, '[aria-current="step"]');
      });
      tab.disabled = index >= rounds.length;
      if (index === view.street) tab.setAttribute('aria-current', 'step');
      tab.setAttribute('aria-pressed', index === view.street ? 'true' : 'false');
      controls.append(tab);
    }
    return controls;
  }

  function replayActions(round, positions, strings) {
    const section = element('section', 'panel archive-replay-panel');
    const head = element('div', 'archive-section-title');
    head.append(element('h2', '', strings.actions), element('span', 'archive-pot',
      strings.pot + ' ' + formatAmount(round.state.pot)));
    section.append(head);
    if (!round.entries.length && !round.refunds.length) {
      section.append(element('p', 'archive-muted', strings.noActions));
      return section;
    }
    const list = element('ol', 'archive-actions');
    for (const entry of round.entries) {
      const action = element('li');
      action.append(
        element('strong', '', positions[entry.seat]),
        element('span', '', actionDescription(entry, strings))
      );
      list.append(action);
    }
    for (const refund of round.refunds) {
      const action = element('li', 'archive-muted');
      action.append(
        element('strong', '', positions[refund.seat]),
        element('span', '', strings.refund + ' ' + formatAmount(refund.amount))
      );
      list.append(action);
    }
    section.append(list);
    return section;
  }

  function replayStacks(hand, round, positions, strings, showCards) {
    const section = element('section', 'panel archive-replay-panel');
    section.append(element('h2', '', strings.stack));
    const table = element('ul', 'archive-stacks');
    for (const player of round.state.players) {
      const seat = player.seat;
      const row = element('li', player.folded ? 'archive-muted' : '');
      const details = element('span', 'archive-stack-position');
      details.append(element('strong', '', seat === hand.hero ? positionName(positions[seat], strings.hero) : positions[seat]));
      if (player.folded) details.append(element('span', 'archive-muted', strings.folded));
      if (seat !== hand.hero && showCards && hand.holes[seat].some(Boolean)) {
        details.append(cardsView(hand.holes[seat], strings));
      }
      row.append(details, amountView(player.stack));
      table.append(row);
    }
    section.append(table);
    return section;
  }

  function replayResult(hand, positions, strings) {
    const section = element('section', 'panel archive-replay-panel');
    const head = element('div', 'archive-section-title');
    head.append(element('h2', '', strings.result), element('span', '', strings[hand.result.type]));
    const list = element('ul', 'archive-stacks');
    const net = element('li');
    net.append(element('strong', '', strings.heroNet), amountView(hand.result.net[hand.hero], true));
    list.append(net);
    for (const [seat, payout] of hand.result.payouts.entries()) {
      if (!payout) continue;
      const row = element('li');
      row.append(element('span', '', positionName(positions[seat], strings.payout)), amountView(payout));
      list.append(row);
    }
    section.append(head, list);
    if (hand.tags.length) section.append(tagsView(hand.tags, strings));
    return section;
  }

  function deleteDialog(view, hand, strings) {
    const dialog = element('dialog', 'archive-dialog');
    const title = element('h2', '', strings.confirmTitle);
    title.id = 'archive-delete-title';
    dialog.setAttribute('aria-labelledby', title.id);
    const close = button(strings.cancel, 'button secondary', () => dialog.close());
    close.autofocus = true;
    const remove = button(strings.confirmDelete, 'button danger', () => {
      dialog.close();
      try {
        const remaining = readHands().filter(record => record.id !== hand.id);
        storeHands(remaining);
        view.notice = ['deleted'];
        view.handId = null;
      } catch {
        view.notice = ['storageError'];
      }
      rerenderAndFocus(view);
    });
    const footer = element('div', 'archive-dialog-actions');
    footer.append(close, remove);
    dialog.append(title, element('p', 'archive-muted', strings.confirmText), footer);
    dialog.addEventListener('close', () => dialog.remove(), { once: true });
    view.container.append(dialog);
    dialog.showModal();
  }

  function renderReplay(view, hand, strings, locale) {
    const positions = rules.positions(hand.config.stacks.length, hand.config.button);
    const { rounds } = deriveReplay(hand.config, hand.actions);
    view.street = Math.min(view.street, rounds.length - 1);
    const round = rounds[view.street];
    const toolbar = element('div', 'archive-replay-toolbar');
    toolbar.append(
      button(strings.back, 'button ghost', () => {
        view.handId = null;
        view.notice = null;
        rerenderAndFocus(view);
      }),
      button(strings.deleteHand, 'button danger', () => deleteDialog(view, hand, strings))
    );
    const time = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(hand.createdAt));
    const top = heading(positionName(positions[hand.hero], strings.hero), gameDetails(hand, strings) + ' · ' + time);
    view.container.append(toolbar, top);
    showNotice(view, strings);
    view.container.append(replayStreets(view, strings, rounds));

    const cardBoard = element('section', 'panel archive-replay-panel archive-board');
    const hero = element('div');
    hero.append(element('h2', '', strings.holeCards), cardsView(hand.holes[hand.hero], strings));
    const board = element('div');
    board.append(element('h2', '', strings.board), cardsView(hand.board.slice(0, BOARD_LENGTHS[view.street]), strings));
    cardBoard.append(hero, board);

    const last = view.street === rounds.length - 1;
    const grid = element('div', 'archive-replay-grid');
    grid.append(replayActions(round, positions, strings), replayStacks(hand, round, positions, strings, last));
    view.container.append(cardBoard, grid);
    if (last) view.container.append(replayResult(hand, positions, strings));
    view.container.append(replayPagination(view, strings, rounds));
  }

  function rerenderAndFocus(view, selector = 'h1') {
    render(view.container, view.options);
    view.container.querySelector(selector)?.focus();
  }

  function render(container, options = {}) {
    let view = views.get(container);
    if (!view) {
      view = { container, filters: { tag: '', position: '', game: '' }, handId: null, street: 0, notice: null };
      views.set(container, view);
    }
    const { handId, saved, ...persistentOptions } = options;
    if (handId) {
      view.handId = handId;
      view.street = 0;
      view.notice = saved ? ['saved'] : null;
    }
    view.options = persistentOptions;
    const strings = options.lang === 'en' ? labels.en : labels.zh;
    const locale = options.lang === 'en' ? 'en' : 'zh-CN';
    container.classList.add('archive');
    container.replaceChildren();
    try {
      view.hands = readHands();
    } catch {
      view.hands = [];
      view.notice = ['storageError'];
    }
    if (view.handId) {
      const hand = view.hands.find(record => record.id === view.handId);
      if (hand) {
        renderReplay(view, hand, strings, locale);
        return;
      }
      view.handId = null;
      if (view.notice?.[0] !== 'storageError') view.notice = ['missingHand'];
    }
    renderList(view, strings, locale);
  }

  const archive = { save, render };
  if (typeof module === 'object' && module.exports) {
    module.exports = { ...archive, readHands, mergeImported, exportJSON, exportText, deriveReplay };
  } else {
    root.PokerArchive = archive;
  }
}(globalThis));
