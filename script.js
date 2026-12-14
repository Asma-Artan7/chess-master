/* Chess Master: UI, clocks, scores and computer opponent (rules come from chess.js) */
(() => {
  'use strict';

  const $ = (id) => document.getElementById(id);
  if (typeof Chess === 'undefined') {
    $('status').textContent = 'The chess library did not load. Check your connection and reload.';
    return;
  }

  const game = new Chess();
  const PIECES = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
  const VALUES = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };
  const NAMES = { w: 'White', b: 'Black' };
  const SCORE_KEY = 'chessMaster:scores';

  /* ---------- State ---------- */
  let selected = null;
  let clocks = { w: 600000, b: 600000 };
  let lastTick = Date.now();
  let result = '';     // text shown when the game has ended
  let aiTimer = null;
  let scores = loadScores();

  const isAi = () => $('mode').value === 'ai';
  const computerTurn = () => isAi() && game.turn() === 'b';

  /* ---------- Scoreboard (LocalStorage) ---------- */
  function loadScores() {
    const empty = { pvp: { w: 0, b: 0, d: 0 }, ai: { w: 0, b: 0, d: 0 } };
    try {
      const saved = JSON.parse(localStorage.getItem(SCORE_KEY));
      return { pvp: { ...empty.pvp, ...saved?.pvp }, ai: { ...empty.ai, ...saved?.ai } };
    } catch { return empty; }
  }

  // winner is 'w', 'b' or 'd' for a draw
  function finish(winner, text) {
    result = text;
    selected = null;
    scores[$('mode').value][winner] += 1;
    try { localStorage.setItem(SCORE_KEY, JSON.stringify(scores)); } catch { /* storage blocked */ }
    render();
  }

  function checkGameEnd() {
    if (game.in_checkmate()) {
      const winner = game.turn() === 'w' ? 'b' : 'w';
      finish(winner, `Checkmate! ${NAMES[winner]} wins`);
    } else if (game.in_stalemate()) finish('d', 'Draw by stalemate');
    else if (game.in_threefold_repetition()) finish('d', 'Draw by repetition');
    else if (game.insufficient_material()) finish('d', 'Draw: not enough pieces to mate');
    else if (game.in_draw()) finish('d', 'Draw by the fifty-move rule');
  }

  /* ---------- Board ---------- */
  const squares = {};
  for (let row = 0; row < 8; row++) {
    for (let col = 0; col < 8; col++) {
      const name = 'abcdefgh'[col] + (8 - row);
      const el = document.createElement('button');
      el.type = 'button';
      el.className = `square${(row + col) % 2 ? ' dark' : ''}`;
      el.addEventListener('click', () => onSquare(name));
      squares[name] = el;
      $('board').append(el);
    }
  }

  function renderBoard() {
    const history = game.history({ verbose: true });
    const last = history[history.length - 1];
    const targets = selected ? game.moves({ square: selected, verbose: true }) : [];

    Object.entries(squares).forEach(([name, el]) => {
      const piece = game.get(name);
      const target = targets.find((m) => m.to === name);
      el.classList.toggle('selected', name === selected);
      el.classList.toggle('last', !!last && (last.from === name || last.to === name));
      el.classList.toggle('hint', !!target);
      el.classList.toggle('capture', !!target && !!piece);
      el.classList.toggle('check', game.in_check() && piece?.type === 'k' && piece.color === game.turn());
      el.setAttribute('aria-label', piece ? `${name}, ${NAMES[piece.color]} ${PIECES[piece.type]}` : name);

      let html = piece ? `<i class="piece ${piece.color} fa-solid fa-chess-${PIECES[piece.type]}"></i>` : '';
      if (name[0] === 'a') html += `<span class="coord rank">${name[1]}</span>`;
      if (name[1] === '1') html += `<span class="coord file">${name[0]}</span>`;
      el.innerHTML = html;
    });
  }

  // Slide the piece from its old square to its new one
  function animate(from, to) {
    const piece = squares[to].querySelector('.piece');
    if (!piece?.animate || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const a = squares[from].getBoundingClientRect();
    const b = squares[to].getBoundingClientRect();
    piece.animate(
      [{ transform: `translate(${a.left - b.left}px, ${a.top - b.top}px)` }, { transform: 'none' }],
      { duration: 280, easing: 'ease-out' }
    );
  }

  /* ---------- Panel ---------- */
  const formatClock = (ms) => {
    const s = Math.ceil(ms / 1000);
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  };

  function renderClocks() {
    ['w', 'b'].forEach((color) => {
      const key = color.toUpperCase();
      $(`time${key}`).textContent = formatClock(clocks[color]);
      $(`clock${key}`).classList.toggle('active', !result && game.turn() === color);
    });
  }

  function renderPanel() {
    const ai = isAi();
    const score = scores[$('mode').value];
    $('nameW').textContent = ai ? 'You (White)' : 'White';
    $('nameB').textContent = ai ? 'Computer' : 'Black';
    $('labelW').textContent = ai ? 'Wins' : 'White wins';
    $('labelB').textContent = ai ? 'Losses' : 'Black wins';
    $('scoreW').textContent = score.w;
    $('scoreB').textContent = score.b;
    $('scoreD').textContent = score.d;
    $('level').disabled = !ai;

    const moves = game.history();
    $('undo').disabled = !moves.length || !!result;
    const rows = [];
    for (let i = 0; i < moves.length; i += 2) {
      const li = document.createElement('li');
      li.innerHTML = `<span>${i / 2 + 1}.</span><span>${moves[i]}</span><span>${moves[i + 1] ?? ''}</span>`;
      rows.push(li);
    }
    $('history').replaceChildren(...rows);
    $('history').scrollTop = $('history').scrollHeight;

    $('status').textContent = result
      || (computerTurn() ? 'Computer is thinking…' : `${NAMES[game.turn()]} to move${game.in_check() ? ': check!' : ''}`);
  }

  function render() {
    renderBoard();
    renderPanel();
    renderClocks();
  }

  /* ---------- Moves ---------- */
  function onSquare(name) {
    if (result || computerTurn()) return;
    const moves = selected ? game.moves({ square: selected, verbose: true }).filter((m) => m.to === name) : [];

    if (moves.length) {
      if (moves[0].flags.includes('p')) askPromotion(selected, name);
      else makeMove({ from: selected, to: name });
      return;
    }
    const piece = game.get(name);
    selected = piece && piece.color === game.turn() && name !== selected ? name : null;
    renderBoard();
  }

  function askPromotion(from, to) {
    $('choices').replaceChildren(...['q', 'r', 'b', 'n'].map((type) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.setAttribute('aria-label', PIECES[type]);
      button.innerHTML = `<i class="fa-solid fa-chess-${PIECES[type]}"></i>`;
      button.addEventListener('click', () => {
        $('promotion').close();
        if (!result) makeMove({ from, to, promotion: type });
      });
      return button;
    }));
    $('promotion').showModal();
  }

  function makeMove(input) {
    tick();
    if (result) return;
    const move = game.move(input);
    if (!move) return;
    selected = null;
    lastTick = Date.now();
    render();
    animate(move.from, move.to);
    // Castling moves the rook as well
    const rank = move.from[1];
    if (move.flags.includes('k')) animate(`h${rank}`, `f${rank}`);
    if (move.flags.includes('q')) animate(`a${rank}`, `d${rank}`);
    checkGameEnd();
    scheduleComputer();
  }

  /* ---------- Computer opponent: minimax with alpha-beta pruning ---------- */
  // Score from the point of view of the side to move
  function evaluate() {
    let score = 0;
    game.board().forEach((row, r) => row.forEach((piece, c) => {
      if (!piece) return;
      const centre = 7 - Math.abs(3.5 - r) - Math.abs(3.5 - c);
      const value = VALUES[piece.type] + (piece.type === 'k' ? 0 : centre * 5);
      score += piece.color === game.turn() ? value : -value;
    }));
    return score;
  }

  const orderedMoves = () =>
    game.moves({ verbose: true }).sort((a, b) => (VALUES[b.captured] || 0) - (VALUES[a.captured] || 0));

  function search(depth, alpha, beta) {
    if (depth === 0) return game.in_checkmate() ? -100000 : evaluate();
    const moves = orderedMoves();
    if (!moves.length) return game.in_check() ? -100000 - depth : 0;
    for (const move of moves) {
      game.move(move);
      const score = -search(depth - 1, -beta, -alpha);
      game.undo();
      if (score >= beta) return beta;
      alpha = Math.max(alpha, score);
    }
    return alpha;
  }

  function chooseMove() {
    const depth = Number($('level').value);
    const moves = orderedMoves();
    if (depth === 0) return moves[Math.floor(Math.random() * moves.length)];
    let best = [];
    let bestScore = -Infinity;
    moves.forEach((move) => {
      game.move(move);
      const score = -search(depth - 1, -Infinity, 1 - bestScore);
      game.undo();
      if (score > bestScore) { bestScore = score; best = [move]; }
      else if (score === bestScore) best.push(move);
    });
    return best[Math.floor(Math.random() * best.length)];
  }

  function scheduleComputer() {
    clearTimeout(aiTimer);
    if (!result && computerTurn()) aiTimer = setTimeout(() => makeMove(chooseMove()), 450);
  }

  /* ---------- Clocks ---------- */
  function tick() {
    const now = Date.now();
    const elapsed = now - lastTick;
    lastTick = now;
    if (result || !game.history().length) return; // clocks start after the first move
    const color = game.turn();
    clocks[color] = Math.max(0, clocks[color] - elapsed);
    renderClocks();
    if (clocks[color] > 0) return;

    clearTimeout(aiTimer);
    $('promotion').close();
    const other = color === 'w' ? 'b' : 'w';
    const loneKing = game.board().flat().filter((p) => p?.color === other).length === 1;
    finish(loneKing ? 'd' : other, loneKing ? 'Time out: draw' : `Time out! ${NAMES[other]} wins`);
  }
  setInterval(tick, 200);

  /* ---------- Controls ---------- */
  function newGame() {
    clearTimeout(aiTimer);
    game.reset();
    selected = null;
    result = '';
    clocks.w = clocks.b = Number($('minutes').value) * 60000;
    lastTick = Date.now();
    render();
  }

  $('undo').addEventListener('click', () => {
    clearTimeout(aiTimer);
    tick();
    if (result) return;
    game.undo();
    // Against the computer, also take back its reply so it is your turn again
    if (computerTurn()) game.undo();
    selected = null;
    render();
  });

  $('restart').addEventListener('click', () => {
    if (!result && game.history().length && !confirm('Restart and lose the current game?')) return;
    newGame();
  });

  // Changing mode or time starts a fresh game
  ['mode', 'minutes'].forEach((id) => $(id).addEventListener('change', newGame));

  newGame();
})();
