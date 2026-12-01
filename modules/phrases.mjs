// --- finding the phrase inside a sentence, whatever form it took ---
const IRREG = { be: ['is', 'are', 'was', 'were', 'been', 'am'], bite: ['bit', 'bitten'], blow: ['blew', 'blown'], break: ['broke', 'broken'],
  bring: ['brought'], build: ['built'], buy: ['bought'], catch: ['caught'], come: ['came'], cut: ['cut'], do: ['did', 'done'], draw: ['drew', 'drawn'],
  drive: ['drove', 'driven'], eat: ['ate', 'eaten'], fall: ['fell', 'fallen'], feel: ['felt'], find: ['found'], get: ['got', 'gotten'], give: ['gave', 'given'],
  go: ['went', 'gone'], hit: ['hit'], hold: ['held'], keep: ['kept'], know: ['knew', 'known'], lay: ['laid'], leave: ['left'], let: ['let'], lose: ['lost'],
  make: ['made'], mean: ['meant'], pay: ['paid'], put: ['put'], read: ['read'], ride: ['rode'], rise: ['rose'], run: ['ran'], say: ['said'], see: ['saw', 'seen'],
  sell: ['sold'], send: ['sent'], shake: ['shook'], shoot: ['shot'], sit: ['sat'], sleep: ['slept'], speak: ['spoke'], spend: ['spent'], stand: ['stood'],
  stick: ['stuck'], strike: ['struck'], swear: ['swore'], sweep: ['swept'], take: ['took', 'taken'], teach: ['taught'], tell: ['told'], think: ['thought'],
  throw: ['threw', 'thrown'], wear: ['wore', 'worn'], win: ['won'], write: ['wrote', 'written'] };
const PRON = new Set(['me', 'you', 'him', 'her', 'us', 'them', 'it', 'my', 'your', 'his', 'their', 'our', 'its', 'someone', 'somebody', 'something',
  'oneself', 'myself', 'yourself', 'himself', 'herself', 'themselves', 'ourselves', 'people', "one's", "someone's", "somebody's"]);
const OPTIONAL = new Set(['the', 'a', 'an', 'your', 'his', 'her', 'their', 'my', 'our', 'someone', 'somebody', "one's", "someone's"]);
const WORD = /[A-Za-z0-9'\u2019-]+/g;
function sameWord(p, w) {
  if (p === w) return true;
  if (Object.hasOwn(IRREG, p) && IRREG[p].includes(w)) return true;
  const cut = p.replace(/e$/, ''), dbl = p + p.slice(-1);
  return [p + 's', p + 'es', p + 'd', p + 'ed', p + 'ing', cut + 'ed', cut + 'es', cut + 'ing', dbl + 'ed', dbl + 'ing',
    p.replace(/y$/, 'ies'), p.replace(/y$/, 'ied')].includes(w);
}
// Returns [start, end] of the phrase in `text` (any inflection, swapped pronoun, or one or two words in between), or null.
function matchPhrase(text, phrase) {
  const toks = [...String(text).matchAll(WORD)].map(m => ({ w: m[0].toLowerCase(), i: m.index, len: m[0].length }));
  const ps = (String(phrase).toLowerCase().match(WORD) || []).filter(x => x !== '/');
  if (!ps.length || !toks.length) return null;
  for (let s = 0; s < toks.length; s++) {
    let ti = s, gaps = 0, first = -1, last = -1, ok = true;
    for (const p of ps) {
      let found = -1;
      for (let k = ti; k < Math.min(toks.length, ti + 3); k++) {
        const w = toks[k].w;
        if (sameWord(p, w) || (PRON.has(p) && PRON.has(w))) { found = k; break; }
      }
      if (found < 0) { if (OPTIONAL.has(p)) continue; ok = false; break; }
      if (first < 0) first = found; else gaps += found - ti;
      if (gaps > 2) { ok = false; break; }
      last = found; ti = found + 1;
    }
    if (ok && first >= 0 && last >= 0) return [toks[first].i, toks[last].i + toks[last].len];
  }
  return null;
}
function blankOut(entry) {
  for (const ex of [entry.ex1, entry.ex2]) {
    const m = ex && matchPhrase(ex, entry.phrase);
    if (m) return ex.slice(0, m[0]) + '______' + ex.slice(m[1]);
  }
  return null;
}

export { matchPhrase, blankOut };
