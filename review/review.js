/* 課別の語彙練習。教科書の語、表現、録音を参照し、聴解とは別に進度を保存する。 */
(() => {
  'use strict';
  const data = window.DOGA_REVIEW_DATA;
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
  const zh = t => '<span lang="zh-Hans">' + esc(t) + '</span>';
  const unique = a => Array.from(new Set(a));
  const hanzi = word => unique(word.match(/[\u4e00-\u9fff]/g) || []);
  const icons = {
    map:'M9 12H6V5h3M6 12v7h3M13 5h7v4h-7zM13 15h7v4h-7zM2 10h4v4H2z',
    quiz:'M8 5H4v16h16V5h-4M8 3h8v4H8zM8 14l3 3 5-6',
    write:'M4 20l1-5L17 3l4 4L9 19zM14 6l4 4M13 21h8',
    audio:'M3 9h4l5-4v14l-5-4H3zM16 8q4 4 0 8M19 5q7 7 0 14',
    next:'M5 12h14M12 5l7 7-7 7',
    back:'M19 12H5m7-7-7 7 7 7',
    reset:'M3 10a9 9 0 1 1 2 8M3 4v6h6',
    hint:'M9 21h6M9 17c0-3-4-4-4-9a7 7 0 0 1 14 0c0 5-4 6-4 9z'
  };
  const icon = key => '<svg class="dr-ico" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="'+icons[key]+'"/></svg>';
  const btn = (action, html, value='', cls='', attrs='') =>
    '<button type="button" class="dr-btn '+cls+'" data-dr="'+action+'" data-val="'+esc(value)+'" '+attrs+'>'+html+'</button>';
  const pressed = b => 'aria-pressed="' + b + '"';
  const sounds = () => '<div class="dr-sounds">'+btn('hear', icon('audio')+'聞く', 1, 'dr-soft')+btn('hear','ゆっくり', 0.75, 'dr-text', 'aria-label="ゆっくり聞く（0.75倍）"')+'</div>';
  const shuffle = arr => {
    const a = arr.slice();
    for (let i=a.length-1; i>0; i--) {
      const j = Math.floor(Math.random()*(i+1));
      [a[i],a[j]] = [a[j],a[i]];
    }
    return a;
  };
  const example = (w, gap=false) => w.line ? '<div class="dr-sentence" lang="zh-Hans">'+esc(w.line).replace(/\[([^\]]+)\]/g, (_,text) =>
    gap ? '<span class="dr-gap" aria-label="空欄">　　</span>' : '<mark>'+text+'</mark>')+'</div>' : '';
  const answerInfo = w => '<div class="dr-answer">'+zh(w.zh)+' <span class="dr-py" lang="zh-Latn">'+esc(w.py)+'</span> <span>'+esc(w.ja)+'</span></div>';
  const modes = {
    gap:    {label:'穴埋め', task:'空欄に入る中国語は？', key:'zh', help:'例文を完成させる'},
    sound:  {label:'聞き取り', task:'聞こえた中国語は？', key:'zh', audio:true, help:'音声から単語を選ぶ'},
    meaning:{label:'意味', task:'日本語の意味は？', key:'ja', help:'中国語 → 日本語'},
    recall: {label:'中国語', task:'中国語でどう言う？', key:'zh', help:'日本語 → 中国語'},
    py:     {label:'ピンイン', task:'正しいピンインは？', key:'py', help:'漢字から読みを選ぶ'},
    phrase: {label:'表現の聞き取り', task:'聞こえた表現の意味は？', key:'ja', audio:true, help:'音声から意味を選ぶ'}
  };
  const tabs = {map:'単語マップ', quiz:'クイズ', write:'手書き'};
  const memory = new Map();
  function load(key) {
    let obj = memory.get(key);
    if (!obj) {
      try { obj=JSON.parse(localStorage.getItem(key)); } catch {}
    }
    return {wrong:Array.isArray(obj?.wrong)?obj.wrong:[], traced:Array.isArray(obj?.traced)?obj.traced:[],
      written:Array.isArray(obj?.written)?obj.written:[]};
  }

  function courseData(source) {
    const rows = data.topics[source.lesson] || [];
    const groups = rows.map(([name])=>({name, words:[]}));
    const lookup = new Map();
    rows.forEach(([, ...lines], group)=>lines.forEach(line=>{
      const key=Array.from(line.matchAll(/\[([^\]]+)\]/g), m=>m[1]).join('');
      lookup.set(key,{line,group});
    }));
    const items = (list,prefix) => list.map((w,i)=>{
      const info = lookup.get(w.zh.replace(/…/g,'')) || {};
      return {id:prefix+i, zh:w.zh, ja:w.ja, py:w.py||w.pinyin, audio:w.audio,
        ...data.notes[w.zh], ...(prefix==='w'?info:{})};
    });
    const words = items(source.words,'w'), phrases = items(source.expressions,'e');
    words.forEach(w=>{
      if (w.group===undefined) {
        if (groups.length===rows.length) groups.push({name:'そのほか',words:[]});
        w.group=rows.length;
      }
      groups[w.group].words.push(w);
    });
    const bank = Object.entries(modes).flatMap(([mode, spec])=>{
      const pool = (mode==='phrase'?phrases:words).filter(w=>(!spec.audio||w.audio) && (mode!=='gap'||w.line) && w[spec.key]);
      return pool.map(w=>({w, mode, spec, pool, key:mode+'|'+w.zh}));
    });
    return {groups,words,phrases,all:words.concat(phrases),bank};
  }

  function optionsFor(q) {
    const {pool,w,spec} = q, key = spec.key;
    const used = new Set([w[key]]);
    // 同じ日本語訳や同じ読みの別解を候補にしない。
    const candidates = shuffle(pool).filter(v=>v.zh!==w.zh && v.ja!==w.ja &&
      (!v.py || !w.py || v.py.replace(/\s/g,'').toLowerCase()!==w.py.replace(/\s/g,'').toLowerCase()));
    if (key==='py' || (key==='zh' && !spec.audio)) {
      const size = v => Math.abs(hanzi(v.zh).length-hanzi(w.zh).length);
      candidates.sort((a,b)=>size(a)-size(b));
    }
    for (const v of candidates) { used.add(v[key]); if (used.size===4) break; }
    return shuffle([...used]);
  }

  function mount(root, source) {
    const course = courseData(source);
    const {groups,words,all,bank} = course;
    const key = 'doga'+source.course+'-review-v1-'+source.lesson;
    const saved = load(key);
    let tab = Object.prototype.hasOwnProperty.call(tabs,source.tab) ? source.tab : 'map', focus=words[0], fold=false;
    let scope=-1, length=5, round=null, soundWord=null, serial=0, writing=null;
    const audio = new Audio();
    audio.preload='none';
    const find = sel => root.querySelector(sel);
    const get = id => all.find(w=>w.id===id);
    const save = () => {
      memory.set(key,saved);
      try { localStorage.setItem(key, JSON.stringify(saved)); }
      catch { find('.dr-store').textContent='記録はこのページを閉じるまで残ります。'; }
    };
    function halt() {
      ++serial;
      audio.pause();
      const status=find('.dr-audio-status');
      if(status)status.textContent='';
      root.querySelectorAll('.dr-hearing').forEach(b=>b.classList.remove('dr-hearing'));
    }
    function play(rate, button) {
      if (!soundWord) return;
      const same = button && button.classList.contains('dr-hearing');
      halt();
      if (same) return;
      const request=serial, status=find('.dr-audio-status');
      const fail=()=>{
        if(serial!==request)return;
        halt();
        status.textContent='音声を再生できません。もう一度お試しください。';
      };
      audio.onended=()=>{if(serial===request)halt();};
      audio.onerror=fail;
      try {
        if(audio.getAttribute('src')!==soundWord.audio)audio.src=soundWord.audio;
        else audio.currentTime=0;
        audio.playbackRate=rate;
        if(button)button.classList.add('dr-hearing');
        audio.play()?.catch(fail);
      } catch { fail(); }
    }
    function setSound(w) { halt(); soundWord=w; }
    function moveToPanel() {
      const panel = find('.dr-body');
      panel.focus({preventScroll:true});
      const top=panel.getBoundingClientRect().top;
      if(top<90 || top>window.innerHeight*.35) panel.scrollIntoView({block:'start'});
    }

    root.className='dr dr-book'+source.course;
    root.innerHTML='<div class="dr-tabs" role="group" aria-label="単語練習の種類">'+
      Object.entries(tabs).map(([id,label])=>btn('tab',icon(id)+label,id)).join('')+
      '</div><div class="dr-body" tabindex="-1"></div><div role="status" class="dr-audio-status"></div><div role="status" class="dr-store"></div>';
    const body = find('.dr-body');
    function switchTab(id, target) {
      writing?.destroy(); writing=null; setSound(null); round=null;
      tab=id;
      root.querySelectorAll('[data-dr="tab"]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.val===tab)));
      if (id==='map') map();
      else if (id==='quiz') menu();
      else writing=window.DogaWriting.mount({body,course,saved,save,setSound,target,esc,icon,btn,zh,pressed,sounds,hanzi});
      const url=source.base+(id==='map'?'':'/'+id);
      if (location.hash!==url) {
        try { history.replaceState(history.state,'',url); } catch {}
      }
    }

    function map() {
      setSound(focus);
      const group=groups[focus.group], siblings=group.words.filter(w=>w!==focus);
      const list=part=>'<div class="dr-twigs">'+part.map(w=>btn('word',zh(w.zh),w.id,'dr-leaf')).join('')+'</div>';
      const half=Math.ceil(siblings.length/2);
      body.innerHTML='<div class="dr-row dr-tools"><label>テーマ<select data-dr-select="group">'+
        groups.map((g,i)=>g.words.length?'<option value="'+i+'" '+(i===focus.group?'selected':'')+'>'+esc(g.name)+'（'+g.words.length+'語）</option>':'').join('')+
        '</select></label><label>単語<select data-dr-select="word" lang="zh-Hans">'+words.map(w=>'<option value="'+w.id+'" '+(focus===w?'selected':'')+'>'+esc(w.zh)+'</option>').join('')+
        '</select></label></div>'+
        '<div class="dr-map"><div class="dr-caption">'+esc(group.name)+'</div><div class="dr-tree">'+
        '<div class="dr-hub"><b lang="zh-Hans">'+esc(focus.zh)+'</b>'+
        '<div class="dr-py" lang="zh-Latn">'+esc(focus.py)+'</div>'+
        btn('fold',fold?'日本語を見る':esc(focus.ja),0,'dr-gloss','aria-label="'+esc(fold?'日本語を見る':focus.ja+'。日本語を隠す')+'"')+
        sounds()+'</div>'+list(siblings.slice(0,half))+list(siblings.slice(half))+'</div>'+
        example(focus)+'</div><div class="dr-caption">枝の単語を押すと、音声が流れ、中央の単語が変わります。</div>'+
        '<div class="dr-actions">'+btn('writeWord',icon('write')+'この語を書く',focus.id)+
        btn('topicQuiz','このテーマでクイズ'+icon('next'),'','dr-primary')+'</div>';
    }

    function pool(mode) {
      return bank.filter(q=>q.mode===mode && (mode==='phrase'||scope===-1||q.w.group===scope));
    }
    function wrong() { return bank.filter(q=>saved.wrong.includes(q.key)); }
    function menu() {
      setSound(null); round=null;
      const mistakes=wrong().length;
      body.innerHTML='<div class="dr-tools dr-row"><label>単語の範囲<select data-dr-select="scope"><option value="-1">この課の全単語（'+words.length+'語）</option>'+
        groups.map((g,i)=>g.words.length?'<option value="'+i+'" '+(scope===i?'selected':'')+'>'+esc(g.name)+'</option>':'').join('')+
        '</select></label><label>問題数<select data-dr-select="size">'+[5,10,0].map(n=>'<option value="'+n+'" '+(length===n?'selected':'')+'>'+(n?n+'問':'全問')+'</option>').join('')+'</select></label></div>'+
        '<div class="dr-modes">'+Object.entries(modes).map(([k,m])=>{
          const n=pool(k).length;
          return btn('start','<span><b>'+m.label+'</b><small>'+(k==='phrase'?'この課の表現 · ':'')+m.help+'</small></span><span class="dr-count">'+Math.min(n,length||n)+'問 '+icon('next')+'</span>',k,'dr-mode',n?'':'disabled');
        }).join('')+'</div><div class="dr-actions">'+btn('retry',icon('reset')+'この課のまちがいを復習（'+mistakes+'問）','','dr-soft',mistakes?'':'disabled')+'</div>';
    }

    function begin(list, retry=false) {
      if(!list.length)return;
      const queue=shuffle(list).slice(0,retry?list.length:(length||list.length));
      round={queue,idx:0,score:0,miss:[],choices:[],answered:false,mode:retry?null:queue[0].mode};
      ask();
    }
    function ask() {
      const r=round, q=r.queue[r.idx], w=q.w, m=q.spec;
      setSound(w);
      r.answered=false;
      r.choices=optionsFor(q);
      const prompt=q.mode==='gap'?example(w,true)+'<div class="dr-cue">'+esc(w.ja)+'</div>':
        m.audio?sounds():'<strong class="dr-question">'+(q.mode==='recall'?esc(w.ja):zh(w.zh))+'</strong>';
      const lang={zh:'zh-Hans',py:'zh-Latn',ja:'ja'}[m.key];
      body.innerHTML='<div class="dr-top">'+btn('quit',icon('back')+'種類を選ぶ','','dr-text')+'<span>'+m.label+'　'+(r.idx+1)+' / '+r.queue.length+'</span></div>'+
        '<progress value="'+r.idx+'" max="'+r.queue.length+'"></progress><div class="dr-question-box"><div>'+m.task+'</div>'+prompt+'</div>'+
        '<div class="dr-options">'+r.choices.map((v,i)=>btn('choose','<span lang="'+lang+'">'+esc(v)+'</span>',i,'dr-choice')).join('')+
        '</div><div class="dr-feedback" role="status"></div><div class="dr-actions dr-aid">'+
        btn('hint',icon('hint')+'ヒント','','dr-text')+btn('reveal','答えを見る','','dr-text')+'</div>';
      moveToPanel();
      if(m.audio)play(1,find('[data-dr="hear"]'));
    }
    function hint(b) {
      const q=round.queue[round.idx], w=q.w;
      const msg=q.mode==='py'?'発音を聞いてみましょう。':q.mode==='phrase'?zh(w.zh):
        q.mode==='sound'?esc(w.ja):q.mode==='meaning'?example(w):esc(w.py);
      find('.dr-feedback').innerHTML='<div class="dr-cue">'+msg+'</div>';
      b.disabled=true;
      if(q.mode==='py')play(1);
    }
    function judge(index) {
      const r=round;
      if(!r||r.answered)return;
      const q=r.queue[r.idx],w=q.w;
      const answer=r.choices.indexOf(w[q.spec.key]), correct=index===answer;
      r.answered=true;
      if(correct) {
        ++r.score; saved.wrong=saved.wrong.filter(k=>k!==q.key);
      } else {
        r.miss.push(q);
        if(!saved.wrong.includes(q.key))saved.wrong.push(q.key);
      }
      save();
      root.querySelectorAll('.dr-choice').forEach((b,i)=>{
        b.disabled=true;
        if(i===answer || i===index){
          b.classList.add(i===answer?'dr-good':'dr-bad');
          b.insertAdjacentHTML('afterbegin',i===answer?'<b>✓</b>':'<b>×</b>');
        }
      });
      find('progress').value=r.idx+1;
      const feedback=find('.dr-feedback');
      feedback.innerHTML='<div class="dr-check '+(correct?'dr-ok':'dr-again')+'"><b>'+(correct?'正解！':index<0?'答えを確認しましょう。':'あと一歩！ 後でもう一度。')+'</b>'+
        answerInfo(w)+example(w)+'</div>';
      find('.dr-aid').innerHTML=(q.spec.audio?'':sounds())+btn('next',(r.idx+1===r.queue.length?'結果を見る':'次の問題')+icon('next'),'','dr-primary');
      const next=find('[data-dr="next"]');
      next.focus({preventScroll:true});
      if(next.getBoundingClientRect().bottom>window.innerHeight-12)next.scrollIntoView({block:'nearest'});
    }
    function finish() {
      setSound(null);
      const r=round;
      body.innerHTML='<div class="dr-end"><strong>'+r.score+' / '+r.queue.length+' 問正解</strong><div>'+(r.miss.length?'まちがえた問題だけ、もう一度やってみましょう。':'全問正解です！ よくできました。')+'</div></div>'+
        '<div class="dr-actions">'+(r.miss.length?btn('redo',icon('reset')+'まちがいだけ（'+r.miss.length+'問）','','dr-primary'):'')+
        (r.mode?btn('again','もう一度'):'')+btn('quit','種類を選ぶ')+'</div>'+
        (r.miss.length?'<div class="dr-summary">'+r.miss.map(q=>'<div>'+answerInfo(q.w)+btn('writeWord',icon('write')+'書く',q.w.id)+'</div>').join('')+'</div>':'');
      moveToPanel();
    }

    function click(e) {
      const b=e.target.closest('[data-dr]');
      if(!b||b.disabled||!root.contains(b))return;
      const v=b.dataset.val;
      switch(b.dataset.dr) {
        case 'tab': if(tab!==v)switchTab(v); break;
        case 'hear': play(Number(v),b); break;
        case 'word': focus=get(v); map(); play(1,find('[data-dr="hear"]')); moveToPanel(); break;
        case 'fold': fold=!fold; map(); find('[data-dr="fold"]').focus({preventScroll:true}); break;
        case 'topicQuiz': scope=focus.group; switchTab('quiz'); moveToPanel(); break;
        case 'writeWord': switchTab('write',get(v)); moveToPanel(); break;
        case 'start': begin(pool(v)); break;
        case 'hint': hint(b); break;
        case 'reveal': judge(-1); break;
        case 'choose': judge(Number(v)); break;
        case 'next': if(++round.idx<round.queue.length)ask();else finish(); break;
        case 'quit': menu(); moveToPanel(); break;
        case 'again': begin(pool(round.mode)); break;
        case 'retry': begin(wrong(),true); break;
        case 'redo': begin(round.miss,true); break;
        default: writing?.action(b.dataset.dr,v);
      }
    }
    function change(e) {
      const v=e.target.value;
      switch(e.target.dataset.drSelect) {
        case 'scope': scope=Number(v); menu(); break;
        case 'size': length=Number(v); menu(); break;
        case 'group': focus=groups[Number(v)].words[0]; map(); break;
        case 'word': focus=get(v); map(); break;
        default: writing?.change(e.target); return;
      }
      find('[data-dr-select="'+e.target.dataset.drSelect+'"]')?.focus({preventScroll:true});
    }
    root.addEventListener('click',click);
    root.addEventListener('change',change);
    window.addEventListener('pagehide',halt);
    switchTab(tab);
    return () => {
      writing?.destroy(); halt(); audio.removeAttribute('src');
      root.removeEventListener('click',click);
      root.removeEventListener('change',change);
      window.removeEventListener('pagehide',halt);
    };
  }

  window.DogaReview={mount,loadStrokes:part=>window.DogaWriting.loadStrokes(part)};
})();
