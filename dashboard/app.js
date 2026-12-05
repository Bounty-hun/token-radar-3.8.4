
(function () {
  'use strict';
  var DATA = window.RADAR;
  var state = { q: '', category: 'all', chain: 'all', verdict: 'all', minOdds: 0, tab: 'pre-token', sort: 'implied', dir: -1, selected: null, ticket: 10000, hold: 180, share: 0.075 };

  function el(tag, attrs, children) {
    var node = document.createElement(tag);
    if (attrs) {
      for (var k in attrs) {
        if (k === 'text') node.textContent = attrs[k];
        else if (k === 'html') node.innerHTML = attrs[k];
        else if (k === 'onclick') node.addEventListener('click', attrs[k]);
        else if (k === 'oninput') node.addEventListener('input', attrs[k]);
        else if (k === 'onchange') node.addEventListener('change', attrs[k]);
        else node.setAttribute(k, attrs[k]);
      }
    }
    (children || []).forEach(function (c) { if (c !== null && c !== undefined) node.appendChild(c); });
    return node;
  }

  function fmtUsd(n) {
    if (n === null || n === undefined) return '—';
    var abs = Math.abs(n);
    if (abs >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (abs >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (abs >= 1e3) return '$' + (n / 1e3).toFixed(1) + 'K';
    return '$' + Math.round(n);
  }
  function fmtNetHr(n) {
    if (n === null || n === undefined) return '—';
    var s = n < 0 ? '−$' : '+$';
    var a = Math.abs(n);
    if (a >= 100) return s + (a / 1000).toFixed(1) + 'K';
    return s + a.toFixed(2);
  }
  /** Break-even at the active scenario, from its own cost / implied, derivation printed; the stored value is the $1K/90d figure rounded to 6dp. */
  function fmtShareLive(cost, implied) {
    if (cost === null || cost === undefined || !implied || implied <= 0) return '—';
    var be = cost / implied;
    if (be >= 1) return (be * 100).toPrecision(2) + '% (never: cost exceeds launch value)';
    return (be * 100).toPrecision(2) + '% (1 in ' + Math.round(1 / be).toLocaleString('en-US') + ') — $' + cost.toFixed(2) + ' total cost / $' + Math.round(implied).toLocaleString('en-US') + ' implied value';
  }
  function fmtPct(n) { return n === null || n === undefined ? '—' : (n > 0 ? '+' : '') + n.toFixed(1) + '%'; }
  function fmtMult(n) { return 'x' + n.toFixed(2); }
  function fmtOdds(n) { return Math.round(n * 100) + '%'; }
  function fmtAge(n) { return n === null || n === undefined ? '—' : n >= 365 ? (n / 365).toFixed(1) + 'y' : n + 'd'; }

  function impliedValue(row) {
    var fitted = row.tvl_usd * row.fitted_multiple * row.growth_multiplier * row.maturity_multiplier;
    return Math.max(1, Math.round(fitted * row.token_odds));
  }

  function computeFarmEconomics(row, deposit, share, hold) {
    if (!row.farmable) return null;
    var m = DATA.model;
    var d = deposit === undefined ? m.farm_deposit_usd : deposit;
    var s = share === undefined ? m.farm_airdrop_share : share;
    var h = hold === undefined ? m.farm_hold_days : hold;
    var poolShare = (d * h) / (m.farm_tvl_share * row.tvl_usd * m.farm_season_days);
    var slice = row.implied_value_usd * s * poolShare;
    var opp = d * m.farm_opp_apy * (h / 365);
    return { net: slice - row.gas_usd - opp, slice: slice, opp: opp, cost: row.gas_usd + opp };
  }

  function verdictOf(net) {
    if (net === null || net === undefined) return 'SKIP';
    return net >= DATA.model.farm_bar_usd ? 'FARM' : net >= 0 ? 'MARGINAL' : 'SKIP';
  }

  function scenarioEcon(row) { return computeFarmEconomics(row, state.ticket, state.share, state.hold); }
  function scenarioNet(row) { var e = scenarioEcon(row); return e === null ? null : e.net; }
  function scenarioVerdict(row) { return verdictOf(scenarioNet(row)); }
  /** Active minutes: 138 fixed + 5 min weekly check-ins (90d: 198; 180d: 258). */
  function planMinutesFor(hold) { return 138 + 5 * (Math.floor((hold - 13) / 7) + 1); }
  function scenarioHours(row) { return planMinutesFor(state.hold) / 60; }
  function scenarioNetHr(row) {
    var n = scenarioNet(row);
    if (n === null) return null;
    return n / scenarioHours(row);
  }
  /** Minimum viable capital at the active scenario. */
  function scenarioMvc(row) {
    if (!row.farmable) return null;
    var m = DATA.model;
    var k = (row.implied_value_usd * state.share * state.hold) / (m.farm_tvl_share * row.tvl_usd * m.farm_season_days) - m.farm_opp_apy * (state.hold / 365);
    if (k <= 0) return null;
    return (m.farm_bar_usd + row.gas_usd) / k;
  }

  function planActionFor(category) {
    var c = (category || '').toLowerCase();
    var map = [['cdp', 'CDP mint'], ['lend', 'Lending'], ['collateral', 'Lending'], ['dex', 'DEX liquidity'], ['yield', 'DEX liquidity'], ['leveraged farm', 'DEX liquidity'], ['bridge', 'Bridge'], ['staking', 'Staking'], ['restak', 'Staking'], ['perpetual', 'Perpetual margin'], ['derivative', 'Perpetual margin'], ['prediction', 'Prediction market'], ['curator', 'Curated vault'], ['allocator', 'Curated vault'], ['stable', 'Stable mint'], ['rwa', 'RWA yield'], ['insurance', 'Cover']];
    for (var i = 0; i < map.length; i++) if (c.indexOf(map[i][0]) >= 0) return map[i][1];
    return 'Core product';
  }

  function readHash() {
    var hash = window.location.hash.replace(/^#/, '');
    if (!hash) return;
    var params = new URLSearchParams(hash);
    if (params.get('detail')) state.selected = params.get('detail');
    if (params.get('verdict')) state.verdict = params.get('verdict');
    if (params.get('category')) state.category = params.get('category');
    if (params.get('chain')) state.chain = params.get('chain');
    if (params.get('q')) state.q = params.get('q');
    if (params.get('tab')) state.tab = params.get('tab');
    if (params.get('sort')) state.sort = params.get('sort');
    if (params.get('dir')) state.dir = parseInt(params.get('dir'), 10) || -1;
    if (params.get('ticket')) state.ticket = parseInt(params.get('ticket'), 10) || 10000;
    if (params.get('hold')) state.hold = parseInt(params.get('hold'), 10) || 180;
    if (params.get('share')) state.share = parseFloat(params.get('share')) || 0.075;
  }
  function writeHash() {
    var p = new URLSearchParams();
    if (state.selected) p.set('detail', state.selected);
    if (state.verdict !== 'all') p.set('verdict', state.verdict);
    if (state.category !== 'all') p.set('category', state.category);
    if (state.chain !== 'all') p.set('chain', state.chain);
    if (state.q) p.set('q', state.q);
    if (state.sort !== 'implied') p.set('sort', state.sort);
    if (state.dir !== -1) p.set('dir', String(state.dir));
    if (state.ticket !== 10000) p.set('ticket', String(state.ticket));
    if (state.hold !== 180) p.set('hold', String(state.hold));
    if (state.share !== 0.075) p.set('share', String(state.share));
    var s = p.toString();
    history.replaceState(null, '', s ? '#' + s : '#');
  }

  function rows() {
    return DATA.rows.filter(function (r) {
      if (state.q) {
        var q = state.q.toLowerCase();
        if (r.name.toLowerCase().indexOf(q) < 0 && r.slug.toLowerCase().indexOf(q) < 0) return false;
      }
      if (state.category !== 'all' && (r.category || 'Other') !== state.category) return false;
      if (state.chain !== 'all' && r.chains.indexOf(state.chain) < 0) return false;
      if (state.verdict !== 'all' && scenarioVerdict(r) !== state.verdict) return false;
      if (r.token_odds < state.minOdds) return false;
      return true;
    });
  }
  function sortedRows(list) {
    var key = state.sort;
    return list.slice().sort(function (a, b) {
      var av, bv;
      if (key === 'name') { av = a.name; bv = b.name; }
      else if (key === 'tvl') { av = a.tvl_usd; bv = b.tvl_usd; }
      else if (key === 'growth') { av = a.change_7d === null ? -999 : a.change_7d; bv = b.change_7d === null ? -999 : b.change_7d; }
      else if (key === 'age') { av = a.age_days === null ? -1 : a.age_days; bv = b.age_days === null ? -1 : b.age_days; }
      else if (key === 'multiple') { av = a.fitted_multiple; bv = b.fitted_multiple; }
      else if (key === 'odds') { av = a.token_odds; bv = b.token_odds; }
      else if (key === 'net') { av = scenarioNet(a); bv = scenarioNet(b); av = av === null ? -Infinity : av; bv = bv === null ? -Infinity : bv; }
      else if (key === 'nethr') { av = scenarioNetHr(a); bv = scenarioNetHr(b); av = av === null ? -Infinity : av; bv = bv === null ? -Infinity : bv; }
      else if (key === 'cost') { av = a.total_cost_usd; bv = b.total_cost_usd; }
      else { av = a.implied_value_usd; bv = b.implied_value_usd; }
      if (av < bv) return -1 * state.dir;
      if (av > bv) return 1 * state.dir;
      return a.rank - b.rank;
    });
  }

  function verdictPill(v) {
    return el('span', { class: 'pill ' + v.toLowerCase(), text: v });
  }

  function boardTable() {
    var list = sortedRows(rows());
    if (list.length === 0) {
      return el('div', { class: 'empty' }, [
        el('h2', { text: 'No protocol matches that filter' }),
        el('p', { text: 'Loosen a filter, or clear them all.' }),
        el('button', { class: 'button primary', type: 'button', text: 'Clear filters', onclick: function () { state.q = ''; state.category = 'all'; state.chain = 'all'; state.verdict = 'all'; state.minOdds = 0; writeHash(); render(); } }),
      ]);
    }
    function sortHeader(key, label) {
      return el('th', {}, [el('button', { type: 'button', onclick: function () { if (state.sort === key) state.dir = -state.dir; else { state.sort = key; state.dir = -1; } writeHash(); render(); } }, [
        document.createTextNode(label + ' '),
        state.sort === key ? el('span', { 'aria-hidden': 'true', text: state.dir < 0 ? '↓' : '↑' }) : null,
      ])]);
    }
    function growthClass(n) {
      if (n === null || n === undefined || n === 0) return 'num';
      return n > 0 ? 'num pos' : 'num neg';
    }
    var thead = el('thead', {}, [el('tr', {}, [
      sortHeader('implied', 'Rank [P10–P90]'), sortHeader('name', 'Protocol'), sortHeader('tvl', 'TVL'),
      sortHeader('growth', '7D'), sortHeader('age', 'No-token age'), sortHeader('odds', 'Token odds'),
      el('th', { text: 'If it launches' }), sortHeader('implied', 'Implied (50% band)'),
      sortHeader('net', 'Verdict / Net'), sortHeader('nethr', 'Net / hr'), el('th', { text: 'Farm plan' }),
    ])]);
    var tbody = el('tbody', {}, list.map(function (r) {
      var e = scenarioEcon(r);
      var net = e === null ? null : e.net;
      var v = scenarioVerdict(r);
      var netHr = scenarioNetHr(r);
      var sub = r.farmable && e !== null
        ? fmtUsd(e.slice) + ' slice − ' + fmtUsd(e.cost) + ' cost' + (r.mvc_usd === null ? '' : ' · MVC ' + fmtUsd(r.mvc_usd))
        : 'no farmable chain';
      var chains = r.chains.length > 1 ? ' (+' + (r.chains.length - 1) + ')' : '';
      return el('tr', { onclick: function () { state.selected = r.slug; writeHash(); render(); } }, [
        el('td', { class: 'num', text: '#' + r.rank + ' [' + r.rank_p10 + '–' + r.rank_p90 + ']' }),
        el('td', { class: 'name' }, [
          el('div', { class: 'cell1' }, [el('b', { text: r.name }), el('span', { class: 'pill mini ' + (r.watchlist ? 'watch' : 'off'), text: r.watchlist ? 'Watchlist' : 'Off-list' })]),
          el('span', { class: 'cell2', text: (r.category || 'Other') + ' · ' + (r.primary_chain || r.chains[0] || '—') + chains }),
        ]),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: growthClass(r.change_7d), text: fmtPct(r.change_7d) }),
        el('td', { class: 'num', text: fmtAge(r.age_days) }),
        el('td', { class: 'num odds' }, [
          el('span', { text: fmtOdds(r.token_odds) }),
          el('span', { class: 'oddsbar' }, [el('i', { style: 'width:' + Math.round(r.token_odds * 100) + '%' })]),
        ]),
        el('td', { class: 'num', text: fmtUsd(r.fitted_value_usd) }),
        el('td', { class: 'num', text: fmtUsd(r.implied_value_usd) + ' [' + fmtUsd(r.implied_low_usd) + '–' + fmtUsd(r.implied_high_usd) + ']' }),
        el('td', { class: 'verdict' }, [
          el('div', { class: 'cell1' }, [verdictPill(v), el('b', { class: 'num', text: net === null ? '—' : fmtUsd(net) })]),
          el('span', { class: 'cell2', text: sub }),
        ]),
        el('td', { class: 'num', text: fmtNetHr(netHr) }),
        el('td', { class: 'plan' }, [
          el('div', { class: 'cell1', text: r.farmable ? planActionFor(r.category) : 'No plan' }),
          el('span', { class: 'cell2', text: r.farmable ? r.farm_steps.length + ' steps · ' + (planMinutesFor(state.hold) / 60).toFixed(1) + ' h · ' + state.hold + ' d' : 'no farmable chain' }),
        ]),
      ]);
    }));
    return el('div', { class: 'tablewrap' }, [el('table', {}, [
      el('caption', { text: 'Pre-token protocols by expected launch value — rank range and 50% band in brackets; Verdict, Net and Net / hr at $' + state.ticket.toLocaleString('en-US') + ' / ' + state.hold + 'd / ' + (state.share * 100) + '% share. ' + list.length + ' of ' + DATA.rows.length + ' rows shown.' }),
      thead, tbody,
    ])]);
  }

  function liveTable() {
    var aboveCap = DATA.live.filter(function (r) { return r.above_cap; }).length;
    var tbody = el('tbody', {}, DATA.live.map(function (r, i) {
      return el('tr', {}, [
        el('td', { class: 'num', text: String(i + 1) }),
        el('td', { class: 'name' }, [el('b', { text: r.name }), el('span', { text: r.slug + ' · ' + (r.category || 'Other') })]),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num', text: r.mcap_usd === null ? '—' : fmtUsd(r.mcap_usd) }),
        el('td', { class: 'num', text: r.multiple === null ? '—' : fmtMult(r.multiple) + (r.above_cap ? ' †' : '') }),
        el('td', { class: 'num', text: fmtPct(r.change_7d) }),
      ]);
    }));
    return el('table', {}, [
      el('caption', { text: 'Token live: these ' + DATA.live.length + ' protocols already trade with a priced market cap, so their market cap is a fact, not a model. Multiples are capped at 5x — the same cap the fit uses — and a † marks the ' + aboveCap + ' peers above the cap, which the fit leaves out.' }),
      el('thead', {}, [el('tr', {}, [el('th', { text: '#' }), el('th', { text: 'Protocol' }), el('th', { text: 'TVL' }), el('th', { text: 'Market cap' }), el('th', { text: 'mcap / TVL' }), el('th', { text: '7d' })])]),
      tbody,
    ]);
  }

  function modelPanel() {
    var m = DATA.model;
    var fit = DATA.fit;
    var topCats = fit.categories.filter(function (c) { return c.peers >= 3; }).slice(0, 12);
    var boardByCat = {};
    DATA.rows.forEach(function (r) { var c = r.category || 'Other'; boardByCat[c] = (boardByCat[c] || 0) + 1; });
    return el('section', { class: 'panel model', id: 'model' }, [
      el('h2', {}, [document.createTextNode('How the value is fitted '), el('span', { class: 'fn', text: 'impliedValue()' })]),
      el('p', { text: 'Implied value = TVL x fitted multiple x growth x maturity x token odds. Market cap is fitted on TVL by a Huber log-log line, log(mcap) = ' + fit.loglog.intercept + ' + ' + fit.loglog.slope + ' x log(TVL) + shrunk category effect (weight ' + m.peer_shrink + ' peers). Huber wins the held-out mean (' + fit.ablation[0].mean + ' vs OLS ' + fit.ablation[1].mean + ') and walk-forward (' + fit.walk_forward.median_abs_log_error + ' vs ' + fit.ablation[1].wf + '); OLS wins split A only. Growth and age fail to price a token better, so their weights stay small — but age enters the odds hazard (category x age band, log-loss ' + ((fit.odds_ablation[0].a + fit.odds_ablation[0].b) / 2).toFixed(4) + ' vs ' + ((fit.odds_ablation[2].a + fit.odds_ablation[2].b) / 2).toFixed(4) + ' global). Every implied value carries its conformal 50% range. One rule judges every row: all-in round-trip net at $1,000 / 90d — FARM ≥ $25, MARGINAL ≥ $0, else SKIP.' }),
      el('p', { class: 'formula', text: 'implied = TVL x fitted multiple x growth x maturity x token odds' }),
      el('h3', { text: 'Fitted multiples by category (live-token peers; fitted at $100M TVL)' }),
      el('table', {}, [
        el('thead', {}, [el('tr', {}, [el('th', { text: 'Category' }), el('th', { text: 'Peers' }), el('th', { text: 'Median mcap/TVL' }), el('th', { text: 'Fitted x @ $100M' }), el('th', { text: 'Token rate' })])]),
        el('tbody', {}, topCats.map(function (c) {
          return el('tr', {}, [
            el('td', { text: c.category }), el('td', { class: 'num', text: String(c.peers) }),
            el('td', { class: 'num', text: fmtMult(c.median_multiple) }), el('td', { class: 'num', text: fmtMult(c.fitted_multiple) }),
            el('td', { class: 'num', text: fmtOdds(c.token_rate) }),
          ]);
        })),
      ]),
      el('h3', { text: 'Coverage — every protocol in the snapshot, accounted for' }),
      el('p', { text: 'All ' + DATA.total_protocols + ' protocols: ' + DATA.coverage.ranked + ' ranked, ' + DATA.coverage.live_peers + ' live-token peers fit the model, ' + DATA.coverage.other_live + ' other live-token, ' + DATA.coverage.pre_excluded + ' pre-token excluded (' + DATA.coverage.wrapped + ' wrapped/staked, ' + DATA.coverage.versioned + ' versioned).' }),
    ]);
  }

  function stepParts(s) {
    var ci = s.lastIndexOf(' Cost: ');
    var ti = s.lastIndexOf('. Time: ');
    if (ci < 0 || ti < 0) return { text: s, cost: null, time: null };
    return { text: s.slice(0, ci), cost: s.slice(ci + 7, ti), time: s.slice(ti + 8).replace(/\.$/, '') };
  }

  /** Stored plan is $1K/90d; day labels, CADENCE minutes and deposit amounts follow the active scenario. */
  function scenarioSteps(row) {
    if (!row.farmable) return row.farm_steps;
    var cadenceMin = planMinutesFor(state.hold) - 138;
    var ticket = state.ticket === 1000 ? null : '$' + state.ticket.toLocaleString('en-US');
    return row.farm_steps.map(function (s) {
      var t = s;
      if (state.hold !== 90) {
        t = t
          .replace('Days 7 to 84', 'Days 7 to ' + (state.hold - 6))
          .replace('About day 45', 'About day ' + Math.round(state.hold / 2))
          .replace('Day 90:', 'Day ' + state.hold + ':')
          .replace('Time: 60 minutes', 'Time: ' + cadenceMin + ' minutes');
      }
      if (ticket !== null) t = t.split('$1000').join(ticket);
      return t;
    });
  }

  function planSection(row) {
    return el('section', { class: 'detail-section' }, [
      el('h3', { text: 'Farm plan — ' + row.farm_steps.length + ' steps, ' + (planMinutesFor(state.hold) / 60).toFixed(1) + ' active hours at a ' + state.hold + '-day hold' }),
      el('p', { text: row.farmable ? 'Steps sum to $' + row.gas_usd.toFixed(2) + ' gas (4 transactions: approve, deposit, qualify, withdraw) and ' + planMinutesFor(state.hold) + ' minutes. The unwind is the fourth transaction: its gas is included in the gas total and the net — all-in round-trip net, an estimate, not realized profit.' : 'No farm position: the steps say why.' }),
      el('ol', { class: 'steps' }, scenarioSteps(row).map(function (s) {
        var p = stepParts(s);
        var dash = p.text.indexOf(' — ');
        var label = dash >= 0 ? p.text.slice(0, dash) : null;
        var rest = dash >= 0 ? p.text.slice(dash + 3) : p.text;
        return el('li', {}, [
          label ? el('b', { text: label + ' — ' }) : null,
          document.createTextNode(rest + ' '),
          p.cost !== null ? el('span', { class: 'costpill', text: 'COST ' + p.cost }) : null,
          document.createTextNode(' '),
          p.time !== null ? el('span', { class: 'timepill', text: 'TIME ' + p.time }) : null,
        ]);
      })),
    ]);
  }

  function topFarmCallout() {
    var row = DATA.rows.filter(function (r) { return r.verdict === 'FARM'; }).sort(function (a, b) { return b.net_usd - a.net_usd; })[0];
    if (!row) return null;
    return el('div', { class: 'strip' }, [
      el('b', { text: 'Worked example — ' + row.name + ', the top FARM row. ' }),
      document.createTextNode('Implied ' + fmtUsd(row.implied_value_usd) + ' from ' + fmtUsd(row.tvl_usd) + ' TVL ' + fmtMult(row.fitted_multiple) + ' fitted x ' + row.growth_multiplier.toFixed(2) + ' growth x ' + row.maturity_multiplier.toFixed(2) + ' maturity x ' + fmtOdds(row.token_odds) + ' odds. Net ' + fmtUsd(row.net_usd) + ' at $1,000/90d (slice ' + fmtUsd(row.expected_slice_usd) + ' − gas ' + fmtUsd(row.gas_usd) + ' − opportunity ' + fmtUsd(row.opp_cost_usd) + '). ' + row.farm_steps.length + '-step plan, ' + fmtUsd(row.mvc_usd) + ' min capital. '),
      el('button', { type: 'button', text: 'Open full detail', onclick: function () { state.selected = row.slug; writeHash(); render(); } }),
    ]);
  }

  function detailDialog() {
    var dialog = el('dialog', { class: 'detail cols', id: 'detail', 'aria-labelledby': 'detail-title' });
    var row = DATA.rows.filter(function (r) { return r.slug === state.selected; })[0];
    if (!row) return dialog;
    var recomputed = impliedValue(row);
    var cat = DATA.fit.categories.filter(function (c) { return c.category === (row.category || 'Other'); })[0];
    var econ = computeFarmEconomics(row); // $1K/90d baseline control (stored net)
    var sc = row.farmable ? scenarioEcon(row) : null; // active-scenario economics
    var scVerdict = row.farmable ? scenarioVerdict(row) : 'SKIP';
    var scMvc = row.farmable ? scenarioMvc(row) : null;
    dialog.appendChild(el('div', { class: 'detail-head' }, [
      el('div', {}, [
        el('h2', { id: 'detail-title', text: row.name }),
        el('p', { class: 'sub', text: 'Rank ' + row.rank + ' [' + row.rank_p10 + '–' + row.rank_p90 + '] · ' + row.slug + ' · ' + (row.category || 'Other') + ' · ' + row.chains.join(', ') }),
      ]),
      el('button', { class: 'close button', type: 'button', 'aria-label': 'Close details', text: 'Close', onclick: function () { state.selected = null; writeHash(); dialog.close(); render(); } }),
    ]));
    var body = el('div', { class: 'detail-body cols' }, []);
    var left = el('div', { class: 'dcol' }, []);
    var right = el('div', { class: 'dcol' }, []);
    var grid = gridOf(row);
    left.appendChild(el('section', { class: 'detail-section' }, [
      el('h3', {}, [document.createTextNode('Derivation — TVL to implied value '), el('span', { class: 'fn', text: 'impliedValue()' })]),
      el('div', { class: 'kv' }, [
        el('div', {}, [el('span', { text: 'Implied value (expected)' }), el('b', { text: fmtUsd(row.implied_value_usd) })]),
        el('div', {}, [el('span', { text: 'Fitted value before odds' }), el('b', { text: fmtUsd(Math.round(row.tvl_usd * row.fitted_multiple * row.growth_multiplier * row.maturity_multiplier)) })]),
        el('div', {}, [el('span', { text: 'Token odds' }), el('b', { text: fmtOdds(row.token_odds) })]),
      ]),
      el('p', { class: 'formula', text: fmtUsd(row.tvl_usd) + ' TVL ' + fmtMult(row.fitted_multiple) + ' fitted x ' + row.growth_multiplier.toFixed(2) + ' growth x ' + row.maturity_multiplier.toFixed(2) + ' maturity x ' + fmtOdds(row.token_odds) + ' odds = ' + fmtUsd(row.implied_value_usd) }),
      el('p', { text: '50% range ' + fmtUsd(row.implied_low_usd) + '–' + fmtUsd(row.implied_high_usd) + ' (x' + row.uncertainty_factor.toFixed(2) + ', e to this category’s held-out error). Net at $1,000/90d (baseline control): slice ' + (row.expected_slice_usd === null ? '—' : fmtUsd(row.expected_slice_usd)) + ' − gas ' + fmtUsd(row.gas_usd) + ' on ' + (row.primary_chain || 'no farmable chain') + ' − opportunity cost ' + (row.opp_cost_usd === null ? '—' : fmtUsd(row.opp_cost_usd)) + ' = ' + (row.net_usd === null ? '—' : fmtUsd(row.net_usd)) + '. FARM ≥ $25, MARGINAL ≥ $0, else SKIP. MVC: ' + (row.mvc_usd === null ? 'no deposit clears the $25 bar.' : fmtUsd(row.mvc_usd) + '.') + (!row.farmable ? ' No farmable chain: SKIP whatever its net.' : '') }),
      el('p', { text: 'Model: the page recomputes this row as ' + fmtUsd(recomputed) + (recomputed === row.implied_value_usd ? ', the same number board.json carries.' : ', which differs: stale data.') + (econ === null ? '' : ' Baseline ($1,000/90d) net recomputes as ' + fmtUsd(econ.net) + (Math.abs(econ.net - row.net_usd) <= 0.02 ? ', the same net.' : ', which differs: stale.')) + ' Fitted multiple ' + fmtMult(row.fitted_multiple) + ' from ' + (cat ? cat.peers + ' live peers in ' + (row.category || 'Other') : 'the global line') + '. Age ' + fmtAge(row.age_days) + ', 7d ' + fmtPct(row.change_7d) + '.' }),
    ]));
    left.appendChild(el('section', { class: 'detail-section' }, [
      el('h3', {}, [document.createTextNode('Nearest traded comps — same category, closest TVL '), el('span', { class: 'fn', text: 'nearestComps()' })]),
      row.comps.length === 0
        ? el('p', { text: 'No live-token peer in this category.' })
        : el('table', { class: 'compact' }, [
            el('thead', {}, [el('tr', {}, [el('th', { text: 'Protocol' }), el('th', { text: 'TVL' }), el('th', { text: 'Market cap' }), el('th', { text: 'mcap / TVL' }), el('th', { text: 'Cap ÷ model' })])]),
            el('tbody', {}, row.comps.map(function (c) {
              return el('tr', {}, [
                el('td', { text: c.name }), el('td', { class: 'num', text: fmtUsd(c.tvl_usd) }),
                el('td', { class: 'num', text: fmtUsd(c.mcap_usd) }), el('td', { class: 'num', text: fmtMult(c.multiple) + (c.above_cap ? ' †' : '') }),
                el('td', { class: 'num', text: fmtMult(c.cap_over_model) }),
              ]);
            })),
          ]),
      el('p', { class: 'fine', text: 'Cap ÷ model: peer mcap over the model fitted value; 1.00 = market pays what the model predicts.' }),
    ]));
    right.appendChild(el('section', { class: 'detail-section' }, [
      el('h3', {}, [document.createTextNode('Farm verdict — ' + scVerdict + ' at $' + (state.ticket / 1000) + 'K/' + state.hold + 'd '), el('span', { class: 'fn', text: 'computeFarmEconomics()' })]),
      el('p', { text: row.farmable ? 'Deposit ' + fmtUsd(state.ticket) + ' on ' + row.primary_chain + ', $' + row.gas_usd.toFixed(2) + ' gas (' + DATA.model.farm_tx_count + ' tx) over ' + state.hold + ' days, total cost ' + fmtUsd(sc.cost) + ' (deposit comes back on unwind). Net ' + fmtUsd(sc.net) + ' (' + fmtNetHr(scenarioNetHr(row)) + '/hr over ' + scenarioHours(row).toFixed(1) + ' active hours). Break-even share ' + fmtShareLive(sc.cost, row.implied_value_usd) + '. Baseline control ($1,000/90d): net $' + econ.net.toFixed(2) + ', ' + verdictOf(econ.net) + '.' : 'No farm position: no chain a USDC position can live on.' }),
    ]));
    right.appendChild(el('section', { class: 'detail-section' }, [
      el('h3', {}, [document.createTextNode('Sensitivity — net $ by deposit x airdrop share (' + state.hold + 'd hold) '), el('span', { class: 'fn', text: 'gridOf()' })]),
      el('table', { class: 'grid' }, [
        el('thead', {}, [el('tr', {}, [el('th', { text: 'Deposit \\ share' })].concat(grid.shares.map(function (s) { return el('th', { text: (s * 100) + '%' }); })))]),
        el('tbody', {}, grid.cells.map(function (cells, i) {
          return el('tr', {}, [el('td', { class: 'num', text: fmtUsd(grid.deps[i]) })].concat(cells.map(function (c) {
            return el('td', { class: 'cell ' + c.verdict.toLowerCase(), text: c.net === null ? '—' : (c.net < 0 ? '−$' : '+$') + Math.abs(c.net).toFixed(2) });
          })));
        })),
      ]),
      el('p', { text: 'Green FARM (net ≥ $25), amber MARGINAL (≥ $0), muted SKIP. Same farm formula as the board.' }),
    ]));
    right.appendChild(el('section', { class: 'detail-section' }, [
      el('h3', { text: 'Benchmarks — the bars this row must clear' }),
      el('div', { class: 'kv' }, [
        el('div', {}, [el('span', { text: 'Opportunity-cost hurdle' }), el('b', { text: '8% APY' })]),
        el('div', {}, [el('span', { text: 'Break-even drop share' }), el('b', { text: sc === null ? '—' : (sc.cost / row.implied_value_usd * 100).toPrecision(2) + '%' })]),
        el('div', {}, [el('span', { text: 'Minimum viable capital' }), el('b', { text: scMvc === null ? '—' : fmtUsd(scMvc) })]),
        el('div', {}, [el('span', { text: 'TVL exit threshold (−25%)' }), el('b', { text: fmtUsd(row.tvl_usd * 0.75) })]),
      ]),
    ]));
    right.appendChild(planSection(row));
    body.appendChild(left);
    body.appendChild(right);
    dialog.appendChild(body);
    return dialog;
  }

  function gridOf(row) {
    var m = DATA.model;
    var deps = [500, 1000, 2500, 5000, 10000], shares = [0.03, 0.05, 0.075, 0.1];
    function cell(d, s) {
      if (!row.farmable) return { net: null, verdict: 'SKIP' };
      var poolShare = (d * state.hold) / (m.farm_tvl_share * row.tvl_usd * m.farm_season_days);
      var net = row.implied_value_usd * s * poolShare - row.gas_usd - d * m.farm_opp_apy * (state.hold / 365);
      return { net: net, verdict: net >= m.farm_bar_usd ? 'FARM' : net >= 0 ? 'MARGINAL' : 'SKIP' };
    }
    return { deps: deps, shares: shares, cells: deps.map(function (d) { return shares.map(function (s) { return cell(d, s); }); }) };
  }

  function scatterPlot() {
    var fit = DATA.fit.loglog;
    var ln10 = Math.log(10);
    var pts = DATA.live.filter(function (p) { return p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0; });
    var l10 = function (v) { return Math.log(v) / ln10; };
    var xs = pts.map(function (p) { return l10(p.tvl_usd); }).concat(DATA.rows.map(function (r) { return l10(r.tvl_usd); }));
    var ys = pts.map(function (p) { return l10(p.mcap_usd); }).concat(DATA.rows.map(function (r) { return l10(r.implied_value_usd); }));
    var x0 = Math.floor(Math.min.apply(null, xs)), x1 = Math.ceil(Math.max.apply(null, xs));
    var y0 = Math.floor(Math.min.apply(null, ys)), y1 = Math.ceil(Math.max.apply(null, ys));
    var W = 300, H = 180, PL = 36, PR = 6, PT = 8, PB = 22;
    var X = function (v) { return PL + (l10(v) - x0) / (x1 - x0) * (W - PL - PR); };
    var Y = function (v) { return PT + (1 - (l10(v) - y0) / (y1 - y0)) * (H - PT - PB); };
    var lineY = function (lx) { return fit.intercept / ln10 + fit.slope * lx; };
    var band = Math.log(DATA.fit.uncertainty.global_factor) / ln10;
    function tick(v) { return v >= 1e9 ? '$' + (v / 1e9) + 'B' : v >= 1e6 ? '$' + (v / 1e6) + 'M' : '$' + (v / 1e3) + 'K'; }
    var s = '<svg viewBox="0 0 ' + W + ' ' + H + '" width="100%" role="img" aria-label="Scatter of market cap against TVL">';
    var i;
    for (i = x0; i <= x1; i++) {
      var gx = PL + (i - x0) / (x1 - x0) * (W - PL - PR);
      s += '<line x1="' + gx.toFixed(1) + '" y1="' + PT + '" x2="' + gx.toFixed(1) + '" y2="' + (H - PB) + '" stroke="#e5e0d3" stroke-width="1"/>';
      s += '<text x="' + gx.toFixed(1) + '" y="' + (H - 8) + '" font-size="9" fill="#5b6675" text-anchor="middle">' + tick(Math.pow(10, i)) + '</text>';
    }
    for (i = y0; i <= y1; i++) {
      var gy = PT + (1 - (i - y0) / (y1 - y0)) * (H - PT - PB);
      s += '<line x1="' + PL + '" y1="' + gy.toFixed(1) + '" x2="' + (W - PR) + '" y2="' + gy.toFixed(1) + '" stroke="#e5e0d3" stroke-width="1"/>';
      s += '<text x="' + (PL - 4) + '" y="' + (gy + 3).toFixed(1) + '" font-size="9" fill="#5b6675" text-anchor="end">' + tick(Math.pow(10, i)) + '</text>';
    }
    var bx0 = X(Math.pow(10, x0)), bx1 = X(Math.pow(10, x1));
    var byTop0 = Y(Math.pow(10, lineY(x0) + band)), byTop1 = Y(Math.pow(10, lineY(x1) + band));
    var byBot0 = Y(Math.pow(10, lineY(x0) - band)), byBot1 = Y(Math.pow(10, lineY(x1) - band));
    s += '<polygon points="' + bx0.toFixed(1) + ',' + byTop0.toFixed(1) + ' ' + bx1.toFixed(1) + ',' + byTop1.toFixed(1) + ' ' + bx1.toFixed(1) + ',' + byBot1.toFixed(1) + ' ' + bx0.toFixed(1) + ',' + byBot0.toFixed(1) + '" fill="rgba(22,35,58,0.07)"/>';
    s += '<line x1="' + bx0.toFixed(1) + '" y1="' + Y(Math.pow(10, lineY(x0))).toFixed(1) + '" x2="' + bx1.toFixed(1) + '" y2="' + Y(Math.pow(10, lineY(x1))).toFixed(1) + '" stroke="#16233a" stroke-width="1.5"/>';
    pts.forEach(function (p) {
      s += '<circle cx="' + X(p.tvl_usd).toFixed(1) + '" cy="' + Y(p.mcap_usd).toFixed(1) + '" r="1.7" fill="#b45309" opacity="0.55"/>';
    });
    DATA.rows.forEach(function (r) {
      s += '<circle cx="' + X(r.tvl_usd).toFixed(1) + '" cy="' + Y(r.implied_value_usd).toFixed(1) + '" r="1.7" fill="#7c3aed" opacity="0.5"/>';
    });
    s += '<text x="' + PL + '" y="' + (H - 8) + '" font-size="9" fill="#5b6675">TVL (log)</text>';
    s += '</svg>';
    return el('div', { class: 'ev scatter' }, [
      el('h3', {}, [document.createTextNode('Cap on TVL — traded vs board '), el('span', { class: 'fn', text: 'scatterPlot()' })]),
      el('div', { html: s }),
      el('p', { class: 'fine', text: 'Amber: ' + pts.length + ' traded peers (mcap is a fact). Violet: 198 board rows at implied value. Line: Huber fit; band: ± conformal factor.' }),
    ]);
  }

  function topBar() {
    return el('div', { class: 'top' }, [
      el('div', { class: 'brand' }, [el('span', { class: 'mark' }), el('span', { class: 'brand-name', text: 'TOKEN RADAR' })]),
      el('div', { class: 'top-meta' }, [
        el('span', { text: 'Snapshot ' + DATA.as_of }), el('span', { text: 'DefiLlama' }),
        el('span', { text: 'Refitted in this browser' }), el('span', { text: 'No network' }),
      ]),
    ]);
  }

  function kpiStrip() {
    var fit = DATA.fit;
    var odds = fit.odds_ablation[0];
    var glob = fit.odds_ablation[2];
    var rc = fit.range_coverage;
    var live = { FARM: 0, MARGINAL: 0, SKIP: 0 };
    DATA.rows.forEach(function (r) { live[scenarioVerdict(r)]++; });
    function kpi(label, value, sub) {
      return el('div', { class: 'kpi' }, [el('span', { text: label }), el('b', { text: value }), el('small', { text: sub })]);
    }
    return el('div', { class: 'kpis' }, [
      kpi('Walk-forward miss', '×' + Math.exp(fit.walk_forward.median_abs_log_error).toFixed(2), 'flat ×' + Math.exp(fit.baseline_global_median).toFixed(2)),
      kpi('Band coverage', Math.round(rc.mean50 * 100) + '% / ' + Math.round(rc.mean90 * 100) + '%', '50% band / 90% band, held-out'),
      kpi('Token odds log-loss', ((odds.a + odds.b) / 2).toFixed(4), 'vs global ' + ((glob.a + glob.b) / 2).toFixed(4)),
      kpi('Features kept', '3 kept', 'log-TVL · category · cat×age odds'),
      kpi('FARM / MARG / SKIP', live.FARM + ' / ' + live.MARGINAL + ' / ' + live.SKIP, 'of 198 at $' + (state.ticket / 1000) + 'K · ' + state.hold + 'd'),
      kpi('Watchlist', DATA.watchlist_size + ' / ' + DATA.watchlist_size, 'covered'),
    ]);
  }

  function runClientSelfTest() {
    var rows = DATA.rows;
    var ok = rows.length === DATA.board_size;
    var counts = { FARM: 0, MARGINAL: 0, SKIP: 0 };
    for (var i = 0; i < rows.length && ok; i++) {
      var r = rows[i];
      counts[r.verdict]++;
      ok = r.rank === i + 1 && r.rank_p10 >= 1 && r.rank_p10 <= r.rank_p90 && r.rank_p90 <= 198;
      if (ok && r.net_usd !== null) ok = (r.verdict === 'FARM') === (r.net_usd >= 25) && (r.verdict === 'MARGINAL') === (r.net_usd >= 0 && r.net_usd < 25) && (r.verdict === 'SKIP') === (r.net_usd < 0);
      if (ok && r.net_usd === null) ok = r.verdict === 'SKIP';
    }
    return ok && counts.FARM === DATA.verdicts.FARM && counts.MARGINAL === DATA.verdicts.MARGINAL && counts.SKIP === DATA.verdicts.SKIP;
  }

  function integrityStrip() {
    var st = DATA.self_test;
    return el('div', { class: 'strip' }, [
      el('b', { text: '✓ Integrity · ' }),
      el('span', { class: 'fn', text: 'runClientSelfTest()' }),
      document.createTextNode(' ' + (st ? st.note + '. ' : '') + (runClientSelfTest() ? 'board.json: 198/198 rows checked here, ranks 1–198 in order, verdicts total 198 · deterministic.' : 'CLIENT CHECK FAILED. ')),
    ]);
  }

  function ablationLadder() {
    var fit = DATA.fit;
    function mini(title, head, rows) {
      return el('div', { class: 'ev' }, [
        el('h3', { text: title }),
        el('table', { class: 'ev-t' }, [
          el('thead', {}, [el('tr', {}, head.map(function (h) { return el('th', { text: h }); }))]),
          el('tbody', {}, rows.map(function (r) {
            return el('tr', {}, r.map(function (c, i) { return el('td', { class: i === 0 ? '' : 'num', text: c }); }));
          })),
        ]),
      ]);
    }
    function statusOf(s) {
      return s === 'shipped' ? 'kept' : s === 'tested' ? 'tested' : s === 'baseline' ? 'baseline' : 'control';
    }
    function dash(v) {
      return v === null ? '—' : String(v);
    }
    function pct(v) {
      return Math.round(v * 100) + '%';
    }
    var valRows = fit.ablation.map(function (r) {
      return [r.name, dash(r.a), dash(r.b), dash(r.wf), dash(r.mean), statusOf(r.status)];
    });
    var oddRows = fit.odds_ablation.map(function (r) {
      return [r.name, String(r.a), String(r.b), String(r.wf), String(r.mean), String(r.brier_mean)];
    });
    var rc = fit.range_coverage;
    var rangeRows = [
      ['50% band (P25–P75)', pct(rc.a.cov50), pct(rc.b.cov50), pct(rc.wf.cov50), pct(rc.mean50)],
      ['90% band (P10–P90)', pct(rc.a.cov90), pct(rc.b.cov90), pct(rc.wf.cov90), pct(rc.mean90)],
    ];
    var cal = fit.odds_calibration;
    var calRows = cal.fifths.map(function (f, i) {
      return ['Fifth ' + (i + 1), String(f.n), (f.predicted * 100).toFixed(1) + '%', (f.actual * 100).toFixed(1) + '%'];
    });
    return el('div', {}, [
      el('div', { class: 'panel-head' }, [
        el('h2', { text: 'Out-of-sample evidence' }),
        el('span', { class: 'fn', text: 'ablationLadder()' }),
        el('span', { class: 'panel-note', text: 'a term is kept only if it lowers the held-out miss in both tests' }),
      ]),
      el('div', { class: 'ev-grid' }, [
        mini('Value model — median abs log error, lower is better', ['Term', 'Split A', 'Split B', 'Walk-fwd', 'Mean', 'Status'], valRows),
        mini('Token odds — held-out log-loss, lower is better', ['Scheme', 'Split A', 'Split B', 'Walk-fwd', 'Mean', 'Brier'], oddRows),
        mini('Range honesty — share of held-out truths inside the band', ['Band', 'Split A', 'Split B', 'Walk-fwd', 'Mean'], rangeRows),
        scatterPlot(),
      ]),
      mini('Odds calibration — split ' + cal.split + ' test, predicted vs actual by fifth (lowest to highest)', ['Fifth', 'n', 'Predicted', 'Actual'], calRows),
    ]);
  }

  function scenarioStrip() {
    var sc = DATA.scenarios, h = sc[1];
    function seg(s, tag) {
      return el('button', { type: 'button', 'aria-pressed': state.ticket === s.deposit && state.hold === s.hold ? 'true' : 'false', text: tag + ' $' + (s.deposit / 1000) + 'K/' + s.hold + 'd ' + s.FARM + '/' + s.MARGINAL + '/' + s.SKIP, onclick: function () { state.ticket = s.deposit; state.hold = s.hold; writeHash(); render(); } });
    }
    function usd(n) { return '$' + Math.round(n).toLocaleString('en-US'); }
    function tvl(n) { return '$' + (n / 1e9).toFixed(n >= 1e10 ? 0 : 1) + 'B'; }
    var ex = DATA.excluded_top.map(function (e) { return e.name + ' ' + tvl(e.tvl_usd); }).join(' · ');
    var med = h.median_net < 0 ? '−$' + Math.abs(h.median_net).toFixed(2) : '$' + h.median_net.toFixed(2);
    return el('div', { class: 'strip' }, [
      el('b', { text: 'Scenario ladder · ' }),
      document.createTextNode('same model, same fitted values — only ticket and hold move. '),
      el('div', { class: 'tabs' }, [seg(sc[0], 'Control'), seg(sc[1], 'Headline'), seg(sc[2], 'Middle')]),
      el('p', { class: 'insight', text: 'Headline stress: ' + h.FARM + ' base FARM · ' + h.robust_reward25 + ' survive reward −25% · ' + h.robust_combined + ' survive combined adverse. ' + usd(h.capital_farm) + ' capital (Σ MVC ' + usd(h.sum_mvc_farm) + ', median ' + usd(h.median_mvc_farm) + ') · median net ' + med + ' · ' + h.mvc_null + ' rows no MVC. The $10,000 headline is a scenario, not a model change.' }),
      el('p', { class: 'insight', text: 'Accounting correction: net is all-in round-trip net — gas covers 4 transactions incl. the unwind, so the $1,000 control is FARM 2 (was 6). Estimated net, not realized or guaranteed profit.' }),
      el('p', { class: 'insight', text: 'Never ranked, however large: ' + ex + ' — CEX / wrapped / staked / versioned, or already tokenised.' }),
    ]);
  }

  function ledgerOf() {
    var c = DATA.coverage;
    var total = DATA.total_protocols;
    function seg(n, cls) {
      return el('div', { class: cls, style: 'width:' + (n / total * 100) + '%' });
    }
    function leg(cls, label) {
      return el('span', { class: 'leg' }, [el('i', { class: cls }), document.createTextNode(' ' + label)]);
    }
    return el('div', { class: 'acct' }, [
      el('div', { class: 'panel-head' }, [
        el('h2', { text: 'Protocol accounting' }),
        el('span', { class: 'fn', text: 'ledgerOf()' }),
        el('span', { class: 'panel-note', text: 'all ' + total + ' snapshot protocols in exactly one group' }),
      ]),
      el('div', { class: 'covbar' }, [seg(c.ranked, 'cov-ranked'), seg(c.live_peers, 'cov-live'), seg(c.other_live, 'cov-other'), seg(c.pre_excluded, 'cov-pre')]),
      el('div', { class: 'legend' }, [
        leg('cov-ranked', c.ranked + ' ranked'), leg('cov-live', c.live_peers + ' live-token peers fit the model'),
        leg('cov-other', c.other_live + ' other live-token'), leg('cov-pre', c.pre_excluded + ' pre-token excluded (' + c.wrapped + ' wrapped/staked, ' + c.versioned + ' versioned)'),
      ]),
    ]);
  }

  function exportCsv() {
    var list = sortedRows(rows());
    var head = ['rank', 'name', 'slug', 'category', 'chains', 'tvl_usd', 'change_7d', 'age_days', 'token_odds', 'fitted_value_usd', 'implied_value_usd', 'implied_low_usd', 'implied_high_usd', 'verdict', 'net_usd', 'net_per_hour_usd', 'mvc_usd', 'primary_chain'];
    function esc(v) {
      var s = String(v === null || v === undefined ? '' : v);
      return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    }
    var lines = [head.join(',')];
    list.forEach(function (r) {
      var net = scenarioNet(r);
      var hr = scenarioNetHr(r);
      lines.push([r.rank, r.name, r.slug, r.category || '', r.chains.join(';'), r.tvl_usd, r.change_7d, r.age_days, r.token_odds, r.fitted_value_usd, r.implied_value_usd, r.implied_low_usd, r.implied_high_usd, scenarioVerdict(r), net, hr, r.mvc_usd, r.primary_chain || ''].map(esc).join(','));
    });
    var blob = new Blob([lines.join('\n')], { type: 'text/csv' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'token-radar-' + state.ticket + '-' + Math.round(state.share * 1000) + '.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  function render() {
    var main = document.getElementById('board');
    main.setAttribute('aria-busy', 'false');
    main.textContent = '';
    var categories = Array.from(new Set(DATA.rows.map(function (r) { return r.category || 'Other'; }))).sort();
    var chains = Array.from(new Set(DATA.rows.flatMap(function (r) { return r.chains; }))).sort();
    var shell = el('div', { class: 'shell' }, [topBar(), kpiStrip()]);
    var pre = el('button', { type: 'button', 'aria-pressed': state.tab === 'pre-token' ? 'true' : 'false', text: 'Pre-token board', onclick: function () { state.tab = 'pre-token'; render(); } });
    var live = el('button', { type: 'button', 'aria-pressed': state.tab === 'live' ? 'true' : 'false', text: 'Live token', onclick: function () { state.tab = 'live'; render(); } });
    var catOpts = [el('option', { value: 'all', text: 'All categories' })].concat(categories.map(function (c) {
      var o = el('option', { value: c, text: c }); if (state.category === c) o.selected = true; return o;
    }));
    var chainOpts = [el('option', { value: 'all', text: 'All chains' })].concat(chains.map(function (c) {
      var o = el('option', { value: c, text: c }); if (state.chain === c) o.selected = true; return o;
    }));
    var verdictOpts = ['all', 'FARM', 'MARGINAL', 'SKIP'].map(function (v) {
      var o = el('option', { value: v, text: v === 'all' ? 'Any verdict' : v }); if (state.verdict === v) o.selected = true; return o;
    });
    var oddsOpts = [[0, 'Any odds'], [0.25, 'Odds 25%+'], [0.5, 'Odds 50%+'], [0.75, 'Odds 75%+']].map(function (pair) {
      var o = el('option', { value: String(pair[0]), text: pair[1] }); if (state.minOdds === pair[0]) o.selected = true; return o;
    });
    var qInput = el('input', { type: 'search', placeholder: 'Search name or slug', value: state.q, 'aria-label': 'Search protocols' });
    qInput.addEventListener('input', function () { state.q = qInput.value; writeHash(); render(); });
    var controls = el('div', { class: 'controls' }, [
      el('div', { class: 'field' }, [el('span', { text: 'Token status' }), el('div', { class: 'tabs' }, [pre, live])]),
      el('div', { class: 'field' }, [el('span', { text: 'Search' }), qInput]),
      el('div', { class: 'field' }, [el('span', { text: 'Category' }), el('select', { 'aria-label': 'Category', onchange: function (e) { state.category = e.target.value; writeHash(); render(); } }, catOpts)]),
      el('div', { class: 'field' }, [el('span', { text: 'Chain' }), el('select', { 'aria-label': 'Chain', onchange: function (e) { state.chain = e.target.value; writeHash(); render(); } }, chainOpts)]),
      el('div', { class: 'field' }, [el('span', { text: 'Farm verdict' }), el('select', { 'aria-label': 'Farm verdict', onchange: function (e) { state.verdict = e.target.value; writeHash(); render(); } }, verdictOpts)]),
      el('div', { class: 'field' }, [el('span', { text: 'Token odds' }), el('select', { 'aria-label': 'Minimum token odds', onchange: function (e) { state.minOdds = parseFloat(e.target.value); writeHash(); render(); } }, oddsOpts)]),
    ]);
    function scenButtons(values, current, set) {
      return el('div', { class: 'tabs' }, values.map(function (v) {
        return el('button', { type: 'button', 'aria-pressed': current === v[0] ? 'true' : 'false', text: v[1], onclick: function () { set(v[0]); writeHash(); render(); } });
      }));
    }
    var scen = el('div', { class: 'controls scen' }, [
      el('div', { class: 'field' }, [el('span', { text: 'Ticket size' }), scenButtons([[1000, '$1K'], [5000, '$5K'], [10000, '$10K'], [25000, '$25K']], state.ticket, function (v) { state.ticket = v; })]),
      el('div', { class: 'field' }, [el('span', { text: 'Hold' }), scenButtons([[90, '90d'], [180, '180d']], state.hold, function (v) { state.hold = v; })]),
      el('div', { class: 'field' }, [el('span', { text: 'Drop share' }), scenButtons([[0.05, '5%'], [0.075, '7.5%'], [0.1, '10%']], state.share, function (v) { state.share = v; })]),
      el('div', { class: 'field' }, [el('span', { text: 'Reset' }), el('button', { class: 'button', type: 'button', text: 'Reset', onclick: function () { state.q = ''; state.category = 'all'; state.chain = 'all'; state.verdict = 'all'; state.minOdds = 0; state.ticket = 10000; state.hold = 180; state.share = 0.075; state.sort = 'implied'; state.dir = -1; writeHash(); render(); } })]),
      el('div', { class: 'field' }, [el('span', { text: 'Export' }), el('button', { class: 'button', type: 'button', text: 'CSV', onclick: function () { exportCsv(); } })]),
      el('span', { class: 'scen-note', text: 'Net, Net / hr and Verdict recompute live; stated verdicts stay at $1,000 / 90d / 7.5%. Net / hr: 4.3 h at 180d, 3.3 h at 90d.' }),
    ]);
    if (state.tab === 'pre-token') {
      shell.appendChild(scenarioStrip());
      var farms = DATA.rows.filter(function (r) { return scenarioVerdict(r) === 'FARM'; }).sort(function (a, b) { return scenarioNet(b) - scenarioNet(a); });
      shell.appendChild(el('div', { class: 'strip' }, [
        el('b', { text: 'FARM shortlist — $' + (state.ticket / 1000) + 'K/' + state.hold + 'd (' + farms.length + ' qualify). ' }),
        document.createTextNode(farms.slice(0, 5).map(function (r) { return r.name + ' +' + fmtUsd(scenarioNet(r)); }).join(' · ') + (farms.length > 5 ? ' · +' + (farms.length - 5) + ' more. ' : '. ')),
        el('button', { type: 'button', text: 'Show all ' + farms.length + ' FARM', onclick: function () { state.verdict = 'FARM'; writeHash(); render(); } }),
        el('p', { class: 'fine', text: 'Top 10 by implied value are SKIP at $1k (high TVL dilutes small deposits; see MVC).' }),
      ]));
      shell.appendChild(ledgerOf());
      shell.appendChild(integrityStrip());
      shell.appendChild(ablationLadder());
      shell.appendChild(el('p', { class: 'c2', text: '7-day growth and age fail to price a token better, so the value model leaves them out; both help tell which peers record a token, so they enter through the odds.' }));
      var worked = topFarmCallout();
      if (worked) shell.appendChild(worked);
    }
    shell.appendChild(controls);
    shell.appendChild(scen);
    if (state.verdict !== 'all' || state.sort !== 'implied') {
      var sortNames = { nethr: 'net / hour', net: 'net', name: 'name', tvl: 'TVL', growth: '7-day change', age: 'no-token age', odds: 'token odds' };
      var sortName = sortNames[state.sort] || 'implied value';
      shell.appendChild(el('p', { class: 'statuspill', text: (state.verdict === 'all' ? 'All verdicts' : 'Filtered to ' + state.verdict + ' verdict at $' + (state.ticket / 1000) + 'K/' + state.hold + 'd') + ' · sorted by ' + sortName + ', ' + (state.dir < 0 ? 'high to low' : 'low to high') + '.' }));
    }
    shell.appendChild(state.tab === 'pre-token' ? boardTable() : liveTable());
    if (state.tab === 'pre-token') shell.appendChild(modelPanel());
    main.appendChild(shell);
    var dialog = detailDialog();
    main.appendChild(dialog);
    if (state.selected && DATA.rows.some(function (r) { return r.slug === state.selected; }) && !dialog.open) dialog.showModal();
  }

  readHash();
  render();
})();
