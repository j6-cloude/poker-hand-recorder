(function () {
  "use strict";

  const STREETS = Object.freeze(["preflop", "flop", "turn", "river"]);
  const EARLY_POSITIONS = {
    3: [],
    4: ["UTG"],
    5: ["UTG", "CO"],
    6: ["UTG", "HJ", "CO"],
    7: ["UTG", "LJ", "HJ", "CO"],
    8: ["UTG", "UTG+1", "LJ", "HJ", "CO"],
    9: ["UTG", "UTG+1", "UTG+2", "LJ", "HJ", "CO"],
  };

  function positions(tableSize, button) {
    if (!Number.isInteger(tableSize) || tableSize < 2 || tableSize > 9 ||
        !Number.isInteger(button) || button < 0 || button >= tableSize) {
      throw new RangeError("Invalid table size or button seat");
    }
    const clockwise = tableSize === 2
      ? ["BTN/SB", "BB"]
      : ["BTN", "SB", "BB", ...EARLY_POSITIONS[tableSize]];
    const bySeat = Array(tableSize);
    clockwise.forEach((position, offset) => {
      bySeat[(button + offset) % tableSize] = position;
    });
    return bySeat;
  }

  // Amounts are integer hundredths of one chip. Antes contribute to the pot
  // without counting towards a player's call on the first street.
  function post(state, seat, amount, type, countsAsBet = false) {
    const player = state.players[seat];
    const paid = Math.min(player.stack, amount);
    if (!paid) return;
    player.stack -= paid;
    player.committed += paid;
    if (countsAsBet) player.streetCommitted += paid;
    player.allIn = player.stack === 0;
    state.pot += paid;
    state.forced.push({ seat, amount: paid, type });
    if (type === "bb-ante") state.deadAnte = paid;
  }

  function startHand({ button, stacks, smallBlind, bigBlind, ante = 0, anteType = ante ? "each" : "none" }) {
    if (!Array.isArray(stacks)) throw new RangeError("Invalid starting stacks");
    const labels = positions(stacks.length, button);
    if (Array.from(stacks).some(stack => !Number.isSafeInteger(stack) || stack <= 0) ||
        !Number.isSafeInteger(stacks.reduce((sum, stack) => sum + stack, 0)) ||
        !Number.isSafeInteger(smallBlind) || !Number.isSafeInteger(bigBlind) || smallBlind <= 0 || smallBlind > bigBlind ||
        !Number.isSafeInteger(ante) || ante < 0 || !["none", "each", "bb"].includes(anteType)) {
      throw new RangeError("Invalid blinds, ante or starting stacks");
    }

    const sbSeat = stacks.length === 2 ? button : (button + 1) % stacks.length;
    const bbSeat = (sbSeat + 1) % stacks.length;
    const state = {
      button, bbSeat, bigBlind,
      street: STREETS[0], actor: null, bet: bigBlind, minRaise: bigBlind,
      pot: 0, deadAnte: 0, complete: false, roundComplete: false,
      actedAt: stacks.map(() => null), forced: [], refunds: [], lastAction: null,
      players: stacks.map((stack, seat) => ({
        seat, position: labels[seat], startingStack: stack, stack,
        committed: 0, streetCommitted: 0, folded: false, allIn: false,
      })),
    };

    if (anteType === "each") state.players.forEach(({ seat }) => post(state, seat, ante, "ante"));
    post(state, sbSeat, smallBlind, "small-blind", true);
    post(state, bbSeat, bigBlind, "big-blind", true);
    if (anteType === "bb") post(state, bbSeat, ante, "bb-ante");
    return setNextActor(state, bbSeat);
  }

  function closeRound(state, liveCount) {
    const [largest, second] = [...state.players].sort((a, b) => b.streetCommitted - a.streetCommitted);
    const excess = largest.streetCommitted - second.streetCommitted;
    if (excess > 0) {
      largest.stack += excess;
      largest.committed -= excess;
      largest.streetCommitted -= excess;
      largest.allIn = false;
      state.pot -= excess;
      state.refunds.push({ street: state.street, seat: largest.seat, amount: excess });
    }
    state.bet = largest.streetCommitted;
    state.actor = null;
    state.roundComplete = true;
    state.complete = liveCount === 1 || state.street === "river";
    return state;
  }

  function setNextActor(state, previousSeat) {
    const live = state.players.filter(player => !player.folded);
    const able = live.filter(player => !player.allIn);
    if (live.length === 1 || able.length === 0) return closeRound(state, live.length);

    // With only one player able to bet, they can only respond to an actual
    // outstanding wager, including a big blind that was posted short.
    if (able.length === 1) {
      const [player] = able;
      state.bet = Math.max(0, ...live.filter(other => other !== player).map(other => other.streetCommitted));
      if (player.streetCommitted >= state.bet) return closeRound(state, live.length);
      state.actor = player.seat;
      return state;
    }

    for (let offset = 1; offset <= state.players.length; offset += 1) {
      const seat = (previousSeat + offset) % state.players.length;
      const player = state.players[seat];
      if (!player.folded && !player.allIn && (state.actedAt[seat] === null || player.streetCommitted < state.bet)) {
        state.actor = seat;
        return state;
      }
    }
    return closeRound(state, live.length);
  }

  function legalActions(state) {
    if (state.actor === null) return { actions: [], toCall: 0, callAmount: 0, minTo: null, maxTo: null };
    const player = state.players[state.actor];
    const toCall = state.bet - player.streetCommitted;
    const callAmount = Math.min(toCall, player.stack);
    const previousPrice = state.actedAt[player.seat];
    // Several short all-ins can collectively reopen the action for a player
    // who faces at least a full raise above the price of their last action.
    const canRaise = state.players.some(other => other !== player && !other.folded && !other.allIn) &&
      (previousPrice === null || previousPrice === 0 || state.bet - previousPrice >= state.minRaise);
    const minTo = state.bet + state.minRaise;
    const maxTo = player.streetCommitted + player.stack;
    const actions = ["fold", toCall === 0 ? "check" : "call"];
    if (canRaise && maxTo >= minTo) actions.push(state.bet === 0 ? "bet" : "raise");
    if (player.stack <= toCall || (canRaise && maxTo > state.bet)) actions.push("all-in");
    return { actions, toCall, callAmount, minTo, maxTo };
  }

  function copyState(state) {
    return {
      ...state,
      actedAt: [...state.actedAt],
      refunds: [...state.refunds],
      players: state.players.map(player => ({ ...player })),
    };
  }

  function applyAction(state, { seat, type, amount }) {
    const { actions, callAmount, minTo, maxTo } = legalActions(state);
    if (seat !== state.actor || !actions.includes(type)) throw new RangeError("Action unavailable for this player");
    const next = copyState(state);
    const player = next.players[seat];
    let target = player.streetCommitted;
    let recordedAmount = null;

    if (type === "fold") player.folded = true;
    if (type === "call") target += callAmount;
    if (type === "bet" || type === "raise") {
      if (!Number.isSafeInteger(amount) || amount < minTo || amount > maxTo) throw new RangeError("Bet outside legal limits");
      target = amount;
      recordedAmount = amount;
    }
    if (type === "all-in") {
      target = maxTo;
      recordedAmount = maxTo;
    }

    const paid = target - player.streetCommitted;
    player.streetCommitted = target;
    player.committed += paid;
    player.stack -= paid;
    player.allIn = player.stack === 0;
    next.pot += paid;
    if (target > next.bet) {
      const increase = target - next.bet;
      if (increase >= next.minRaise) next.minRaise = increase;
      next.bet = target;
    }
    next.actedAt[seat] = next.bet;
    next.lastAction = { street: next.street, seat, type, amount: recordedAmount, paid };
    return setNextActor(next, seat);
  }

  function advanceStreet(state) {
    if (!state.roundComplete || state.complete) throw new RangeError("Cannot advance this street");
    const next = copyState(state);
    next.street = STREETS[STREETS.indexOf(state.street) + 1];
    next.bet = 0;
    next.minRaise = state.bigBlind;
    next.roundComplete = false;
    next.lastAction = null;
    next.actedAt.fill(null);
    next.players.forEach(player => { player.streetCommitted = 0; });
    return setNextActor(next, next.button);
  }

  function getPots(state) {
    const liveSeats = state.players.filter(player => !player.folded).map(player => player.seat);
    if (liveSeats.length === 1) return [{ amount: state.pot, eligible: liveSeats }];

    // A big blind ante is dead money in the main pot. The blind's own
    // contribution ceiling for side pots excludes that communal ante.
    const contributions = state.players.map(player => player.committed - (player.seat === state.bbSeat ? state.deadAnte : 0));
    const levels = [...new Set(contributions.filter(Boolean))].sort((a, b) => a - b);
    let previous = 0;
    const pots = [];
    for (const level of levels) {
      const participants = state.players.filter(({ seat }) => contributions[seat] >= level);
      const amount = (level - previous) * participants.length;
      const eligible = participants.filter(player => !player.folded).map(player => player.seat);
      const last = pots.at(-1);
      const sameEligible = last && last.eligible.length === eligible.length &&
        eligible.every((seat, index) => seat === last.eligible[index]);
      if (last && (!eligible.length || sameEligible)) last.amount += amount;
      else pots.push({ amount, eligible: eligible.length ? eligible : liveSeats });
      previous = level;
    }
    if (state.deadAnte) {
      if (pots.length) pots[0].amount += state.deadAnte;
      else pots.push({ amount: state.deadAnte, eligible: liveSeats });
    }
    return pots;
  }

  function settle(state, winnersByPot) {
    if (!state.complete) throw new RangeError("The hand is still in progress");
    const pots = getPots(state);
    const winners = winnersByPot ?? pots.map(pot => pot.eligible.length === 1 ? pot.eligible : []);
    if (!Array.isArray(winners) || winners.length !== pots.length) throw new RangeError("A winner is required for every pot");
    const { length } = state.players;
    const payouts = Array(length).fill(0);
    const clockwiseFromButton = seat => (seat - state.button + length - 1) % length;

    pots.forEach(({ amount, eligible }, index) => {
      const seats = winners[index];
      if (!Array.isArray(seats) || !seats.length || new Set(seats).size !== seats.length ||
          Array.from(seats).some(seat => !eligible.includes(seat))) {
        throw new RangeError("Invalid pot winners");
      }
      const ordered = [...seats].sort((a, b) => clockwiseFromButton(a) - clockwiseFromButton(b));
      const share = Math.floor(amount / ordered.length);
      const remainder = amount % ordered.length;
      ordered.forEach((seat, order) => { payouts[seat] += share + Number(order < remainder); });
    });
    const net = state.players.map(({ seat, committed }) => payouts[seat] - committed);
    return { payouts, net };
  }

  const RANKS = "23456789TJQKA";
  const CARD = /^[2-9TJQKA][shdc]$/;

  function compareRanks(a, b) {
    for (let index = 0; index < a.length; index += 1) {
      if (a[index] !== b[index]) return a[index] - b[index];
    }
    return 0;
  }

  function rankFive(cards) {
    const ranks = cards.map(card => RANKS.indexOf(card[0]) + 2).sort((a, b) => b - a);
    const flush = cards.every(card => card[1] === cards[0][1]);
    const distinct = [...new Set(ranks)];
    let straight = 0;
    if (distinct.length === 5) {
      if (ranks[0] - ranks[4] === 4) straight = ranks[0];
      else if (ranks[0] === 14 && ranks[1] === 5) straight = 5;
    }
    const sets = distinct.map(rank => [ranks.filter(value => value === rank).length, rank]);
    sets.sort((a, b) => b[0] - a[0] || b[1] - a[1]);
    const [[largest, first], [secondLargest, second] = []] = sets;
    const byCount = sets.map(([, rank]) => rank);
    if (flush && straight) return [8, straight];
    if (largest === 4) return [7, first, second];
    if (largest === 3 && secondLargest === 2) return [6, first, second];
    if (flush) return [5, ...ranks];
    if (straight) return [4, straight];
    if (largest === 3) return [3, ...byCount];
    if (largest === 2 && secondLargest === 2) return [2, ...byCount];
    if (largest === 2) return [1, ...byCount];
    return [0, ...ranks];
  }

  function rankSeven(cards) {
    let best = [0, 0];
    for (let first = 0; first < cards.length - 1; first += 1) {
      for (let second = first + 1; second < cards.length; second += 1) {
        const rank = rankFive(cards.filter((_, index) => index !== first && index !== second));
        if (compareRanks(rank, best) > 0) best = rank;
      }
    }
    return best;
  }

  function showdownWinners(state, board, holes) {
    if (!state.complete) return null;
    const pots = getPots(state);
    const contenders = [...new Set(pots.flatMap(pot => pot.eligible.length > 1 ? pot.eligible : []))];
    if (!contenders.length) return pots.map(pot => pot.eligible);
    if (!Array.isArray(board) || board.length !== 5 || !Array.isArray(holes) ||
        contenders.some(seat => !Array.isArray(holes[seat]) || holes[seat].length !== 2)) return null;
    const known = [...board, ...contenders.flatMap(seat => holes[seat])];
    if (known.some(card => typeof card !== "string" || !CARD.test(card)) || new Set(known).size !== known.length) return null;

    const ranks = new Map(contenders.map(seat => [seat, rankSeven([...board, ...holes[seat]])]));
    return pots.map(({ eligible }) => {
      if (eligible.length === 1) return eligible;
      const best = eligible.reduce((leader, seat) => compareRanks(ranks.get(seat), ranks.get(leader)) > 0 ? seat : leader);
      return eligible.filter(seat => compareRanks(ranks.get(seat), ranks.get(best)) === 0);
    });
  }

  const rules = Object.freeze({ STREETS, positions, startHand, legalActions, applyAction, advanceStreet, getPots, settle, showdownWinners });
  if (typeof module !== "undefined" && module.exports) module.exports = rules;
  else globalThis.PokerRules = rules;
}());
