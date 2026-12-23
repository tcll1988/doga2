/*
 * 点读：解答后，点一个词读这个词，点这一句的其他地方读整句。
 * 数据在 tap-data.js（window.TAP_DATA），不写进课程数据，学生的解答记录不受影响。
 *   words    词 → 录音。带「/」的是单词卡片的原录音，其他是从听力录音里剪出来的（tap 文件夹）
 *   scripts  题目 → 原文的每一句：[说话人, "词|词|标点", 开始秒, 结束秒, 前面空一行]
 *            没有开始和结束时间的句子，录音里没有读
 *   texts    题目 → 题目和选项的分词；line 是题目在听力录音里的开始和结束时间
 * 原文改过、和数据对不上时，那一题自动恢复成原来的显示，不会读错。
 * 不使用外部库；直接双击 index.html 也能用。
 */
'use strict';
window.Tap = (() => {
  const data = window.TAP_DATA || { root: '', tap: '', words: {}, scripts: {}, texts: {} };
  const own = (o, k) => o && Object.prototype.hasOwnProperty.call(o, k) ? o[k] : undefined;
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const bare = s => String(s == null ? '' : s).replace(/\s+/g, '');
  const HINT = '点線の単語を押すとその単語、▶ や文の余白を押すとその文の音声が流れます。';
  let rate = () => 1, pauseMain = () => {};
  let lineAudio = null, wordAudio = null;
  let now = null;        // { word } か { rows, start, end, url }
  let frame = 0, toastTimer = 0;

  /* ---------- 画面 ---------- */

  // "不/bú" のように読みが二つある語は「/」のうしろまでが録音の名前
  const shown = part => part.split('/')[0];
  function wordsHtml(line, first) {
    let used = !first;
    return line.split('|').map(part => {
      const text = esc(shown(part));
      if (own(data.words, part) === undefined) return text;
      const tab = used ? -1 : 0;
      used = true;
      return `<span class="tap-word" role="button" tabindex="${tab}" data-tap-word="${esc(part)}">${text}</span>`;
    }).join('');
  }

  // 聴解原文。データと原文が合わないときは null（呼び出し側が元の表示にする）
  function scriptHtml(id, text, audio) {
    const lines = own(data.scripts, id);
    if (!lines || bare(lines.map(l => l[0] + l[1].split('|').map(shown).join('')).join('')) !== bare(text)) return null;
    const named = lines.some(l => l[0]);
    return `<p class="tap-hint" lang="ja">${HINT}</p><div class="tap-script${named ? ' has-speaker' : ''}" lang="zh-Hans" data-tap-audio="${esc(audio)}">${lines.map(l => {
      const [who, words, start, end, gap] = l;
      const plain = words.split('|').map(shown).join('');
      const play = end ? `<button type="button" class="tap-play" aria-label="${esc(plain)} を再生"><span aria-hidden="true">▶</span></button>` : '<span class="tap-silent" lang="ja">音声なし</span>';
      return `<div class="tap-row${gap ? ' tap-gap' : ''}"${end ? ` data-tap-line="${start},${end}"` : ''}>${play}${named ? `<span class="tap-who">${esc(who)}</span>` : ''}<span class="tap-text">${wordsHtml(words, true)}</span></div>`;
    }).join('')}</div>`;
  }

  // 問題文と選択肢（解答後だけ使う）。合わないときは null
  function textHtml(id, part, text) {
    const line = own(own(data.texts, id), part);
    return line && line.split('|').map(shown).join('') === bare(text) ? wordsHtml(line, true) : null;
  }
  // 問題文が録音で読まれているとき、その範囲を付ける属性
  function lineAttr(id, audio) {
    const range = own(data.scripts, id) && own(own(data.texts, id), 'line');
    return range ? ` data-tap-line="${range.join(',')}" data-tap-audio="${esc(audio)}"` : '';
  }

  /* ---------- 音声 ---------- */

  function toast() {
    let box = document.getElementById('tap-toast');
    if (!box) {
      box = document.createElement('div');
      box.id = 'tap-toast';
      box.setAttribute('role', 'status');
      document.body.append(box);
    }
    box.textContent = '音声を再生できませんでした。通信状態を確認して、もう一度押してください。';
    box.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { box.hidden = true; }, 4000);
  }

  function mark(on) {
    if (!now) return;
    if (now.word) now.word.classList.toggle('is-speaking', on);
    else now.rows.forEach(row => {
      row.classList.toggle('is-playing', on);
      const icon = row.querySelector('.tap-play span');
      if (icon) icon.textContent = on ? '■' : '▶';
    });
  }

  function stop() {
    cancelAnimationFrame(frame);
    mark(false);
    now = null;
    if (lineAudio) { lineAudio.pause(); lineAudio.muted = false; }
    if (wordAudio) wordAudio.pause();
  }

  function begin(next) {
    pauseMain();
    stop();
    now = next;
    mark(true);
    return next;
  }

  function start(audio, mine) {
    audio.playbackRate = rate();
    const wait = audio.play();
    if (wait) wait.catch(error => {
      if (now !== mine || (error && error.name === 'AbortError')) return;
      stop();
      toast();
    });
  }

  function playWord(element) {
    const name = own(data.words, element.dataset.tapWord);
    if (name === undefined) return;
    if (!wordAudio) {
      wordAudio = new Audio();
      wordAudio.addEventListener('ended', () => { if (now && now.word) stop(); });
    }
    const mine = begin({ word: element });
    wordAudio.src = data.root + (name.includes('/') ? name : data.tap + name) + '.mp3';
    start(wordAudio, mine);
  }

  // 元の聴解録音の start〜end だけを流す
  function watch() {
    if (!now || now.word) return;
    const t = lineAudio.currentTime;
    if (t >= now.end || (lineAudio.ended && t > now.start)) { stop(); return; }
    // 読み込んだ直後などで頭出しがまだのときは、始まりの位置に合わせる
    if (t >= now.start - .3) lineAudio.muted = false;
    else if (!lineAudio.seeking && lineAudio.readyState > 0 && Date.now() >= now.retry) {
      if (now.tries++ > 40) { stop(); toast(); return; }
      now.retry = Date.now() + 150;
      if (lineAudio.duration > now.start) lineAudio.currentTime = now.start;
      else lineAudio.muted = true;         // 録音の長さがまだ分からないブラウザーでは、分かるまで音を出さずに待つ
      if (lineAudio.paused || lineAudio.ended) start(lineAudio, now);
    }
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(watch);
  }

  function playLine(row) {
    const [from, to] = row.dataset.tapLine.split(',').map(Number);
    const box = row.closest('[data-tap-audio]');
    const url = box.dataset.tapAudio;
    if (now && now.rows && now.rows.includes(row)) { stop(); return; }   // もう一度押すと停止
    if (!lineAudio) {
      lineAudio = new Audio();
      lineAudio.preload = 'auto';
      ['loadedmetadata', 'timeupdate', 'playing', 'seeked', 'ended'].forEach(type => lineAudio.addEventListener(type, watch));
      // 範囲の終わりぎりぎりで止められたとき
      lineAudio.addEventListener('pause', () => { if (now && now.rows && lineAudio.currentTime >= now.end - .05) stop(); });
    }
    // 切れ目なく続けて読まれている文は、いっしょに流れる
    const rows = row.classList.contains('tap-row')
      ? Array.from(box.querySelectorAll('.tap-row')).filter(r => r.dataset.tapLine === row.dataset.tapLine) : [row];
    const mine = begin({ rows, start: from, end: to, tries: 0, retry: 0 });
    if (lineAudio.dataset.url !== url || lineAudio.error) {
      lineAudio.dataset.url = url;
      lineAudio.src = url;                   // 頭出しは読み込みのあと watch() で
    } else if (lineAudio.duration > from) {
      lineAudio.currentTime = from;
    }
    start(lineAudio, mine);
  }

  /* ---------- 操作 ---------- */

  function hear(target, clicks) {
    const word = target.closest('.tap-word');
    const row = target.closest('[data-tap-line]');
    if (!word && !row) return false;
    if (!target.closest('button') && String(window.getSelection ? window.getSelection() : '')) {
      if (clicks < 2) return false;              // 文字をなぞって選んでいるときは鳴らさない
      window.getSelection().removeAllRanges();
    }
    if (word) playWord(word); else playLine(row);
    return true;
  }
  document.addEventListener('click', event => {
    if (event.target.closest && !event.target.closest('a, summary')) hear(event.target, event.detail);
  });
  // キーボード：Tab で文へ、← → で単語を選び、Enter / スペースで聞く
  document.addEventListener('keydown', event => {
    const word = event.target.closest && event.target.closest('.tap-word');
    if (!word || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      playWord(word);
    } else if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      const words = Array.from(word.parentElement.querySelectorAll('.tap-word'));
      const next = words[words.indexOf(word) + (event.key === 'ArrowRight' ? 1 : -1)];
      if (!next) return;
      event.preventDefault();
      word.tabIndex = -1;
      next.tabIndex = 0;
      next.focus();
    }
  });
  window.addEventListener('pagehide', stop);

  return {
    setup(options) { rate = options.rate; pauseMain = options.pauseMain; },
    changeRate() { [lineAudio, wordAudio].forEach(a => { if (a) a.playbackRate = rate(); }); },
    scriptHtml, textHtml, lineAttr, stop,
    state: () => now ? (now.word ? 'word' : 'line') : ''
  };
})();
