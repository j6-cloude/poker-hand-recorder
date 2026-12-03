'use strict';

(() => {
  const rules = globalThis.PokerRules;
  const archive = globalThis.PokerArchive;
  const wizard = document.getElementById('wizard');
  const archiveView = document.getElementById('archive');
  const picker = document.getElementById('picker');
  const draftKey = 'poker-recorder.draft.v1';
  const languagesKey = 'poker-recorder.language';
  const streets = rules.STREETS;
  const ranks = 'AKQJT98765432';
  const suits = { s: '♠', h: '♥', d: '♦', c: '♣' };
  const blindPairs = [[0.5, 1], [1, 2], [2, 5], [5, 10], [25, 50], [50, 100], [100, 200]];
  const stackPresets = [10, 15, 20, 25, 30, 40, 50, 75, 100, 150, 200];
  const tags = ['bluff', 'heroCall', 'cooler', 'leak'];
  const boardGroups = { flop: [0, 3], turn: [3, 1], river: [4, 1] };
  const emptyActions = () => Object.fromEntries(streets.map(street => [street, []]));
  const freshDraft = () => ({
    phase: 0, game: 'cash', smallBlind: 100, bigBlind: 200, anteType: 'none', ante: 0,
    button: 0, hero: 0, stacks: Array(6).fill(100), holes: Array.from({ length: 6 }, () => []),
    board: [], actions: emptyActions(), street: null, resultType: null, winners: [], tags: []
  });

  function readStorage(key) {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  }

  function writeStorage(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch {
      // The current hand can still be used in memory.
    }
  }

  let lang = readStorage(languagesKey) === 'en' ? 'en' : 'zh';
  let draft = freshDraft();
  let screen = 'wizard';
  let state = null;
  let log = [];
  let stackSeat = -1;
  let villainSeat;
  let villainsOpen = false;
  let viewedStreet = null;
  let inspectedSeat = null;
  let modal = null;
  let preciseBlinds = false;
  let message = '';
  let saved = false;

  const escape = value => String(value).replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[char]);
  const t = (key, values = {}) => globalThis.PokerText[lang][key].replace(/\{(\w+)\}/g, (_, name) => values[name]);
  const actionLabel = type => t(type === 'all-in' ? 'allIn' : type);
  const money = amount => new Intl.NumberFormat(lang === 'en' ? 'en' : 'zh-CN', { maximumFractionDigits: 2 }).format(amount / 100);
  const signed = amount => amount > 0 ? `+${money(amount)}` : money(amount);
  const position = seat => rules.positions(draft.stacks.length, draft.button)[seat];
  const actionButton = (action, value, label, className = '', attributes = '') =>
    `<button type="button" class="${className}" data-action="${action}" data-value="${escape(value)}" ${attributes}>${label}</button>`;
  const choice = (action, value, label, selected, more = '') => actionButton(
    action, value, label, `choice${selected ? ' is-selected' : ''}`, `aria-pressed="${selected}" ${more}`
  );
  const persist = () => writeStorage(draftKey, JSON.stringify(draft));
  const hasBetting = () => draft.street && (draft.street !== 'preflop' || draft.actions.preflop.length > 0);
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const seatName = (seat, label = position(seat)) => `${label}${seat === draft.hero ? ' · Hero' : ''}`;

  function config() {
    return {
      button: draft.button, stacks: draft.stacks.map(stack => stack * draft.bigBlind),
      smallBlind: draft.smallBlind, bigBlind: draft.bigBlind,
      anteType: draft.anteType, ante: draft.anteType === 'none' ? 0 : draft.ante
    };
  }

  function replay() {
    log = [];
    if (!draft.street) {
      state = null;
      return;
    }
    state = rules.startHand(config());
    for (const street of streets) {
      for (const action of draft.actions[street]) {
        state = rules.applyAction(state, action);
        log.push(state.lastAction);
      }
      if (street === draft.street) return;
      state = rules.advanceStreet(state);
    }
  }

  try {
    const stored = JSON.parse(readStorage(draftKey));
    if (stored && Array.isArray(stored.stacks)) {
      draft = stored;
      replay();
    }
  } catch {
    draft = freshDraft();
    state = null;
    log = [];
  }

  function section(title, hint, control) {
    return `<section class="form-section"><div class="section-label"><h3>${title}</h3>${hint ? `<p>${hint}</p>` : ''}</div>
      <div class="form-control">${control}</div></section>`;
  }

  function heading(title, hint) {
    return `<div class="panel-heading"><h2>${title}</h2>${hint ? `<p>${hint}</p>` : ''}</div>`;
  }

  function numberControl(target, value, label, formatted, min, max) {
    return `<div class="number-control" role="group" aria-label="${escape(label)}">
      ${actionButton('decrement', target, '−', 'step-btn', `aria-label="${escape(t('minus', { label }))}" ${value <= min ? 'disabled' : ''}`)}
      <span class="step-value">${formatted}</span>
      ${actionButton('increment', target, '+', 'step-btn', `aria-label="${escape(t('plus', { label }))}" ${value >= max ? 'disabled' : ''}`)}
    </div>`;
  }

  function footer(back, next, label, disabled = false) {
    return `<div class="form-footer">
      ${back ? actionButton('back', '', t('back'), 'secondary-button') : '<span></span>'}
      ${actionButton(next, '', label, 'primary-button', disabled ? 'disabled' : '')}
    </div>`;
  }

  function setupPanel() {
    const games = ['cash', 'mtt'].map(game => choice('game', game, t(game), draft.game === game)).join('');
    const sizes = Array.from({ length: 8 }, (_, index) => index + 2)
      .map(n => choice('table', n, t('seats', { n }), draft.stacks.length === n)).join('');
    const blinds = blindPairs.map(([small, big]) => choice(
      'blind-pair', `${small},${big}`, `${small} / ${big}`, draft.smallBlind === small * 100 && draft.bigBlind === big * 100
    )).join('');
    const blindControls = [
      ['smallBlind', 1, draft.bigBlind - 1],
      ['bigBlind', draft.smallBlind + 1, 10000000]
    ].map(([key, min, max]) =>
      `<div class="labeled-control"><span>${t(key)}</span>${numberControl(key, draft[key], t(key), money(draft[key]), min, max)}</div>`
    ).join('');
    const anteTypes = ['none', 'each', 'bb'].map(type => choice('ante-type', type, t(type), draft.anteType === type)).join('');
    const anteValues = [...new Set([25, 50, 100, Math.round(draft.bigBlind / 2), draft.bigBlind].filter(amount => amount > 0))]
      .sort((a, b) => a - b).map(amount => choice('ante-value', amount, money(amount), draft.ante === amount)).join('');
    return heading(t('setupTitle'), '') +
      section(t('game'), '', `<div class="choice-row">${games}</div>`) +
      section(t('table'), '', `<div class="choice-row table-choices">${sizes}</div>`) +
      section(t('blinds'), t('blindHint'), `<div class="choice-row">${blinds}</div><div class="amount-controls">${blindControls}
        ${actionButton('precise-blinds', '', t('preciseBlinds'), 'text-button precision-button', `aria-pressed="${preciseBlinds}" aria-label="${t('preciseBlindsLabel')}"`)}</div>`) +
      section(t('ante'), t('anteHint'), `<div class="choice-row">${anteTypes}</div>${draft.anteType === 'none' ? '' :
        `<div class="choice-row ante-amounts">${anteValues}</div><div class="amount-controls">${numberControl('ante', draft.ante, t('ante'), money(draft.ante), 1, 10000000)}</div>`}`) +
      footer(false, 'next', t('stacksNext'));
  }

  function seatsPanel() {
    const allSame = draft.stacks.every(stack => stack === draft.stacks[0]);
    const activeStack = stackSeat === -1 ? (allSame ? draft.stacks[0] : null) : draft.stacks[stackSeat];
    const buttons = (action, active) => draft.stacks.map((_, seat) => choice(
      action, seat, `<span class="seat-position">${position(seat)}</span><span class="seat-meta">${t('seat', { n: seat + 1 })}</span>`, seat === active
    )).join('');
    const stackOptions = draft.stacks.map((stack, seat) =>
      actionButton('stack-seat', seat, `<span>${position(seat)}${seat === draft.hero ? ' · Hero' : ''}</span><strong>${stack} bb</strong>`,
        `stack-seat${seat === stackSeat ? ' is-selected' : ''}`, `aria-pressed="${seat === stackSeat}"`)
    ).join('');
    const stackButtons = stackPresets.map(amount => choice('stack-value', amount, `${amount}`, activeStack === amount)).join('');
    return heading(t('seatsTitle'), t('seatHint')) +
      section(t('dealer'), '', `<div class="choice-row seat-pickers" aria-label="${t('chooseDealer')}">${buttons('dealer', draft.button)}</div>`) +
      section(t('hero'), '', `<div class="choice-row seat-pickers" aria-label="${t('chooseHero')}">${buttons('hero', draft.hero)}</div>`) +
      section(t('stacks'), t('stackHelp'), `<div class="stack-list">
        ${actionButton('stack-seat', -1, t('allSeats'), `stack-seat${stackSeat === -1 ? ' is-selected' : ''}`, `aria-pressed="${stackSeat === -1}"`)}
        ${stackOptions}</div>
        <div class="choice-row stack-presets">${stackButtons}</div>
        <div class="amount-controls">${numberControl('stack', activeStack ?? NaN, t('chooseStacks'), activeStack === null ? '—' : `${activeStack} bb`, 1, 1000)}</div>`) +
      footer(true, 'start-action', t('cardsNext'));
  }

  function cardName(card) {
    const rank = card[0] === 'T' ? '10' : card[0];
    return t('card', { rank, suit: globalThis.PokerText[lang].suit[card[1]] });
  }

  function cardFace(card) {
    const rank = card[0] === 'T' ? '10' : card[0];
    return `<span class="card-rank">${rank}</span><span class="card-suit" aria-hidden="true">${suits[card[1]]}</span>`;
  }

  function groupInfo(group) {
    if (group === 'hole') return { cards: draft.holes[draft.hero], offset: 0, size: 2, label: t('hole') };
    if (group === 'villain') return { cards: draft.holes[villainSeat], offset: 0, size: 2, label: position(villainSeat) };
    const [offset, size] = boardGroups[group];
    return { cards: draft.board, offset, size, label: t(group) };
  }

  function cardTray(group) {
    const { cards, offset, size, label } = groupInfo(group);
    const slots = Array.from({ length: size }, (_, index) => {
      const card = cards[offset + index];
      const description = `${t('pickSlot', { label, n: index + 1 })}${card ? ` · ${cardName(card)}` : ''}`;
      return actionButton(
        'open-card', `${group}:${index}`, card ? cardFace(card) : '<span aria-hidden="true">+</span>',
        `card-slot${card ? ` filled suit-${card[1]}` : ''}`, `aria-label="${escape(description)}"`
      );
    }).join('');
    return `<div class="card-group"><h3>${label}</h3><div class="card-slots">${slots}</div></div>`;
  }

  function cardsPanel() {
    const opponents = draft.stacks.map((_, seat) => {
      if (seat === draft.hero) return '';
      const count = draft.holes[seat].filter(Boolean).length;
      return choice('villain-seat', seat, `${position(seat)}${count ? ` · ${count}/2` : ''}`, villainSeat === seat);
    }).join('');
    const optional = `<div class="villain-picker">
      ${actionButton('villains-toggle', '', `${t('villains')} <span aria-hidden="true">${villainsOpen ? '−' : '+'}</span>`, 'secondary-button', `aria-expanded="${villainsOpen}"`)}
      ${villainsOpen ? `<div class="choice-row">${opponents}</div>${villainSeat === undefined ? '' : cardTray('villain')}` : ''}
    </div>`;
    return `<div class="cards-section"><h3>${t('cardsTitle')}</h3>
      <div class="card-trays">${['hole', 'flop', 'turn', 'river'].map(cardTray).join('')}</div>${optional}</div>`;
  }

  function actionsPanel() {
    const street = viewedStreet ?? state.street;
    const currentStreet = street === state.street;
    const streetIndex = streets.indexOf(state.street);
    const tabs = streets.map((item, index) => choice(
      'view-street', item, t(item), item === street,
      index > streetIndex ? 'disabled' : ''
    )).join('');
    const actor = state.actor === null ? null : state.players[state.actor];
    const { actions, callAmount } = rules.legalActions(state);
    const seatButtons = state.players.map(({ seat, folded, allIn, stack }) => {
      const current = seat === state.actor;
      const selected = seat === (inspectedSeat ?? state.actor);
      const status = folded ? t('folded') : allIn ? t('retired') : money(stack);
      return actionButton(
        'inspect-seat', seat,
        `<span class="seat-position">${seatName(seat)}</span><span class="seat-meta">${status}</span>`,
        `seat-button${current ? ' is-actor' : ''}${folded ? ' is-folded' : ''}`,
        `aria-pressed="${selected}" ${current ? 'aria-current="true"' : ''}`
      );
    }).join('');
    const actionButtons = ['fold', 'check', 'call', 'bet', 'raise', 'all-in'].map(type => actionButton(
      'bet-action', type, type === 'call' && callAmount ? `${t('call')} ${money(callAmount)}` : actionLabel(type),
      'action-button', actions.includes(type) && (inspectedSeat === null || inspectedSeat === state.actor) ? '' : 'disabled'
    )).join('');
    const metrics = [[t('pot'), money(state.pot)], [t('owed'), actor ? money(callAmount) : '—'], [t('remaining'), actor ? money(actor.stack) : '—']];
    const actionRows = log.filter(item => item.street === street).map(({ seat, type, amount, paid }) => `<li>
      <span>${seatName(seat)}</span><strong>${actionLabel(type)} ${amount !== null ? t('toTotal', { amount: money(amount) }) : paid ? money(paid) : ''}</strong>
    </li>`);
    const refunds = state.refunds.filter(refund => refund.street === street).map(({ seat, amount }) =>
      `<li><span>${seatName(seat)}</span><strong>${t('refund', { amount: money(amount) })}</strong></li>`
    );
    const next = state.complete ? actionButton('to-result', '', t('resultNext'), 'primary-button')
      : state.roundComplete ? actionButton('advance', '', t('nextStreet', { street: t(streets[streetIndex + 1]) }), 'primary-button')
        : '';
    const description = actor ? t('waitingFor', { name: seatName(actor.seat) }) : t(state.complete ? 'closedHand' : 'closedRound');
    return `${heading(t('actionsTitle'), '')}
      <div class="bet-overview">${metrics.map(([label, value]) => `<div class="metric"><span>${label}</span><strong>${value}</strong></div>`).join('')}</div>
      ${cardsPanel()}
      <section class="betting-section">
        <div class="choice-row street-tabs">${tabs}</div>
        ${currentStreet ? `<div class="status-text" role="status">${description}</div>
          <div class="seat-list">${seatButtons}</div>
          ${actor ? `<div class="action-row">${actionButtons}</div>
            ${inspectedSeat !== null && inspectedSeat !== actor.seat ? `<p class="status-text">${t('chooseActor', { name: seatName(actor.seat) })}</p>` : ''}` : ''}` : ''}
        ${actionRows.length || refunds.length ? `<ol class="action-log">${actionRows.join('')}${refunds.join('')}</ol>`
          : `<p class="empty-message">${t('emptyActions')}</p>`}
        <div class="form-footer">
          <div class="choice-row">
            ${actionButton('back', '', t('back'), 'secondary-button')}
            ${actionButton('undo', '', t('undo'), 'text-button', hasBetting() ? '' : 'disabled')}
          </div>
          ${next}
        </div>
      </section>`;
  }

  function winners() {
    const pots = rules.getPots(state);
    const automatic = rules.showdownWinners(state, draft.board, draft.holes);
    return { pots, automatic, selected: automatic ?? pots.map((pot, index) => pot.eligible.length === 1 ? pot.eligible : draft.winners[index] ?? []) };
  }

  function resultPanel() {
    const { pots, automatic, selected } = winners();
    const settled = selected.every(seats => seats.length) ? rules.settle(state, selected) : null;
    const reachedShowdown = state.players.filter(player => !player.folded).length > 1;
    const types = ['showdown', 'won', 'lost'].map(type => {
      const won = settled && settled.payouts[draft.hero] > 0;
      const available = type === 'showdown' ? reachedShowdown : !settled || (type === 'won') === won;
      return choice('result-type', type, t(type), draft.resultType === type, available ? '' : 'disabled');
    }).join('');
    const potMarkup = pots.map(({ amount, eligible }, index) => {
      const pot = index ? t('sidePot', { n: index }) : t('mainPot');
      return `<div class="winner-pot"><h3>${pot} · ${money(amount)}</h3><div class="choice-row">
        ${eligible.map(seat => choice('winner', `${index}:${seat}`, seatName(seat), selected[index].includes(seat),
          automatic || eligible.length === 1 ? 'disabled' : '')).join('')}</div></div>`;
    }).join('');
    const label = settled ? signed(settled.net[draft.hero]) : '—';
    return heading(t('resultTitle'), t('resultHint')) +
      section(t('winners'), automatic ? t('autoWinners') : t('winnerHint'), `<div class="winner-pots">${potMarkup}</div>`) +
      section(t('resultType'), '', `<div class="choice-row">${types}</div>
        <div class="bet-overview result-net"><div class="metric"><span>${t('net')}</span><strong>${label}</strong></div></div>`) +
      section(t('tags'), t('optional'), `<div class="choice-row">${tags.map(tag => choice('tag', tag, t(tag), draft.tags.includes(tag))).join('')}</div>`) +
      footer(true, 'save', t('save'));
  }

  function summaryPanel() {
    const holeCards = draft.holes[draft.hero];
    const face = index => {
      const card = holeCards[index];
      return `<span class="felt-card${card ? ` is-face suit-${card[1]}` : ''}">${card ? cardFace(card) : '♠'}</span>`;
    };
    const preview = `<div class="summary-preview" aria-hidden="true">
      <span class="felt-mark">♠</span><span class="felt-deck">${face(0)}${face(1)}</span>
      <span class="felt-label">TEXAS HOLD’EM</span></div>`;
    const lines = [
      [t('game'), `${t(draft.game)} · ${t('seats', { n: draft.stacks.length })}`],
      [t('summaryBlind'), `${money(draft.smallBlind)} / ${money(draft.bigBlind)}${draft.anteType === 'none' ? '' : ` / ${money(draft.ante)}`}`],
      [t('position'), position(draft.hero)],
      [t('stacks'), `${draft.stacks[draft.hero]} bb`]
    ];
    if (state) lines.push([t('pot'), money(state.pot)]);
    return `<aside class="summary-panel">
      <div class="summary-heading"><h2>${t('summary')}</h2></div>
      ${preview}
      <dl class="summary-lines">${lines.map(([label, value]) => `<div><dt>${label}</dt><dd>${value}</dd></div>`).join('')}</dl>
      ${draft.phase > 0 ? `<div class="summary-foot">${actionButton('reset', '', t('newDraft'), 'text-button')}</div>` : ''}
    </aside>`;
  }

  function renderWizard() {
    const { intro, steps } = globalThis.PokerText[lang];
    const [title, hint] = intro[draft.phase];
    const panels = [setupPanel, seatsPanel, actionsPanel, resultPanel];
    const maxPhase = state?.complete ? 3 : state ? 2 : draft.phase;
    wizard.innerHTML = `<div class="workflow-intro">
        <h1 id="workflow-title" tabindex="-1">${title}</h1><p>${hint}</p>
      </div>
      <nav class="stepper-nav" aria-label="${t('session')}">
        ${steps.map((label, index) => actionButton('phase', index,
          `<span class="step-number" aria-hidden="true">${index < draft.phase ? '✓' : index + 1}</span><span class="step-label">${label}</span>`,
          `step-link${index === draft.phase ? ' is-active' : index < draft.phase ? ' is-done' : ''}`,
          index === draft.phase ? 'aria-current="step"' : index > maxPhase ? 'disabled' : '')).join('')}
      </nav>
      <div class="workflow-grid">
        <section class="main-panel">${message ? `<p class="error-text" role="alert">${t(message)}</p>` : ''}${panels[draft.phase]()}</section>
        ${summaryPanel()}
      </div>`;
  }

  function updateHeader() {
    document.documentElement.lang = lang === 'en' ? 'en' : 'zh-CN';
    document.title = t('title');
    document.getElementById('brand-title').textContent = t('title');
    document.querySelector('.brand-subtitle').hidden = lang === 'en';
    document.getElementById('main-nav').setAttribute('aria-label', t('mainNav'));
    const languageButton = document.getElementById('language');
    languageButton.textContent = lang === 'en' ? '中文' : 'EN';
    languageButton.setAttribute('aria-label', t('language'));
    for (const [id, label, active] of [['nav-new', 'newHand', screen === 'wizard'], ['nav-archive', 'archive', screen === 'archive']]) {
      const button = document.getElementById(id);
      button.textContent = t(label);
      button.classList.toggle('is-active', active);
      if (active) button.setAttribute('aria-current', 'page');
      else button.removeAttribute('aria-current');
    }
  }

  function render(options = {}) {
    updateHeader();
    wizard.hidden = screen !== 'wizard';
    archiveView.hidden = screen !== 'archive';
    if (screen === 'wizard') renderWizard();
    else archive.render(archiveView, { lang, onNew: () => go('wizard'), handId: options.handId, saved });
    if (options.focus) {
      (screen === 'wizard' ? wizard : archiveView).querySelector('h1')?.focus({ preventScroll: true });
      window.scrollTo({ top: 0 });
    }
  }

  function go(next, handId) {
    if (next !== 'archive') saved = false;
    screen = next;
    message = '';
    render({ handId, focus: true });
  }

  function renderCardDialog() {
    const { group, index } = modal;
    const { cards, offset, size, label } = groupInfo(group);
    const current = cards[offset + index];
    const used = new Set([...draft.board, ...draft.holes.flat()].filter(Boolean));
    const keys = Object.keys(suits).flatMap(suit => [...ranks].map(rank => {
      const card = rank + suit;
      const selected = card === current;
      return actionButton('set-card', card, cardFace(card), `card-key suit-${suit}${selected ? ' is-selected' : ''}`,
        `aria-label="${cardName(card)}" aria-pressed="${selected}" ${used.has(card) ? 'disabled' : ''}`);
    })).join('');
    picker.innerHTML = `<div class="dialog-heading"><div>
      <h2 id="picker-title">${t('pickSlot', { label, n: index + 1 })}</h2>
      <p>${t('cardSelected', { n: cards.slice(offset, offset + size).filter(Boolean).length, total: size })}</p></div>
      ${actionButton('close-picker', '', '×', 'dialog-close', `aria-label="${t('close')}"`)}</div>
      <div class="card-grid">${keys}</div>
      <div class="dialog-actions">
        ${actionButton('clear-card', '', t('clearCard'), 'secondary-button', current ? '' : 'disabled')}
        ${actionButton('close-picker', '', t('done'), 'primary-button')}
      </div>`;
  }

  function renderSizeDialog() {
    const { minTo, maxTo, toCall } = rules.legalActions(state);
    const actor = state.players[state.actor];
    const calledTo = actor.streetCommitted + toCall;
    const afterCall = state.pot + toCall;
    const presets = [
      ['⅓', calledTo + afterCall / 3], ['½', calledTo + afterCall / 2], ['⅔', calledTo + afterCall * 2 / 3],
      [t('fullPot'), calledTo + afterCall],
      ['2.5×', (state.bet || draft.bigBlind) * 2.5], ['3×', (state.bet || draft.bigBlind) * 3],
      [t('fitMax'), maxTo]
    ];
    const options = presets.map(([label, value]) => {
      const amount = clamp(Math.round(value), minTo, maxTo);
      return choice('size', amount, label, modal.amount === amount && modal.sizeLabel === label, `data-size-label="${escape(label)}"`);
    }).join('');
    const increments = [['fine', '0.01'], ['one', '1'], ['quarter', '¼ bb']].map(([value, label]) =>
      choice('size-step', value, label, modal.stepMode === value)
    ).join('');
    picker.innerHTML = `<div class="dialog-heading"><div>
      <h2 id="picker-title">${t('sizing', { action: actionLabel(modal.type) })}</h2><p>${t('sizeHint')}</p></div>
      ${actionButton('close-picker', '', '×', 'dialog-close', `aria-label="${t('close')}"`)}</div>
      <div class="choice-row size-options">${options}</div>
      <div class="amount-controls">${numberControl('size', modal.amount, t('chipStep'), money(modal.amount), minTo, maxTo)}</div>
      <div class="choice-row" role="group" aria-label="${t('stepSize')}"><span>${t('stepSize')}</span>${increments}</div>
      <div class="dialog-actions">
        ${actionButton('close-picker', '', t('cancel'), 'secondary-button')}
        ${actionButton('apply-size', '', t('confirmAction', { action: actionLabel(modal.amount === maxTo ? 'all-in' : modal.type) }), 'primary-button')}
      </div>`;
  }

  function openPicker(value) {
    modal = value;
    if (value.kind === 'card') renderCardDialog();
    else renderSizeDialog();
    picker.showModal();
  }

  function closePicker() {
    if (picker.open) picker.close();
    modal = null;
  }

  function resetActions() {
    draft.actions = emptyActions();
    draft.street = null;
    draft.resultType = null;
    draft.winners = [];
    viewedStreet = inspectedSeat = null;
    replay();
  }

  function editSettings(update) {
    if (hasBetting() && !window.confirm(t('resetBetting'))) return;
    update();
    resetActions();
  }

  function resizeTable(count) {
    draft.stacks = Array.from({ length: count }, (_, seat) => draft.stacks[seat] ?? 100);
    draft.holes = Array.from({ length: count }, (_, seat) => draft.holes[seat] ?? []);
    if (draft.button >= count) draft.button = 0;
    if (draft.hero >= count) draft.hero = draft.button;
    if (stackSeat >= count) stackSeat = -1;
    if (villainSeat >= count || villainSeat === draft.hero) villainSeat = undefined;
  }

  function updateStacks(transform) {
    const next = draft.stacks.map((stack, seat) => stackSeat === -1 || stackSeat === seat ? transform(stack) : stack);
    if (next.some((stack, seat) => stack !== draft.stacks[seat])) editSettings(() => { draft.stacks = next; });
  }

  function changeNumber(target, direction) {
    if (target === 'stack') {
      updateStacks(stack => clamp(stack + direction, 1, 1000));
      return;
    }
    const value = draft[target];
    const step = preciseBlinds ? 1 : value < 500 ? 25 : value < 2500 ? 100 : value < 10000 ? 500 : 2500;
    const min = target === 'bigBlind' ? draft.smallBlind + 1 : 1;
    const max = target === 'smallBlind' ? draft.bigBlind - 1 : 10000000;
    const next = clamp(value + step * direction, min, max);
    if (next !== value) editSettings(() => { draft[target] = next; });
  }

  function startAction() {
    if (!state) {
      draft.street = 'preflop';
      replay();
    }
    draft.phase = 2;
  }

  function restoreMatch(container, button) {
    const { action, value, sizeLabel } = button.dataset;
    const replacement = [...container.querySelectorAll('button[data-action]')].find(
      item => item.dataset.action === action && item.dataset.value === value && item.dataset.sizeLabel === sizeLabel && !item.disabled
    );
    replacement?.focus({ preventScroll: true });
  }

  function recordAction(type, amount) {
    const action = { seat: state.actor, type };
    if (amount !== undefined) action.amount = amount;
    const next = rules.applyAction(state, action);
    draft.actions[draft.street].push(action);
    log.push(next.lastAction);
    state = next;
    inspectedSeat = viewedStreet = null;
    draft.winners = [];
    draft.resultType = null;
  }

  function undo() {
    const actions = draft.actions[draft.street];
    if (actions.length) actions.pop();
    else if (draft.street !== 'preflop') draft.street = streets[streets.indexOf(draft.street) - 1];
    draft.winners = [];
    draft.resultType = null;
    inspectedSeat = viewedStreet = null;
    replay();
  }

  function trimUnknown(cards) {
    const trimmed = Array.from(cards, card => card ?? null);
    while (trimmed.length && trimmed.at(-1) === null) trimmed.pop();
    return trimmed;
  }

  function selectCard(card) {
    const { group, index, opener } = modal;
    const { cards, offset, size } = groupInfo(group);
    cards[offset + index] = card;
    const next = Array.from({ length: size }, (_, slot) => slot)
      .find(slot => slot !== index && !cards[offset + slot]);
    if (card && next !== undefined) {
      modal.index = next;
      renderCardDialog();
      picker.querySelector('.card-key:not(:disabled)')?.focus();
    } else {
      closePicker();
      renderWizard();
      restoreMatch(wizard, opener);
    }
    draft.winners = [];
    draft.resultType = null;
    persist();
  }

  function setDefaultResult() {
    const live = state.players.filter(player => !player.folded);
    if (!draft.resultType) draft.resultType = live.length > 1 ? 'showdown' : live[0].seat === draft.hero ? 'won' : 'lost';
  }

  function openResult() {
    setDefaultResult();
    draft.phase = 3;
  }

  function selectWinners(index, seat) {
    const chosen = draft.winners[index] ?? [];
    draft.winners[index] = chosen.includes(seat) ? chosen.filter(item => item !== seat) : [...chosen, seat];
    const { selected } = winners();
    if (selected.every(seats => seats.length)) {
      const won = rules.settle(state, selected).payouts[draft.hero] > 0;
      if ((draft.resultType === 'won' && !won) || (draft.resultType === 'lost' && won)) draft.resultType = 'showdown';
    }
  }

  function save() {
    if (draft.holes[draft.hero].filter(Boolean).length !== 2) {
      message = 'incompleteHero';
      draft.phase = 2;
      return;
    }
    const { selected } = winners();
    if (selected.some(seats => !seats.length)) {
      message = 'pickWinners';
      return;
    }
    if (!draft.resultType) {
      message = 'missingResult';
      return;
    }
    let hand;
    try {
      const settlement = rules.settle(state, selected);
      hand = archive.save({
        game: draft.game, config: config(), hero: draft.hero,
        holes: draft.holes.map(trimUnknown), board: trimUnknown(draft.board),
        actions: draft.actions,
        result: { type: draft.resultType, winnersByPot: selected, ...settlement }, tags: draft.tags
      });
    } catch {
      message = 'saveError';
      return;
    }
    draft = freshDraft();
    state = null;
    log = [];
    stackSeat = -1;
    villainSeat = undefined;
    villainsOpen = false;
    persist();
    saved = true;
    document.getElementById('live-status').textContent = t('saved');
    go('archive', hand.id);
  }

  wizard.addEventListener('click', event => {
    const button = event.target.closest('button[data-action]');
    if (!button || button.disabled) return;
    const { action, value } = button.dataset;
    const number = Number(value);
    const oldPhase = draft.phase;
    message = '';
    try {
      switch (action) {
        case 'game': draft.game = value; break;
        case 'table':
          if (number !== draft.stacks.length) editSettings(() => resizeTable(number));
          break;
        case 'blind-pair': {
          const [small, big] = value.split(',').map(part => Number(part) * 100);
          if (small !== draft.smallBlind || big !== draft.bigBlind) {
            editSettings(() => { draft.smallBlind = small; draft.bigBlind = big; });
          }
          break;
        }
        case 'ante-type':
          if (value !== draft.anteType) editSettings(() => {
            draft.anteType = value;
            if (!draft.ante) draft.ante = value === 'bb' ? draft.bigBlind : Math.max(1, Math.round(draft.bigBlind / 8));
          });
          break;
        case 'ante-value':
          if (number !== draft.ante) editSettings(() => { draft.ante = number; });
          break;
        case 'precise-blinds': preciseBlinds = !preciseBlinds; break;
        case 'increment':
        case 'decrement': changeNumber(value, action === 'increment' ? 1 : -1); break;
        case 'dealer':
          if (number !== draft.button) editSettings(() => { draft.button = number; });
          break;
        case 'hero':
          draft.hero = number;
          draft.resultType = null;
          if (villainSeat === number) villainSeat = undefined;
          break;
        case 'stack-seat': stackSeat = number; break;
        case 'stack-value': updateStacks(() => number); break;
        case 'next': draft.phase++; break;
        case 'phase':
          if (number === 3) openResult();
          else draft.phase = number;
          break;
        case 'back': draft.phase--; break;
        case 'start-action': startAction(); break;
        case 'open-card': {
          const [group, index] = value.split(':');
          return openPicker({ kind: 'card', group, index: Number(index), opener: button });
        }
        case 'villains-toggle': villainsOpen = !villainsOpen; break;
        case 'villain-seat': villainSeat = number; break;
        case 'inspect-seat': inspectedSeat = number === state.actor ? null : number; break;
        case 'view-street': viewedStreet = value; break;
        case 'bet-action':
          if (['bet', 'raise'].includes(value)) {
            return openPicker({ kind: 'size', type: value, amount: rules.legalActions(state).minTo, stepMode: 'quarter', opener: button });
          }
          recordAction(value);
          break;
        case 'advance': {
          state = rules.advanceStreet(state);
          draft.street = state.street;
          viewedStreet = inspectedSeat = null;
          break;
        }
        case 'undo': undo(); break;
        case 'to-result': openResult(); break;
        case 'result-type': draft.resultType = value; break;
        case 'winner': selectWinners(...value.split(':').map(Number)); break;
        case 'tag': draft.tags = draft.tags.includes(value) ? draft.tags.filter(tag => tag !== value) : [...draft.tags, value]; break;
        case 'reset':
          if (!window.confirm(t('resetQuestion'))) return;
          draft = freshDraft();
          stackSeat = -1;
          villainSeat = undefined;
          villainsOpen = false;
          resetActions();
          break;
        case 'save':
          save();
          if (screen === 'archive') return;
          break;
        default: return;
      }
    } catch {
      message = 'inputError';
    }
    persist();
    const focus = oldPhase !== draft.phase;
    render({ focus });
    if (!focus) restoreMatch(wizard, button);
    if (message) wizard.querySelector('[role="alert"]')?.scrollIntoView({ block: 'nearest' });
  });

  picker.addEventListener('click', event => {
    const button = event.target.closest('button[data-action]');
    if (!button || button.disabled || !modal) return;
    const { action, value, sizeLabel } = button.dataset;
    const { opener } = modal;
    if (action === 'close-picker') return closePicker();
    if (action === 'set-card') return selectCard(value);
    if (action === 'clear-card') return selectCard(null);
    const { minTo, maxTo } = rules.legalActions(state);
    if (action === 'apply-size') {
      const { amount, type } = modal;
      closePicker();
      try {
        if (amount === maxTo) recordAction('all-in');
        else recordAction(type, amount);
      } catch {
        message = 'inputError';
      }
      persist();
      renderWizard();
      restoreMatch(wizard, opener);
      return;
    }
    if (action === 'size') {
      modal.amount = Number(value);
      modal.sizeLabel = sizeLabel;
    } else if (action === 'size-step') {
      modal.stepMode = value;
    } else if (action === 'increment' || action === 'decrement') {
      const steps = { fine: 1, one: 100, quarter: Math.max(1, Math.round(draft.bigBlind / 4)) };
      const step = steps[modal.stepMode];
      modal.amount = clamp(modal.amount + (action === 'increment' ? step : -step), minTo, maxTo);
      modal.sizeLabel = null;
    }
    renderSizeDialog();
    restoreMatch(picker, button);
  });

  picker.addEventListener('cancel', () => { modal = null; });
  document.getElementById('language').addEventListener('click', () => {
    lang = lang === 'en' ? 'zh' : 'en';
    writeStorage(languagesKey, lang);
    render();
  });
  document.getElementById('nav-new').addEventListener('click', () => go('wizard'));
  document.getElementById('nav-archive').addEventListener('click', () => go('archive'));
  render();
})();
