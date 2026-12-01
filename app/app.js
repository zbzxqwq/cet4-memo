/* =========================================================================
 *  四级记忆 · 主程序 app.js
 *  纯离线运行：不联网、不上传，学习记录存在本机浏览器里。
 * ========================================================================= */

/* ---------- 1. 解析词库 ---------- */
function scoreDef(e){
  const posCount = (e.def.match(/[a-zA-Z]{1,6}\./g) || []).length;
  return posCount * 1000 + e.def.length;
}
function parseDB(raw){
  const map = new Map();
  String(raw || '').split('\n').forEach(function(line){
    line = line.trim();
    if(!line || line.charAt(0) === '#') return;
    const p = line.split('|');
    if(p.length < 3) return;
    const w = p[0].trim();
    if(!w) return;
    const lvl = parseInt(p[1], 10);
    const def = (p[2] || '').trim();
    if(!def) return;
    const cand = {
      word: w,
      level: (lvl >= 1 && lvl <= 4) ? lvl : 3,
      def: def,
      example: (p[3] || '').replace(/^例[:：]\s*/, '').trim()
    };
    const old = map.get(w);
    if(!old || scoreDef(cand) > scoreDef(old)) map.set(w, cand);
  });
  return Array.from(map.values());
}

const WORDS   = parseDB(window.CET4_RAW);
const BY_WORD = new Map(WORDS.map(function(w){ return [w.word.toLowerCase(), w]; }));

const LEVEL_NAME = {
  1: { t:'核心必考词', c:'l1' },
  2: { t:'高频常考词', c:'l2' },
  3: { t:'常考词',     c:'l3' },
  4: { t:'拓展认知词', c:'l4' }
};
/* 词库列表里「级别」标签上用的短名：L1 核心 / L2 高频 / L3 常考 / L4 拓展 */
const LEVEL_SHORT = { 1:'核心', 2:'高频', 3:'常考', 4:'拓展' };

function splitDefs(def){
  return def.split('/').map(function(chunk){
    chunk = chunk.trim();
    const m = chunk.match(/^([a-zA-Z]{1,6}\.)\s*(.*)$/);
    if(m) return { pos:m[1], cn:m[2].trim() };
    return { pos:'', cn:chunk };
  }).filter(function(x){ return x.cn; });
}
function plainDef(e){
  return splitDefs(e.def).map(function(d){ return d.cn; }).join('；');
}
function esc(s){
  return String(s == null ? '' : s)
    .replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
    .replace(/"/g,'&quot;').replace(/'/g,'&#39;');
}

/* ---------- 2. 本地存档 ---------- */
const KEY = 'cet4_memo_v1';
/* 排词算法版本：2 = 全等级乱序版。以后改算法就把这个数字 +1，
   程序会自动把「用老算法排的今天那份计划」重新打乱一次（已学过的不动）。 */
const PLAN_VERSION = 2;
const DEFAULT_STATE = {
  mastered: {}, wrong: {}, seen: {}, plans: {}, dayProgress: {}, planVersion: {},
  days: [], stars: 0, streakDates: [],
  searchHistory: [],
  settings: { perDay: 50, remindHour: 21, autoExport: true }
};
function loadState(){
  let s = {};
  try { s = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch(e){ s = {}; }
  const st = JSON.parse(JSON.stringify(DEFAULT_STATE));
  Object.keys(st).forEach(function(k){
    if(s[k] !== undefined) st[k] = s[k];
  });
  st.settings = Object.assign({}, DEFAULT_STATE.settings, s.settings || {});
  // 错词本：和「只增不减」的错词仓库并一遍，保证任何情况下都不会越用越少
  st.wrong = mergeWrongBooks(readWrongArchive(), st.wrong || {});
  return st;
}

/* ---------- 2.1 错词本「只增不减」仓库 ----------
   错词本记的是「这个人错过哪些词」，它不应该被备份、合并、答对后的清理给抹掉。
   所以单独存一份 cet4_memo_wrong_archive：每次保存都往里并（只加不减），
   打开软件时再并回存档 —— 就算哪次备份/导入出了问题，错词也能自己长回来。 */
const WRONG_ARCHIVE = 'cet4_memo_wrong_archive';

/* 两条错词记录的合并规则：错的次数取大的、第一次记错取最早的、
   最近一次记错取最晚的、已掌握时间取最晚的（一个字段都不许往回退） */
function mergeWrongRec(a, b){
  const x = a || {}, y = b || {};
  const f1 = x.first > 0 ? x.first : 0, f2 = y.first > 0 ? y.first : 0;
  const rec = {
    count: Math.max(x.count | 0, y.count | 0),
    first: (f1 && f2) ? Math.min(f1, f2) : (f1 || f2),
    last:  Math.max(x.last | 0, y.last | 0)
  };
  const ok = Math.max(x.ok | 0, y.ok | 0);
  if(ok) rec.ok = ok;
  return rec;
}
/* 把两本错词本并成一本：只认「更多次、更早、更晚」，绝不删掉任何一个词 */
function mergeWrongBooks(base, add){
  const out = {}, got = {};
  [base, add].forEach(function(map){
    if(!map || typeof map !== 'object') return;
    Object.keys(map).forEach(function(w){
      if(!w) return;
      const r = map[w];
      if(r === null || r === undefined) return;
      const rec = (typeof r === 'number')
        ? { count: r | 0, first: 0, last: 0 }        // 老版本里错词只是一个数字，也认
        : { count: r.count | 0, first: r.first | 0, last: r.last | 0, ok: r.ok | 0 };
      out[w] = got[w] ? mergeWrongRec(out[w], rec) : rec;
      got[w] = 1;
    });
  });
  Object.keys(out).forEach(function(w){
    const r = out[w];
    if(!(r.count > 0) && !(r.ok > 0)) delete out[w];
  });
  return out;
}
function readWrongArchive(){
  try{
    const a = JSON.parse(localStorage.getItem(WRONG_ARCHIVE) || '{}');
    return (a && typeof a === 'object') ? a : {};
  }catch(e){ return {}; }
}
/* 把当前错词并进仓库（每次都只加不减） */
function archiveWrongBook(){
  try{
    localStorage.setItem(WRONG_ARCHIVE, JSON.stringify(mergeWrongBooks(readWrongArchive(), S.wrong)));
  }catch(e){}
}

let S = loadState();
function saveState(){
  try { localStorage.setItem(KEY, JSON.stringify(S)); } catch(e){}
  archiveWrongBook();                      // 错词本另外存一份，永不丢失
}

/* ---------- 3. 日期 ---------- */
function dstr(d){
  d = d || new Date();
  const p = function(n){ return (n < 10 ? '0' : '') + n; };
  return d.getFullYear() + '-' + p(d.getMonth()+1) + '-' + p(d.getDate());
}
const TODAY = dstr();
function todayPlan(){
  if(!S.plans[TODAY]){
    S.plans[TODAY] = buildPlan(TODAY);
    if(!S.planVersion) S.planVersion = {};
    S.planVersion[TODAY] = PLAN_VERSION;
  }
  return S.plans[TODAY];
}
function dayProg(){
  if(!S.dayProgress[TODAY]) S.dayProgress[TODAY] = { done:[], know:[], dunno:[] };
  const p = S.dayProgress[TODAY];
  if(!p.done)  p.done  = [];
  if(!p.know)  p.know  = [];
  if(!p.dunno) p.dunno = [];
  return p;
}

/* ---------- 4. 生成每日计划：错词强化 + 全等级乱序 ---------- */
function hashSeed(str){
  let h = 2166136261;
  for(let i = 0; i < str.length; i++){ h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function seededShuffle(arr, seed){
  const a = arr.slice();
  let s = seed || 1;
  function rnd(){ s ^= s << 13; s ^= s >>> 17; s ^= s << 5; s = s >>> 0; return s / 4294967296; }
  for(let i = a.length - 1; i > 0; i--){
    const j = Math.floor(rnd() * (i + 1));
    const t = a[i]; a[i] = a[j]; a[j] = t;
  }
  return a;
}
function buildPlan(dateStr){
  const n = S.settings.perDay || 50;
  const fresh = [], due = [];
  WORDS.forEach(function(e){
    if(S.mastered[e.word]) return;                                  // 已掌握：永远不再出现
    if(S.wrong[e.word] && S.wrong[e.word].count > 0) due.push(e);   // 不会的词：优先强化
    else fresh.push(e);
  });
  due.sort(function(a, b){ return S.wrong[b.word].count - S.wrong[a.word].count; });

  const seed = hashSeed(dateStr + '_' + n);
  // 乱序版：不再按等级 1→4 排队，1~4 级的新词全部混在一起打乱
  const ordered = seededShuffle(fresh, seed);

  const plan = [];
  const seen = {};
  const push = function(e){
    if(plan.length >= n) return;
    if(seen[e.word]) return;
    seen[e.word] = 1;
    plan.push(e.word);
  };
  due.forEach(push);          // 错词排在最前面（错得越多越靠前）
  ordered.forEach(push);
  return plan;
}

/* 把今天还没学的单词重新打乱一次（已学过的一个不动、不丢）。
   reseed 为 true 时每次点都换一个新种子，也就是「手动重新打乱」。 */
function reshuffleToday(reseed){
  const plan = todayPlan();
  const prog = dayProg();
  const doneSet = {};
  prog.done.forEach(function(w){ doneSet[w] = 1; });
  const keep = [], rest = [];
  plan.forEach(function(w){ (doneSet[w] ? keep : rest).push(w); });
  if(!rest.length) return false;

  const seed = reseed ? (Date.now() & 0x7fffffff)
                      : hashSeed(TODAY + '_v' + PLAN_VERSION + '_' + plan.length);
  S.plans[TODAY] = keep.concat(seededShuffle(rest, seed || 1));
  if(!S.planVersion) S.planVersion = {};
  S.planVersion[TODAY] = PLAN_VERSION;
  saveState();
  return true;
}

/* 打开软件时检查一次：老版本排的顺序（比如按等级、按首字母）会被自动打乱 */
function ensurePlanVersion(){
  if(!S.planVersion) S.planVersion = {};
  if(S.planVersion[TODAY] === PLAN_VERSION) return false;
  if(Array.isArray(S.plans[TODAY]) && S.plans[TODAY].length) return reshuffleToday(false);
  S.planVersion[TODAY] = PLAN_VERSION;
  saveState();
  return false;
}

/* ---------- 5. 页面切换 ---------- */
function $(id){ return document.getElementById(id); }
const TABS = ['home', 'study', 'wrong', 'bank', 'more'];
function showTab(name){
  TABS.forEach(function(t){
    const v = $('v-' + t);
    if(v) v.classList.toggle('on', t === name);
  });
  document.querySelectorAll('.tabbar button').forEach(function(b){
    b.classList.toggle('active', b.dataset.tab === name);
  });
  if(name === 'wrong') renderWrong();
  if(name === 'bank')  renderBank();
  if(name === 'more')  renderSettings();
  window.scrollTo(0, 0);
}
document.querySelectorAll('.tabbar button').forEach(function(b){
  b.addEventListener('click', function(){
    if(b.dataset.tab === 'study') startSession('daily');
    else showTab(b.dataset.tab);
  });
});

let toastTimer = null;
function toast(msg){
  const t = $('toast');
  t.textContent = msg;
  t.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(function(){ t.classList.remove('on'); }, 1900);
}
function celebrate(title, text){
  $('celTitle').textContent = title;
  $('celText').textContent = text;
  $('celebrate').classList.add('on');
}
$('celBtn').addEventListener('click', function(){
  $('celebrate').classList.remove('on');
  showTab('home');
  renderHome();
});

/* ---------- 6. 朗读 ---------- */
/* 每次只让一个声音响：要么手机自带的朗读，要么在线发音。
   两个一起放就会把单词读两遍，所以这里绝对不叠加。 */
let lastSpoken = { text: '', at: 0 };
const SPEAK_DEDUPE_MS = 700;     // 同一个单词 0.7 秒内只读一遍，防止重复触发

function speak(text){
  if(!text) return;
  const now = Date.now();
  if(lastSpoken.text === text && (now - lastSpoken.at) < SPEAK_DEDUPE_MS) return;
  lastSpoken = { text: text, at: now };

  const mode = (S.settings && S.settings.speakMode) || 'auto';

  // 只用在线发音
  if(mode === 'online'){ playOnline(text); return; }

  // ① 手机：系统自带朗读（不用联网，最快）
  if(window.AndroidHost && typeof window.AndroidHost.speak === 'function'){
    let ok = false;
    try { ok = window.AndroidHost.speak(text); } catch(e){ ok = false; }
    // true：手机上已经读出来了；undefined：老版本没有返回值，也当作读过了
    // —— 这两种情况都直接结束，不再放第二遍
    if(ok !== false){ return; }
    if(mode === 'system'){ toast('手机自带的朗读用不了，去设置里换成「在线发音」'); return; }
    // 手机自带朗读明确报告失败：先让它别再出声，再用在线发音补一遍（保证只听到一遍）
    try { window.AndroidHost.speak(''); } catch(e){}
    playOnline(text);
    return;
  }

  // ② 电脑：浏览器自带朗读
  if(mode === 'system'){
    if(!playWebSpeech(text)) toast('电脑里没找到英文语音包，去设置里换成「在线发音」');
    return;
  }
  // 自动：先看这台电脑有没有装语音包 —— 有就只用自带朗读，没有才用在线发音。
  // 不再"先试一个、超时再补一个"（那样两路声音都会响，单词就被读两遍）
  if(hasWebVoice()){
    playWebSpeech(text);
    return;
  }
  playOnline(text);
}

/* 电脑上有没有可用的语音包？Chrome / Edge 的语音列表是异步加载的，启动时先预热一次 */
function hasWebVoice(){
  try{
    if(!window.speechSynthesis || typeof window.speechSynthesis.getVoices !== 'function') return false;
    const vs = window.speechSynthesis.getVoices();
    return !!(vs && vs.length);
  }catch(e){ return false; }
}
function warmUpVoices(){
  try{
    // 手机上有系统朗读可用，不需要（也不该）去预热浏览器语音
    if(window.AndroidHost && typeof window.AndroidHost.speak === 'function') return;
    if(!window.speechSynthesis || typeof window.speechSynthesis.getVoices !== 'function') return;
    window.speechSynthesis.getVoices();
    if(window.speechSynthesis.addEventListener){
      window.speechSynthesis.addEventListener('voiceschanged', function(){
        try{ window.speechSynthesis.getVoices(); }catch(e){}
      });
    }
    // 预热一次：让语音引擎提前加载好，否则第一个单词可能要等一两秒才出声
    if(window.SpeechSynthesisUtterance){
      const warm = new SpeechSynthesisUtterance(' ');
      warm.lang = 'en-US';
      warm.volume = 0;                       // 静音，听不到
      window.speechSynthesis.speak(warm);
      window.speechSynthesis.cancel();       // 马上取消，只为把引擎唤醒
    }
  }catch(e){}
}

/* 浏览器自带朗读（只放这一个声音，不再带"超时改用在线发音"的兜底） */
function playWebSpeech(text){
  try{
    if(!window.speechSynthesis || !window.SpeechSynthesisUtterance) return false;
    const synth = window.speechSynthesis;
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'en-US';
    u.rate = 0.85;
    const vs = synth.getVoices().filter(function(v){ return /^en/i.test(v.lang); });
    if(vs.length) u.voice = vs[0];

    const fire = function(){ try{ synth.speak(u); }catch(e){} };
    // 不要紧跟着 cancel 立刻 speak（有些 Chrome 版本会因此不发声）
    if(synth.speaking || synth.pending){
      synth.cancel();
      setTimeout(fire, 80);
    }else{
      fire();
    }
    return true;
  }catch(e){ return false; }
}

/* 在线发音（有道词典的发音接口），手机和电脑都能用 */
let audioEl = null;
function playOnline(text){
  try{
    // 先把浏览器自带的朗读停掉，避免两个声音叠在一起读两遍
    try{ if(window.speechSynthesis) window.speechSynthesis.cancel(); }catch(e){}
    if(!audioEl){
      audioEl = new Audio();
      audioEl.preload = 'auto';
    }
    audioEl.pause();
    audioEl.src = 'https://dict.youdao.com/dictvoice?type=2&audio=' + encodeURIComponent(text);
    audioEl.currentTime = 0;
    const pr = audioEl.play();
    if(pr && pr.catch) pr.catch(function(){});
  }catch(e){}
}
$('btnSpeak').addEventListener('click', function(){ if(current) speak(current.word); });

/* ---------- 7. 学习会话 ---------- */
let queue = [];
let current = null;
let sessionTotal = 0;
let sessionKind = 'daily';
let revealed = false;    // 当前这个单词的中文意思是否已经显示
let armedFrom = null;    // 已经点过一次的是哪个按钮：'know' / 'dunno'
let takeInfo = null;     // 当前这张卡是从队列里怎么取出来的（「上一个」要用）
let backStack = [];      // 本次学习里已经作答过的单词，用来一步一步往回退

function startSession(kind){
  sessionKind = kind || 'daily';
  backStack = [];
  takeInfo = null;
  const prog = dayProg();

  if(sessionKind === 'wrong' || sessionKind === 'wrongok'){
    // wrong     = 复习「待复习」的错词（错得越多越靠前）
    // wrongok   = 复习「已掌握」的错词（最近学会的先过一遍）
    const onlyOk = (sessionKind === 'wrongok');
    const list = Object.keys(S.wrong).filter(function(w){
      if(!BY_WORD.has(w.toLowerCase())) return false;
      const r = S.wrong[w] || {};
      if(onlyOk) return wrongMastered(w);
      return (r.count | 0) > 0 && !wrongMastered(w);
    });
    if(!list.length){
      toast(onlyOk ? '还没有「已掌握」的错词，先去上面复习几个吧～' : '错词本是空的，真厉害！');
      showTab('wrong'); renderWrong(); return;
    }
    if(onlyOk){
      list.sort(function(a, b){
        const ra = S.wrong[a] || {}, rb = S.wrong[b] || {};
        const ta = (S.mastered[a] || ra.ok || 0), tb = (S.mastered[b] || rb.ok || 0);
        return (tb - ta) || wordCompare(a, b);
      });
    }else{
      list.sort(function(a, b){ return S.wrong[b].count - S.wrong[a].count; });
    }
    queue = list;
  }else{
    const plan = todayPlan();
    const left = plan.filter(function(w){ return prog.done.indexOf(w) < 0; });
    if(!left.length){ toast('今天的单词已经学完啦！🎉'); showTab('home'); return; }
    queue = left.slice();
  }
  sessionTotal = queue.length;
  showTab('study');
  nextCard();
}

/* 把 current 这个单词画到学习页上。showDef = true 时直接显示中文意思 */
function renderCard(showDef){
  const lv = LEVEL_NAME[current.level] || LEVEL_NAME[3];
  $('lvlBadge').textContent = lv.t;
  $('lvlBadge').className = 'lvlbadge ' + lv.c;
  $('wordText').textContent = current.word;

  $('defs').innerHTML = splitDefs(current.def).map(function(d){
    return '<div class="defrow"><span class="pos">' + esc(d.pos || '释义') + '</span>' +
           '<span class="cn">' + esc(d.cn) + '</span></div>';
  }).join('');
  $('example').textContent = current.example || '';
  $('example').style.display = current.example ? 'block' : 'none';

  revealed = !!showDef;
  armedFrom = null;
  $('btnKnow').textContent = '😃 我会了';
  $('btnDunno').textContent = '🤔 还不会';
  $('defs').style.display     = revealed ? 'block' : 'none';
  $('hiddenBox').style.display = revealed ? 'none'  : 'block';
  $('judgeRow').style.display = 'grid';

  $('qCounter').textContent = '第 ' + (sessionTotal - queue.length) + ' / ' + sessionTotal + ' 个';
  updatePrevBtn();
}

function updatePrevBtn(){
  const b = $('btnPrevWord');
  if(b) b.disabled = !backStack.length;
}

function nextCard(){
  if(!queue.length){ finishSession(); return; }
  const w = queue.shift();
  current = BY_WORD.get(String(w).toLowerCase());
  if(!current){ nextCard(); return; }
  takeInfo = { word: current.word, queueAfterTake: queue.slice() };

  renderCard(false);
  $('hintLine').textContent = '先想一想：它是什么意思？';
  speak(current.word);
  window.scrollTo(0, 0);
}

/* ⬅「上一个单词」：把上一次的作答退回去，重新显示刚才那个单词 */
function goPrevWord(){
  if(!backStack.length){ toast('已经是本次学习的第一个单词啦～'); return; }
  const it = backStack.pop();
  const w  = it.word;
  const prog = dayProg();

  // 1. 把上次作答对学习记录的改动还原回去
  if(it.hadMastered) S.mastered[w] = it.mastered; else delete S.mastered[w];
  if(it.hadWrong)    S.wrong[w]    = it.wrong;    else delete S.wrong[w];
  if(it.hadSeen)     S.seen[w]     = it.seen;     else delete S.seen[w];
  S.stars = it.stars;
  [['done', it.inDone], ['know', it.inKnow], ['dunno', it.inDunno]].forEach(function(p){
    const arr = prog[p[0]] || (prog[p[0]] = []);
    const i = arr.indexOf(w);
    if(p[1] && i < 0) arr.push(w);
    if(!p[1] && i >= 0) arr.splice(i, 1);
  });

  // 2. 队列也退回到当时的样子
  queue        = it.queue.slice();
  sessionTotal = it.sessionTotal;
  sessionKind  = it.sessionKind;
  current      = BY_WORD.get(String(w).toLowerCase());
  if(!current){ toast('这个单词不在词库里，跳不过去'); nextCard(); return; }
  takeInfo = { word: current.word, queueAfterTake: queue.slice() };

  // 3. 重新显示这个单词（中文意思直接给出来，方便重新决定）
  $('celebrate').classList.remove('on');
  renderCard(true);
  $('hintLine').textContent = '⬅ 已经回到上一个单词，中文意思显示出来了。想重新判断就点下面的按钮，继续往后学就点「我会了」。';
  saveState();
  renderHome();
  speak(current.word);
  window.scrollTo(0, 0);
}

function reveal(fromBtn){
  if(!current) return;
  $('defs').style.display   = 'block';
  $('hiddenBox').style.display = 'none';
  revealed = true;
  armedFrom = fromBtn || null;
  if(fromBtn === 'know'){
    // 点「我会了」的第一次：先给中文意思，让孩子自己对一对
    $('btnKnow').textContent = '✅ 记住了，继续 →';
    $('hintLine').textContent = '对一对：刚才你想对了吗？再点一次「我会了」就进入下一个';
  }else if(fromBtn === 'dunno'){
    // 点「还不会」的第一次：也先给中文意思，让孩子看一眼再走
    $('btnDunno').textContent = '📖 记一下，继续 →';
    $('hintLine').textContent = '看一眼中文意思，把它记住～再点一次「还不会」就进入下一个';
  }else{
    $('hintLine').textContent = '看完中文意思，再点上面的按钮吧～';
  }
}
$('hiddenBox').addEventListener('click', function(){ reveal(false); });

function answer(know){
  if(!current) return;
  const prog = dayProg();
  const w = current.word;

  // 先把「作答之前」的状态整份记下来，方便「上一个单词」原样退回去
  backStack.push({
    word: w,
    queue: (takeInfo && takeInfo.word === w) ? takeInfo.queueAfterTake.slice() : queue.slice(),
    sessionTotal: sessionTotal,
    sessionKind: sessionKind,
    mastered: S.mastered[w], hadMastered: Object.prototype.hasOwnProperty.call(S.mastered, w),
    wrong:    S.wrong[w] ? Object.assign({}, S.wrong[w]) : null,
    hadWrong: Object.prototype.hasOwnProperty.call(S.wrong, w),
    seen: S.seen[w], hadSeen: Object.prototype.hasOwnProperty.call(S.seen, w),
    stars: S.stars,
    inDone:  prog.done.indexOf(w)  >= 0,
    inKnow:  prog.know.indexOf(w)  >= 0,
    inDunno: prog.dunno.indexOf(w) >= 0
  });
  if(backStack.length > 500) backStack.shift();     // 再长也不会占内存

  if(know){
    S.mastered[w] = Date.now();
    if(prog.know.indexOf(w) < 0) prog.know.push(w);
    // 错词本不再删词：只是把这条记录标成「已掌握」，错的次数和第一次记错的日期都留着
    if(S.wrong[w]) S.wrong[w] = mergeWrongRec(S.wrong[w], { ok: Date.now() });
    S.stars += 1;
  }else{
    const prev = S.wrong[w];
    S.wrong[w] = {
      count: (prev ? prev.count : 0) + 1,
      last:  Date.now(),
      first: (prev && prev.first) ? prev.first : Date.now()
    };
    if(S.mastered[w]) delete S.mastered[w];   // 又答错了：不再是「已掌握」，回到待复习
    if(prog.dunno.indexOf(w) < 0) prog.dunno.push(w);
    const at = Math.min(3, queue.length);   // 过 3 个词再回来找它
    queue.splice(at, 0, w);
  }
  if(prog.done.indexOf(w) < 0) prog.done.push(w);
  S.seen[w] = (S.seen[w] || 0) + 1;
  markDay();
  saveState();
  nextCard();
}
$('btnKnow').addEventListener('click', function(){
  if(!current) return;
  // 第一次点：先显示中文意思；第二次点：确实会了，进入下一个
  if(!revealed){ reveal('know'); return; }
  answer(true);
});
$('btnDunno').addEventListener('click', function(){
  if(!current) return;
  // 第一次点：先显示中文意思；第二次点：确认不会，进入下一个
  if(!revealed){ reveal('dunno'); return; }
  toast('好的，它待会儿还会回来～');
  answer(false);
});

/* ⬅ 上一个单词：回到上一个单词重新看一遍（学习中途随时可以点） */
$('btnPrevWord').addEventListener('click', function(){ goPrevWord(); });
document.addEventListener('keydown', function(ev){
  if(ev.key !== 'ArrowLeft' && ev.key !== 'Backspace') return;
  const v = $('v-study');
  if(!v || !v.classList.contains('on')) return;
  const el = document.activeElement;
  if(el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA')) return;
  ev.preventDefault();
  goPrevWord();
});

function finishSession(){
  current = null;
  if(sessionKind === 'wrong' || sessionKind === 'wrongok'){ renderWrong(); showTab('wrong'); return; }
  const prog = dayProg();
  const plan = todayPlan();
  const left = plan.filter(function(w){ return prog.done.indexOf(w) < 0; });
  if(left.length) celebrate('休息一下！', '还有 ' + left.length + ' 个单词，接着加油！');
  else celebrate('今天全部学完啦！', '你已经掌握 ' + Object.keys(S.mastered).length +
                 ' 个单词，太厉害了！想看今天学会的词，去「词库 → 今天学会」。');
  saveState();
}

function markDay(){
  if(S.days.indexOf(TODAY) < 0) S.days.push(TODAY);
  if(S.streakDates.indexOf(TODAY) < 0) S.streakDates.push(TODAY);
}

/* ---------- 8. 首页 ---------- */
function renderHome(){
  const prog = dayProg();
  const plan = todayPlan();
  const total = plan.length || (S.settings.perDay || 50);
  const done  = plan.filter(function(w){ return prog.done.indexOf(w) >= 0; }).length;
  const left  = Math.max(0, plan.filter(function(w){ return prog.done.indexOf(w) < 0; }).length);

  $('todayDate').textContent = '今天是 ' + TODAY + '　·　单词乱序出现（1~4 级混在一起），每天的顺序都不一样';
  $('ringDone').textContent = done;
  $('ringTotal').textContent = '/ ' + total;
  $('ringArc').setAttribute('stroke-dashoffset', String(314 - 314 * Math.min(1, done / Math.max(1, total))));
  $('mMasteredToday').textContent = prog.know.length;
  $('mWrongToday').textContent    = prog.dunno.length;
  $('mLeftToday').textContent     = left;
  $('todayTitle').textContent = left ? ('今天还剩 ' + left + ' 个单词') : '今天的任务全部完成！';

  $('sMastered').textContent  = Object.keys(S.mastered).length;
  $('sRest').textContent      = Math.max(0, WORDS.length - Object.keys(S.mastered).length);
  $('sTotalDays').textContent = S.days.length;
  $('sStars').textContent     = S.stars;
  $('streakNum').textContent  = calcStreak();
  $('dbCount').textContent    = WORDS.length;

  const hour = new Date().getHours();
  const b = $('reminderBanner');
  if(left > 0 && hour >= (S.settings.remindHour || 19)){
    b.classList.add('on');
    $('reminderText').textContent = '还剩 ' + left + ' 个单词没有完成。现在学会记得最牢，加油！';
  }else if(left > 0 && prog.done.length > 0){
    b.classList.add('on');
    $('reminderText').textContent = '还剩 ' + left + ' 个单词，继续加油，马上就完成啦！';
  }else{
    b.classList.remove('on');
  }
  $('helloLine').textContent = left ? ('今天还有 ' + left + ' 个单词等你哦') : '今天的单词全部完成啦 🎉';
}

function calcStreak(){
  if(!S.streakDates.length) return 0;
  const set = {};
  S.streakDates.forEach(function(d){ set[d] = 1; });
  let n = 0;
  const d = new Date();
  for(let i = 0; i < 400; i++){
    const k = dstr(d);
    if(set[k]) n++;
    else if(i > 0) break;
    d.setDate(d.getDate() - 1);
  }
  return n;
}

/* ---------- 9. 错词本（只增不减 + 翻页，和词库表一样） ---------- */
/* 错词本记的是「这个人错过哪些词」。答对以后只把记录标成「已掌握」，
   不删词；备份、导入、合并也都是只加不减。所以这里能一直往下积累。 */
const WRONG = { q: '', scope: '', page: 1, per: 50 };
let wrongSearchTimer = null;

/* 这个词现在还算不算「待复习」：要看已掌握标记（本地 mastered 和记录里的 ok 都算） */
function wrongMastered(w){
  const r = S.wrong[w] || {};
  return !!(S.mastered[w] || r.ok);
}
function wrongBookWords(){
  return Object.keys(S.wrong).filter(function(w){
    const r = S.wrong[w] || {};
    return (r.count | 0) > 0 || r.ok;
  });
}
function wrongCounts(){
  const c = { all: 0, todo: 0, ok: 0 };
  wrongBookWords().forEach(function(w){
    c.all++;
    if(wrongMastered(w)) c.ok++; else c.todo++;
  });
  return c;
}
function wordCompare(a, b){
  const x = String(a).toLowerCase(), y = String(b).toLowerCase();
  return x < y ? -1 : (x > y ? 1 : 0);
}
/* 错词本里也能搜：单词、中文意思都认，空格分开的多个关键词要全部命中 */
function wrongMatch(w, kws){
  if(!kws.length) return true;
  const e = BY_WORD.get(String(w).toLowerCase());
  const wl = String(w).toLowerCase();
  const dl = e ? lowerDef(e) : '';
  for(let i = 0; i < kws.length; i++){
    const k = kws[i];
    if(wl.indexOf(k) < 0 && dl.indexOf(k) < 0) return false;
  }
  return true;
}
function wrongFiltered(){
  let list = wrongBookWords();
  if(WRONG.scope === 'todo') list = list.filter(function(w){ return !wrongMastered(w); });
  if(WRONG.scope === 'ok')   list = list.filter(function(w){ return  wrongMastered(w); });
  const kws = keywordsOf(WRONG.q);
  if(kws.length) list = list.filter(function(w){ return wrongMatch(w, kws); });
  return list;
}
/* 排序：待复习的排前面（错得多的更靠前）；已掌握的一律按学会的日期倒序 */
function wrongSorted(list){
  return list.slice().sort(function(a, b){
    const pa = wrongMastered(a) ? 1 : 0, pb = wrongMastered(b) ? 1 : 0;
    if(pa !== pb) return pa - pb;
    const ra = S.wrong[a] || {}, rb = S.wrong[b] || {};
    if(!pa){
      const d = (rb.count | 0) - (ra.count | 0);
      if(d) return d;
    }else{
      const ta = (S.mastered[a] || ra.ok || 0), tb = (S.mastered[b] || rb.ok || 0);
      if(ta !== tb) return tb - ta;
    }
    return wordCompare(a, b);
  });
}

function renderWrong(){
  const box = $('wrongList');
  if(!box) return;
  const counts = wrongCounts();

  document.querySelectorAll('#wrongScopeRow .wscope-btn').forEach(function(b){
    const sc = b.dataset.scope || '';
    b.classList.toggle('active', (WRONG.scope || '') === sc);
    b.textContent = sc === 'todo' ? ('待复习 ' + counts.todo)
                  : sc === 'ok'   ? ('已掌握 ' + counts.ok)
                  : ('全部 ' + counts.all);
  });
  // 「✅ 复习已掌握单词」按钮上直接写有多少个已掌握的错词，一个都没有就置灰
  const bm = $('btnReviewMastered');
  if(bm){
    bm.textContent = '✅ 复习已掌握单词（' + counts.ok + '）';
    bm.disabled = (counts.ok === 0);
    bm.title = counts.ok ? ('把 ' + counts.ok + ' 个已掌握的错词再过一遍') : '还没有已掌握的错词';
  }

  const si = $('wrongSearch');
  if(si && si.value !== WRONG.q) si.value = WRONG.q;
  const cb = $('btnClearWrongSearch');
  if(cb) cb.classList.toggle('on', !!WRONG.q);

  const kws  = keywordsOf(WRONG.q);
  const list = wrongSorted(wrongFiltered());
  const total = list.length, per = WRONG.per || 50;
  const pages = Math.max(1, Math.ceil(total / per));
  if(WRONG.page > pages) WRONG.page = pages;
  if(WRONG.page < 1)     WRONG.page = 1;
  const start = (WRONG.page - 1) * per;
  const pageItems = list.slice(start, start + per);

  const sum = $('wrongSummary');
  if(sum){
    sum.innerHTML = counts.all
      ? ('错词本一共记下了 <b>' + counts.all + '</b> 个词：待复习 <b>' + counts.todo +
         '</b> 个，已掌握 <b>' + counts.ok + '</b> 个。<br>' +
         '答对之后<b>不会删掉</b>，会留在「已掌握」里；备份、导入都是<b>只加不减</b>，错词不会丢。' +
         (kws.length ? ('当前搜索「' + esc(WRONG.q.trim()) + '」找到 <b>' + total + '</b> 个。') : ''))
      : '错词本还是空的 —— 学习时点「还不会」的单词都会自动记到这里，多复习几次就记住啦！';
  }

  const emptyText =
      kws.length ? ('错词本里没有找到「' + esc(WRONG.q.trim()) + '」～<br>' +
                    '英文可以只写一半（比如 <b>aband</b>），也可以直接写中文意思。')
    : WRONG.scope === 'ok'   ? '还没有「已掌握」的错词。答对以后它会留在这里，只是换个标签。'
    : WRONG.scope === 'todo' ? '太好了，要复习的错词都拿下了！去「已掌握」里看看走过的路 👀'
    : '错词本还是空的，全部记住啦！🎉';

  box.innerHTML = pageItems.map(function(w){
    const e = BY_WORD.get(String(w).toLowerCase());
    const cn = e ? plainDef(e) : '（词库中没有这个词）';
    const rec = S.wrong[w] || {};
    const firstT = rec.first || rec.last;
    const day = firstT ? dstr(new Date(firstT)) : '';
    const ok = wrongMastered(w);
    const okT = S.mastered[w] || rec.ok;
    const okDay = okT ? dstr(new Date(okT)) : '';
    return '<div class="item ' + (ok ? 'ok' : 'bad') + '">' +
           '<span class="w">' + highlight(w, kws) + '</span>' +
           '<span class="m">' + highlight(cn, kws) +
             (day ? '<br><span style="color:#b91c1c;font-weight:700">第一次记错：' + day + '</span>' : '') +
             (ok ? '<br><span style="color:#15803d;font-weight:700">已掌握' +
                   (okDay ? '：' + okDay : '') + '</span>' : '') +
           '</span>' +
           (ok ? '<span class="tag ok">已掌握</span>'
               : '<span class="tag bad">错了 ' + (rec.count | 0) + ' 次</span>') +
           '</div>';
  }).join('') || ('<div class="muted">' + emptyText + '</div>');

  const info = $('wrongPageInfo');
  if(info) info.textContent = '第 ' + WRONG.page + ' / ' + pages + ' 页 · 共 ' + total + ' 个';
  const pv = $('btnWrongPrev'), nx = $('btnWrongNext');
  if(pv) pv.disabled = WRONG.page <= 1;
  if(nx) nx.disabled = WRONG.page >= pages;
  document.querySelectorAll('.wrong-page-size').forEach(function(x){
    x.classList.toggle('sel', +x.dataset.n === per);
  });
}

/* 错词本的搜索框 / 翻页 / 每页个数 / 筛选 */
if($('wrongSearch')){
  $('wrongSearch').addEventListener('input', function(){
    WRONG.q = $('wrongSearch').value;
    WRONG.page = 1;
    clearTimeout(wrongSearchTimer);
    wrongSearchTimer = setTimeout(renderWrong, 120);
  });
  $('btnClearWrongSearch').addEventListener('click', function(){
    WRONG.q = ''; WRONG.page = 1;
    $('wrongSearch').value = '';
    renderWrong();
    $('wrongSearch').focus();
  });
  $('btnWrongPrev').addEventListener('click', function(){
    WRONG.page--; renderWrong(); window.scrollTo(0, 0);
  });
  $('btnWrongNext').addEventListener('click', function(){
    WRONG.page++; renderWrong(); window.scrollTo(0, 0);
  });
  document.querySelectorAll('.wrong-page-size').forEach(function(b){
    b.addEventListener('click', function(){
      WRONG.per = +b.dataset.n;
      WRONG.page = 1;
      renderWrong();
      toast('错词本每页显示 ' + b.dataset.n + ' 个');
    });
  });
  document.querySelectorAll('#wrongScopeRow .wscope-btn').forEach(function(b){
    b.addEventListener('click', function(){
      WRONG.scope = b.dataset.scope || '';
      WRONG.page = 1;
      renderWrong();
      window.scrollTo(0, 0);
    });
  });
}

/* ---------- 10. 词库 ---------- */
/* 单词按首字母 A→Z 排序，支持翻页、字母跳转、搜索记录 */
const BANK = { q: '', letter: '', scope: '', sort: '', page: 1, per: 50 };

function firstLetter(w){
  const c = String(w || '').trim().charAt(0).toUpperCase();
  return (c >= 'A' && c <= 'Z') ? c : '其他';
}
function alphaCompare(a, b){
  const x = a.word.toLowerCase(), y = b.word.toLowerCase();
  return x < y ? -1 : (x > y ? 1 : 0);
}
/* 排序方式：'' = 字母 A→Z（默认）；level = 级别 1→4；levelDesc = 级别 4→1。
   同一级别里仍然按字母 A→Z 排，这样「按级别」看的时候一个级别是一整块，块内还是好找。 */
function levelCompare(a, b, desc){
  const d = desc ? (b.level - a.level) : (a.level - b.level);
  return d ? d : alphaCompare(a, b);
}
function bankComparator(){
  if(BANK.sort === 'level')     return function(a, b){ return levelCompare(a, b, false); };
  if(BANK.sort === 'levelDesc') return function(a, b){ return levelCompare(a, b, true);  };
  return alphaCompare;
}
/* 四个级别各有多少个词（按级别排序时写在标题下面，心里有数） */
function bankLevelCounts(){
  const c = { 1: 0, 2: 0, 3: 0, 4: 0 };
  WORDS.forEach(function(e){ if(c[e.level] !== undefined) c[e.level]++; });
  return c;
}
/* 搜索用的小工具：全角转半角、统一小写、整理空格 */
function normQuery(q){
  return String(q == null ? '' : q)
    .replace(/[\uFF01-\uFF5E]/g, function(c){ return String.fromCharCode(c.charCodeAt(0) - 0xFEE0); })
    .replace(/\u3000/g, ' ')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}
/* 空格分开 = 多个关键词，要全部命中 */
function keywordsOf(q){
  const s = normQuery(q);
  return s ? s.split(' ').filter(Boolean) : [];
}
function queryKeywords(){ return keywordsOf(BANK.q); }
/* 小写索引只算一次，搜索更快 */
function lowerWord(e){
  if(e.__wl === undefined) e.__wl = e.word.toLowerCase();
  return e.__wl;
}
function lowerDef(e){
  if(e.__dl === undefined) e.__dl = e.def.toLowerCase();
  return e.__dl;
}
/* 越靠前的排越前面：完全相同 → 开头就是 → 单词里含 → 只在释义里 */
function matchRank(e, kws){
  const wl = lowerWord(e), kw = kws[0];
  if(wl === kw) return 0;
  if(wl.indexOf(kw) === 0) return 1;
  if(wl.indexOf(kw) >= 0) return 2;
  return 3;
}
function bankMatched(){
  const kws = queryKeywords();
  if(!kws.length) return WORDS;
  const out = [];
  for(let i = 0; i < WORDS.length; i++){
    const e = WORDS[i];
    const wl = lowerWord(e), dl = lowerDef(e);
    let hit = true;
    for(let k = 0; k < kws.length; k++){
      const kw = kws[k];
      if(wl.indexOf(kw) < 0 && dl.indexOf(kw) < 0){ hit = false; break; }
    }
    if(hit) out.push(e);
  }
  if(out.length > 1){
    out.sort(function(a, b){
      const d = matchRank(a, kws) - matchRank(b, kws);
      return d ? d : alphaCompare(a, b);
    });
  }
  return out;
}
/* 今天学会的单词（「今天学会」筛选要用的） */
function masteredToday(w){
  const t = S.mastered[w];
  if(!t) return false;
  try{ return dstr(new Date(t)) === TODAY; }catch(e){ return false; }
}
/* 「全部 / 今天学会 / 已掌握」这个筛选（不含字母筛选） */
function bankScoped(){
  const list = bankMatched();
  if(BANK.scope === 'today')    return list.filter(function(e){ return masteredToday(e.word); });
  if(BANK.scope === 'mastered') return list.filter(function(e){ return !!S.mastered[e.word]; });
  return list;
}
function scopeCounts(){
  let today = 0, mastered = 0;
  for(let i = 0; i < WORDS.length; i++){
    if(S.mastered[WORDS[i].word]){ mastered++; if(masteredToday(WORDS[i].word)) today++; }
  }
  return { today: today, mastered: mastered };
}
function bankFiltered(){
  let list = bankScoped();
  if(BANK.letter) list = list.filter(function(e){ return firstLetter(e.word) === BANK.letter; });
  const cmp = bankComparator();
  const kws = queryKeywords();
  list = list.slice();
  if(kws.length){
    // 搜索时：先按命中程度（完全相同 > 开头就是 > 词里含 > 只在释义里），
    // 同一档里再按当前选的排序方式（字母 A→Z 或 级别 1→4）
    list.sort(function(a, b){
      const d = matchRank(a, kws) - matchRank(b, kws);
      return d ? d : cmp(a, b);
    });
  }else{
    // 没有搜索关键词：直接按当前选的排序方式排
    list.sort(cmp);
  }
  return list;
}

/* 把命中的关键词高亮出来（英文单词、中文释义都能高亮） */
function highlight(text, kws){
  const s = String(text == null ? '' : text);
  if(!kws || !kws.length) return esc(s);
  const pat = kws
    .map(function(k){ return String(k).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); })
    .filter(Boolean).join('|');
  if(!pat) return esc(s);
  const re = new RegExp('(' + pat + ')', 'gi');
  let out = '', last = 0, m;
  while((m = re.exec(s)) !== null){
    if(m[0] === ''){ re.lastIndex++; continue; }
    out += esc(s.slice(last, m.index)) + '<mark>' + esc(m[0]) + '</mark>';
    last = m.index + m[0].length;
  }
  return out + esc(s.slice(last));
}

function renderLetterBar(){
  const counts = {};
  bankScoped().forEach(function(e){
    const L = firstLetter(e.word);
    counts[L] = (counts[L] || 0) + 1;
  });
  const letters = [];
  for(let i = 0; i < 26; i++) letters.push(String.fromCharCode(65 + i));
  if(counts['其他']) letters.push('其他');

  let html = '<button class="letterbtn' + (BANK.letter ? '' : ' active') + '" data-l="">全部</button>';
  html += letters.map(function(L){
    return '<button class="letterbtn' + (BANK.letter === L ? ' active' : '') +
           (counts[L] ? '' : ' empty') + '" data-l="' + L + '">' + L + '</button>';
  }).join('');
  $('letterBar').innerHTML = html;
  document.querySelectorAll('#letterBar .letterbtn').forEach(function(b){
    b.addEventListener('click', function(){
      const L = b.dataset.l;
      BANK.letter = (L && BANK.letter === L) ? '' : L;   // 再点一次取消
      BANK.page = 1;
      renderBank();
    });
  });
}

function renderHistory(){
  const h = S.searchHistory || [];
  $('historyWrap').style.display = h.length ? 'flex' : 'none';
  $('historyChips').innerHTML = h.map(function(q){
    return '<button class="chip" data-q="' + esc(q) + '">' + esc(q) + '</button>';
  }).join('');
  document.querySelectorAll('#historyChips .chip').forEach(function(b){
    b.addEventListener('click', function(){
      BANK.q = b.dataset.q;
      BANK.letter = ''; BANK.page = 1;
      renderBank();
    });
  });
}
function recordSearch(q){
  q = String(q || '').trim();
  if(!q) return;
  const h = (S.searchHistory || []).filter(function(x){ return x !== q; });
  h.unshift(q);
  S.searchHistory = h.slice(0, 8);
  saveState();
  renderHistory();
}

function renderBank(){
  if($('searchInput').value !== BANK.q) $('searchInput').value = BANK.q;
  $('btnClearSearch').classList.toggle('on', !!BANK.q);

  // 「全部 / 今天学会 / 已掌握」筛选按钮
  const counts = scopeCounts();
  document.querySelectorAll('#scopeRow .scope-btn').forEach(function(b){
    const sc = b.dataset.scope || '';
    b.classList.toggle('active', (BANK.scope || '') === sc);
    b.textContent = sc === 'today'    ? ('今天学会 ' + counts.today)
                  : sc === 'mastered' ? ('已掌握 ' + counts.mastered)
                  : '全部';
  });

  // 「字母 A→Z / 级别 1→4 / 级别 4→1」排序按钮：亮的是当前这个
  document.querySelectorAll('#sortRow .sort-btn').forEach(function(b){
    b.classList.toggle('active', (BANK.sort || '') === (b.dataset.sort || ''));
  });

  const kws   = queryKeywords();
  const list  = bankFiltered();
  const total = list.length;
  const per   = BANK.per || 50;
  const pages = Math.max(1, Math.ceil(total / per));
  if(BANK.page > pages) BANK.page = pages;
  if(BANK.page < 1)     BANK.page = 1;
  const start = (BANK.page - 1) * per;
  const pageItems = list.slice(start, start + per);

  const scope = BANK.letter ? ('字母 ' + BANK.letter + ' 开头') : '全部单词';
  const scopeText = BANK.scope === 'today'    ? '只看今天学会的（绿色「已掌握」）'
                  : BANK.scope === 'mastered' ? '只看已掌握的' : '';
  const sortText = BANK.sort === 'level'     ? '级别 L1 → L4 '
                 : BANK.sort === 'levelDesc' ? '级别 L4 → L1 '
                 : '首字母 A → Z ';
  const lvCount = bankLevelCounts();
  const lvLine  = BANK.sort
    ? ('（L1 核心必考词 ' + lvCount[1] + ' 个 · L2 高频常考词 ' + lvCount[2] +
       ' 个 · L3 常考词 ' + lvCount[3] + ' 个 · L4 拓展认知词 ' + lvCount[4] + ' 个）')
    : '';
  $('bankSummary').textContent = '共 ' + WORDS.length + ' 个单词，按' + sortText + '排序' + lvLine + '。' +
    (kws.length
      ? ('搜索「' + BANK.q.trim() + '」找到 ' + total + ' 个' +
         (kws.length > 1 ? ('（' + kws.length + ' 个关键词都命中的）') : '') + '。')
      : (scopeText ? (scopeText + '，共 ' + total + ' 个。')
                   : ('当前显示：' + scope + '，' + total + ' 个。')));

  $('bankList').innerHTML = pageItems.map(function(e){
    const ok = !!S.mastered[e.word];
    const lvlTag = '<span class="tag" style="background:#eef3ff;color:#3358d4">L' + e.level +
                   ' ' + (LEVEL_SHORT[e.level] || '') + '</span>';
    // 按级别排序时标签一律显示级别（一眼看出这块是第几级），「已掌握」改成小字跟在意思后面
    return '<div class="item ' + (ok ? 'ok' : '') + '">' +
           '<span class="w">' + highlight(e.word, kws) + '</span>' +
           '<span class="m">' + highlight(plainDef(e), kws) +
             (ok && BANK.sort ? '<br><span style="color:#15803d;font-weight:700">已掌握</span>' : '') +
           '</span>' +
           (BANK.sort ? lvlTag
                      : (ok ? '<span class="tag ok">已掌握</span>' : lvlTag)) +
           '</div>';
  }).join('') || (BANK.scope === 'today'
      ? '<div class="muted">今天还没有学会的单词～<br>去「学习」页学几个，这里就会出现它们（绿色「已掌握」）。</div>'
      : BANK.scope === 'mastered'
        ? '<div class="muted">还没有已掌握的单词，加油！</div>'
        : '<div class="muted">没有找到这个词～<br>' +
          '文字可以只写一半（比如 <b>aband</b>）；<br>' +
          '想同时搜几个词就中间空一格（比如 <b>坚持 努力</b>）。</div>');

  $('pageInfo').textContent = '第 ' + BANK.page + ' / ' + pages + ' 页 · 共 ' + total + ' 个';
  $('btnPrevPage').disabled = BANK.page <= 1;
  $('btnNextPage').disabled = BANK.page >= pages;

  document.querySelectorAll('.page-size').forEach(function(x){
    x.classList.toggle('sel', +x.dataset.n === per);
  });
  renderLetterBar();
}

/* 打字时不用每敲一下就重排 3500 多个词，停手 120 毫秒再搜 */
let searchTimer = null;
$('searchInput').addEventListener('input', function(){
  BANK.q = $('searchInput').value;
  BANK.page = 1;
  clearTimeout(searchTimer);
  searchTimer = setTimeout(renderBank, 120);
});
$('searchInput').addEventListener('keydown', function(ev){
  if(ev.key === 'Enter'){ recordSearch(BANK.q); BANK.page = 1; renderBank(); }
});
$('searchInput').addEventListener('change', function(){ recordSearch(BANK.q); });
$('searchInput').addEventListener('blur',   function(){ recordSearch(BANK.q); });

$('btnClearSearch').addEventListener('click', function(){
  BANK.q = ''; BANK.page = 1;
  $('searchInput').value = '';
  renderBank();
  $('searchInput').focus();
});
$('btnClearHistory').addEventListener('click', function(){
  if(!(S.searchHistory || []).length) return;
  S.searchHistory = [];
  saveState();
  renderHistory();
  toast('搜索记录已删除');
});
$('btnPrevPage').addEventListener('click', function(){
  BANK.page--; renderBank(); window.scrollTo(0, 0);
});
$('btnNextPage').addEventListener('click', function(){
  BANK.page++; renderBank(); window.scrollTo(0, 0);
});
document.querySelectorAll('.page-size').forEach(function(b){
  b.addEventListener('click', function(){
    BANK.per = +b.dataset.n;
    BANK.page = 1;
    renderBank();
    toast('每页显示 ' + b.dataset.n + ' 个单词');
  });
});

/* 「全部 / 今天学会 / 已掌握」筛选：学完几个词就能马上在词库里看到它们 */
document.querySelectorAll('#scopeRow .scope-btn').forEach(function(b){
  b.addEventListener('click', function(){
    BANK.scope = b.dataset.scope || '';
    BANK.page  = 1;
    renderBank();
    const n = bankFiltered().length;
    if(BANK.scope === 'today')         toast(n ? ('今天学会的 ' + n + ' 个词都在这里 ✅') : '今天还没有学会的单词，去学习页学几个吧');
    else if(BANK.scope === 'mastered') toast(n ? ('已掌握 ' + n + ' 个单词') : '还没有已掌握的单词，加油！');
    window.scrollTo(0, 0);
  });
});

/* 「字母 A→Z / 级别 1→4 / 级别 4→1」排序：点一下就重排，再点同一个不会取消 */
document.querySelectorAll('#sortRow .sort-btn').forEach(function(b){
  b.addEventListener('click', function(){
    BANK.sort = b.dataset.sort || '';
    BANK.page = 1;
    renderBank();
    toast(BANK.sort === 'level'     ? '已按级别排序：L1 核心必考词 → L4 拓展认知词'
        : BANK.sort === 'levelDesc' ? '已按级别排序：L4 拓展认知词 → L1 核心必考词'
        : '已按字母 A → Z 排序');
    window.scrollTo(0, 0);
  });
});

/* ---------- 11. 设置 ---------- */
/* 换挡位时重新排今天的计划：已经学过的单词一个都不丢 */
function retargetPlan(newCount){
  const old  = todayPlan();          // 确保今天的计划已经存在
  const prog = dayProg();
  const doneSet = {};
  prog.done.forEach(function(w){ doneSet[w] = 1; });

  const keep = old.filter(function(w){ return doneSet[w]; });    // 已学过的，永远保留
  const rest = old.filter(function(w){ return !doneSet[w]; });   // 还没学的

  let plan;
  if(old.length >= newCount){
    // 调小：保留已学过的，再用还没学的补到新数量（补不满就以已学过的为准）
    const need = Math.max(0, newCount - keep.length);
    plan = keep.concat(rest.slice(0, need));
  }else{
    // 调大：保留原计划，再补一批新词
    plan = keep.concat(rest);
    const used = {};
    plan.forEach(function(w){ used[w] = 1; });
    // 补进来的新词也乱序（和当天排计划同一个日期种子，结果稳定）
    const more = seededShuffle(WORDS.filter(function(e){
      return !S.mastered[e.word] && !used[e.word];
    }), hashSeed(TODAY + '_more_' + newCount)).slice(0, newCount - plan.length)
      .map(function(e){ return e.word; });
    plan = plan.concat(more);
  }
  S.plans[TODAY] = plan;
  if(!S.planVersion) S.planVersion = {};
  S.planVersion[TODAY] = PLAN_VERSION;
}

function renderSettings(){
  document.querySelectorAll('.daily-opt').forEach(function(b){
    b.classList.toggle('sel', +b.dataset.n === +S.settings.perDay);
  });
  document.querySelectorAll('.time-opt').forEach(function(b){
    b.classList.toggle('sel', +b.dataset.t === +S.settings.remindHour);
  });
  $('nowTimeSet').textContent =
    (S.settings.remindHour < 10 ? '0' : '') + S.settings.remindHour + ':00';

  // 发音方式
  const sm = S.settings.speakMode || 'auto';
  document.querySelectorAll('.speak-opt').forEach(function(b){
    b.classList.toggle('sel', b.dataset.v === sm);
  });
  $('speakHint').innerHTML =
    sm === 'system' ? '只用手机／电脑自带的朗读，<b>不需要上网</b>。如果点了没声音，说明系统缺英文语音包，换成「在线发音」。'
  : sm === 'online' ? '每次都用<b>在线发音</b>（需要上网），声音更清楚，手机电脑都一样。'
                    : '手机上只用<b>自带朗读</b>；电脑上装了语音包就只用自带朗读，没装才用<b>在线发音</b>（需要上网）。' +
                      '<b>每次只出一个声音，不会读两遍。</b>';

  // 自动备份
  const ae = (S.settings.autoExport !== false);
  const tb = $('btnToggleAuto');
  if(tb){ tb.textContent = '退出时自动导出：' + (ae ? '开' : '关'); tb.classList.toggle('sel', ae); }
  const onAndroid = !!(window.AndroidHost && typeof window.AndroidHost.autoBackup === 'function');
  $('autoHint').innerHTML =
    (onAndroid
      ? '手机版：每次退出（或切到后台）会把学习记录存成 <b>下载/四级记忆/四级学习记录_自动备份.json</b>，' +
        '每次打开软件会自动把它读回来。文件名是固定的，<b>每次都会覆盖上一份</b>，不会越存越多。'
      : '电脑版：每次退出会把学习记录存进浏览器的本地存档，并下载一份 ' +
        '<b>四级学习记录_自动备份.json</b>（进度没变化时不会重复下载）；每次打开软件会自动读回来。' +
        '浏览器可能会给重复下载的文件加上 (1)、(2) 这样的后缀，留最新那份就行。')
    + '<br>' + backupTimeText() +
      '<br>错词本是<b>只增不减</b>的：备份、导入都只往里加，不会把记过的错词覆盖掉。';
}
document.querySelectorAll('.daily-opt').forEach(function(b){
  b.addEventListener('click', function(){
    const n = +b.dataset.n;
    S.settings.perDay = n;
    retargetPlan(n);                       // 换挡时重新排今天的计划，已学过的不清零
    saveState();
    renderSettings();
    renderHome();
    const prog = dayProg();
    const plan = todayPlan();
    const doneCount = plan.filter(function(w){ return prog.done.indexOf(w) >= 0; }).length;
    toast('每天学习 ' + n + ' 个单词' + (doneCount ? ('，已学的 ' + doneCount + ' 个保留') : ''));
  });
});
document.querySelectorAll('.time-opt').forEach(function(b){
  b.addEventListener('click', function(){
    S.settings.remindHour = +b.dataset.t;
    saveState();
    renderSettings();
    toast('提醒时间设为 ' + b.textContent.trim());
  });
});

document.querySelectorAll('.speak-opt').forEach(function(b){
  b.addEventListener('click', function(){
    S.settings.speakMode = b.dataset.v;
    saveState();
    renderSettings();
    toast('发音方式：' + b.textContent.trim());
    setTimeout(function(){ speak('campus'); }, 120);
  });
});
$('btnTestSpeak').addEventListener('click', function(){
  speak('campus');
  toast('听不到声音？把「发音方式」换成「在线发音」再试');
});

/* ---------- 12. 导出 Word（真正的 .docx，手机 WPS 也能正常显示表格） ---------- */
let CRC_TABLE = null;
function crc32(bytes){
  if(!CRC_TABLE){
    const t = new Uint32Array(256);
    for(let n = 0; n < 256; n++){
      let c = n;
      for(let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      t[n] = c >>> 0;
    }
    CRC_TABLE = t;
  }
  let crc = 0xFFFFFFFF;
  for(let i = 0; i < bytes.length; i++) crc = CRC_TABLE[(crc ^ bytes[i]) & 0xFF] ^ (crc >>> 8);
  return (crc ^ 0xFFFFFFFF) >>> 0;
}

/* 把一个 zip 写出来。entries: [{name, raw, comp}]，comp 为 null 时用「不压缩」存 */
function zipAssemble(entries){
  const enc = new TextEncoder();
  const parts = [];
  const central = [];
  let offset = 0;
  const u16 = function(n){ return [n & 255, (n >>> 8) & 255]; };
  const u32 = function(n){ return [n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255]; };

  entries.forEach(function(e){
    const nameBytes = enc.encode(e.name);
    const raw = e.raw;
    const comp = e.comp || null;
    const crc = crc32(raw);
    const method = comp ? 8 : 0;
    const csize = comp ? comp.length : raw.length;
    const hdr = [].concat(
      u32(0x04034b50), u16(20), u16(0), u16(method), u16(0), u16(0),
      u32(crc), u32(csize), u32(raw.length),
      u16(nameBytes.length), u16(0)
    );
    parts.push(new Uint8Array(hdr), nameBytes, comp || raw);
    central.push({ name: nameBytes, crc: crc, csize: csize, usize: raw.length, method: method, offset: offset });
    offset += hdr.length + nameBytes.length + csize;
  });

  const cdStart = offset;
  central.forEach(function(c){
    const h = [].concat(
      u32(0x02014b50), u16(20), u16(20), u16(0), u16(c.method), u16(0), u16(0),
      u32(c.crc), u32(c.csize), u32(c.usize),
      u16(c.name.length), u16(0), u16(0), u16(0), u16(0), u32(0), u32(c.offset)
    );
    parts.push(new Uint8Array(h), c.name);
    offset += h.length + c.name.length;
  });

  parts.push(new Uint8Array([].concat(
    u32(0x06054b50), u16(0), u16(0), u16(central.length), u16(central.length),
    u32(offset - cdStart), u32(cdStart), u16(0)
  )));

  let total = 0;
  parts.forEach(function(p){ total += p.length; });
  const out = new Uint8Array(total);
  let pos = 0;
  parts.forEach(function(p){ out.set(p, pos); pos += p.length; });
  return out;
}

/* 尽量用浏览器自带的压缩；不支持就退回「不压缩」 */
async function zipCompress(entries){
  if(typeof CompressionStream !== 'function') return null;
  const out = [];
  for(let i = 0; i < entries.length; i++){
    const cs = new CompressionStream('deflate-raw');
    const buf = await new Response(
      new Blob([entries[i].raw]).stream().pipeThrough(cs)
    ).arrayBuffer();
    out.push({ name: entries[i].name, raw: entries[i].raw, comp: new Uint8Array(buf) });
  }
  return out;
}

function escXml(s){
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/* rows: [[左列, 右列], ...]  —— 左列大字号，右列留白（或写中文） */
async function makeDocxBytes(rows, opts){
  opts = opts || {};
  const leftSz  = opts.leftSz  || 36;     // 单位是半磅，36 = 18pt
  const rightSz = opts.rightSz || 22;
  const bold    = !!opts.header;
  const enc = new TextEncoder();
  let body = '';
  for(let i = 0; i < rows.length; i++){
    const left  = escXml(rows[i][0]);
    const right = escXml(rows[i][1] || '');
    const b = (bold && i === 0) ? '<w:b/>' : '';
    body +=
      '<w:tr><w:trPr><w:trHeight w:val="800" w:hRule="atLeast"/></w:trPr>' +
      '<w:tc><w:tcPr><w:tcW w:w="3800" w:type="dxa"/><w:vAlign w:val="center"/></w:tcPr>' +
      '<w:p><w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/>' +
      b + '<w:sz w:val="' + leftSz + '"/><w:szCs w:val="' + leftSz + '"/></w:rPr>' +
      '<w:t xml:space="preserve">' + left + '</w:t></w:r></w:p></w:tc>' +
      '<w:tc><w:tcPr><w:tcW w:w="4800" w:type="dxa"/><w:vAlign w:val="center"/></w:tcPr>' +
      '<w:p><w:r><w:rPr>' + b + '<w:sz w:val="' + rightSz + '"/><w:szCs w:val="' + rightSz + '"/></w:rPr>' +
      '<w:t xml:space="preserve">' + right + '</w:t></w:r></w:p></w:tc>' +
      '</w:tr>';
  }

  const docXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' +
    '<w:tbl><w:tblPr><w:tblW w:w="8600" w:type="dxa"/><w:tblBorders>' +
    '<w:top w:val="single" w:sz="8" w:color="000000"/>' +
    '<w:left w:val="single" w:sz="8" w:color="000000"/>' +
    '<w:bottom w:val="single" w:sz="8" w:color="000000"/>' +
    '<w:right w:val="single" w:sz="8" w:color="000000"/>' +
    '<w:insideH w:val="single" w:sz="8" w:color="000000"/>' +
    '<w:insideV w:val="single" w:sz="8" w:color="000000"/>' +
    '</w:tblBorders></w:tblPr>' +
    '<w:tblGrid><w:gridCol w:w="3800"/><w:gridCol w:w="4800"/></w:tblGrid>' +
    body +
    '</w:tbl><w:p/><w:sectPr>' +
    '<w:pgSz w:w="11906" w:h="16838"/>' +
    '<w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="851" w:footer="992" w:gutter="0"/>' +
    '</w:sectPr></w:body></w:document>';

  const contentTypes =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
    '</Types>';

  const rels =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
    '</Relationships>';

  const entries = [
    { name: '[Content_Types].xml', raw: enc.encode(contentTypes) },
    { name: '_rels/.rels',         raw: enc.encode(rels) },
    { name: 'word/document.xml',   raw: enc.encode(docXml) }
  ];
  try{
    const packed = await zipCompress(entries);
    if(packed) return zipAssemble(packed);
  }catch(e){}
  return zipAssemble(entries);      // 保底：不压缩也一定是对的
}

/* 存文件：电脑走浏览器下载，手机走安卓接口（二进制用 base64 传） */
function saveDocxFile(bytes, filename){
  const name = filename + '_' + TODAY + '.docx';
  const type = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  if(window.AndroidHost && typeof window.AndroidHost.saveBinary === 'function'){
    try{
      const fr = new FileReader();
      fr.onload = function(){
        try{
          const b64 = String(fr.result).split(',')[1] || '';
          window.AndroidHost.saveBinary(name, b64);
        }catch(e){}
      };
      fr.readAsDataURL(new Blob([bytes], { type: type }));
      return;
    }catch(e){}
  }
  const blob = new Blob([bytes], { type: type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
  setTimeout(function(){ URL.revokeObjectURL(url); }, 5000);
}

function exportDoc(words, title, filename, withMeaning){
  if(!words.length){ toast('没有可以导出的单词'); return; }
  const rows = words.map(function(w){ return [w, '']; });
  toast('正在生成 Word 表格…');
  makeDocxBytes(rows).then(function(bytes){
    saveDocxFile(bytes, filename);
    toast('已导出 ' + words.length + ' 个单词');
  }).catch(function(){
    toast('导出失败，请再试一次');
  });
}

/* 错词表：两列 —— 日期（第一次记错） + 单词。导出的是「现在看到的这一批」，
   也就是跟着上面的筛选（全部/待复习/已掌握）和搜索走，页数不影响的整份。 */
function exportWrongDoc(){
  const list = wrongSorted(wrongFiltered());
  if(!list.length){ toast('错词本里没有可以导出的单词'); return; }

  const rows = list.map(function(w){
    const rec = S.wrong[w] || {};
    const t = rec.first || rec.last;
    return { word: w, date: t ? dstr(new Date(t)) : '' };
  });
  rows.sort(function(a, b){
    if(a.date !== b.date) return a.date < b.date ? -1 : 1;
    const x = a.word.toLowerCase(), y = b.word.toLowerCase();
    return x < y ? -1 : (x > y ? 1 : 0);
  });

  const head = '<tr><th style="width:150px">日期</th><th>单词</th></tr>';
  const firstDay = rows[0].date, lastDay = rows[rows.length - 1].date;
  const span = (firstDay && lastDay && firstDay !== lastDay)
    ? (firstDay + ' 至 ' + lastDay)
    : (firstDay || '');
  const table = [['日期', '单词']];
  rows.forEach(function(r){ table.push([r.date || '—', r.word]); });
  makeDocxBytes(table, { leftSz: 24, rightSz: 28, header: true }).then(function(bytes){
    saveDocxFile(bytes, '四级错词表');
    toast('已导出 ' + rows.length + ' 个错词');
  }).catch(function(){
    toast('导出失败，请再试一次');
  });
}

function planWords(){ return todayPlan(); }
function wrongWords(){ return Object.keys(S.wrong).filter(function(w){ return !S.mastered[w]; }); }
function masteredWords(){ return Object.keys(S.mastered); }

$('btnExportToday').addEventListener('click', function(){
  exportDoc(planWords(), '四级记忆 · 今日单词表', '四级今日单词表', false);
});
$('btnExportWrong').addEventListener('click', function(){
  exportWrongDoc();
});
$('btnExportWrong2').addEventListener('click', function(){
  exportWrongDoc();
});
$('btnExportAll').addEventListener('click', function(){
  const all = WORDS.slice().sort(function(a, b){
    if(a.level !== b.level) return a.level - b.level;
    return a.word.localeCompare(b.word);
  }).map(function(e){ return e.word; });
  exportDoc(all, '四级记忆 · 全部单词表', '四级全部单词表', false);
});
$('btnExportMastered').addEventListener('click', function(){
  exportDoc(masteredWords().sort(), '四级记忆 · 已掌握单词', '四级已掌握单词表', false);
});

/* ---------- 13. 其他按钮 ---------- */
$('btnStart').addEventListener('click',     function(){ startSession('daily'); });
$('btnReview').addEventListener('click',    function(){ startSession('wrong'); });
$('btnStudyWrong').addEventListener('click',function(){ startSession('wrong'); });
if($('btnReviewMastered')) $('btnReviewMastered').addEventListener('click', function(){ startSession('wrongok'); });
$('btnBackHome').addEventListener('click',  function(){ showTab('home'); renderHome(); });

$('btnReset').addEventListener('click', function(){
  if(confirm('确定要清空所有学习记录吗？这个操作不能撤销。\n（自动备份也会一起清空，建议先用「💾 导出学习记录」留一份）')){
    S = JSON.parse(JSON.stringify(DEFAULT_STATE));
    saveState();
    resetAutoBackup();          // 自动备份也一起清掉，否则下次打开会被“自动导入”恢复回来
    renderHome(); renderWrong(); renderSettings();
    toast('已清空，重新开始！');
  }
});

$('btnAskNotify').addEventListener('click', function(){
  if(!('Notification' in window)){ toast('这个浏览器不支持弹窗提醒'); return; }
  Notification.requestPermission().then(function(p){
    if(p === 'granted'){
      toast('好的！以后到了提醒时间会通知你');
      new Notification('四级记忆', { body:'提醒功能已打开，加油背单词！', icon:'icon-192.png' });
    }else{
      toast('没有打开弹窗提醒也没关系，打开程序会提醒你');
    }
  });
});

/* ---------- 13.5 学习记录导出 / 导入（给 Codex 技能用） ---------- */
/* 错词本整份带出去：连「已掌握的」也一起带上，一个词都不落下。
   count / dates 是老版本看得懂的字段，info 是新版本用的（带第一次记错、最后一次、已掌握时间）。 */
function snapshotWrong(){
  const count = {}, dates = {}, info = {};
  Object.keys(S.wrong).forEach(function(w){
    const r = S.wrong[w] || {};
    const n = r.count | 0;
    const t = r.first || r.last;
    count[w] = n;
    if(t) dates[w] = dstr(new Date(t));
    info[w] = { count: n, first: r.first | 0, last: r.last | 0, ok: r.ok | 0 };
  });
  return { count: count, dates: dates, info: info };
}

function progressSnapshot(){
  const mastered = Object.keys(S.mastered);
  const wb = snapshotWrong();
  const plans = {};
  Object.keys(S.plans).forEach(function(d){ plans[d] = S.plans[d]; });
  const dayProgress = {};
  Object.keys(S.dayProgress).forEach(function(d){
    const p = S.dayProgress[d];
    dayProgress[d] = {
      done:  (p.done  || []).slice(),
      know:  (p.know  || []).slice(),
      dunno: (p.dunno || []).slice()
    };
  });
  return {
    app: '四级记忆',
    version: 2,
    exportedAt: new Date().toISOString(),
    today: TODAY,
    settings: S.settings,
    stars: S.stars,
    studyDays: S.days,
    masteredWords: mastered,
    wrongWords: wb.count,
    wrongDates: wb.dates,
    wrongInfo: wb.info,
    plans: plans,
    dayProgress: dayProgress
  };
}
$('btnSaveProgress').addEventListener('click', function(){
  const text = JSON.stringify(progressSnapshot(), null, 2);
  // 固定文件名：每次导出都覆盖同一份，不会越存越多，留下的永远是最新记录
  const name = '四级学习记录_最新.json';
  if(window.AndroidHost && typeof window.AndroidHost.saveDoc === 'function'){
    try { window.AndroidHost.saveDoc(name, text); return; } catch(e){}
  }
  const blob = new Blob([text], { type:'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
  setTimeout(function(){ URL.revokeObjectURL(url); }, 4000);
  toast('学习记录已导出（覆盖了上一次的）');
});
$('btnLoadProgress').addEventListener('click', function(){
  const inp = document.createElement('input');
  inp.type = 'file';
  inp.accept = '.json,application/json';
  inp.onchange = function(){
    const f = inp.files[0];
    if(!f) return;
    const rd = new FileReader();
    rd.onload = function(){
      try{ importSnapshotObject(JSON.parse(rd.result)); }
      catch(e){ toast('这个文件读不出来，请选择正确的学习记录文件'); }
    };
    rd.readAsText(f, 'utf-8');
  };
  inp.click();
});

/* ---------------- 13.7 用文件搬运学习记录（蓝牙 / 数据线 / 微信） ---------------- */

/* 把对方（手机或电脑）的进度合并进来：只加不减，绝不丢本地的进度 */
function mergeSnapshot(remote){
  if(!remote || typeof remote !== 'object') return false;
  let changed = false;

  (remote.masteredWords || []).forEach(function(w){
    if(!S.mastered[w]){ S.mastered[w] = Date.now(); changed = true; }
  });

  /* 错词本：只加不减。对方是老版本导出的（只有次数）也认，
     新版本导出的还带第一次记错 / 最后一次 / 已掌握时间，一样只往「更早、更晚、更多」的方向并。
     任何情况下都不会删掉本机已有的错词 —— 这就是「备份不覆盖错词本」。 */
  const ww = remote.wrongWords || {};
  const wd = remote.wrongDates || {};
  const wi = remote.wrongInfo || null;
  Object.keys(ww).forEach(function(w){
    const inf = (wi && wi[w]) || {};
    const cnt = Math.max(0, ww[w] | 0, inf.count | 0);
    let first = inf.first | 0;
    if(!first && wd[w]) first = new Date(wd[w] + 'T09:00:00').getTime();
    let ok = inf.ok | 0;
    if(!ok && S.mastered[w]) ok = S.mastered[w];      // 对方说已掌握：这次记错也留进「已掌握」
    const cur = S.wrong[w];
    const merged = mergeWrongRec(cur, { count: cnt, first: first, last: inf.last | 0, ok: ok });
    if(!cur && !(merged.count > 0) && !merged.ok) return;
    const before = cur ? (cur.count + '|' + (cur.first || 0) + '|' + (cur.last || 0) + '|' + (cur.ok || 0)) : '';
    const after  = merged.count + '|' + (merged.first || 0) + '|' + (merged.last || 0) + '|' + (merged.ok || 0);
    S.wrong[w] = merged;
    if(before !== after) changed = true;
  });

  (remote.studyDays || []).forEach(function(d){
    if(S.days.indexOf(d) < 0){ S.days.push(d); changed = true; }
    if(S.streakDates.indexOf(d) < 0) S.streakDates.push(d);
  });

  if(typeof remote.stars === 'number' && remote.stars > S.stars){ S.stars = remote.stars; changed = true; }

  // 每天的单词计划：本地没有的日期才采用对方的
  const rp = remote.plans || {};
  Object.keys(rp).forEach(function(d){
    if(!S.plans[d] && Array.isArray(rp[d])){ S.plans[d] = rp[d]; changed = true; }
  });
  // 每天的完成情况：按单词合并
  const rd = remote.dayProgress || {};
  Object.keys(rd).forEach(function(d){
    const r = rd[d] || {};
    if(!S.dayProgress[d]) S.dayProgress[d] = { done:[], know:[], dunno:[] };
    const l = S.dayProgress[d];
    ['done', 'know', 'dunno'].forEach(function(k){
      if(!l[k]) l[k] = [];
      (Array.isArray(r[k]) ? r[k] : []).forEach(function(w){
        if(l[k].indexOf(w) < 0){ l[k].push(w); changed = true; }
      });
    });
  });

  return changed;
}

/* 把一份学习记录合进来（文件导入、以及手机蓝牙收到文件后都走这里） */
function importSnapshotObject(d){
  try{
    const changed = mergeSnapshot(d);
    saveState();
    renderHome(); renderWrong(); renderBank(); renderSettings();
    toast(changed ? '已导入学习记录 ✅' : '这份记录和现在的一样');
    return changed;
  }catch(e){
    toast('这份记录读不出来，请选择正确的学习记录文件');
    return false;
  }
}

/* 安卓版：用蓝牙收到 .json 文件后点开，会自动调用这里 */
window.__importText = function(text){
  try { return importSnapshotObject(JSON.parse(text)); }
  catch(e){ toast('这份记录读不出来'); return false; }
};

function checkReminder(){
  const hour = new Date().getHours();
  const plan = todayPlan();
  const prog = dayProg();
  const left = plan.filter(function(w){ return prog.done.indexOf(w) < 0; });
  if(left.length && hour >= (S.settings.remindHour || 19)){
    if('Notification' in window && Notification.permission === 'granted'){
      try{
        new Notification('四级记忆 · 今日提醒', {
          body:'还有 ' + left.length + ' 个单词没有学完，快去完成今天的任务吧！',
          icon:'icon-192.png'
        });
      }catch(e){}
    }
  }
}

/* ---------------- 13.8 下拉刷新 · 退出自动导出 · 打开自动导入 ---------------- */
const AUTO_KEY   = 'cet4_memo_autobackup';        // 浏览器本地存档里的自动备份（所有平台都有）
const AUTO_STAMP = 'cet4_memo_autobackup_stamp';  // 电脑版：上一次下载备份时的进度指纹
const AUTO_FILE  = '四级学习记录_自动备份.json';    // 手机版：自动导出的固定文件名

/* 进度指纹：用来判断“进度有没有变过” */
function stampOf(){
  const p = S.dayProgress[TODAY] || {};
  return [Object.keys(S.mastered).length, Object.keys(S.wrong).length,
          (p.done || []).length, Object.keys(S.plans).length, S.stars].join('/');
}
function autoBackupWrite(){
  try{ localStorage.setItem(AUTO_KEY, JSON.stringify(progressSnapshot())); }catch(e){}
}
function autoBackupRead(){
  try{ return JSON.parse(localStorage.getItem(AUTO_KEY) || 'null'); }catch(e){ return null; }
}
function backupTimeText(){
  const b = autoBackupRead();
  if(!b || !b.exportedAt) return '还没有自动备份过，学几个单词再退出就有啦。';
  const d = new Date(b.exportedAt);
  const p = function(n){ return (n < 10 ? '0' : '') + n; };
  return '上次自动备份：' + d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) +
         ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
}
function downloadText(text, name, mime){
  try{
    const blob = new Blob([text], { type: mime || 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    setTimeout(function(){ URL.revokeObjectURL(url); }, 5000);
  }catch(e){}
}

/* ① 退出软件：自动导出学习记录 */
let lastAutoExport = 0;
function autoExportOnExit(){
  if(!S || S.settings.autoExport === false) return;
  const now = Date.now();
  if(now - lastAutoExport < 3000) return;      // 防止 pagehide / visibilitychange 重复触发
  lastAutoExport = now;

  let snap = null;
  try{ snap = progressSnapshot(); }catch(e){ return; }
  autoBackupWrite();                            // 所有平台都会存一份到浏览器本地存档

  // 手机版：直接写文件到「下载/四级记忆/」，不弹提示
  if(window.AndroidHost && typeof window.AndroidHost.autoBackup === 'function'){
    try{ window.AndroidHost.autoBackup(JSON.stringify(snap)); }catch(e){}
    return;
  }
  // 电脑版：进度有变化才下载一份 json（浏览器不允许静默写文件）
  try{
    const stamp = stampOf();
    if(localStorage.getItem(AUTO_STAMP) === stamp) return;
    localStorage.setItem(AUTO_STAMP, stamp);
  }catch(e){}
  downloadText(JSON.stringify(snap, null, 2),
               AUTO_FILE, 'application/json');
}
window.__autoExport = autoExportOnExit;         // 安卓端 App 切到后台时，由原生代码调用

/* ② 打开软件：自动导入最新的学习记录（只加不减，绝不会丢进度） */
function startupAutoImport(){
  let changed = false;
  try{
    const bak = autoBackupRead();
    if(bak && mergeSnapshot(bak) === true) changed = true;
  }catch(e){}
  if(window.AndroidHost && typeof window.AndroidHost.readLatestBackup === 'function'){
    try{
      const text = window.AndroidHost.readLatestBackup();
      if(text && text.length > 20 && mergeSnapshot(JSON.parse(text)) === true) changed = true;
    }catch(e){}
  }
  if(changed) saveState();
  return changed;
}
window.__autoImport = function(){
  try{
    if(!startupAutoImport()) return false;
    renderHome(); renderWrong(); renderBank(); renderSettings(); renderHistory();
    toast('已自动导入最新的学习记录 ✅');
    return true;
  }catch(e){ return false; }
};

/* 清空学习记录时，把自动备份也一起清掉（否则下次打开会被自动导入恢复回来） */
function resetAutoBackup(){
  try{
    autoBackupWrite();                       // 存档里换成一份"空"的备份
    localStorage.setItem(AUTO_STAMP, stampOf());
    localStorage.removeItem(WRONG_ARCHIVE);  // 错词仓库也一起清空，否则下次打开会被补回来
  }catch(e){}
  if(window.AndroidHost && typeof window.AndroidHost.autoBackup === 'function'){
    try{ window.AndroidHost.autoBackup(JSON.stringify(progressSnapshot())); }catch(e){}
  }
}

/* ③ 刷新：重新读一遍本地存档，并合并最新的备份 */
function refreshProgress(){
  let merged = false;
  try{
    S = loadState();
    merged = startupAutoImport();
    ensurePlanVersion();
    saveState();
  }catch(e){}
  renderHome(); renderWrong(); renderBank(); renderSettings(); renderHistory();
  return merged;
}

/* 🔀 手动重新打乱今天剩下的单词（顺手把正在学习的队列也打乱） */
function shuffleRemaining(){
  const ok = reshuffleToday(true);
  if(queue.length){
    queue = seededShuffle(queue, (Date.now() & 0x7fffffff) || 1);
  }
  renderHome();
  toast(ok ? '今天剩下的单词已重新打乱 🔀' : '今天的单词都学完啦，没什么好打乱的 😄');
  return ok;
}

/* ④ 下拉刷新：手指在页面最上面往下拉 */
const PTR_TRIGGER = 66, PTR_MAX = 112;
const PTR = { y0: null, x0: 0, dist: 0, busy: false };
function ptrSet(dist, animate){
  const el = $('ptr');
  if(!el) return;
  PTR.dist = dist;
  el.classList.toggle('anim', !!animate);
  el.style.transform = dist > 0 ? ('translate(-50%,' + dist + 'px)') : 'translate(-50%,-140%)';
  el.classList.toggle('ready', dist >= PTR_TRIGGER);
  $('ptrText').textContent = dist >= PTR_TRIGGER ? '松开手，刷新学习进度' : '下拉刷新学习进度';
}
function ptrBusy(){
  const el = $('ptr');
  if(!el) return;
  el.classList.add('busy', 'ready');
  el.classList.remove('anim');
  el.style.transform = 'translate(-50%,48px)';
  $('ptrText').textContent = '正在刷新学习进度…';
}
function ptrDone(merged){
  const el = $('ptr');
  if(el){ el.classList.remove('busy', 'ready'); ptrSet(0, true); }
  toast(merged ? '已刷新，并合并了最新的学习记录 ✅' : '学习进度已刷新 ✅');
}
function doRefreshAnim(){
  if(PTR.busy) return;
  PTR.busy = true;
  ptrBusy();
  setTimeout(function(){
    const merged = refreshProgress();
    PTR.busy = false;
    ptrDone(merged);
  }, 420);
}

document.addEventListener('touchstart', function(e){
  if(PTR.busy){ PTR.y0 = null; return; }
  if(e.touches.length !== 1){ PTR.y0 = null; return; }
  const t = e.touches[0];
  const top = (window.pageYOffset || document.documentElement.scrollTop || 0) <= 0;
  PTR.y0 = top ? t.clientY : null;
  PTR.x0 = t.clientX;
}, { passive: true });

document.addEventListener('touchmove', function(e){
  if(PTR.y0 === null || PTR.busy) return;
  if(e.touches.length !== 1){ PTR.y0 = null; return; }
  const t = e.touches[0];
  const dy = t.clientY - PTR.y0;
  if(dy <= 2 || Math.abs(t.clientX - PTR.x0) > dy){
    PTR.y0 = null;                 // 往上滑或者横着划：还给页面正常滚动
    ptrSet(0, true);
    return;
  }
  if(e.cancelable) e.preventDefault();
  ptrSet(Math.min(PTR_MAX, dy * 0.55), false);
}, { passive: false });

function ptrTouchEnd(){
  if(PTR.y0 === null || PTR.busy) return;
  PTR.y0 = null;
  if(PTR.dist >= PTR_TRIGGER) doRefreshAnim();
  else ptrSet(0, true);
}
document.addEventListener('touchend', ptrTouchEnd, { passive: true });
document.addEventListener('touchcancel', function(){
  PTR.y0 = null;
  if(!PTR.busy) ptrSet(0, true);
}, { passive: true });

/* ↻ 按钮（电脑上没有下拉手势，点它也一样） */
$('btnRefreshTop').addEventListener('click', doRefreshAnim);
$('btnRefreshNow').addEventListener('click', doRefreshAnim);
$('btnShuffle').addEventListener('click', function(){ shuffleRemaining(); });
$('btnToggleAuto').addEventListener('click', function(){
  S.settings.autoExport = (S.settings.autoExport === false);
  saveState();
  renderSettings();
  toast(S.settings.autoExport ? '好的，每次退出都会自动导出学习记录' : '已关掉“退出时自动导出”');
});

/* 退出 / 切后台时的钩子（三种事件都挂上，尽量不漏） */
window.addEventListener('pagehide', autoExportOnExit);
window.addEventListener('beforeunload', autoExportOnExit);
document.addEventListener('visibilitychange', function(){
  if(document.visibilityState === 'hidden') autoExportOnExit();
});

/* ---------- 14. 启动 ---------- */
const autoImported = startupAutoImport();     // 打开软件：先自动导入最新的学习记录
const planReshuffled = ensurePlanVersion();   // 老版本排的顺序（等级/首字母）→ 自动重新打乱一次
warmUpVoices();                               // 电脑上提前把语音包列表读进来（决定用哪个声音）
showTab('home');
renderHome();
renderSettings();
renderWrong();
renderHistory();
checkReminder();
setInterval(checkReminder, 10 * 60 * 1000);
if(autoImported) toast('已自动导入最新的学习记录 ✅');
if(planReshuffled){
  setTimeout(function(){ toast('今天剩下的单词已重新打乱 🔀'); }, autoImported ? 2200 : 0);
}

/* ---------- 15. PWA（可选，安装后才能离线打开） ---------- */
if('serviceWorker' in navigator && location.protocol.indexOf('http') === 0){
  navigator.serviceWorker.register('sw.js').catch(function(){});
}
