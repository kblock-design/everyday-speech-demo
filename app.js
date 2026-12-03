/* District setup concept: the five steps, state, and screen drawing.
   Roster reading and checking lives in roster.js. Nothing here talks to a server. */
(() => {
  'use strict';
  const R = window.Roster, ROLES = R.ROLES;
  const KEY = 'es-district-setup-v1';
  const SHEETJS = 'https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js';
  const STEPS = ['Get started', 'Add staff', 'Assign licenses', 'Choose sign-in', 'Send invites'];
  const SOURCES = { clever: 'Clever', classlink: 'ClassLink', csv: 'your spreadsheet' };
  const SSO = { google: 'Google', microsoft: 'Microsoft', clever: 'Clever' };
  const CHECK = '<svg class="i" viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const WARN = '<svg class="i" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 3.6v5.2M8 12v.4" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>';
  const CHEV = '<svg class="i chev" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many || one + 's');
  const roleOne = id => (ROLES.find(r => r.id === id) || {}).one || 'No role';
  /* Anything that is about the demo, not the product, goes through here. */
  const demo = html => `<p class="demo"><b>Demo note</b><span>${html}</span></p>`;
  const calm = () => matchMedia('(prefers-reduced-motion:reduce)').matches;

  /* ---------- dates ---------- */
  const iso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const date = s => { const p = String(s).split('-').map(Number); return new Date(p[0], p[1] - 1, p[2]); };
  const addDays = (s, n) => { const d = date(s); d.setDate(d.getDate() + n); return iso(d); };
  const today = () => iso(new Date());
  const fmt = (s, o) => date(s).toLocaleDateString('en-US', o);
  const long = s => fmt(s, { weekday: 'long', month: 'long', day: 'numeric' });
  const short = s => fmt(s, { month: 'short', day: 'numeric' }) + (date(s).getFullYear() !== new Date().getFullYear() ? ', ' + date(s).getFullYear() : '');
  const weekday = s => { const d = date(s).getDay(); return d === 6 ? addDays(s, 2) : d === 0 ? addDays(s, 1) : s; };
  const inviteDate = () => weekday(addDays(S.plan.first, -7));
  const canSchedule = () => inviteDate() > today();

  /* ---------- state ---------- */
  function fresh() {
    const now = new Date(); let y = now.getFullYear();
    if (now > new Date(y, 6, 1)) y++;
    return {
      v: 1, step: 0, max: 0, intro: true, notesOpen: false,
      plan: { district: 'Maple Valley Unified', licenses: 120, schools: 8, start: y + '-07-01', first: weekday(y + '-08-12') },
      src: null, srcName: '', people: [], issues: [], tidy: null, titles: [], domain: '', hasSchool: true,
      roles: Object.fromEntries(ROLES.map(r => [r.id, r.on])),
      sso: null, test: null, when: 'date', live: false, liveOn: '', asked: false, fixN: 0
    };
  }
  function load() {
    try { const s = JSON.parse(localStorage.getItem(KEY)); if (s && s.v === 1 && Array.isArray(s.people)) { delete s.view; return Object.assign(fresh(), s); } } catch (e) { /* storage blocked or bad data */ }
    return fresh();
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* private mode or full: the demo still works */ } }
  let S = load();
  const blankT = () => ({ sync: false, reading: false, pending: null, err: '', errs: {}, testing: false, swap: false, reset: false, show: {}, csv: '', msg: '', all: false, titles: false, who: false, confirm: false, group: null });
  const T = blankT();

  /* ---------- derived numbers ---------- */
  const person = id => S.people.find(p => p.id === id);
  const included = () => S.people.filter(p => !p.excluded);
  const live = i => i.pids.some(id => !person(id).excluded);
  const openIssues = () => S.issues.filter(i => i.status === 'open' && live(i));
  const heldIds = () => new Set(openIssues().flatMap(i => i.pids));
  const held = () => { const h = heldIds(); return included().filter(p => h.has(p.id)); };
  const ready = () => { const h = heldIds(); return included().filter(p => !h.has(p.id)); };
  const roleCount = id => ready().filter(p => (p.role || 'other') === id).length;
  const licensed = () => ready().filter(p => S.roles[p.role || 'other']);
  const assigned = () => licensed().length;
  const schools = () => { const m = new Map(); included().forEach(p => p.schools.forEach(s => { if (!m.has(s.toLowerCase())) m.set(s.toLowerCase(), s); })); return [...m.values()].sort(); };
  const offDomain = () => S.domain ? ready().filter(p => p.email.split('@')[1] !== S.domain).length : 0;
  /* A step counts as done only once the admin has moved past it with it complete. */
  const done = i => [S.max > 0, S.max > 1 && ready().length > 0, S.max > 2 && assigned() > 0 && assigned() <= S.plan.licenses, S.max > 3 && !!S.test && S.test.r === 'pass', S.live][i];
  const canNext = () => [true, ready().length > 0, assigned() > 0 && assigned() <= S.plan.licenses, !!S.test && S.test.r === 'pass', false][S.step];
  const canGo = i => { if (i <= S.step) return true; for (let j = 0; j < i; j++) { if (j === S.step ? !canNext() : !done(j)) return false; } return true; };
  const stepsDone = () => [0, 1, 2, 3, 4].filter(done).length;
  const BACK = '<button class="btn ghost" data-a="back" data-k="back">Back</button>';
  const say = m => { T.msg = m; const l = $('live'); if (l) { l.textContent = ''; setTimeout(() => { l.textContent = m; }, 50); } };
  const srcName = () => S.src === 'csv' ? S.srcName : SOURCES[S.src];

  /* ---------- PM notes ---------- */
  const NOTES = [
    { why: 'The admin has one goal: get staff on the platform as fast as possible. So open with how long setup takes, what to have ready, and the two numbers that shape it: licenses and the first day of school.',
      measure: 'Days from signed contract to first active educator.',
      ask: 'Where does a new order stall today? Is the person who signs the same person who does setup?' },
    { why: 'Rosters never come back clean, so the failure path matters more than the happy path. Fix what is certain without asking, and turn the rest into a short list the admin can fix in place or skip.',
      measure: 'Share of imports finished without a support ticket.',
      ask: 'Which upload errors show up most in tickets? Do districts ask for Clever or ClassLink, and are their SLPs in it? Do districts need schools here at all? I assumed they do.' },
    { why: 'Admins think in roles, not names. Show seats left before anyone hits a wall.',
      measure: 'Unassigned seats on the first day of school.',
      ask: 'How often do districts buy fewer seats than they have specialists, and who decides who gets one?' },
    { why: 'My guess, to check with Support: many back-to-school tickets are sign-in problems. A test before invites catches them while it is quiet, and the failure screen says what to do next.',
      measure: 'Access tickets in the first two weeks of school.',
      ask: 'What share of August tickets are about sign-in? Is this step needed at all, or does Google sign-in already just work?' },
    { why: 'One screen answers "are we ready?" The same data, shown another way, would help the Everyday Speech Customer Success team before a renewal call.',
      measure: 'Active educators by the first day of school.',
      ask: 'When do invites go out today, and does timing change who activates? What do Customer Success managers pull by hand before a renewal call, and what would they want to see here?',
      next: 'A Customer Success view of this same readiness data. I left it out on purpose: I do not know how that team works today, so I would learn that before drawing it.',
      first: 'As a six-week bet I would ship fix-in-place upload and licenses by role first. Rostering and sign-in setup wait until Support data says they are worth it.' }
  ];
  function notes() {
    const n = NOTES[S.step], el = $('notes');
    const cut = n.why.search(/[.?!]"?\s/), tease = cut < 0 ? n.why : n.why.slice(0, cut + (n.why[cut + 1] === '"' ? 2 : 1)); // first sentence only
    el.classList.toggle('open', S.notesOpen);
    el.innerHTML = `<h3 class="wide">Why it works this way</h3>
<button class="ntoggle" data-a="notes" data-k="notes" aria-expanded="${S.notesOpen}"><span>Karah's notes on this step${S.notesOpen ? '' : `<small class="tease">${tease}</small>`}</span>${CHEV}</button>
<div class="body"><p class="who">Karah's PM notes, step ${S.step + 1} of 5</p>
<h4>The thinking</h4><p>${n.why}</p>
<h4>What I'd measure</h4><p>${n.measure}</p>
<h4>What I'd ask Support and Customer Success</h4><p>${n.ask}</p>
${n.next ? `<h4>Not designed yet</h4><p>${n.next}</p>` : ''}
${n.first ? `<h4>Where I'd start</h4><p>${n.first}</p>` : ''}
</div>`;
  }

  /* ---------- side navigation, app bar, concept strip ---------- */
  function rail() {
    const o = held().length, n = stepsDone();
    // A check means finished. Step 2 keeps its number while people are still to fix; step 5 shows its check on the ready screen.
    const chk = i => done(i) && (i !== S.step || i === 4) && !(i === 1 && o);
    $('rail').innerHTML = `<div class="meter"><span class="stepname">Step ${S.step + 1} of 5: ${STEPS[S.step]}</span><b>Ready for back-to-school</b><div class="bar" aria-hidden="true"><i style="width:${n * 20}%"></i></div>${n} of 5 steps done${S.live && o ? '<br>' + plural(o, 'person', 'people') + ' still to fix' : ''}</div>` +
      STEPS.map((t, i) => `<button class="step ${i === S.step ? 'on' : ''} ${chk(i) ? 'done' : ''}" data-a="go" data-v="${i}" data-k="go${i}" ${canGo(i) ? '' : 'disabled'} ${i === S.step ? 'aria-current="step"' : ''} aria-label="Step ${i + 1}, ${t}${i === 1 && o ? ', ' + plural(o, 'person', 'people') + ' to fix' : chk(i) ? ', done' : ''}"><span class="dot" aria-hidden="true">${chk(i) ? CHECK : i + 1}</span><span class="t">${t}</span>${i === 1 && o && i !== S.step ? `<span class="badge" aria-hidden="true">${o}</span>` : ''}</button>`).join('');
    $('acct').innerHTML = `<span>${esc(S.plan.district)}</span><span class="who" aria-hidden="true">A</span><span class="sr">Signed in as the district admin</span>`;
  }
  function tools() {
    $('tools').innerHTML = T.reset
      ? `<span>Clear everything? </span><button class="link" data-a="reset" data-k="reset">Yes, start over</button> <button class="link" data-a="noreset" data-k="noreset">Cancel</button>`
      : `<button class="link" data-a="askreset" data-k="reset">Start the demo over</button>`;
  }

  /* ---------- step 1: your plan ---------- */
  function vPlan() {
    const p = S.plan;
    return `<h1 tabindex="-1">Let's get ${esc(p.district)} ready for the first day</h1>
<p class="lead">Setup takes about 15 minutes. You can stop and come back anytime.</p>
<div class="facts"><div class="fact"><span>Licenses</span><b>${p.licenses}</b></div><div class="fact"><span>First day of school</span><b>${short(p.first)}</b></div></div>
<h2>Have these ready</h2><ol class="handy"><li>Your staff list, from Clever, ClassLink or a spreadsheet</li><li>Which roles should get Everyday Speech</li><li>How your staff sign in: Google, Microsoft or Clever</li></ol>
<div class="row"><button class="btn" data-a="next" data-k="next">${S.max > 0 ? 'Continue' : 'Start setup'}</button></div>`;
  }

  /* ---------- step 2: add your staff ---------- */
  const GROUPS = {
    dup: ['Same person, listed twice', 'The emails are nearly the same. Keep one, or keep both if they\'re two people.'],
    email: ['Email that won\'t work', 'An invite can\'t reach these as written.'],
    title: ['Job titles we don\'t recognize', 'Tell us once and it applies to everyone with that title.'],
    role: ['No role', 'We need a role to know who gets a license.'],
    school: ['No school', 'Pick where they work.'],
    offdomain: ['Email outside your district', 'They can still use Everyday Speech, with an email and password instead of single sign-on.']
  };
  const roleOpts = () => ROLES.map(r => `<option value="${r.id}">${r.one}</option>`).join('');
  const schoolOpts = () => schools().map(s => `<option value="${esc(s)}">${esc(s)}</option>`).join('') + '<option value="All schools">Works across the district</option>';
  const names = ps => ps.map(p => esc((p.first + ' ' + p.last).trim() || p.email)).join(', ');
  const groupIssues = type => S.issues.filter(i => i.type === type && (i.status === 'fixed' || live(i)));
  const openIn = type => groupIssues(type).filter(i => i.status === 'open').length;
  /* Counts are always people: the distinct people still in a group's open items. */
  const peopleIn = type => new Set(groupIssues(type).filter(i => i.status === 'open').flatMap(i => i.pids).filter(id => !person(id).excluded)).size;
  const openGroup = () => T.group !== null ? T.group : (Object.keys(GROUPS).find(openIn) || '');
  /* After a fix, focus the next open item in the same group, else the next open group, else Continue. */
  function nextFocus(i) {
    const all = groupIssues(i.type), vis = all.slice(0, T.show[i.type] ? all.length : 8), at = vis.indexOf(i);
    const open = vis.filter(x => x.status === 'open'), nx = open.find(x => vis.indexOf(x) > at) || open[0];
    if (nx) return nx.id;
    if (openIn(i.type)) return 'more-' + i.type;
    const g = openGroup(); return g ? 'g-' + g : 'next';
  }

  function issueRow(i) {
    const ps = i.pids.map(person), p = ps[0], nm = esc((p.first + ' ' + p.last).trim() || p.email || '(no name)');
    let who = `<b>${nm}</b><small>${esc(p.email || 'No email')}</small>`, ctl = '';
    if (i.type === 'dup') who = `<b>${nm}</b><small>${ps.map(x => esc(x.email)).join(' and ')}</small>`;
    if (i.type === 'email') who = `<b>${nm}</b><small>${i.status === 'fixed' && i.act === 'email' ? esc(p.email) : i.bad ? '"' + esc(i.bad) + '" isn\'t a full email address' : 'No email on file'}</small>`;
    if (i.type === 'title') who = `<b>"${esc(i.raw)}"</b><small>${names(ps.slice(0, 4))}${ps.length > 4 ? ' and ' + (ps.length - 4) + ' more' : ''}</small>`;
    if (i.status === 'fixed') return `<div class="frow"><p class="who">${who}</p><div class="ctl"><span class="pill ok">${CHECK}${esc(i.done)}</span><button class="link" data-a="undo" data-id="${i.id}" data-k="${i.id}" aria-label="Undo for ${i.type === 'title' ? '&quot;' + esc(i.raw) + '&quot;' : nm}">Undo</button></div></div>`;
    const k = `data-id="${i.id}" data-k="${i.id}"`;
    if (i.type === 'dup') ctl = `<select data-c="fix" data-act="dup" ${k} aria-label="What to do with ${nm}"><option value="">Choose</option>${ps.map(x => `<option value="${x.id}">Keep ${esc(x.email)}</option>`).join('')}<option value="both">Keep both, they're two people</option></select>`;
    else if (i.type === 'email') ctl = `<input type="email" ${k} data-enter="${i.id}" value="${esc(i.sug || i.bad)}" aria-label="Email for ${nm}" autocomplete="off" spellcheck="false"${T.errs[i.id] ? ` aria-invalid="true" aria-describedby="err-${i.id}"` : ''}><button class="btn ghost sm" data-a="saveemail" data-id="${i.id}" data-k="${i.id}s" aria-label="Save email for ${nm}">Save email</button><button class="link" data-a="fix" data-act="out" data-id="${i.id}" data-k="${i.id}o" aria-label="Leave out ${nm}">Leave out</button>${T.errs[i.id] ? `<p class="err" id="err-${i.id}">${esc(T.errs[i.id])}</p>` : ''}`;
    else if (i.type === 'title' || i.type === 'role') ctl = `<select data-c="fix" data-act="role" ${k} aria-label="Role for ${i.type === 'title' ? esc(i.raw) : nm}"><option value="">Choose a role</option>${roleOpts()}</select>`;
    else if (i.type === 'school') ctl = `<select data-c="fix" data-act="school" ${k} aria-label="School for ${nm}"><option value="">Choose a school</option>${schoolOpts()}</select>`;
    else if (i.type === 'offdomain') ctl = `<button class="btn ghost sm" data-a="fix" data-act="keep" ${k} aria-label="Keep ${nm}">Keep</button><button class="link" data-a="fix" data-act="out" data-id="${i.id}" data-k="${i.id}o" aria-label="Leave out ${nm}">Leave out</button>`;
    return `<div class="frow"><p class="who">${who}</p><div class="ctl">${ctl}</div></div>`;
  }
  function fixList() {
    const cur = openGroup();
    const html = Object.keys(GROUPS).map(type => {
      const all = groupIssues(type); if (!all.length) return '';
      const n = openIn(type), np = peopleIn(type), isOpen = cur === type, cap = T.show[type] ? all.length : 8;
      let sub = GROUPS[type][1], bulk = '';
      if (type === 'email' && all.some(i => i.status === 'open' && i.sug)) sub += ' We filled in our best guess.';
      if (n > 1 && type === 'offdomain') bulk = `<button class="btn ghost sm" data-a="bulk" data-type="offdomain" data-act="keep" data-k="bulk-offdomain">Keep all ${n}</button>`;
      if (n > 3 && type === 'role') bulk = `<select data-c="bulk" data-type="role" data-act="role" data-k="bulk-role" aria-label="Set a role for all ${n}"><option value="">Set all ${n} to</option>${roleOpts()}</select>`;
      if (n > 3 && type === 'school') bulk = `<select data-c="bulk" data-type="school" data-act="school" data-k="bulk-school" aria-label="Set a school for all ${n}"><option value="">Set all ${n} to</option>${schoolOpts()}</select>`;
      if (!n && all.length > 1) bulk = `<button class="link" data-a="undoall" data-type="${type}" data-k="undoall-${type}" aria-label="Undo all ${all.length} in ${GROUPS[type][0]}">Undo all</button>`;
      return `<section class="group"><button class="ghead" data-a="group" data-type="${type}" data-k="g-${type}" aria-expanded="${isOpen}"><span class="t">${GROUPS[type][0]}</span><span class="pill ${np ? 'fix' : 'ok'}">${np ? np + ' to fix' : CHECK + 'Done'}</span>${CHEV}</button>
${isOpen ? `<div class="gbody"><div class="gsub"><span>${sub}</span>${bulk}</div>${all.slice(0, cap).map(issueRow).join('')}${all.length > cap ? `<button class="link" data-a="more" data-type="${type}" data-k="more-${type}">Show ${all.length - cap} more</button>` : ''}</div>` : ''}</section>`;
    }).join('');
    return html ? `<div class="groups">${html}</div>` : '';
  }
  function extras() {
    const h = heldIds(), list = included(), cap = 400, known = S.titles.filter(t => t.role);
    return `<div class="more"><details data-d="all" ${T.all ? 'open' : ''}><summary>See all ${list.length} staff</summary>${T.all ? `<div class="scroll" tabindex="0" role="region" aria-label="Staff list"><table><thead><tr><th>Name</th><th>Email</th>${S.hasSchool ? '<th>School</th>' : ''}<th>Role</th><th>Status</th></tr></thead><tbody>
${list.slice(0, cap).map(p => `<tr><td>${esc(p.first + ' ' + p.last)}</td><td>${esc(p.email)}</td>${S.hasSchool ? `<td>${esc(p.schools.join(', '))}</td>` : ''}<td>${p.role ? roleOne(p.role) : ''}</td><td>${h.has(p.id) ? '<span class="pill fix">To fix</span>' : '<span class="pill ok">Ready</span>'}</td></tr>`).join('')}
</tbody></table></div>${list.length > cap ? `<p class="hint">Showing the first ${cap}. The export has everyone.</p>` : ''}` : ''}</details>
${S.titles.length ? `<details data-d="titles" ${T.titles ? 'open' : ''}><summary>How we read ${plural(known.length, 'job title')}</summary>${T.titles ? `<div class="scroll"><table><thead><tr><th>In your list</th><th>We treat it as</th><th class="num">People</th></tr></thead><tbody>${S.titles.map(t => `<tr><td>${esc(t.raw)}</td><td>${t.role ? roleOne(t.role) : '<span class="pill fix">Not sure</span>'}</td><td class="num">${t.count}</td></tr>`).join('')}</tbody></table></div>` : ''}</details>` : ''}<button class="link" data-a="swap" data-k="swap">Use a different list</button></div>`;
  }
  function mapper() {
    const P = T.pending, sel = (f, label, need) => `<label class="field">${label}${need ? '' : ' (optional)'}<select data-c="map" data-f="${f}" data-k="map-${f}" style="width:100%"><option value="-1">Not in this file</option>${P.headers.map((h, n) => `<option value="${n}" ${P.map[f] === n ? 'selected' : ''}>${esc(h || 'Column ' + (n + 1))}</option>`).join('')}</select></label>`;
    return `<h1 tabindex="-1">Match your columns</h1><p class="lead">We couldn't tell which column is which in ${esc(P.name)}. If the full name is in one column, choose it for first name.</p>
<div class="form" style="margin-top:0">${sel('first', 'First name', 1)}${sel('last', 'Last name')}${sel('email', 'Email', 1)}${sel('school', 'School')}${sel('role', 'Role or job title')}</div>
<h2>First rows of your file</h2><div class="scroll"><table><thead><tr>${P.headers.map((h, n) => `<th>${esc(h || 'Column ' + (n + 1))}</th>`).join('')}</tr></thead><tbody>${P.rows.slice(1, 4).map(r => `<tr>${P.headers.map((h, n) => `<td>${esc(r[n])}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
<div class="row"><button class="btn" data-a="usemap" data-k="usemap" ${P.map.email >= 0 && P.map.first >= 0 ? '' : 'disabled'}>Use these columns</button><button class="btn ghost" data-a="cancelmap" data-k="cancelmap">Choose a different file</button></div>`;
  }
  function vStaff() {
    if (T.pending) return mapper();
    if (!S.people.length || T.swap) {
      const busy = T.sync || T.reading;
      return `<h1 tabindex="-1">Add staff</h1><p class="lead">Choose one way to add them. ${T.swap ? 'A new list replaces the one you have, including your fixes. <button class="link" data-a="noswap" data-k="swap">Keep my current list</button>' : 'You can switch later.'}</p>
<div class="choices"><div class="choice"><h2 class="h3">Connect your roster</h2><p>Stays up to date on its own. New hires get access, and people who leave lose it.</p><div class="btns"><button class="btn ghost" data-a="src" data-v="clever" data-k="src-clever" ${busy ? 'disabled' : ''}>Connect Clever</button><button class="btn ghost" data-a="src" data-v="classlink" data-k="src-classlink" ${busy ? 'disabled' : ''}>Connect ClassLink</button></div></div>
<div class="choice" id="drop"><h2 class="h3">Upload a spreadsheet</h2><p>A one-time list, as a CSV or Excel file. Upload a new one when your staff change.</p><label class="btn ghost"><input class="sr" type="file" id="file" data-k="file" accept=".csv,.tsv,.txt,.xlsx,.xls" ${busy ? 'disabled' : ''}>Choose a file</label></div></div>
${T.sync ? `<div class="fade" style="margin-top:16px"><p id="synclabel"><b>Starting</b></p><div class="sync"><i id="syncbar"></i></div></div>` : ''}
${T.reading ? `<p class="fade" style="margin-top:16px"><b>Reading your file</b></p>` : ''}
${T.err ? `<div class="alert"><h2 class="h3">We couldn't add that list</h2><p>${esc(T.err)}</p></div>` : ''}
${demo('Clever and ClassLink load a sample list of 159 rows with real problems built in. No connection is made. <a href="data/sample-roster.csv" download>Download the sample</a> to try an upload. Files stay in your browser.')}
${T.swap ? '' : `<div class="row">${BACK}</div>`}`;
    }
    const r = ready().length, hd = held().length, o = openIssues().length, t = S.tidy || {}, out = S.people.filter(p => p.excluded === 'out').length, np = S.people.length;
    const tidied = [t.repeats ? plural(t.repeats, 'repeated row') : '', t.multi ? plural(t.multi, 'person', 'people') + ' listed at more than one school' : ''].filter(Boolean);
    return `<h1 tabindex="-1">Add staff</h1>
<p class="lead" style="margin-bottom:12px">${plural(np, 'person', 'people')} from ${t.rows && t.rows !== np ? plural(t.rows, 'row') + ' in ' : ''}${esc(srcName())}.</p>
<div class="summary"><span class="pill ok">${CHECK}${r} ready</span>${hd ? `<span class="pill fix">${hd} to fix</span>` : ''}${out ? `<span class="pill info">${out} left out</span>` : ''}</div>
<p class="hint">${o ? 'Fix these now or later. Anyone still on the list waits for their invite.' : S.issues.length ? 'Everything is fixed.' : 'Nothing to fix.'}${tidied.length ? ' We already merged ' + tidied.join(' and ') + '.' : ''}${S.hasSchool ? '' : ' Your file has no school column, so we skipped schools.'}</p>
${fixList()}${extras()}
<div class="row">${BACK}<button class="btn" data-a="next" data-k="next" ${r ? '' : 'disabled'}>${o ? 'Continue, fix later' : 'Continue'}</button>${r ? '' : '<span class="hint">Fix at least one person to continue.</span>'}</div>`;
  }

  /* ---------- step 3: licenses ---------- */
  function vLicenses() {
    const a = assigned(), L = S.plan.licenses, over = a > L, hd = held().length;
    return `<h1 tabindex="-1">Assign licenses</h1><p class="lead">Choose roles, not names. New staff in these roles get a license automatically.</p>
<div class="seats ${over ? 'over' : ''}">${a} <span>of ${L} licenses assigned</span></div>
<div class="seatbar ${over ? 'over' : ''}" aria-hidden="true"><i style="width:${Math.min(a / L * 100, 100)}%"></i></div>
<p class="hint" style="margin-top:6px">${over ? `<b>${a - L} over your limit</b>` : `${L - a} left`}</p>
<div class="roles"><div class="rolehead"><span>Role</span><span>Staff</span></div>${ROLES.map(r => { const c = roleCount(r.id); return (r.id === 'other' && !c) ? '' : `<div class="role ${c ? '' : 'zero'}"><label><input type="checkbox" data-c="role" data-v="${r.id}" data-k="role-${r.id}" ${S.roles[r.id] ? 'checked' : ''}> ${r.label}</label><span>${c}</span></div>`; }).join('')}</div>
${over ? `<div class="alert"><h2 class="h3">You have ${plural(a - L, 'more person', 'more people')} than licenses</h2><p>Turn off a role above, or ask your rep for ${a - L} more.</p>${S.asked ? `<p tabindex="-1" data-k="ask"><b>Request sent to your rep.</b></p>` : `<button class="btn ghost sm" data-a="ask" data-k="ask">Ask for ${a - L} more licenses</button>`}</div>${S.asked ? demo('Nothing was sent.') : ''}` : ''}
${hd ? `<p class="hint" style="margin-top:10px">${plural(hd, 'person', 'people')} on your fix list may need a license once fixed. <button class="link" data-a="go" data-v="1" data-k="tofix">Fix them now</button></p>` : ''}
<div class="row">${BACK}<button class="btn" data-a="next" data-k="next" ${over || !a ? 'disabled' : ''}>Continue</button>${a ? '' : '<span class="hint">Turn on at least one role to continue.</span>'}</div>`;
  }

  /* Single-choice cards as a radio group: one tab stop, arrow keys move the choice. items: [value, html, disabled] */
  function radios(label, a, items, cur) {
    const on = items.some(x => x[0] === cur && !x[2]) ? cur : (items.find(x => !x[2]) || [])[0];
    return `<div class="opts" role="radiogroup" aria-label="${label}">${items.map(([v, html, off]) => `<button class="opt ${cur === v ? 'sel' : ''}" role="radio" aria-checked="${cur === v}" tabindex="${v === on ? 0 : -1}" data-a="${a}" data-v="${v}" data-k="${a}-${v}" ${off ? 'disabled' : ''}>${html}</button>`).join('')}</div>`;
  }

  /* ---------- step 4: sign-in ---------- */
  function vSignin() {
    const t = S.test, name = SSO[S.sso], dom = S.domain || 'your district', off = offDomain();
    const offNote = off ? ` ${plural(off, 'person', 'people')} on your list ${off === 1 ? 'has an email' : 'have emails'} outside ${esc(dom)} and will use an email and password.` : '';
    let body = '';
    if (S.sso) {
      if (T.testing) body = `<div class="fade" role="status" style="margin-top:16px"><p><b>Testing sign-in with ${name}</b></p><ol class="steps3" id="teststeps"><li class="now">Opening the ${name} sign-in</li><li>Matching your email to the staff list</li><li>Opening Everyday Speech</li></ol></div>`;
      else if (t && t.r === 'pass') body = `<div class="good fade"><p><b>Sign-in works.</b> ${name} signed you in and matched you to the staff list.${offNote}</p></div>`;
      else if (t && t.r === 'fail') body = `<div class="alert fade"><h2 class="h3">The test sign-in failed</h2>${S.sso === 'clever'
        ? `<p>Clever hasn't shared your staff with Everyday Speech yet.</p><p><b>To fix it:</b> ask whoever runs Clever for your district to share staff with the app. It usually shows up after the next nightly sync.</p>`
        : `<p>You signed in with a personal ${name} account, not your ${esc(dom)} one.</p><p><b>To fix it:</b> switch to your school account in this browser.</p>`}
<p class="hint">No one has been invited yet, so only you saw this.</p><button class="btn sm" data-a="test" data-v="pass" data-k="test">Test again</button></div>`;
      else body = `<div class="row"><button class="btn" data-a="test" data-v="pass" data-k="test">Test my sign-in</button><span class="hint">You sign in as yourself. Nothing reaches your staff.</span></div>`;
    }
    const sm = { google: 'School Google accounts', microsoft: 'School Microsoft accounts', clever: 'From the Clever page' };
    return `<h1 tabindex="-1">Choose how staff sign in</h1><p class="lead">Pick the one your staff already use, then test it on yourself before anyone is invited. Anyone it doesn't cover can sign in with an email and password.</p>
${radios('How staff sign in', 'sso', Object.keys(SSO).map(o => [o, `<b>${SSO[o]}</b><small>${sm[o]}</small>`, T.testing]), S.sso)}
${body}
${S.sso && !T.testing ? demo(`The test is simulated and passes by default. ${t && t.r === 'fail' ? '' : '<button class="link" data-a="test" data-v="fail" data-k="showfail">Show the failure path</button>'}`) : ''}
<div class="row">${BACK}<button class="btn" data-a="next" data-k="next" ${t && t.r === 'pass' && !T.testing ? '' : 'disabled'}>Continue</button>${t && t.r === 'pass' ? '' : `<span class="hint">${S.sso ? 'Pass the test to continue.' : 'Choose one to continue.'}</span>`}</div>`;
  }

  /* ---------- step 5: send invites, then the ready screen ---------- */
  function rosterRows() {
    const h = heldIds();
    return [['First name', 'Last name', 'Email', 'School', 'Role', 'License', 'Status']].concat(included().map(p =>
      [p.first, p.last, p.email, p.schools.join('; '), p.role ? roleOne(p.role) : '', !h.has(p.id) && S.roles[p.role || 'other'] ? 'Yes' : 'No', h.has(p.id) ? 'To fix' : 'Ready']));
  }
  function vInvite() {
    const a = assigned(), hd = held().length, o = openIssues().length, L = S.plan.licenses, inc = included().length;
    if (S.live) {
      const sent = S.when === 'now';
      return `<div class="cheer" aria-hidden="true"></div><h1 tabindex="-1">You're ready for ${long(S.plan.first)}</h1>
<div class="fade"><ul class="check">
<li><span class="ic">${CHECK}</span><div>${plural(inc, 'person', 'people')} added from ${esc(srcName())}</div></li>
<li><span class="ic">${CHECK}</span><div>${a} of ${L} licenses assigned</div></li>
<li><span class="ic">${CHECK}</span><div>Sign-in tested with ${SSO[S.sso]}</div></li>
<li><span class="ic">${CHECK}</span><div>${sent ? 'Invites sent today' : 'Invites scheduled for ' + long(S.liveOn) + ' <button class="link" data-a="unlive" data-k="unlive">Change</button>'}</div></li>
${o ? `<li><span class="ic f">${WARN}</span><div>${plural(hd, 'person', 'people')} still to fix. They get an invite once fixed. <button class="link" data-a="go" data-v="1" data-k="tofix">Fix them now</button></div></li>` : ''}</ul>
<h2>What happens next</h2><p>Staff can sign in as soon as their invite arrives. Come back anytime to add staff or see who has signed in.</p>
<div class="row"><button class="btn ghost" data-a="download" data-k="download">Download staff list</button><button class="link" data-a="copy" data-k="copy">Copy it instead</button><span class="hint" role="status">${esc(T.msg)}</span></div>
${T.csv ? `<label class="field" style="margin-top:12px">Copying was blocked. Select this text and copy it.<textarea readonly data-k="csvbox">${esc(T.csv)}</textarea></label>` : ''}
${demo('The download is your real cleaned list. This same readiness data could also help Customer Success before a renewal call. I left that view out until I know how that team works.')}</div>`;
    }
    const can = canSchedule(), when = can ? S.when : 'now';
    const per = ROLES.filter(r => S.roles[r.id] && roleCount(r.id)).map(r => { const c = roleCount(r.id); return c + ' ' + (c === 1 ? r.one : r.label).toLowerCase(); });
    return `<h1 tabindex="-1">Send invites</h1><p class="lead">Choose when staff get their email invite.${hd ? ' ' + plural(hd, 'person', 'people') + ' on your fix list get theirs once fixed.' : ''}</p>
<details data-d="who" ${T.who ? 'open' : ''}><summary>${plural(a, 'educator')} ${a === 1 ? 'gets' : 'get'} an invite</summary>${T.who ? `<p class="hint">${per.join(', ')}</p>` : ''}</details>
${radios('When to send invites', 'when', [['date', `<b>Schedule for ${fmt(inviteDate(), { weekday: 'short', month: 'short', day: 'numeric' })}</b><small>${can ? 'A week before the first day. Suggested.' : 'This date has passed.'}</small>`, !can], ['now', '<b>Send today</b><small>Staff can sign in right away.</small>', false]], when)}
<div class="row">${T.confirm ? `<div class="confirm"><span>Send ${plural(a, 'invite')} now?</span><button class="btn" data-a="sendnow" data-k="sendnow">Send invites</button><button class="btn ghost" data-a="noconfirm" data-k="noconfirm">Cancel</button></div>` : `${BACK}<button class="btn" data-a="live" data-k="live">${when === 'now' ? 'Send invites' : 'Schedule invites'}</button>`}</div>`;
  }

  /* ---------- drawing ---------- */
  const VIEWS = [vPlan, vStaff, vLicenses, vSignin, vInvite];
  function render(o) {
    o = o || {};
    const act = document.activeElement, k = o.focus || (act && act.dataset ? act.dataset.k : null);
    S.max = Math.max(S.max, S.step);
    for (let j = 0; j < S.step; j++) if (!done(j)) { S.step = j; break; }
    save(); rail(); notes(); tools();
    $('intro').innerHTML = S.step === 0 && S.intro ? `<div class="demo intro"><div><p><b>Yellow is me, Karah, talking about the demo.</b> Everything else is what a district admin would see.</p><p>Short on time? <button class="link" data-a="quick" data-k="quick">Skip to step 2</button>, where a messy staff list becomes a short fix list.</p></div><button class="x" data-a="intro" data-k="intro" aria-label="Dismiss this note"><svg class="i" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></button></div>` : '';
    $('main').innerHTML = `<div class="card ${o.head ? 'fade' : ''}">${VIEWS[S.step]()}</div>`;
    document.title = (S.step === 4 && S.live ? 'You\'re ready' : STEPS[S.step]) + ' | District setup concept by Karah Block';
    if (o.head) { const h = $('main').querySelector('h1'); if (h) h.focus({ preventScroll: true }); window.scrollTo({ top: 0, behavior: calm() ? 'auto' : 'smooth' }); }
    else if (k) { const el = document.querySelector(`[data-k="${k}"]`); if (el && !el.disabled) el.focus({ preventScroll: true }); else if (act && act !== document.body) { const n = $('main').querySelector('.ghead[aria-expanded=true]') || $('main').querySelector('[data-k="next"]:not(:disabled)'); if (n) n.focus({ preventScroll: true }); } }
  }
  function goTo(i, fromHistory) {
    if (!canGo(i)) return;
    S.step = i; Object.assign(T, { msg: '', csv: '', swap: false, all: false, who: false, confirm: false });
    render({ head: true });
    if (!fromHistory) { try { history.pushState({ step: S.step }, '', '#step-' + (S.step + 1)); } catch (e) { /* fine */ } }
  }

  /* ---------- roster: add, fix, undo ---------- */
  function setRoster(rows, map, src, name) {
    const r = R.buildRoster(rows, map);
    if (!r.people.length) { T.err = 'The file has no people in it. It needs a header row, then one row per person with a name and email.'; T.pending = null; render(); return say(T.err); }
    Object.assign(S, { src, srcName: name || '', people: r.people, issues: r.issues, tidy: r.tidy, titles: r.titles, domain: r.domain, hasSchool: r.hasSchool });
    Object.assign(T, { err: '', errs: {}, pending: null, swap: false, show: {}, group: null, all: false, titles: false });
    render({ head: true });
    say(`${ready().length} ready. ${held().length} to fix.`);
  }
  function sampleSync(src) {
    T.sync = true; T.err = ''; render();
    const stages = [['Connecting to ' + SOURCES[src], 15], ['Reading schools', 40], ['Reading staff', 75], ['Checking for problems', 100]];
    const quick = calm() ? 250 : 500;
    const data = fetch('data/sample-roster.csv').then(r => { if (!r.ok) throw new Error(r.status); return r.text(); });
    data.catch(() => {});
    stages.forEach((s, n) => setTimeout(() => { const l = $('synclabel'), b = $('syncbar'); if (l) l.innerHTML = '<b>' + s[0] + '</b>'; if (b) b.style.width = s[1] + '%'; }, 30 + n * quick));
    setTimeout(() => data.then(text => { T.sync = false; const rows = R.parseCSV(text); setRoster(rows, R.matchHeaders(rows[0]), src); })
      .catch(() => { T.sync = false; T.err = 'The sample list didn\'t load. If you opened this page straight from a folder, run it from a local server instead (see the README).'; render(); say(T.err); }), 30 + stages.length * quick + 250);
  }
  function loadScript(src) { return new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = no; document.head.appendChild(s); }); }
  async function readFile(file) {
    T.err = ''; T.reading = true; render(); say('Reading your file.');
    let rows;
    try {
      await new Promise(ok => setTimeout(ok, 30)); // let "Reading your file" paint first
      if (file.size > 8e6) throw new Error('That file is over 8 MB, which is more than this demo handles. Try a smaller one.');
      if (/\.xlsx?$/i.test(file.name)) {
        if (!window.XLSX) await loadScript(SHEETJS).catch(() => { throw new Error('The Excel reader didn\'t load. Save the sheet as a CSV and upload that.'); });
        const wb = window.XLSX.read(await file.arrayBuffer());
        rows = window.XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '', raw: false }).filter(r => r.some(c => String(c).trim() !== ''));
      } else rows = R.parseCSV(await file.text());
      if (rows.length < 2) throw new Error('That file looks empty. It needs a header row, then one row per person.');
      if (rows.length > 20001) throw new Error('That file has more than 20,000 rows, which is more than this demo handles.');
    } catch (e) {
      T.reading = false; T.err = e && e.message && !/^(Cannot|undefined|null|Failed)/.test(e.message) ? e.message : 'We couldn\'t read that file. Save it as a CSV and upload it again.';
      render(); return say(T.err);
    }
    T.reading = false;
    const map = R.matchHeaders(rows[0]);
    if (R.mapOk(map)) return setRoster(rows, map, 'csv', file.name);
    if (map.name >= 0 && map.first < 0) { map.first = map.name; }
    T.pending = { headers: rows[0].map(h => String(h).trim()), rows, map, name: file.name };
    render({ head: true });
  }
  function applyFix(i, act, val) {
    const ps = i.pids.map(person).filter(p => !p.excluded);
    if (i.status !== 'open' || !ps.length) return false;
    i.undo = ps.map(p => JSON.parse(JSON.stringify(p))); i.act = act; i.at = ++S.fixN;
    if (act === 'out') { ps.forEach(p => { p.excluded = 'out'; }); i.done = 'Left out'; }
    else if (act === 'keep') { ps.forEach(p => { if (!p.role) p.role = 'other'; }); i.done = 'Kept'; }
    else if (act === 'dup' && val === 'both') i.done = 'Kept both';
    else if (act === 'dup') {
      const keep = ps.find(p => p.id === val); if (!keep) return false;
      ps.filter(p => p !== keep).forEach(d => { d.excluded = 'merged'; d.schools.forEach(s => { if (!keep.schools.some(x => x.toLowerCase() === s.toLowerCase())) keep.schools.push(s); }); if (!keep.role) keep.role = d.role; });
      i.done = 'Kept ' + keep.email;
    }
    else if (act === 'email') { ps[0].email = val; i.done = 'Saved'; }
    else if (act === 'role') { ps.forEach(p => { p.role = val; }); i.done = roleOne(val); }
    else if (act === 'school') { ps.forEach(p => { p.schools = [val]; }); i.done = val; }
    i.status = 'fixed';
    if (T.group === null || !openIn(i.type)) T.group = openIn(i.type) ? i.type : null; // stay while there is work here, then move on
    return true;
  }
  function undo(i) {
    (i.undo || []).forEach(snap => { const n = S.people.findIndex(p => p.id === snap.id); if (n >= 0) S.people[n] = snap; });
    i.status = 'open'; i.done = ''; delete i.undo; delete i.act; delete i.at; T.group = i.type;
  }
  /* Undo a whole group, newest fix first, so each snapshot lands in the right order. */
  function undoAll(type) {
    const list = groupIssues(type).filter(i => i.status === 'fixed').sort((x, y) => (y.at || 0) - (x.at || 0));
    list.forEach(undo); T.group = type;
    const first = groupIssues(type).find(i => i.status === 'open');
    render({ focus: first ? first.id : 'g-' + type }); say(plural(list.length, 'fix', 'fixes') + ' undone.');
  }
  const issue = id => S.issues.find(i => i.id === id);
  function saveEmail(id) {
    const i = issue(id), el = document.querySelector(`input[data-id="${id}"]`); if (!i || !el) return;
    const v = el.value.trim().toLowerCase(), bad = m => { T.errs[id] = m; i.sug = v; render({ focus: id }); say(m); };
    if (!R.EMAIL.test(v)) return bad('Enter a full email address, like name@district.org.');
    if (S.people.some(p => !p.excluded && p.email === v && !i.pids.includes(p.id))) return bad('Someone else on the list already has that email.');
    delete T.errs[id]; if (applyFix(i, 'email', v)) { render({ focus: nextFocus(i) }); say('Email saved.'); }
  }

  /* ---------- export ---------- */
  function download() {
    const csv = R.toCSV(rosterRows());
    try {
      const a = document.createElement('a'), url = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }));
      a.href = url; a.download = (S.plan.district.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase() || 'district') + '-staff-list.csv';
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
      say('Downloaded.'); render();
    } catch (e) { copy(); }
  }
  function copy() {
    const csv = R.toCSV(rosterRows());
    const fail = () => { T.csv = csv; T.msg = ''; render({ focus: 'csvbox' }); const b = document.querySelector('[data-k="csvbox"]'); if (b) b.select(); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(csv).then(() => { T.csv = ''; say('Copied.'); render(); }, fail);
    else fail();
  }

  /* ---------- events ---------- */
  function runTest(result) {
    T.testing = true; S.test = null; render({ focus: 'test' });
    const quick = calm() ? 250 : 600;
    [1, 2].forEach(n => setTimeout(() => { document.querySelectorAll('#teststeps li').forEach((x, m) => x.classList.toggle('now', m === n)); }, n * quick));
    setTimeout(() => { T.testing = false; S.test = { r: result }; render({ focus: result === 'pass' ? 'next' : 'test' }); say(result === 'pass' ? 'Sign-in works.' : 'The test sign-in failed. The fix is on screen.'); }, 3 * quick);
  }
  function goLive() { if (!canSchedule()) S.when = 'now'; T.confirm = false; S.live = true; S.liveOn = S.when === 'now' ? today() : inviteDate(); render({ head: true }); }
  /* Bulk fixes keep the group open so "Undo all" is right there. */
  function bulk(type, act, val) {
    let n = 0;
    S.issues.filter(i => i.type === type && i.status === 'open').forEach(i => { if (applyFix(i, act, val)) n++; });
    T.group = type; render({ focus: 'undoall-' + type });
    say(act === 'out' ? n + ' left out.' : act === 'keep' ? 'Kept ' + n + '.' : n + ' set to ' + (act === 'role' ? roleOne(val) : val) + '.');
  }
  document.addEventListener('click', e => {
    const t = e.target.closest('[data-a]'); if (!t || t.disabled) return;
    const d = t.dataset, a = d.a;
    if (a === 'go') return goTo(+d.v);
    if (a === 'next') return canNext() && goTo(S.step + 1);
    if (a === 'back') return S.step > 0 && goTo(S.step - 1);
    if (a === 'intro') { S.intro = false; return render({ focus: 'next' }); }
    if (a === 'quick') { S.intro = false; goTo(1); if (!S.people.length) sampleSync('clever'); return; }
    if (a === 'notes') S.notesOpen = !S.notesOpen;
    else if (a === 'src') return sampleSync(d.v);
    else if (a === 'swap') T.swap = true;
    else if (a === 'noswap') T.swap = false;
    else if (a === 'usemap') { const P = T.pending, m = Object.assign({ name: -1 }, P.map); if (m.last < 0) { m.name = m.first; m.first = -1; } return setRoster(P.rows, m, 'csv', P.name); }
    else if (a === 'cancelmap') T.pending = null;
    else if (a === 'group') T.group = openGroup() === d.type ? '' : d.type;
    else if (a === 'fix') { const i = issue(d.id); if (i && applyFix(i, d.act)) { render({ focus: nextFocus(i) }); say(i.done + '.'); return; } return render({ focus: d.id }); }
    else if (a === 'saveemail') return saveEmail(d.id);
    else if (a === 'undo') { const i = issue(d.id); if (i) undo(i); say('Undone.'); return render({ focus: d.id }); }
    else if (a === 'undoall') return undoAll(d.type);
    else if (a === 'bulk') return bulk(d.type, d.act);
    else if (a === 'more') T.show[d.type] = true;
    else if (a === 'ask') { S.asked = true; render({ focus: 'ask' }); return say('Request sent to your rep.'); }
    else if (a === 'sso') { if (S.sso !== d.v) { S.sso = d.v; S.test = null; } }
    else if (a === 'test') return runTest(d.v);
    else if (a === 'when') { S.when = d.v; T.confirm = false; }
    else if (a === 'live') { if (!canSchedule()) S.when = 'now'; if (S.when === 'now') { T.confirm = true; return render({ focus: 'sendnow' }); } return goLive(); }
    else if (a === 'sendnow') return goLive();
    else if (a === 'noconfirm') { T.confirm = false; return render({ focus: 'live' }); }
    else if (a === 'unlive') { S.live = false; return render({ head: true }); }
    else if (a === 'download') return download();
    else if (a === 'copy') return copy();
    else if (a === 'askreset') T.reset = true;
    else if (a === 'noreset') T.reset = false;
    else if (a === 'reset') { try { localStorage.removeItem(KEY); } catch (x) { /* fine */ } S = fresh(); Object.assign(T, blankT()); say('Demo reset.'); return render({ head: true }); }
    else return;
    render();
  });
  document.addEventListener('change', e => {
    const t = e.target, d = t.dataset;
    if (t.id === 'file') { if (t.files[0]) readFile(t.files[0]); return; }
    if (d.c === 'fix' && t.value) { const i = issue(d.id); if (i && applyFix(i, d.act, t.value)) { render({ focus: nextFocus(i) }); say(i.done + '.'); return; } return render({ focus: d.id }); }
    if (d.c === 'bulk' && t.value) return bulk(d.type, d.act, t.value);
    if (d.c === 'role') {
      const L = S.plan.licenses, was = assigned() > L; S.roles[d.v] = t.checked; S.asked = false; render();
      const a = assigned(); return say(a + ' of ' + L + ' licenses assigned.' + (a > L && !was ? ' That\'s ' + (a - L) + ' more than you have.' : ''));
    }
    if (d.c === 'map') { T.pending.map[d.f] = +t.value; return render(); }
  });
  document.addEventListener('keydown', e => {
    const t = e.target;
    if (e.key === 'Enter' && t.dataset && t.dataset.enter) { e.preventDefault(); return saveEmail(t.dataset.enter); }
    // Radio groups: arrow keys move the choice, like native radios.
    if (/^Arrow(Up|Down|Left|Right)$/.test(e.key) && t.getAttribute && t.getAttribute('role') === 'radio') {
      const all = [...t.closest('[role=radiogroup]').querySelectorAll('[role=radio]:not(:disabled)')], n = all.indexOf(t);
      const nx = all[(n + (/Down|Right/.test(e.key) ? 1 : -1) + all.length) % all.length];
      e.preventDefault(); if (nx && nx !== t) { nx.focus(); nx.click(); }
    }
  });
  document.addEventListener('toggle', e => { const k = e.target.dataset && e.target.dataset.d; if (k && T[k] !== e.target.open) { T[k] = e.target.open; render({ focus: 'none' }); const s = document.querySelector(`details[data-d="${k}"] summary`); if (s) s.focus({ preventScroll: true }); } }, true);
  ['dragover', 'dragleave', 'drop'].forEach(ev => document.addEventListener(ev, e => {
    const z = e.target.closest && e.target.closest('#drop'); if (!z) return;
    e.preventDefault(); z.classList.toggle('over', ev === 'dragover');
    if (ev === 'drop' && e.dataTransfer.files[0] && !T.sync) readFile(e.dataTransfer.files[0]);
  }));

  render();
  try { history.replaceState({ step: S.step }, '', '#step-' + (S.step + 1)); } catch (e) { /* fine */ }
  window.addEventListener('popstate', e => { const i = e.state && typeof e.state.step === 'number' ? e.state.step : 0; if (i !== S.step) goTo(Math.min(i, 4), true); });
})();
