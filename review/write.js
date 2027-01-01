/* 一つの筆記面を使い回す。字形・採点ライブラリは初めて書くときだけ読む。 */
(() => {
  'use strict';
  const data=window.DOGA_REVIEW_DATA, shapes={}, scripts=new Map();
  let pad, writer;
  function script(path) {
    if(!scripts.has(path)) scripts.set(path,new Promise((resolve,reject)=>{
      const el=document.createElement('script');
      el.src='review/'+path+(/^https?:$/.test(location.protocol)?'?v=20270101a':'');
      el.onload=resolve;
      el.onerror=()=>{scripts.delete(path);el.remove();reject(new Error(path));};
      document.head.appendChild(el);
    }));
    return scripts.get(path);
  }
  function load(ch) {
    const block=data.blocks.findIndex(s=>s.includes(ch));
    if(block<0)return Promise.reject(new Error(ch));
    return Promise.all([window.HanziWriter||script('hanzi-writer.min.js'),shapes[ch]||script('strokes/'+(block+1)+'.js')]);
  }
  function setup(container) {
    if(!pad) {
      pad=document.createElement('div');
      pad.className='dr-canvas';
    }
    container.appendChild(pad);
    const width=Math.round(pad.clientWidth)||260;
    if(!writer) writer=new window.HanziWriter(pad,{
      width,height:width,padding:8,showCharacter:false,showOutline:false,
      drawingColor:'#335f99',strokeColor:'#183951',outlineColor:'#d7dfe4',drawingWidth:32,
      strokeAnimationSpeed:1.15,delayBetweenStrokes:215,strokeFadeDuration:110,
      highlightColor:'#cd7122',highlightCompleteColor:'#278167',
      charDataLoader: ch=>({strokes:shapes[ch].s,medians:shapes[ch].m})
    });
    else writer.updateDimensions({width,height:width});
  }

  function mount(ctx) {
    const {body,course,saved,save,setSound,target,esc,btn,icon,zh,pressed,sounds,hanzi}=ctx;
    const allChars=hanzi(course.all.map(w=>w.zh).join('')).filter(c=>data.blocks.some(s=>s.includes(c)));
    const differing=allChars.filter(c=>data.japan[c]);
    const find=selector=>body.querySelector(selector);
    let mode='trace', scope=target?.id||'all', list=[], pos=0, token=0, active=false, observer;
    const now=()=>list[pos];
    const current=()=>course.all.find(w=>w.id===scope);
    const field=()=>mode==='trace'?'traced':'written';
    const done=c=>saved[field()].includes(c);
    function status(text) { find('.dr-stroke-status').textContent=text; }
    function cancel() {
      ++token; active=false;
      observer?.disconnect();
      if(writer) { writer.cancelQuiz(); writer.hideCharacter({duration:0}); }
    }
    function comparison(ch, item) {
      const info=data.japan[ch];
      if(!info)return '';
      const [type,forms]=info;
      if(type==='f')return '<div class="dr-variant">日本の字形 <b lang="ja">'+esc([...forms].join('・'))+'</b> → 中国の字形 <b>'+zh(ch)+'</b></div>';
      if (!item.j)return '';
      const label=type==='o'?'書き順':type==='n'?'画数':'字形';
      const glyph=(name,paths)=>'<div><svg class="dr-glyph" viewBox="0 0 1024 1024" aria-hidden="true"><g transform="translate(0 900) scale(1 -1)">'+paths.map((d,i)=>'<path data-i="'+(i+1)+'" d="'+esc(d)+'"/>').join('')+'</g></svg><span>'+name+' · '+paths.length+'画</span></div>';
      return '<details class="dr-compare"><summary>日本と中国の'+label+'を比べる</summary><div class="dr-pair">'+glyph('日本',item.j)+glyph('中国',item.s)+'</div>'+
        '<label>第 <output>1</output> 画<input type="range" data-stroke min="1" max="'+Math.max(item.j.length,item.s.length)+'" value="1" aria-label="比べる画を選ぶ"></label></details>';
    }
    function compareAt(input) {
      if(!input.hasAttribute('data-stroke'))return;
      const i=Number(input.value);
      find('output').textContent=String(i);
      body.querySelectorAll('.dr-glyph path').forEach(p=>p.setAttribute('fill',Number(p.dataset.i)===i?'#ba4e22':Number(p.dataset.i)<i?'#203c54':'#dbe2e9'));
    }

    function progress() {
      const count=list.filter(done).length;
      find('.dr-written').textContent=(mode==='trace'?'なぞり書き':'自力で書く')+'　'+count+' / '+list.length+' 字';
      const option=find('[data-dr-select="letter"]').options[pos];
      if(option)option.textContent=letterText(now(),pos);
    }
    function letterText(ch,i) {
      return (i+1)+'　'+(mode==='trace'?ch:'第'+(i+1)+'字')+(done(ch)?' ✓':'');
    }
    async function start() {
      cancel();
      const ticket=token, ch=now(), trace=mode==='trace';
      try {
        await load(ch);
        if(ticket!==token)return;
        const item=shapes[ch];
        const box=find('.dr-paper');
        box.textContent='';
        setup(box);
        await writer.setCharacter(ch);
        if(ticket!==token)return;
        if(trace)await writer.showOutline({duration:0});
        else await writer.hideOutline({duration:0});
        if(ticket!==token)return;
        function resize() {
          const n=Math.round(pad.clientWidth);
          if(n && ticket===token)writer.updateDimensions({width:n,height:n});
        }
        if(window.ResizeObserver) {
          observer=new ResizeObserver(resize);
          observer.observe(box);
        }
        active=true;
        find('[data-dr="watch"]').disabled=false;
        function details() {
          find('.dr-extra').innerHTML=comparison(ch,item);
          const slider=find('[data-stroke]');
          if(slider)compareAt(slider);
        }
        if(trace)details();
        status('0 / '+item.s.length+' 画　'+(trace?'薄い線をなぞりましょう。':'書き順どおりに書いてみましょう。'));
        await writer.quiz({
          leniency:1.2,acceptBackwardsStrokes:false,showHintAfterMisses:trace?2:3,
          onCorrectStroke(state) {
            if(ticket===token)status((state.strokeNum+1)+' / '+item.s.length+' 画　その調子！');
          },
          onMistake(state) {
            if(ticket!==token)return;
            status((state.strokeNum+1)+'画目　'+(state.isBackwards?'反対の向きで書いてみよう。':state.mistakesOnStroke>=(trace?2:3)?'光る線を見て、もう一度。':'もう一度、ゆっくり書いてみよう。'));
          },
          onComplete() {
            if(ticket!==token)return;
            if(!done(ch)){saved[field()].push(ch);save();}
            progress();
            find('.dr-model').textContent=find('.dr-model').dataset.word;
            find('.dr-next-char').classList.add('dr-primary');
            status('「'+ch+'」'+item.s.length+'画、書けました！'+(list.every(done)?' この範囲は全部できました。':''));
            if(!trace)details();
          }
        });
      } catch {
        if(ticket!==token)return;
        find('.dr-paper').innerHTML=btn('restart','再読み込み');
        status('お手本を読み込めませんでした。もう一度お試しください。');
      }
    }
    async function watch() {
      if(!active)return;
      const ticket=token;
      active=false;
      find('[data-dr="watch"]').disabled=true;
      status('お手本を見たら、続けて書いてみましょう。');
      writer.cancelQuiz();
      await writer.showOutline({duration:0});
      if(ticket!==token)return;
      const result=await writer.animateCharacter();
      if(!result?.canceled && ticket===token)setTimeout(()=>{ if(ticket===token)render(); },650);
    }

    function render() {
      cancel();
      const chosen=current(), trace=mode==='trace';
      list=chosen?hanzi(chosen.zh).filter(c=>allChars.includes(c)):scope==='jp'?differing:allChars;
      if(!list.length){ scope='all'; list=allChars; }
      pos=(pos+list.length)%list.length;
      const ch=now(), w=chosen||course.all.find(w=>w.zh.includes(ch));
      setSound(w);
      const choice=(id,label)=>'<option value="'+id+'" '+(scope===id?'selected':'')+'>'+esc(label)+'</option>';
      const wordOptions=(name,pool)=>'<optgroup label="'+name+'">'+pool.map(w=>choice(w.id,trace?w.zh:w.ja)).join('')+'</optgroup>';
      const word=trace?w.zh:w.zh.split(ch).join('□');
      const prev=btn('step',icon('back')+'前の字',-1,'',list.length<2?'disabled':'');
      const next=list.length>1?btn('step','次の字'+icon('next'),1,'dr-next-char'):
        btn('all','この課の字へ'+icon('next'),'','dr-next-char');
      body.innerHTML='<div class="dr-tools dr-row"><label>練習する範囲<select data-dr-select="set">'+choice('all','この課の全漢字（'+allChars.length+'字）')+
        (differing.length?choice('jp','日本語との違いに注目（'+differing.length+'字）'):'')+
        wordOptions('単語',course.words)+wordOptions('表現',course.phrases)+'</select></label>'+
        '<label>漢字を選ぶ<select data-dr-select="letter">'+list.map((c,i)=>'<option value="'+i+'" '+(pos===i?'selected':'')+'>'+esc(letterText(c,i))+'</option>').join('')+'</select></label></div>'+
        '<div class="dr-write"><div class="dr-model-box"><div class="dr-row dr-toggle">'+btn('method','なぞる','trace','',pressed(trace))+btn('method','自力で書く','free','',pressed(!trace))+'</div>'+
        '<div class="dr-hanzi-title"><b class="dr-model" lang="zh-Hans" data-word="'+esc(w.zh)+'">'+esc(word)+'</b>'+
        '<span class="dr-py" lang="zh-Latn">'+esc(w.py)+'</span><span>'+esc(w.ja)+'</span></div>'+sounds()+
        '<div class="dr-extra"></div></div><div class="dr-pad"><div class="dr-paper" aria-label="指またはマウスで一画ずつ書く欄">お手本を準備中…</div>'+
        '<div class="dr-stroke-status" role="status"></div><div class="dr-row dr-foot">'+btn('watch','書き順を見る','','dr-soft','disabled')+
        btn('restart',icon('reset')+'書き直す')+'</div></div></div>'+
        '<div class="dr-navigate">'+prev+'<span class="dr-written"></span>'+next+'</div>';
      progress();
      start();
    }
    function change(el) {
      const k=el.dataset.drSelect;
      if(k==='set'){scope=el.value;pos=0;}
      else if(k==='letter')pos=Number(el.value);
      else return;
      render();find('[data-dr-select="'+k+'"]').focus({preventScroll:true});
    }
    function action(name,value) {
      if(name==='watch'){watch();return;}
      if(name==='method')mode=value;
      else if(name==='step')pos+=Number(value);
      else if(name==='all'){scope='all';pos=0;}
      else if(name!=='restart')return;
      render();
      if(name==='step')find('[data-dr="step"][data-val="'+value+'"]')?.focus({preventScroll:true});
    }
    const input=e=>compareAt(e.target);
    body.addEventListener('input',input);
    render();
    return {action,change,destroy(){cancel();body.removeEventListener('input',input);}};
  }
  window.DogaWriting={mount,loadStrokes:part=>Object.assign(shapes,part)};
})();
