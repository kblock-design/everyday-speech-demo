/* Roster logic: read a spreadsheet, match columns, clean it up and
   build the fix list. No DOM in here, so it can be tested on its own. */
(function (root) {
  'use strict';

  const ROLES = [
    { id: 'slp', label: 'Speech-language pathologists', one: 'Speech-language pathologist', on: true },
    { id: 'sped', label: 'Special education teachers', one: 'Special education teacher', on: true },
    { id: 'couns', label: 'Counselors', one: 'Counselor', on: true },
    { id: 'psych', label: 'School psychologists', one: 'School psychologist', on: true },
    { id: 'sw', label: 'Social workers', one: 'Social worker', on: true },
    { id: 'gened', label: 'General education teachers', one: 'General education teacher', on: false },
    { id: 'other', label: 'Other staff', one: 'Other staff', on: false }
  ];

  const TITLES = {
    slp: ['slp', 'slp ccc', 'ccc slp', 'speech therapist', 'speech language pathologist', 'speech pathologist', 'speech path', 'speech', 'speech language therapist', 'speech and language pathologist', 'speech and language therapist'],
    sped: ['special ed', 'sped', 'sped teacher', 'special ed teacher', 'special education teacher', 'special education', 'special educator', 'resource teacher', 'ese teacher', 'special education specialist'],
    couns: ['counselor', 'school counselor', 'guidance counselor', 'guidance', 'counsellor', 'school counsellor'],
    psych: ['school psychologist', 'psychologist', 'sch psych', 'school psych', 'psych'],
    sw: ['social worker', 'school social worker', 'sw', 'lcsw', 'msw'],
    gened: ['teacher', 'classroom teacher', 'general education teacher', 'general ed teacher', 'gen ed teacher', 'gen ed', 'general ed', 'general education', 'homeroom teacher'],
    other: ['other', 'other staff']
  };
  const TITLE_MAP = {};
  Object.keys(TITLES).forEach(id => TITLES[id].forEach(t => { TITLE_MAP[t] = id; }));

  const HEADERS = {
    first: ['firstname', 'first', 'givenname', 'fname', 'forename'],
    last: ['lastname', 'last', 'surname', 'familyname', 'lname'],
    name: ['name', 'fullname', 'staffname', 'employeename', 'educator', 'employee', 'staff', 'staffmember'],
    email: ['email', 'emailaddress', 'mail', 'staffemail', 'workemail', 'schoolemail', 'loginemail'],
    school: ['school', 'schoolname', 'building', 'site', 'campus', 'location', 'schoolsite'],
    role: ['role', 'title', 'jobtitle', 'position', 'professionalrole', 'job', 'staffrole', 'positiontitle']
  };
  const CONTAINS = [
    ['email', ['email', 'mail']], ['first', ['first', 'given']], ['last', ['last', 'surname', 'family']],
    ['school', ['school', 'building', 'campus', 'site']], ['role', ['role', 'title', 'position']], ['name', ['name']]
  ];
  const EMAIL = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i;
  const norm = s => String(s == null ? '' : s).trim();
  const squash = s => norm(s).toLowerCase().replace(/[^a-z0-9]+/g, '');
  const words = s => norm(s).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const slug = s => norm(s).toLowerCase().replace(/[^a-z]/g, '');

  /* Small CSV reader, used only if Papa Parse did not load. */
  function fallbackParse(text) {
    const rows = []; let row = [], cell = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
      else if (c === '"') q = true;
      else if (c === ',') { row.push(cell); cell = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
      else cell += c;
    }
    if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
    return rows;
  }
  function parseCSV(text) {
    text = String(text).replace(/^﻿/, '');
    const rows = root.Papa ? root.Papa.parse(text, { skipEmptyLines: 'greedy' }).data : fallbackParse(text);
    return rows.filter(r => r.some(c => norm(c) !== ''));
  }

  /* Work out which column is which. Returns column numbers, or -1. */
  function matchHeaders(headers) {
    const map = { first: -1, last: -1, name: -1, email: -1, school: -1, role: -1 };
    const keys = headers.map(squash), used = new Set();
    Object.keys(HEADERS).forEach(f => {
      const i = keys.findIndex((k, n) => !used.has(n) && HEADERS[f].includes(k));
      if (i >= 0) { map[f] = i; used.add(i); }
    });
    CONTAINS.forEach(([f, bits]) => {
      if (map[f] >= 0) return;
      if (f === 'name' && map.first >= 0) return;
      const i = keys.findIndex((k, n) => !used.has(n) && bits.some(b => k.includes(b)));
      if (i >= 0) { map[f] = i; used.add(i); }
    });
    return map;
  }
  const mapOk = m => m.email >= 0 && (m.first >= 0 || m.name >= 0);

  function splitName(s) {
    s = norm(s);
    if (s.includes(',')) { const p = s.split(','); return [norm(p.slice(1).join(' ')), norm(p[0])]; }
    const i = s.lastIndexOf(' ');
    return i < 0 ? [s, ''] : [s.slice(0, i), s.slice(i + 1)];
  }

  function roleOf(raw) {
    const w = words(raw);
    if (!w) return { role: null, known: false, blank: true };
    if (TITLE_MAP[w]) return { role: TITLE_MAP[w], known: true };
    if (/speech/.test(w) && !/assistant|aide/.test(w)) return { role: 'slp', known: true };
    if (/special ed|\bsped\b/.test(w) && !/assistant|aide|para/.test(w)) return { role: 'sped', known: true };
    if (/counsel/.test(w)) return { role: 'couns', known: true };
    if (/psych/.test(w)) return { role: 'psych', known: true };
    if (/social work/.test(w)) return { role: 'sw', known: true };
    if (/\bteacher$/.test(w) && !/assistant|aide|student/.test(w)) return { role: 'gened', known: true };
    return { role: null, known: false };
  }

  /* Emails that differ only by dots, case or a +alias share a key. */
  function dupKey(email) {
    const at = email.lastIndexOf('@');
    return email.slice(0, at).toLowerCase().split('+')[0].replace(/\./g, '') + '@' + email.slice(at + 1).toLowerCase();
  }

  /* rows: array of arrays, first row is headers. map: from matchHeaders. */
  function buildRoster(rows, map) {
    const body = rows.slice(1);
    const tidy = { rows: body.length, repeats: 0, multi: 0 };
    const people = [], byEmail = new Map(), titles = new Map();
    const col = (r, f) => (map[f] >= 0 ? norm(r[map[f]]) : '');
    let n = 0;

    body.forEach(r => {
      let first = col(r, 'first'), last = col(r, 'last');
      if (map.name >= 0 && map.first < 0) [first, last] = splitName(col(r, 'name'));
      else if (map.last < 0 && first.includes(' ')) [first, last] = splitName(first);
      const email = col(r, 'email').toLowerCase(), school = col(r, 'school'), roleRaw = col(r, 'role');
      if (!first && !last && !email) return;
      const info = roleOf(roleRaw);
      const hit = EMAIL.test(email) ? byEmail.get(email) : null;
      if (hit) {
        if (school && !hit.schools.some(s => s.toLowerCase() === school.toLowerCase())) { hit.schools.push(school); hit.multi = true; }
        else tidy.repeats++;
        if (!hit.role && info.role) { hit.role = info.role; hit.roleRaw = roleRaw; }
        return;
      }
      const p = { id: 'p' + (++n), first, last, email, schools: school ? [school] : [], roleRaw, role: info.role, excluded: '' };
      if (EMAIL.test(email)) byEmail.set(email, p);
      people.push(p);
      if (roleRaw) {
        const k = words(roleRaw), t = titles.get(k) || { raw: roleRaw, count: 0, role: info.role };
        t.count++; titles.set(k, t);
      }
    });
    tidy.multi = people.filter(p => p.multi).length;

    // What do most emails here look like? Used for suggestions and the sign-in check.
    const staff = people.filter(p => EMAIL.test(p.email));
    const domains = {};
    staff.forEach(p => { const d = p.email.split('@')[1]; domains[d] = (domains[d] || 0) + 1; });
    const top = Object.keys(domains).sort((a, b) => domains[b] - domains[a])[0] || '';
    const domain = top && domains[top] / staff.length >= 0.6 ? top : '';
    const dotted = staff.filter(p => p.email.split('@')[0] === slug(p.first) + '.' + slug(p.last)).length;
    const firstDotLast = staff.length > 0 && dotted / staff.length > 0.5;

    const issues = []; let k = 0;
    const add = (type, pids, extra) => issues.push(Object.assign({ id: 'i' + (++k), type, pids, status: 'open', done: '' }, extra));

    const rest = people;

    const groups = new Map();
    rest.filter(p => EMAIL.test(p.email)).forEach(p => { const key = dupKey(p.email); groups.set(key, (groups.get(key) || []).concat(p)); });
    const seen = new Set();
    groups.forEach(g => { if (g.length > 1) { add('dup', g.map(p => p.id)); g.forEach(p => seen.add(p.id)); } });
    const byName = new Map();
    rest.filter(p => !seen.has(p.id) && p.first && p.last && p.schools.length).forEach(p => {
      const key = (p.first + '|' + p.last + '|' + p.schools[0]).toLowerCase(); byName.set(key, (byName.get(key) || []).concat(p));
    });
    byName.forEach(g => { if (g.length > 1) add('dup', g.map(p => p.id)); });

    rest.filter(p => !EMAIL.test(p.email)).forEach(p => {
      let sug = '';
      if (domain) {
        if (firstDotLast && slug(p.first) && slug(p.last)) sug = slug(p.first) + '.' + slug(p.last) + '@' + domain;
        else if (p.email.includes('@')) sug = p.email.split('@')[0].replace(/\s+/g, '.') + '@' + domain;
      }
      add('email', [p.id], { sug, bad: p.email });
    });

    const unknown = new Map();
    rest.forEach(p => {
      if (p.role) return;
      if (!norm(p.roleRaw)) return add('role', [p.id]);
      const key = words(p.roleRaw); unknown.set(key, (unknown.get(key) || []).concat(p));
    });
    unknown.forEach(g => add('title', g.map(p => p.id), { raw: g[0].roleRaw }));

    if (map.school >= 0) rest.filter(p => !p.schools.length).forEach(p => add('school', [p.id]));
    if (domain) rest.filter(p => EMAIL.test(p.email) && p.email.split('@')[1] !== domain).forEach(p => add('offdomain', [p.id]));

    const order = ['dup', 'email', 'title', 'role', 'school', 'offdomain'];
    issues.sort((a, b) => order.indexOf(a.type) - order.indexOf(b.type));
    return {
      people, issues, tidy, domain, hasSchool: map.school >= 0, hasRole: map.role >= 0,
      titles: [...titles.values()].sort((a, b) => b.count - a.count)
    };
  }

  function toCSV(rows) {
    const cell = v => {
      v = String(v == null ? '' : v);
      if (/^[=+\-@\t]/.test(v)) v = "'" + v; // stop spreadsheets reading a cell as a formula
      return /[",\r\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
    };
    return rows.map(r => r.map(cell).join(',')).join('\r\n');
  }

  const api = { ROLES, EMAIL, parseCSV, fallbackParse, matchHeaders, mapOk, splitName, roleOf, dupKey, buildRoster, toCSV };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.Roster = api;
})(typeof window !== 'undefined' ? window : globalThis);
