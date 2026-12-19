// Secret Santa - game rules (shared by the Google Apps Script backend and the in-browser demo)
// Rule: a player only ever receives their own person (santee) and, after reveal, their own Santa.
// Nobody receives other players' pairs.
var SantaCore = (function () {
  function create(store, ctx) {
    var S = function (x) { return x === null || x === undefined ? '' : String(x); };
    var fail = function (m, auth) { var e = new Error(m); e.auth = !!auth; throw e; };
    var all = function (t) { return store.all(t); };
    var find = function (t, f) { var r = all(t).filter(f); return r.length ? r[0] : null; };
    var byName = function (a, b) { return S(a.name).toLowerCase() < S(b.name).toLowerCase() ? -1 : 1; };
    var pub = function (u) { return { id: S(u.id), name: u.name, code: u.code, color: u.color }; };
    var user = function (id) { return find('Users', function (u) { return S(u.id) === S(id); }); };
    var cut = function (v, n) { return S(v).trim().slice(0, n); };

    function me(req) {
      var s = find('Sessions', function (x) { return x.token && x.token === S(req.token); });
      if (!s || !user(s.user_id)) fail('Please log in', true);
      return S(s.user_id);
    }
    function friendIds(uid) {
      return all('Friends').filter(function (r) { return r.status === 'accepted' && (S(r.from_id) === uid || S(r.to_id) === uid); })
        .map(function (r) { return S(r.from_id) === uid ? S(r.to_id) : S(r.from_id); });
    }
    function memberIds(gid) { return all('Members').filter(function (m) { return S(m.group_id) === gid; }).map(function (m) { return S(m.user_id); }); }
    function members(gid) { return memberIds(gid).map(user).filter(Boolean).map(pub).sort(byName); }
    function group(gid) { var g = find('Groups', function (x) { return S(x.id) === S(gid); }); if (!g) fail('Group not found'); return g; }
    function myGroup(gid, uid) { var g = group(gid); if (memberIds(S(g.id)).indexOf(uid) < 0) fail('Not in this group'); return g; }
    function isAdmin(g, uid) { return S(g.admin_id) === uid; }
    function taskOut(t) { return { id: S(t.id), title: t.title, note: t.note, status: t.status, proof: t.proof, done_note: t.done_note, created_at: t.created_at }; }

    var A = {
      register: function (r) {
        var name = cut(r.name, 40), un = cut(r.username, 30).toLowerCase(), pw = S(r.password);
        var color = /^#[0-9a-fA-F]{6}$/.test(r.color || '') ? r.color : '#b3122b';
        if (!name) fail('Enter your name');
        if (!/^[a-z0-9_.]{3,30}$/.test(un)) fail('Username: 3-30 letters, numbers, _ or .');
        if (pw.length < 6) fail('Password must be at least 6 characters');
        if (find('Users', function (u) { return S(u.username) === un; })) fail('That username is taken');
        var L = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', code;
        do { code = 'S-'; for (var k = 0; k < 5; k++) code += L.charAt(Math.floor(ctx.random() * L.length)); }
        while (find('Users', function (u) { return u.code === code; }));
        var salt = ctx.token(), id = ctx.id();
        store.insert('Users', { id: id, name: name, username: un, pass_hash: ctx.hash(pw, salt), salt: salt, code: code, color: color, created_at: ctx.now() });
        var tok = ctx.token(); store.insert('Sessions', { token: tok, user_id: id, created_at: ctx.now() });
        return { ok: true, token: tok };
      },
      login: function (r) {
        var u = find('Users', function (x) { return S(x.username) === cut(r.username, 30).toLowerCase(); });
        if (!u || ctx.hash(S(r.password), u.salt) !== u.pass_hash) fail('Wrong username or password');
        var tok = ctx.token(); store.insert('Sessions', { token: tok, user_id: S(u.id), created_at: ctx.now() });
        return { ok: true, token: tok };
      },
      logout: function (r) { store.remove('Sessions', function (s) { return s.token === S(r.token); }); return { ok: true }; },
      me: function (r) { var uid = me(r); return { user: pub(user(uid)), today: ctx.today() }; },

      friends: function (r) {
        var uid = me(r), F = all('Friends');
        return {
          friends: friendIds(uid).map(user).filter(Boolean).map(pub).sort(byName),
          incoming: F.filter(function (x) { return x.status === 'pending' && S(x.to_id) === uid; }).map(function (x) { var p = pub(user(x.from_id)); p.req = S(x.id); return p; }),
          outgoing: F.filter(function (x) { return x.status === 'pending' && S(x.from_id) === uid; }).map(function (x) { return pub(user(x.to_id)); })
        };
      },
      friend_request: function (r) {
        var uid = me(r), code = cut(r.code, 10).toUpperCase();
        var u = find('Users', function (x) { return x.code === code; });
        if (!u) fail('No player with that ID');
        var to = S(u.id); if (to === uid) fail("That's your own ID");
        var ex = find('Friends', function (x) { return (S(x.from_id) === uid && S(x.to_id) === to) || (S(x.from_id) === to && S(x.to_id) === uid); });
        if (ex) {
          if (ex.status === 'accepted') fail('Already friends');
          if (S(ex.from_id) === uid) fail('Request already sent');
          store.update('Friends', function (x) { return S(x.id) === S(ex.id); }, { status: 'accepted' });
          return { ok: true, msg: 'You are now friends with ' + u.name };
        }
        store.insert('Friends', { id: ctx.id(), from_id: uid, to_id: to, status: 'pending', created_at: ctx.now() });
        return { ok: true, msg: 'Request sent to ' + u.name };
      },
      friend_respond: function (r) {
        var uid = me(r), pred = function (x) { return S(x.id) === S(r.id) && S(x.to_id) === uid && x.status === 'pending'; };
        if (!find('Friends', pred)) fail('Request not found');
        if (r.accept) store.update('Friends', pred, { status: 'accepted' }); else store.remove('Friends', pred);
        return { ok: true };
      },

      groups: function (r) {
        var uid = me(r);
        var gs = all('Groups').filter(function (g) { return memberIds(S(g.id)).indexOf(uid) >= 0; })
          .sort(function (a, b) { return S(b.created_at) < S(a.created_at) ? -1 : 1; });
        return { groups: gs.map(function (g) { var ad = user(g.admin_id); return { id: S(g.id), name: g.name, status: g.status, reveal_date: S(g.reveal_date), admin_name: ad ? ad.name : '', members: members(S(g.id)) }; }) };
      },
      group_create: function (r) {
        var uid = me(r), name = cut(r.name, 60), fr = friendIds(uid);
        var mem = (r.members || []).map(S).filter(function (x, i, a) { return a.indexOf(x) === i && fr.indexOf(x) >= 0; });
        if (!name) fail('Give the group a name');
        if (mem.length < 2) fail('Pick at least 2 friends');
        var gid = ctx.id();
        store.insert('Groups', { id: gid, name: name, admin_id: uid, status: 'lobby', reveal_date: ctx.today().slice(0, 4) + '-12-25', created_at: ctx.now() });
        [uid].concat(mem).forEach(function (m) { store.insert('Members', { group_id: gid, user_id: m }); });
        return { ok: true, id: gid };
      },
      group: function (r) {
        var uid = me(r), g = myGroup(r.id, uid), gid = S(g.id), today = ctx.today(), ad = user(g.admin_id);
        var res = { id: gid, name: g.name, status: g.status, reveal_date: S(g.reveal_date), is_admin: isAdmin(g, uid), admin_name: ad ? ad.name : '',
          members: members(gid), gift_day: today >= S(g.reveal_date), today: today };
        if (g.status === 'lobby') {
          var inG = memberIds(gid);
          res.can_add = res.is_admin ? friendIds(uid).filter(function (f) { return inG.indexOf(f) < 0; }).map(user).filter(Boolean).map(pub).sort(byName) : [];
          return res;
        }
        var as = find('Assignments', function (a) { return S(a.group_id) === gid && S(a.santa_id) === uid; });
        if (as) {
          res.drawn = S(as.drawn) === '1';
          res.santee = res.drawn ? pub(user(as.santee_id)) : { id: '', name: '', color: '#777', code: '' };
          res.tasks_given = res.drawn ? all('Tasks').filter(function (t) { return S(t.group_id) === gid && S(t.santa_id) === uid; }).map(taskOut) : [];
        }
        // santa_id is left out on purpose: the giver stays secret
        res.tasks_mine = all('Tasks').filter(function (t) { return S(t.group_id) === gid && S(t.santee_id) === uid; }).map(taskOut);
        var rv = find('Reveals', function (x) { return S(x.group_id) === gid && S(x.santee_id) === uid; });
        if (rv) { var su = user(rv.santa_id); res.my_reveal = { santa_name: su ? su.name : '', santa_color: su ? su.color : '#777', msg: rv.msg, photo: rv.photo }; } else res.my_reveal = null;
        res.i_revealed = !!find('Reveals', function (x) { return S(x.group_id) === gid && S(x.santa_id) === uid; });
        res.reveal_count = all('Reveals').filter(function (x) { return S(x.group_id) === gid; }).length;
        return res;
      },
      group_add_member: function (r) {
        var uid = me(r), g = myGroup(r.group_id, uid), add = S(r.user_id);
        if (!isAdmin(g, uid) || g.status !== 'lobby') fail('Only the host can add, before the start');
        if (friendIds(uid).indexOf(add) < 0) fail('Not your friend');
        if (memberIds(S(g.id)).indexOf(add) < 0) store.insert('Members', { group_id: S(g.id), user_id: add });
        return { ok: true };
      },
      group_leave: function (r) {
        var uid = me(r), g = myGroup(r.group_id, uid);
        if (g.status !== 'lobby') fail('The game already started');
        if (isAdmin(g, uid)) fail('The host cannot leave. Delete the group instead.');
        store.remove('Members', function (m) { return S(m.group_id) === S(g.id) && S(m.user_id) === uid; });
        return { ok: true };
      },
      group_delete: function (r) {
        var uid = me(r), g = myGroup(r.group_id, uid), gid = S(g.id);
        if (!isAdmin(g, uid)) fail('Only the host can delete');
        if (g.status === 'started') fail('Cannot delete during the game. End it first.');
        ['Members', 'Assignments', 'Tasks', 'Reveals'].forEach(function (t) { store.remove(t, function (x) { return S(x.group_id) === gid; }); });
        store.remove('Groups', function (x) { return S(x.id) === gid; });
        return { ok: true };
      },
      group_set_date: function (r) {
        var uid = me(r), g = myGroup(r.group_id, uid), d = cut(r.date, 10);
        if (!isAdmin(g, uid)) fail('Only the host can change this');
        if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) fail('Invalid date');
        store.update('Groups', function (x) { return S(x.id) === S(g.id); }, { reveal_date: d });
        return { ok: true };
      },
      group_start: function (r) {
        var uid = me(r), g = myGroup(r.group_id, uid), gid = S(g.id);
        if (!isAdmin(g, uid)) fail('Only the host can start');
        if (g.status !== 'lobby') fail('Already started');
        var ids = memberIds(gid);
        if (ids.length < 3) fail('Need at least 3 players');
        for (var k = ids.length - 1; k > 0; k--) { var j = Math.floor(ctx.random() * (k + 1)), t = ids[k]; ids[k] = ids[j]; ids[j] = t; }
        store.remove('Assignments', function (x) { return S(x.group_id) === gid; });
        for (var n = 0; n < ids.length; n++) store.insert('Assignments', { group_id: gid, santa_id: ids[n], santee_id: ids[(n + 1) % ids.length], drawn: '0' });
        store.update('Groups', function (x) { return S(x.id) === gid; }, { status: 'started' });
        return { ok: true }; // the host gets no list of pairs
      },
      group_end: function (r) {
        var uid = me(r), g = myGroup(r.group_id, uid);
        if (!isAdmin(g, uid)) fail('Only the host can end');
        if (ctx.today() < S(g.reveal_date)) fail('You can end the game on gift day');
        store.update('Groups', function (x) { return S(x.id) === S(g.id); }, { status: 'ended' });
        return { ok: true };
      },
      draw: function (r) {
        var uid = me(r), g = myGroup(r.group_id, uid), gid = S(g.id);
        var pred = function (a) { return S(a.group_id) === gid && S(a.santa_id) === uid; }, as = find('Assignments', pred);
        if (!as) fail('No name for you in this game');
        store.update('Assignments', pred, { drawn: '1' });
        return { ok: true, name: user(as.santee_id).name, others: members(gid).filter(function (m) { return m.id !== uid; }).map(function (m) { return m.name; }) };
      },
      task_add: function (r) {
        var uid = me(r), g = myGroup(r.group_id, uid), gid = S(g.id);
        if (g.status !== 'started') fail('The game is not running');
        var as = find('Assignments', function (a) { return S(a.group_id) === gid && S(a.santa_id) === uid && S(a.drawn) === '1'; });
        if (!as) fail('Shuffle and see your name first');
        var title = cut(r.title, 100); if (!title) fail('Write a task');
        store.insert('Tasks', { id: ctx.id(), group_id: gid, santa_id: uid, santee_id: S(as.santee_id), title: title, note: cut(r.note, 400), status: 'open', proof: '', done_note: '', created_at: ctx.now(), done_at: '' });
        return { ok: true };
      },
      task_delete: function (r) {
        var uid = me(r), pred = function (t) { return S(t.id) === S(r.id) && S(t.santa_id) === uid && t.status === 'open'; };
        if (!find('Tasks', pred)) fail('Task not found');
        store.remove('Tasks', pred); return { ok: true };
      },
      task_done: function (r) {
        var uid = me(r), t = find('Tasks', function (x) { return S(x.id) === S(r.id) && S(x.santee_id) === uid && x.status === 'open'; });
        if (!t || group(t.group_id).status !== 'started') fail('Task not found');
        if (!r.photo) fail('Please add a photo');
        var photo = ctx.saveImage(r.photo, r.photo_type);
        store.update('Tasks', function (x) { return S(x.id) === S(t.id); }, { status: 'done', proof: photo, done_note: cut(r.note, 150), done_at: ctx.now() });
        return { ok: true };
      },
      reveal: function (r) {
        var uid = me(r), g = myGroup(r.group_id, uid), gid = S(g.id);
        if (g.status !== 'started') fail('The game is not running');
        if (ctx.today() < S(g.reveal_date)) fail('Reveal opens on gift day');
        var as = find('Assignments', function (a) { return S(a.group_id) === gid && S(a.santa_id) === uid; });
        if (!as) fail('No name for you in this game');
        if (find('Reveals', function (x) { return S(x.group_id) === gid && S(x.santa_id) === uid; })) fail('Already revealed');
        var photo = r.photo ? ctx.saveImage(r.photo, r.photo_type) : '';
        store.insert('Reveals', { id: ctx.id(), group_id: gid, santa_id: uid, santee_id: S(as.santee_id), msg: cut(r.msg, 400), photo: photo, created_at: ctx.now() });
        return { ok: true };
      }
    };

    return function handle(req) {
      var fn = A[S(req && req.a)];
      if (!fn) return { error: 'Unknown action' };
      try { return fn(req || {}); }
      catch (e) { return e.auth ? { error: e.message, auth: true } : { error: e.message || 'Something went wrong' }; }
    };
  }
  return { create: create };
})();
