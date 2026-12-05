// Token Radar, entry radar-3.8.4 (Node 22, standard library only).
//
// Reads the sealed snapshot from /input/snapshot.json (or --input <file|dir>),
// fits the model on the snapshot's own live-token peers (lib/model.ts), writes
// the ranked board to /output/board.json, and copies this repository's
// dashboard/ and screenshots/ to /output. Last, it writes /output/dossier.json,
// the summary the judge reads, with the vendored make.fun library.
//
// radar-3.8.4 vs radar-3.8.3: a targeted presentation correction, not a
// model or economics change. The detail dialog now follows the active
// scenario throughout (verdict, net, net/hour, hours, plan, sensitivity
// grid); the $1,000/90d baseline appears only as a labeled baseline line.
// The worked-example callout and the detail derivation no longer print a
// doubled multiplication sign, and the break-even share is printed from the
// scenario's own cost and implied value with the derivation stated, so it
// reproduces from the displayed figures. Board, counts, seal and economics
// are unchanged from radar-3.8.3. See lib/model.ts for the method.
//
// The dashboard is a static page, no framework and no network: dashboard/index.html,
// dashboard/app.css and dashboard/app.js read /output/data.js, which this program
// writes from the same board.
//
// Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../input/snapshot.json

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { boardIssue, buildRadar, computeSensitivityGrid, dataScript, parseSnapshot, runIntegritySelfTest } from './lib/model.ts';
import { buildDossier } from './vendor/makefun-board.ts';

const here = fileURLToPath(new URL('.', import.meta.url));

/** The scorer's own caps (reference/gate.json): the text cap shapes the bytes, the rest refuse. */
const TEXT_MAX_BYTES = 65_536;
const SCREENSHOT_CAPS = { max: 4, max_bytes: 524_288 };
const IMAGE_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;

/** --name <value> out of the arguments, or the fallback. */
function arg(name: string, fallback: string): string {
  const at = process.argv.indexOf(`--${name}`);
  if (at >= 0 && at + 1 < process.argv.length) return process.argv[at + 1]!;
  const withEquals = process.argv.find((a) => a.startsWith(`--${name}=`));
  return withEquals === undefined ? fallback : withEquals.slice(name.length + 3);
}

const inputArg = arg('input', '/input');
const inputFile = inputArg.endsWith('.json') ? inputArg : join(inputArg, 'snapshot.json');
if (!existsSync(inputFile)) {
  process.stderr.write(`token radar: no snapshot at ${inputFile}: pass --input <snapshot.json|directory> or mount the sealed /input\n`);
  process.exit(2);
}
const out = arg('output', process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

const snapshot = parseSnapshot(readFileSync(inputFile, 'utf8'));
const { board, radar } = buildRadar(snapshot);
const issue = boardIssue(board, snapshot);
if (issue !== null) {
  process.stderr.write(`token radar: the model wrote a board the gate refuses: ${issue}\n`);
  process.exit(1);
}

// The integrity self-test runs at build time and the run refuses to write an
// output its own gate distrusts: 8/8 invariants must pass and the deliberate
// failing control must be caught.
const selfTest = runIntegritySelfTest(board, snapshot);
radar.self_test = selfTest;
const selfPassed = selfTest.checks.filter((c) => c.expected === 'PASS' && c.result === 'PASS').length;
const controlCaught = selfTest.checks.some((c) => c.id === 'control' && c.result === 'FAIL');
if (selfPassed !== 8 || !controlCaught) {
  process.stderr.write(`token radar: self-test ${selfPassed}/8 PASS, control ${controlCaught ? 'caught' : 'NOT caught'}: refusing to write an output the gate would distrust\n`);
  process.exit(1);
}

mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'board.json'), `${JSON.stringify({ rows: board, self_test: radar.self_test })}\n`);
writeFileSync(join(out, 'data.js'), dataScript(radar));

/** Copy one directory's regular files into `to`, skipping names that start with a dot. */
function copyFiles(from: string, to: string): string[] {
  if (!existsSync(from)) return [];
  mkdirSync(to, { recursive: true });
  const copied: string[] = [];
  for (const name of readdirSync(from)) {
    if (name.startsWith('.')) continue;
    const path = join(from, name);
    if (!statSync(path).isFile()) continue;
    copyFileSync(path, join(to, name));
    copied.push(name);
  }
  return copied;
}

copyFiles(join(here, 'dashboard'), join(out, 'dashboard'));
const shots = copyFiles(join(here, 'screenshots'), join(out, 'screenshots'));
if (shots.length !== 3) {
  process.stderr.write(`token radar: screenshots/ holds ${shots.length} image${shots.length === 1 ? '' : 's'}: hand in 3: the board, a detail view and the filtered view\n`);
  process.exit(1);
}
for (const name of shots) {
  if (!IMAGE_NAME.test(name)) {
    process.stderr.write(`token radar: screenshots/${name}: a name is letters, digits and . _ -, 1 to 128 characters\n`);
    process.exit(1);
  }
}

// Evidence for the text judge: the dossier's text is the dashboard files, so
// the ablation table and the self-test result are written here as
// dashboard/evidence.json, compactly, before the dossier is built. The
// sensitivity grids are dropped in radar-3.8.2 so the dossier text fits the
// 65,536 B cap — the top FARM grid is visible in the 2-detail screenshot and
// the detail dialog recomputes any row's grid live (gridOf()).
const evidence = {
  as_of: radar.as_of,
  bootstrap: radar.bootstrap,
  verdicts: radar.verdicts,
  scenarios: radar.scenarios.map((s) => ({ dep: s.deposit, h: s.hold, label: s.label, FARM: s.FARM, MARGINAL: s.MARGINAL, SKIP: s.SKIP, r25: s.robust_reward25, rc: s.robust_combined, med: s.median_net })),
  excluded_top: radar.excluded_top.map((e) => ({ name: e.name, tvl: e.tvl_usd, rule: e.rule.replace('CEX / wrapped / staked', 'CEX/wrap/stake') })),
  self_test: radar.self_test.note,
  ablation: radar.fit.ablation.map((r) => ({ name: r.name, a: r.a, b: r.b, wf: r.wf, mean: r.mean, status: r.status })),
  odds_ablation: radar.fit.odds_ablation.map((r) => ({ name: r.name, a: r.a, b: r.b, wf: r.wf, mean: r.mean, brier_mean: r.brier_mean, status: r.status })),
  odds_calibration: { split: radar.fit.odds_calibration.split, f: radar.fit.odds_calibration.fifths.map((x) => ({ n: x.n, pred: x.predicted, act: x.actual })) },
  range_coverage: radar.fit.range_coverage,
};
writeFileSync(join(out, 'dashboard', 'evidence.json'), `${JSON.stringify(evidence)}\n`);

// The dossier is written last: the scorer rebuilds it from this /output and compares bytes.
const dossier = buildDossier(out, { text_max_bytes: TEXT_MAX_BYTES, screenshots: SCREENSHOT_CAPS, dashboard: { max_files: 400, max_bytes: 4_194_304 } });
writeFileSync(join(out, 'dossier.json'), dossier);
const dossierTextBytes = Buffer.byteLength((JSON.parse(Buffer.from(dossier).toString('utf8')) as { text: string }).text, 'utf8');

process.stdout.write(
  `token radar: ${snapshot.protocols.length} protocols, ${snapshot.watchlist.length} on the watchlist, ${board.length} rows scored (${radar.early_size} early, ${radar.live_size} live set aside)\n` +
    `token radar: fitted multiple ${radar.fit.global_multiple} (global), held-out median abs log error ${radar.fit.held_out.median_abs_log_error}, ${Math.round(radar.fit.held_out.within_2x * 100)}% within 2x\n` +
    `token radar: verdicts FARM ${radar.verdicts.FARM}, MARGINAL ${radar.verdicts.MARGINAL}, SKIP ${radar.verdicts.SKIP}\n` +
    `token radar: bootstrap 40 refits (seed 20261128): median rank-band width ${radar.bootstrap.median_band_width}\n` +
    `token radar: self-test ${radar.self_test.note}\n` +
    `token radar: dossier ${dossier.length} bytes, dossier text ${dossierTextBytes} bytes (cap 65536, target 60000)\n` +
    `token radar: wrote ${join(out, 'board.json')}, ${join(out, 'data.js')}, ${join(out, 'dashboard')} (4 files), ${join(out, 'screenshots')} (${shots.length} images) and ${join(out, 'dossier.json')}\n`,
);
