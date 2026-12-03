const { test } = require("node:test");
const assert = require("node:assert/strict");
const rules = require("../rules.js");

function hand(stacks, overrides = {}) {
  return rules.startHand({ button: 0, stacks, smallBlind: 50, bigBlind: 100, ...overrides });
}

function play(state, seat, type, amount) {
  assert.equal(state.actor, seat);
  const next = rules.applyAction(state, { seat, type, amount });
  const chipsAtStart = state.players.reduce((sum, player) => sum + player.startingStack, 0);
  assert.equal(next.pot + next.players.reduce((sum, player) => sum + player.stack, 0), chipsAtStart);
  assert.equal(next.pot, next.players.reduce((sum, player) => sum + player.committed, 0));
  return next;
}

function runout(state) {
  while (!state.complete) {
    if (state.roundComplete) state = rules.advanceStreet(state);
    else state = play(state, state.actor, "check");
  }
  return state;
}

test("rotates unique position labels around the button for each supported table size", () => {
  assert.deepEqual(rules.positions(2, 1), ["BB", "BTN/SB"]);
  assert.deepEqual(rules.positions(6, 4), ["BB", "UTG", "HJ", "CO", "BTN", "SB"]);
  assert.deepEqual(rules.positions(9, 0), ["BTN", "SB", "BB", "UTG", "UTG+1", "UTG+2", "LJ", "HJ", "CO"]);
  for (let size = 2; size <= 9; size += 1) {
    for (let button = 0; button < size; button += 1) {
      const labels = rules.positions(size, button);
      assert.equal(new Set(labels).size, size);
      assert.match(labels[button], /^BTN/);
      assert.equal(labels[(button + (size === 2 ? 1 : 2)) % size], "BB");
    }
  }
  assert.throws(() => rules.positions(10, 0), RangeError);
  assert.throws(() => rules.positions(6, 6), RangeError);
});

test("posts blinds and antes, preserves stack accounting, and refunds an uncalled bet", () => {
  let state = hand([1000, 1000, 1000], { ante: 10 });
  assert.equal(state.actor, 0);
  assert.equal(state.pot, 180);
  assert.deepEqual(state.players.map(player => player.stack), [990, 940, 890]);
  assert.deepEqual(state.players.map(player => player.streetCommitted), [0, 50, 100]);

  state = play(state, 0, "raise", 300);
  assert.deepEqual(state.lastAction, { street: "preflop", seat: 0, type: "raise", amount: 300, paid: 300 });
  state = play(state, 1, "fold");
  assert.equal(rules.legalActions(state).toCall, 200);
  state = play(state, 2, "call");
  assert.equal(state.roundComplete, true);
  assert.equal(state.complete, false);
  assert.equal(state.pot, 680);

  state = rules.advanceStreet(state);
  assert.equal(state.street, "flop");
  assert.deepEqual(state.players.map(player => player.streetCommitted), [0, 0, 0]);
  state = play(state, 2, "check");
  state = play(state, 0, "bet", 300);
  state = play(state, 2, "fold");
  assert.equal(state.complete, true);
  assert.equal(state.actor, null);
  assert.equal(state.pot, 680);
  assert.deepEqual(state.refunds, [{ street: "flop", seat: 0, amount: 300 }]);
  assert.deepEqual(rules.settle(state), { payouts: [680, 0, 0], net: [370, -60, -310] });
});

test("acts button first heads-up preflop and big blind first on every later street", () => {
  let state = hand([1000, 1000], { button: 1 });
  assert.equal(state.players[1].streetCommitted, 50);
  state = play(state, 1, "call");
  assert.deepEqual(rules.legalActions(state).actions, ["fold", "check", "raise", "all-in"]);
  state = play(state, 0, "check");
  for (const street of ["flop", "turn", "river"]) {
    state = rules.advanceStreet(state);
    assert.equal(state.street, street);
    state = play(state, 0, "check");
    state = play(state, 1, "check");
  }
  assert.equal(state.complete, true);
});

test("keeps a nominal short big blind until only one player can respond", () => {
  let state = hand([1000, 1000, 70]);
  assert.equal(rules.legalActions(state).toCall, 100);
  state = play(state, 0, "fold");
  const options = rules.legalActions(state);
  assert.deepEqual(options.actions, ["fold", "call"]);
  assert.equal(options.toCall, 20);
  state = play(state, 1, "call");
  assert.equal(state.pot, 140);
  assert.equal(state.roundComplete, true);
  assert.equal(rules.advanceStreet(state).roundComplete, true);
});

test("automatically returns a forced bet that has no possible caller", () => {
  const state = hand([1000, 25]);
  assert.equal(state.actor, null);
  assert.equal(state.pot, 50);
  assert.deepEqual(state.refunds, [{ street: "preflop", seat: 0, amount: 25 }]);
});

test("limits a single short all-in and reopens action when short raises add up to a full raise", () => {
  function afterShortRaises(lastStack) {
    let state = hand([2000, 2000, 2000, 2000, 500, lastStack]);
    state = play(state, 3, "raise", 400);
    assert.equal(rules.legalActions(state).minTo, 700);
    assert.deepEqual(rules.legalActions(state).actions, ["fold", "call", "all-in"]);
    state = play(state, 4, "all-in");
    state = play(state, 5, "all-in");
    state = play(state, 0, "fold");
    state = play(state, 1, "fold");
    return play(state, 2, "call");
  }
  const closed = afterShortRaises(650);
  assert.equal(closed.actor, 3);
  assert.deepEqual(rules.legalActions(closed).actions, ["fold", "call"]);
  assert.throws(() => rules.applyAction(closed, { seat: 3, type: "raise", amount: 950 }), RangeError);
  const reopened = afterShortRaises(700);
  assert.equal(reopened.actor, 3);
  assert.deepEqual(rules.legalActions(reopened).actions, ["fold", "call", "raise", "all-in"]);
  assert.equal(rules.legalActions(reopened).minTo, 1000);
  assert.throws(() => rules.applyAction(reopened, { seat: 3, type: "raise", amount: 999 }), RangeError);
  assert.equal(play(reopened, 3, "raise", 1000).actor, 2);
});

test("a player who checked can raise over a short opening all-in", () => {
  let state = hand([1000, 1000, 130]);
  state = play(state, 0, "call");
  state = play(state, 1, "call");
  state = play(state, 2, "check");
  state = rules.advanceStreet(state);
  state = play(state, 1, "check");
  state = play(state, 2, "all-in");
  state = play(state, 0, "call");
  assert.equal(state.actor, 1);
  assert.equal(rules.legalActions(state).minTo, 130);
  assert.ok(rules.legalActions(state).actions.includes("raise"));
});

test("returns the unmatched part of an all-in and skips actors through the runout", () => {
  let state = hand([1000, 500]);
  state = play(state, 0, "all-in");
  assert.equal(state.lastAction.paid, 950);
  assert.equal(rules.legalActions(state).callAmount, 400);
  state = play(state, 1, "call");
  assert.deepEqual(state.refunds, [{ street: "preflop", seat: 0, amount: 500 }]);
  assert.deepEqual(state.players.map(player => player.stack), [500, 0]);
  assert.deepEqual(state.players.map(player => player.allIn), [false, true]);
  assert.equal(state.pot, 1000);
  for (const street of ["flop", "turn", "river"]) {
    state = rules.advanceStreet(state);
    assert.equal(state.street, street);
    assert.equal(state.actor, null);
    assert.equal(state.roundComplete, true);
  }
  assert.equal(state.complete, true);
});

test("calculates and settles side pots only among eligible players", () => {
  let state = hand([300, 600, 1000]);
  state = play(state, 0, "all-in");
  state = play(state, 1, "all-in");
  state = play(state, 2, "call");
  state = runout(state);
  assert.deepEqual(rules.getPots(state), [
    { amount: 900, eligible: [0, 1, 2] },
    { amount: 600, eligible: [1, 2] },
  ]);
  const board = ["2s", "7h", "9c", "Js", "3d"];
  const holes = [["As", "Ad"], ["Ks", "Kd"], ["Qs", "Qd"]];
  const winners = rules.showdownWinners(state, board, holes);
  assert.deepEqual(winners, [[0], [1]]);
  assert.deepEqual(rules.settle(state, winners), { payouts: [900, 600, 0], net: [600, 0, -600] });
  assert.throws(() => rules.settle(state, [[0], [0]]), RangeError);
  assert.throws(() => rules.settle(state, [[1, 1], [2]]), RangeError);
  assert.throws(() => rules.settle(state, [[1]]), RangeError);
});

test("includes folded money in one contested pot and awards a tie's odd chip clockwise", () => {
  let state = hand([20, 20, 20], { smallBlind: 1, bigBlind: 2 });
  state = play(state, 0, "call");
  state = play(state, 1, "fold");
  state = play(state, 2, "check");
  state = runout(state);
  assert.deepEqual(rules.getPots(state), [{ amount: 5, eligible: [0, 2] }]);
  const winners = rules.showdownWinners(state, ["As", "Ks", "Qs", "Js", "Ts"], [["2s", "3s"], [], ["4s", "5s"]]);
  assert.deepEqual(winners, [[0, 2]]);
  assert.deepEqual(rules.settle(state, winners), { payouts: [2, 0, 3], net: [0, -1, 1] });
});

test("posts a single big blind ante as dead money in the main pot", () => {
  const early = hand([1000, 1000, 140], { ante: 100, anteType: "bb" });
  assert.deepEqual(early.forced, [
    { seat: 1, amount: 50, type: "small-blind" },
    { seat: 2, amount: 100, type: "big-blind" },
    { seat: 2, amount: 40, type: "bb-ante" },
  ]);
  assert.equal(early.pot, 190);

  let state = hand([150, 1000, 1000], { ante: 100, anteType: "bb" });
  state = play(state, 0, "call");
  state = play(state, 1, "call");
  state = play(state, 2, "check");
  state = rules.advanceStreet(state);
  state = play(state, 1, "bet", 100);
  state = play(state, 2, "call");
  state = play(state, 0, "all-in");
  state = runout(state);
  assert.deepEqual(rules.getPots(state), [
    { amount: 550, eligible: [0, 1, 2] },
    { amount: 100, eligible: [1, 2] },
  ]);
});

test("compares the best five Hold'em cards and detects an unknown showdown", () => {
  let state = hand([1000, 1000]);
  state = play(state, 0, "all-in");
  state = play(state, 1, "call");
  state = runout(state);
  const board = ["2s", "3d", "4c", "Kh", "Kc"];
  assert.deepEqual(rules.showdownWinners(state, board, [["As", "5d"], ["Ks", "Qc"]]), [[0]]);
  assert.deepEqual(rules.showdownWinners(state, board, [["As", "5d"], ["Ks", "2c"]]), [[1]]);
  assert.equal(rules.showdownWinners(state, board, [["As", "5d"], []]), null);
  assert.equal(rules.showdownWinners(state, board, [["As", "5d"], ["As", "Qc"]]), null);
});

test("rejects out-of-order and illegal actions without touching earlier snapshots", () => {
  const state = hand([1000, 1000, 1000]);
  const original = JSON.stringify(state);
  assert.throws(() => rules.applyAction(state, { seat: 1, type: "call" }), RangeError);
  assert.throws(() => rules.applyAction(state, { seat: 0, type: "check" }), RangeError);
  assert.throws(() => rules.advanceStreet(state), RangeError);
  assert.throws(() => rules.settle(state, [[0]]), RangeError);
  assert.throws(() => hand([1000, -1, 1000]), RangeError);
  play(state, 0, "call");
  assert.equal(JSON.stringify(state), original);
});
