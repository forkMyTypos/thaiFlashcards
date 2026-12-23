(function(){
 var nav=document.getElementById('nav'),find=document.getElementById('find'),
     none=document.getElementById('nohits'),hits=document.getElementById('hits'),
     idx=null,idxTried=false;
 var NAVJ=null,KNOWN={},CoursesStore=null;
 function items(){return nav?nav.querySelectorAll('a.item'):[];}
 function base(){return document.body.dataset.root||'';}
 function read(k,d){try{var v=localStorage.getItem(k);
  return v?JSON.parse(v):d;}catch(e){return d;}}
 function write(k,v){try{localStorage.setItem(k,JSON.stringify(v));}catch(e){}}

 // ------------------------------------------ how far, in every lesson
 //
 // Dan: "I want to show what the user has studied, like 50% of the lesson."
 // A lesson's % is its words LEARNED (recalled right on two occasions a day
 // apart, the latest answer right: the engine's own label, Thai -> meaning);
 // a lighter shade behind it is the words MET. The words of each lesson come
 // from lesson-words.json (Publish), the record from the engine (Learn, below).
 // Worked out once when both arrive and again after any answer, here or in
 // another tab or the game beside this page; every menu then repaints on
 // `wb:prog`.
 var Prog=(function(){
  var LW=null,lwP=null,nvP=null,NV=null,S={},C={},due=0,started=false,tm=null,ok=false;
  function words(){
   if(!lwP)lwP=fetch(base()+'/lesson-words.json').then(function(r){if(!r.ok)throw 0;return r.json();})
    .then(function(j){LW=j||{};return LW;}).catch(function(){LW={};return LW;});
   return lwP;
  }
  function navj(){
   if(NAVJ)return Promise.resolve(NAVJ);
   if(!nvP)nvP=fetch(base()+'/nav.json').then(function(r){if(!r.ok)throw 0;return r.json();})
    .then(function(j){NV=j;return j;}).catch(function(){NV={l:[],s:[]};return NV;});
   return nvP;
  }
  // a lesson's folder (03-x, sentences/03-x, 1000-words/1-100) to its key in
  // lesson-words.json (03-x, s:03-x, k:1-100)
  function key(f){
   f=String(f||'').replace(/^\/+|\/+$/g,'');
   if(f.indexOf('sentences/')===0)return 's:'+f.slice(10);
   if(f.indexOf('1000-words/')===0)return 'k:'+f.slice(11);
   return f;
  }
  function compute(){
   var e=typeof Learn!=='undefined'&&Learn.engine();
   if(!e||!LW)return;
   var j=NAVJ||NV||{l:[],s:[]},k,ids={};
   S={};for(k in LW)if(LW.hasOwnProperty(k))S[k]=e.stats(LW[k]);
   // a category is every word of its lessons, each once
   (j.l||[]).forEach(function(p){if(!p[1])return;var a=ids[p[1]]||(ids[p[1]]=[]);
    a.push.apply(a,LW[p[0]]||[]);});
   (j.s||[]).forEach(function(p){if(!p[1])return;var a=ids['s:'+p[1]]||(ids['s:'+p[1]]=[]);
    a.push.apply(a,LW['s:'+p[0]]||[]);});
   C={};for(k in ids)C[k]=e.stats(ids[k]);
   due=e.dueIds().length;
   ok=true;
   try{window.dispatchEvent(new Event('wb:prog'));}catch(x){}
  }
  function soon(){clearTimeout(tm);tm=setTimeout(compute,250);}
  // The look every menu shares: a thin bar (met behind, learned in front) and
  // the learned %. Hidden until there is something to say.
  function paint(b,st){
   var t=st&&st.total,m=t?Math.round(100*st.met/t):0,l=t?Math.round(100*st.learned/t):0;
   b.hidden=!st||!t;
   if(!t)return b;
   b.querySelector('.lpm').style.width=m+'%';
   b.querySelector('.lpl').style.width=l+'%';
   b.querySelector('.lpp').textContent=l+'%';
   b.title=st.learned+' of '+t+' words learned'+(st.met>st.learned?', '+st.met+' met':'')
    +(st.due?' \u00b7 '+st.due+' to review':'');
   b.classList.toggle('done',t>0&&st.learned>=t);
   return b;
  }
  function bar(st,cls){
   var b=document.createElement('span');b.className='lpb'+(cls?' '+cls:'');
   b.innerHTML='<span class="lpt" aria-hidden="true"><i class="lpm"></i><i class="lpl"></i></span><span class="lpp"></span>';
   return paint(b,st);
  }
  return {
   start:function(){
    if(started)return;started=true;
    Promise.all([Learn.ready,words(),navj()]).then(compute);
    window.addEventListener('learn:changed',soon);
   },
   ready:function(){return ok;},
   key:key,words:words,
   ids:function(f){return LW?LW[key(f)]||null:null;},
   lesson:function(f){return S[key(f)]||null;},
   cat:function(c){return C[c]||null;},
   due:function(){return due;},
   bar:bar,paint:paint,
   // Every lesson link in the page's own lists (All lessons, a category page,
   // the sentence lessons, the 1,000-words pages) gets the same bar
   decorate:function(root){
    if(!ok)return;
    var as=(root||document).querySelectorAll('a.lesson-link,.k1bands a,.k1idx a[href]'),i;
    for(i=0;i<as.length;i++){
     var a=as[i],f='';
     try{f=new URL(a.getAttribute('href')||'',location.href).pathname;}catch(x){continue;}
     var root2='';try{root2=new URL((base()||'.')+'/',location.href).pathname;}catch(x){}
     if(root2&&f.indexOf(root2)===0)f=f.slice(root2.length);
     var st=S[key(f)];if(!st)continue;
     var b=a.querySelector(':scope > .lpb');
     if(!b){b=bar(st,a.classList.contains('lesson-link')?'lpbig':'');
      var go=a.querySelector(':scope > .go');
      if(go)a.insertBefore(b,go);else a.appendChild(b);}
     else paint(b,st);
    }
   }
  };
 })();
 window.addEventListener('wb:prog',function(){Prog.decorate();});

 // ------------------------------------------------------- collapse / show
 //
 // Dan: "It should also be toggled, collapse/show."
 //
 // One state, two controls: the button in the menu header and the burger in
 // the top bar. `body.no-lessons` is the state and was already here — the
 // burger has always set it — so this adds the control the mockup puts in the
 // header rather than a second way of being collapsed.
 var mc=document.getElementById('menu-collapse');
 if(mc)mc.addEventListener('click',function(){
  // setLessons is the one function that owns this state — it also keeps the
  // main menu's own "Show the lessons" row in step and writes the setting.
  // Declared further down this same closure, so it is hoisted and callable
  // from here; duplicating its three lines was how the two controls got out
  // of step in the first place.
  setLessons(document.body.classList.contains('no-lessons'));
 });

 // ------------------------------------------------------------- the grip
 //
 // Dan: "I think we make the side menu resizable on the x axis. Navigation is
 // a big part of what we are offering."
 //
 // `--menu` is the grid column the whole layout is built from, so setting it
 // is the whole of the resize — nothing has to be told about it. Clamped: a
 // column narrower than the buttons in it is broken, and one wider than half
 // the window is not a sidebar. Double-click puts it back to the stylesheet's
 // own value, which is the only way out of a width you cannot undo.
 var MINW=240,MAXW=560;
 function setMenuW(px,remember){
  px=Math.max(MINW,Math.min(MAXW,Math.round(px)));
  document.documentElement.style.setProperty('--menu',px+'px');
  if(remember)try{localStorage.setItem('wb.menuw',String(px));}catch(e){}
 }
 (function(){
  try{var w=parseInt(localStorage.getItem('wb.menuw'),10);
      if(w)setMenuW(w,false);}catch(e){}
  var g=document.getElementById('mgrip');
  if(!g)return;
  var from=0,at=0;
  function move(e){
   setMenuW(at+((e.touches?e.touches[0].clientX:e.clientX)-from),false);
  }
  function up(){
   document.body.classList.remove('mresize');
   document.removeEventListener('mousemove',move);
   document.removeEventListener('touchmove',move);
   document.removeEventListener('mouseup',up);
   document.removeEventListener('touchend',up);
   var now=parseInt(getComputedStyle(document.documentElement)
     .getPropertyValue('--menu'),10);
   if(now)setMenuW(now,true);
  }
  function down(e){
   // The menu is a drawer over the page on a phone, not a column beside it,
   // so there is nothing to resize and dragging would fight the scroll.
   if(window.matchMedia('(max-width:900px)').matches)return;
   from=e.touches?e.touches[0].clientX:e.clientX;
   at=document.querySelector('.menu').getBoundingClientRect().width;
   document.body.classList.add('mresize');
   document.addEventListener('mousemove',move);
   document.addEventListener('touchmove',move,{passive:true});
   document.addEventListener('mouseup',up);
   document.addEventListener('touchend',up);
   e.preventDefault();
  }
  g.addEventListener('mousedown',down);
  g.addEventListener('touchstart',down,{passive:false});
  g.addEventListener('dblclick',function(){
   document.documentElement.style.removeProperty('--menu');
   try{localStorage.removeItem('wb.menuw');}catch(e){}
  });
  // The keyboard gets it too: a control only a mouse can reach is a control
  // half the people on this site cannot use.
  g.addEventListener('keydown',function(e){
   var w=document.querySelector('.menu').getBoundingClientRect().width;
   if(e.key==='ArrowLeft'){setMenuW(w-16,true);e.preventDefault();}
   else if(e.key==='ArrowRight'){setMenuW(w+16,true);e.preventDefault();}
   else if(e.key==='Home'){document.documentElement.style
     .removeProperty('--menu');
    try{localStorage.removeItem('wb.menuw');}catch(e2){}e.preventDefault();}
  });
 })();

 // ------------------------------------- Word lessons | Sentence lessons
 // The switch at the top of the menu's categories. The page decides which side
 // it opens on (a sentence lesson opens on Sentence lessons); a press changes
 // it for this page only.
 (function(){
  var tabs=nav?nav.querySelector('.mtabs'):null;
  if(!tabs)return;
  tabs.addEventListener('click',function(e){
   var b=e.target.closest?e.target.closest('[data-side]'):null;
   if(!b)return;
   var side=b.dataset.side;
   tabs.querySelectorAll('[data-side]').forEach(function(x){
    var on=x.dataset.side===side;
    x.classList.toggle('on',on);x.setAttribute('aria-selected',on?'true':'false');});
   nav.querySelectorAll('.mlist').forEach(function(l){l.hidden=l.dataset.list!==side;});
  });
 })();

 // ------------------------------------- a category, opened where it stands
 //
 // Dan: "being able to expand the categories with a fixed size div, like 10em
 // or something with a navigation of : <1234>. It would avoid the double
 // scroll bars."
 //
 // A fixed number of rows and a page turn, rather than a nested scroller. The
 // rows come from search.json — which the search box already fetches — so no
 // page carries four hundred lesson links and a category nobody opens costs
 // nothing at all.
 var PAGE=6;
 // The rows come from menu.json (titles and places, small) and, until that
 // arrives or if it cannot, from search.json.
 var mnu=null,mnuTried=false;
 function loadMenu(){
  if(mnuTried)return;mnuTried=true;
  fetch(base()+'/menu.json').then(function(r){if(!r.ok)throw 0;return r.json();})
   .then(function(j){mnu=j;window.dispatchEvent(new Event('wb:index'));})
   .catch(function(){loadIndex();});
 }
 function catRows(folder){
  var src=mnu||idx;
  if(!src||!src.lessons)return null;
  // the Sentences row lists the lessons that have sentence pages, and a
  // category on the Sentence lessons side lists its own
  if(folder==='sentences')return src.sentences||[];
  if(folder.indexOf('s:')===0){
   var c=folder.slice(2),S=src.sentences||[],o=[],k;
   for(k=0;k<S.length;k++)if(S[k].cat===c)o.push(S[k]);
   return o;
  }
  var out=[],i;
  for(i=0;i<src.lessons.length;i++)
   if(src.lessons[i].cat===folder)out.push(src.lessons[i]);
  return out;
 }
 function drawCat(wrap,page){
  var folder=wrap.dataset.cat,box=wrap.querySelector('.catbox'),
      rows=catRows(folder);
  if(!box)return;
  box.innerHTML='';
  if(!rows){box.appendChild(el('div','catnav','Loading…'));return;}
  var pages=Math.max(1,Math.ceil(rows.length/PAGE));
  // Which lesson this page is, taken from the address rather than from a new
  // attribute on every page: the folder IS the identity on this site.
  var here=location.pathname.replace(/\/$/,'').split('/').pop();
  if(page===undefined||page===null){
   // Opened for the first time on lesson forty-one of sixty-eight, page one
   // is the wrong page: it shows you six lessons you are nowhere near and
   // makes you turn seven pages to find yourself. So it opens where you ARE,
   // and only remembers a page once you have turned one yourself.
   var mineIx=-1,m;
   for(m=0;m<rows.length;m++)if(isHere(rows[m].folder)){mineIx=m;break;}
   page=mineIx<0?0:Math.floor(mineIx/PAGE);
  }
  page=Math.max(0,Math.min(pages-1,page||0));
  wrap.dataset.page=String(page);
  // A category that fits on one page is as tall as its rows: the fixed
  // height is for page turns, and three lessons in a box for six left a gap.
  var pg=el('div','catpage'+(pages===1?' fit':'')),i;
  for(i=page*PAGE;i<Math.min(rows.length,(page+1)*PAGE);i++){
   var l=rows[i],a=document.createElement('a');
   a.className='item seq'+(isHere(l.folder)?' on':'');
   a.href=base()+'/'+l.folder+'/';
   a.title=l.title;
   a.appendChild(el('span','t',l.title));
   // how far: the bar and the learned % (Prog), the same in every menu
   a.appendChild(Prog.bar(Prog.lesson(l.folder)));
   pg.appendChild(a);
  }
  box.appendChild(pg);
  var nav=el('div','catnav');
  if(pages>1){
   nav.appendChild(pbtn('‹',page-1,page===0,wrap));
   // A window of five numbers, not sixteen: a category of ninety-four
   // lessons has sixteen pages, and sixteen numbers in a column this wide
   // wrap into a block of their own and stop being a control.
   var lo=Math.max(0,Math.min(page-2,pages-5)),hi=Math.min(pages,lo+5),j;
   if(lo>0)nav.appendChild(el('span','gap','…'));
   for(j=lo;j<hi;j++)nav.appendChild(pbtn(String(j+1),j,false,wrap,j===page));
   if(hi<pages)nav.appendChild(el('span','gap','…'));
   nav.appendChild(pbtn('›',page+1,page===pages-1,wrap));
  }
  var all=document.createElement('a');
  all.className='all';
  all.href=base()+'/'+(folder.indexOf('s:')===0?'sentences/'+folder.slice(2):folder)+'/';
  all.textContent='Open page →';
  nav.appendChild(all);
  box.appendChild(nav);
 }
 // A folder can be two deep (sentences/03-lesson-1), so "here" is matched
 // against the end of the address, not only its last part.
 function isHere(folder){
  return location.pathname.replace(/index\.html$/,'').replace(/\/$/,'')
   .slice(-(folder.length+1))==='/'+folder;
 }
 // How far the reader has got in a lesson: an empty ring, a part one, a
 // filled one. Read from their own progress (KNOWN, words known per lesson).
 // Kept for the menus outside this file's lists; the bars (Prog.bar) took
 // its place in every list here.
 function ring(k,w){
  var r=document.createElement('span');
  r.className='rg'+(w&&k>=w?' done':k?' part':'');
  r.setAttribute('aria-hidden','true');
  if(k)r.title=k+' of '+(w||'?')+' words known';
  return r;
 }
 function el(tag,cls,text){
  var e=document.createElement(tag);e.className=cls;
  if(text!==undefined)e.textContent=text;return e;
 }
 function pbtn(label,to,off,wrap,on){
  var b=document.createElement('button');
  b.type='button';b.className=on?'on':'';b.textContent=label;
  if(off)b.disabled=true;
  else b.addEventListener('click',function(){drawCat(wrap,to);});
  return b;
 }
 (function(){
  var wraps=nav?nav.querySelectorAll('.catwrap'):[];
  function openOne(wrap,on){
   var box=wrap.querySelector('.catbox'),x=wrap.querySelector('.catx');
   box.hidden=!on;
   var al=wrap.querySelector('.catalso');if(al)al.hidden=!on;
   x.textContent='\u203a';
   x.classList.toggle('open',!!on);
   x.setAttribute('aria-expanded',on?'true':'false');
   if(!on)return;
   // undefined, not 0: "no page chosen yet" is what makes it open where the
   // reader is. A page they turned to themselves is kept on the element.
   var at=wrap.dataset.page===undefined?undefined:+wrap.dataset.page;
   if(!mnu)loadMenu();
   drawCat(wrap,at);
  }
  for(var i=0;i<wraps.length;i++)(function(wrap){
   wrap.querySelector('.catx').addEventListener('click',function(e){
    e.preventDefault();e.stopPropagation();
    openOne(wrap,wrap.querySelector('.catbox').hidden);
   });
  })(wraps[i]);
  // Dan: "the categories should collapse/open, with collapse being the
  // default." Every category starts shut, except the one holding the lesson
  // you are on, which opens at your lesson. (Categories used to reopen from a
  // remembered list, wb.catopen; that is gone.)
  var cn=document.querySelector('.menu .wsub[data-cname]'),
      cname=cn?cn.getAttribute('data-cname'):'',
      sideS=document.body.dataset.kind==='sentences',mineW=null;
  if(cname)for(var j=0;j<wraps.length;j++){
   var isS=(wraps[j].dataset.cat||'').indexOf('s:')===0;
   if(wraps[j].dataset.name===cname&&isS===sideS){mineW=wraps[j];break;}
  }
  if(mineW){openOne(mineW,true);loadMenu();}
  // a reader who opens a category a moment later should not wait for it
  setTimeout(loadMenu,400);
  // And once the index lands, whatever is open gets its real rows.
  function redraw(){
   for(var k=0;k<wraps.length;k++)
    if(!wraps[k].querySelector('.catbox').hidden)
     drawCat(wraps[k],wraps[k].dataset.page===undefined
       ?undefined:+wraps[k].dataset.page);
  }
  window.addEventListener('wb:index',redraw);
  for(var c0=0;c0<wraps.length;c0++){var x0=wraps[c0].querySelector('.catx');
   if(x0&&wraps[c0].querySelector('.catbox').hidden)x0.textContent='\u203a';}
  // Each category row: its bar and %, and how many of its words are due.
  function paintCats(){
   for(var k=0;k<wraps.length;k++){
    var w=wraps[k],a=w.querySelector('.catline a.item');if(!a)continue;
    var st=Prog.cat(w.dataset.cat),b=a.querySelector('.lpb');
    if(!b){b=Prog.bar(st,'lpcat');a.appendChild(b);}else Prog.paint(b,st);
    var d=a.querySelector('.ldue');
    if(st&&st.due){if(!d){d=el('span','ldue');a.insertBefore(d,b);}
     d.textContent=st.due+' due';d.title=st.due+' word'+(st.due===1?'':'s')+' to review';}
    else if(d)d.remove();
   }
   // the header of the list: everything due, and the way to review it
   var g=nav&&nav.querySelector('.grp'),n=Prog.due();
   if(g){var r=g.querySelector('.mrev');
    if(!r){r=document.createElement('a');r.className='mrev';
     r.href=base()+'/problems/#review';g.appendChild(r);
     r.addEventListener('click',function(){try{sessionStorage.removeItem('wb.review');}catch(x){}});}
    r.hidden=!n;
    r.textContent='Review \u00b7 '+n+' due';
    r.title='A mixed review of the words due from every lesson you have studied';}
  }
  window.addEventListener('wb:prog',function(){paintCats();redraw();});
 })();

 // --------------------------------------------- show all the categories
 // Dan: "cut the categories menu in half, and add a more/show all button".
 // The rest are in the markup, behind the button; a search, or the page of a
 // category that is among them, shows them without asking.
 var catMore=document.getElementById('catmore'),
     catMoreBtn=document.getElementById('cat-more'),catMoreOpen=false;
 try{catMoreOpen=localStorage.getItem('wb.catmore')==='1';}catch(e){}
 function paintMore(){
  if(!catMore)return;
  var q=!!(find&&find.value.trim());
  catMore.classList.toggle('open',catMoreOpen||q);
  if(catMoreBtn){
   catMoreBtn.setAttribute('aria-expanded',catMoreOpen?'true':'false');
   catMoreBtn.textContent=catMoreOpen?'Show fewer categories'
    :'Show all '+catMoreBtn.dataset.all+' categories ('+catMoreBtn.dataset.more+' more)';
  }
 }
 if(catMore){
  // where you are is never hidden behind the button
  var mine=catMore.querySelector('a.item.on');
  if(!mine){
   var cn0=document.querySelector('.menu .wsub[data-cname]');
   cn0=cn0?cn0.getAttribute('data-cname'):'';
   if(cn0){var ws=catMore.querySelectorAll('.catwrap');
    for(var q0=0;q0<ws.length;q0++)if(ws[q0].dataset.name===cn0)mine=ws[q0];}
  }
  if(mine)catMoreOpen=true;
  if(catMoreBtn)catMoreBtn.addEventListener('click',function(){
   catMoreOpen=!catMoreOpen;
   try{localStorage.setItem('wb.catmore',catMoreOpen?'1':'0');}catch(e){}
   paintMore();
  });
  paintMore();
 }

 // -------------------------------------------- favourites, recently viewed
 //
 // Both are the reader's own history, kept in their browser and never sent
 // anywhere. Printed hidden and shown only when there is something in them:
 // two dead rows are worse than no rows.
 function favs(){return read('wb.fav',[])||[];}
 function recents(){return read('wb.recent',[])||[];}
 function fill(id,list,label){
  var el=document.getElementById(id);
  if(!el)return;
  if(!list.length){el.hidden=true;return;}
  el.hidden=false;
  el.querySelector('.n').textContent=list.length;
  // The row opens the catalogue, which is the one page that can show a set
  // of lessons — rather than this column growing a list of its own again.
  el.setAttribute('href',base()+'/lessons/#'+label);
 }
 fill('m-fav',favs(),'fav');
 fill('m-recent',recents(),'recent');

 // ------------------------------------------- the course's own numbers
 //
 // "460", "Lesson 12 of 50 in Thai Food", "67." — each is a fact about the
 // whole course, so each used to be printed into every page, and publishing
 // ONE new lesson therefore changed every page on the site and sent them all
 // again. They are printed empty now and filled from nav.json, which is the
 // one small file that really does change when the course does.
 (function(){
  var marks=document.querySelectorAll('[data-fill]');
  if(!marks.length)return;
  fetch(base()+'/nav.json').then(function(r){return r.json();}).then(function(j){
   NAVJ=j;window.dispatchEvent(new Event('wb:nav'));
   // On a sentence lesson the course is the sentence half: its numbers, its
   // "Sentence lesson 2 of 9 in Beginner".
   var sent=document.body.dataset.kind==='sentences',
       L=(sent?j.s:j.l)||[],counts={},i,pos=-1,cur='',
       here=location.pathname.replace(/index\.html$/,'').replace(/\/$/,'').split('/').pop(),
       S=j.s||[],scounts={};
   for(i=0;i<S.length;i++)scounts[S[i][1]]=(scounts[S[i][1]]||0)+1;
   for(i=0;i<L.length;i++){
    counts[L[i][1]]=(counts[L[i][1]]||0)+1;
    if(L[i][0]===here){pos=i;cur=L[i][1];}
   }
   var at=0;
   if(pos>=0&&cur)for(i=0;i<=pos;i++)if(L[i][1]===cur)at++;
   for(i=0;i<marks.length;i++){
    var m=marks[i],k=m.getAttribute('data-fill');
    if(k==='all')m.textContent=(j.l||[]).length;
    else if(k.indexOf('cat:')===0)m.textContent=(sent?(function(){var c={},q;
      for(q=0;q<(j.l||[]).length;q++)c[j.l[q][1]]=(c[j.l[q][1]]||0)+1;return c;})():counts)[k.slice(4)]||'';
    else if(k.indexOf('scat:')===0)m.textContent=scounts[k.slice(5)]||'';
    else if(k==='pos')m.textContent=pos>=0?(pos+1)+'. ':'';
    else if(k==='first')m.textContent=L.length?'1. ':'';
    else if(k==='all-n')m.textContent=L.length+' lessons in all';
    else if(k==='sub'){
     var cn=m.getAttribute('data-cname');
     // "8 of 55 · Thai Conversation": one number, the one a reader can use
     var word=sent?'Sentence lesson ':'';
     m.textContent=pos<0?'':(cn&&cur
      ?word+at+' of '+counts[cur]+' \u00b7 '+cn
      :word+(pos+1)+' of '+L.length);
    }
   }
  }).catch(function(){});
 })();

 var fb=document.getElementById('fav-btn');
 if(fb&&document.body.dataset.kind==='problems'){fb.hidden=true;fb=null;}
 if(fb){
  var me=fb.dataset.folder,ttl=fb.dataset.title||me;
  var paint=function(){
   var on=favs().some(function(x){return x.folder===me;});
   fb.setAttribute('aria-pressed',on?'true':'false');
   fb.textContent=on?'♥':'♡';
   fb.title=on?'Remove from Favourites':'Keep this lesson in Favourites';
  };
  paint();
  fb.addEventListener('click',function(){
   var l=favs().filter(function(x){return x.folder!==me;});
   if(l.length===favs().length)l.unshift({folder:me,title:ttl});
   write('wb.fav',l.slice(0,100));
   paint();fill('m-fav',favs(),'fav');
  });
  // Arriving IS the visit, so it is recorded here rather than on a click
  // somewhere else — which would miss every arrival by link or by Back.
  var r=recents().filter(function(x){return x.folder!==me;});
  r.unshift({folder:me,title:ttl});
  write('wb.recent',r.slice(0,30));
  fill('m-recent',recents(),'recent');
 }

 // ----------------------------------------------------------- searching
 //
 // The lesson titles are no longer in this column — that is the whole point
 // of the launcher — so a search cannot filter the markup and find anything.
 // It shows what it found instead: the matching rows that ARE here
 // (categories, the pages under "Also") plus lessons read from search.json,
 // which was already being published for exactly this.
 function navFilter(q){
  q=(q||'').trim().toLowerCase();
  var i,a=items(),live=0;
  for(i=0;i<a.length;i++){
   // The fixed rows — All lessons, Home — are the way out of a search, so
   // they are never filtered away.
   if(a[i].classList.contains('big')||a[i].id==='m-all'){continue;}
   if(a[i].hasAttribute('data-empty'))continue;
   var t=a[i].dataset.title||'';
   var on=q?t.indexOf(q)>=0:true;
   // A row hidden because it is empty stays hidden whatever is typed.
   if(a[i].id==='m-fav'&&!favs().length)on=false;
   if(a[i].id==='m-recent'&&!recents().length)on=false;
   a[i].hidden=!on;
   if(on&&q)live++;
  }
  var g=nav?nav.querySelectorAll('[data-grp]'):[];
  for(i=0;i<g.length;i++)g[i].hidden=!!q;
  live+=lessonHits(q);
  if(none)none.hidden=!q||live>0;
  if(typeof paintMore==='function')paintMore();
  if(nav)nav.classList.toggle('q',!!q);
 }
 // Up to eight lessons, and a way to the rest. A column that answers a search
 // with four hundred rows is the thing this redesign removed.
 var CAP=8;
 function lessonHits(q){
  if(!hits)return 0;
  if(!q||!idx||!idx.lessons){hits.hidden=true;hits.innerHTML='';return 0;}
  var out=[],i,L=idx.lessons;
  for(i=0;i<L.length&&out.length<=CAP;i++){
   var t=(L[i].title||'').toLowerCase(),w=L[i].words||'';
   if(t.indexOf(q)>=0||w.indexOf(q)>=0)out.push(L[i]);
  }
  var total=0;
  for(i=0;i<L.length;i++){
   var t2=(L[i].title||'').toLowerCase(),w2=L[i].words||'';
   if(t2.indexOf(q)>=0||w2.indexOf(q)>=0)total++;
  }
  hits.innerHTML='';
  if(!total){hits.hidden=true;return 0;}
  hits.hidden=false;
  for(i=0;i<out.length&&i<CAP;i++){
   var a=document.createElement('a');
   a.className='hit';a.href=base()+'/'+out[i].folder+'/';
   a.textContent=out[i].title;
   hits.appendChild(a);
  }
  if(total>CAP){
   var m=document.createElement('a');
   m.className='hmore';
   m.href=base()+'/lessons/?q='+encodeURIComponent(q);
   m.textContent='All '+total+' matches →';
   hits.appendChild(m);
  }
  return total;
 }
 function loadIndex(){
  if(idxTried)return;idxTried=true;
  fetch(base()+'/search.json').then(function(r){return r.json();})
   .then(function(j){idx=j;navFilter(find?find.value:'');
    // An expanded category is waiting on this file for its rows. An event
    // rather than a direct call, because the two features are independent
    // and either should work with the other removed.
    window.dispatchEvent(new Event('wb:index'));}).catch(function(){});
 }
 if(find){find.addEventListener('input',function(){loadIndex();navFilter(find.value);});
          find.addEventListener('focus',loadIndex);
          find.addEventListener('keydown',function(e){
           if(e.key==='Escape'&&find.value){e.stopPropagation();
            find.value='';navFilter('');}
          });}

 // ----------------------------------------------------- the catalogue page
 //
 // Four hundred rows are already in the markup, so every filter here only
 // HIDES rows — which is why narrowing is instant and needs no request. The
 // taught words arrive from the same search.json the menu reads, on the first
 // keystroke and not before.
 (function(){
  var list=document.getElementById('clist');
  if(!list)return;
  var rows=[].slice.call(list.querySelectorAll('.lrow')),
      box=document.getElementById('cfind'),
      stat=document.getElementById('cstat'),
      empty=document.getElementById('cnone'),
      cat='',lv='',words={},tried=false;

  // A set of folders to show and the order to show them in — how Favourites
  // and Recently viewed are rendered. Empty means "no such filter"; the rows
  // are otherwise untouched, so clearing it puts the full list back.
  var keep=null;

  function apply(){
   var q=(box?box.value:'').trim().toLowerCase(),i,n=0;
   for(i=0;i<rows.length;i++){
    var r=rows[i],ok=true;
    if(keep)ok=keep.hasOwnProperty(r.dataset.folder);
    if(ok&&cat==='none')ok=r.dataset.cat==='none';
    else if(ok&&cat)ok=r.dataset.cat===cat;
    if(ok&&lv)ok=r.dataset.lv===lv;
    if(ok&&q){
     var w=words[r.dataset.folder]||'';
     ok=(r.dataset.find||'').indexOf(q)>=0||w.indexOf(q)>=0;
    }
    r.hidden=!ok;
    if(ok)n++;
   }
   if(stat)stat.textContent=(keep||cat||lv||q)
     ?n+' of '+rows.length+' lessons'
     :rows.length+' lessons';
   if(empty)empty.hidden=n>0;
  }
  function load(){
   if(tried)return;tried=true;
   fetch(base()+'/search.json').then(function(r){return r.json();})
    .then(function(j){var i,L=j.lessons||[];
     for(i=0;i<L.length;i++)words[L[i].folder]=L[i].words||'';
     apply();}).catch(function(){});
  }
  function chips(id,set){
   var host=document.getElementById(id);
   if(!host)return;
   host.addEventListener('click',function(e){
    var b=e.target.closest('.chip');
    if(!b)return;
    // Picking a category is leaving Favourites: two filters that both say
    // "only these" cannot both be on without one of them lying.
    if(id==='cchips'&&keep){keep=null;unorder();}
    var all=host.querySelectorAll('.chip'),i;
    for(i=0;i<all.length;i++)all[i].classList.toggle('on',all[i]===b);
    set(b.dataset.cat!==undefined?b.dataset.cat:b.dataset.lv);
    apply();
   });
  }
  chips('cchips',function(v){cat=v||'';});
  chips('lchips',function(v){lv=v||'';});
  if(box){box.addEventListener('input',function(){load();apply();});
          box.addEventListener('focus',load);
          box.addEventListener('keydown',function(e){
           if(e.key==='Escape'&&box.value){e.stopPropagation();
            box.value='';apply();}});}

  // Favourites and Recently viewed are shown in the order they were kept —
  // most recent first — because that order IS the information in those two
  // lists. The rows are moved rather than copied, and `unorder` puts the
  // catalogue back into course order when the filter is dropped.
  var home=rows.slice();
  function unorder(){
   for(var i=0;i<home.length;i++)list.appendChild(home[i]);
  }
  function showKept(which){
   var L=read(which==='fav'?'wb.fav':'wb.recent',[])||[],i;
   keep={};
   for(i=0;i<L.length;i++)keep[L[i].folder]=i;
   cat='';lv='';
   var h=document.getElementById('cchips'),c;
   if(h){c=h.querySelectorAll('.chip');
         for(i=0;i<c.length;i++)c[i].classList.remove('on');}
   rows.slice().sort(function(a,b){
    return (keep[a.dataset.folder]===undefined?1e9:keep[a.dataset.folder])
         - (keep[b.dataset.folder]===undefined?1e9:keep[b.dataset.folder]);})
    .forEach(function(r){if(keep.hasOwnProperty(r.dataset.folder))
     list.appendChild(r);});
   apply();
  }
  function pickCat(v){
   keep=null;unorder();cat=v;lv='';
   var h=document.getElementById('cchips');
   if(h){var c=h.querySelectorAll('.chip'),i;
         for(i=0;i<c.length;i++)
          c[i].classList.toggle('on',(c[i].dataset.cat||'')===v);}
   apply();
  }

  // What was asked for on the way in: ?q= from the menu's "All N matches",
  // and #fav / #recent / #none from the rows that have no page of their own.
  //
  // Answered on hashchange as well as on load, because this page is where
  // those rows LINK TO — and following a link to a different hash on the page
  // you are already on does not reload anything.
  function fromUrl(){
   var want=(location.hash||'').replace('#','');
   if(want==='fav'||want==='recent')showKept(want);
   else if(want==='none')pickCat('none');
   else {keep=null;unorder();apply();}
  }
  window.addEventListener('hashchange',fromUrl);
  var q=/[?&]q=([^&]*)/.exec(location.search);
  if(q&&box){box.value=decodeURIComponent(q[1].replace(/\+/g,' '));load();}
  fromUrl();
  apply();
 })();

 // ---- a card made from a saved word, for pages that are not its lesson:
 // the Problem words page, and the problem words mixed into other quizzes
 function probCard(x){
  // The lesson's own card, when the list brought it (see fullCards): every
  // detail the lesson shows — tone, Remember it by, main use, sentences,
  // Mouth & tongue — not the short version below.
  if(x.html){
   var tp=document.createElement('template');tp.innerHTML=x.html;
   var full=tp.content.querySelector('article.card');
   if(full){
    full=document.importNode(full,true);
    full.classList.add('pw');
    if(x.lesson)full.dataset.lesson=x.lesson;
    if(x.lesson){var ff=document.createElement('div');ff.className='pfrom';
     ff.appendChild(document.createTextNode('From '));
     var fl=document.createElement('a');fl.href=(document.body.dataset.root||'..')+'/'+x.lesson+'/';
     fl.textContent=(x.title||x.lesson).replace(/ in Thai:.*$/,'');ff.appendChild(fl);full.appendChild(ff);}
    return full;
   }
  }
  var a=document.createElement('article');
  a.className='card pw';
  a.dataset.wid=x.id||'';a.dataset.img=x.img||'';a.dataset.alt=(x.mean||'')+' — '+(x.word||'');
  a.dataset.ch=x.ch||(x.word||' ').slice(0,1);if(x.lesson)a.dataset.lesson=x.lesson;
  var lang=document.documentElement.lang||'';
  function div(cls,text,attr){var d=document.createElement('div');d.className=cls;if(text)d.textContent=text;
   if(attr)for(var k in attr)d.setAttribute(k,attr[k]);return d;}
  var row=div('throw');row.appendChild(div('th','' ,{lang:lang}));row.firstChild.textContent=x.word||'';
  a.appendChild(row);
  if(x.rom)a.appendChild(div('rom',x.rom));
  if(x.tone){var t=div('tone');var n=document.createElement('span');n.className='tname';n.textContent=x.tone;t.appendChild(n);a.appendChild(t);}
  a.appendChild(div('en',x.mean||''));
  if(x.snd||x.slow){var pl=div('plays');
   if(x.snd){var b1=document.createElement('button');b1.type='button';b1.dataset.play=x.snd;b1.textContent='🔊 Say it';pl.appendChild(b1);}
   if(x.slow){var b2=document.createElement('button');b2.type='button';b2.dataset.play=x.slow;b2.textContent='🐢 Slowly';pl.appendChild(b2);}
   a.appendChild(pl);}
  if(x.lesson){var f=div('pfrom');f.appendChild(document.createTextNode('From '));
   var l=document.createElement('a');l.href=(document.body.dataset.root||'..')+'/'+x.lesson+'/';
   l.textContent=(x.title||x.lesson).replace(/ in Thai:.*$/,'');f.appendChild(l);a.appendChild(f);}
  return a;
 }
 function readProblems(){try{var v=JSON.parse(localStorage.getItem('wb.problems')||'[]');
  return Object.prototype.toString.call(v)==='[object Array]'?v:[];}catch(e){return [];}}
 // ---- the whole card, not a summary of it
 //
 // Dan: "When i click on my session, I seem to lose all the details in read
 // mode." Today's session, Review and a section's Study all open the Problem
 // words page with a list of words, and probCard used to rebuild each card
 // from that list: the word, its romanization, the meaning and the sounds.
 // Everything else the lesson shows was left behind. So before going there,
 // each word's own card is copied from its lesson page and travels with it
 // (x.html). One copy of the card markup — the lesson's — rather than a
 // second renderer here that would fall behind every time the card grows.
 //
 // A lesson that cannot be fetched (offline, slow) just leaves its words on
 // the short card, and `wait` caps how long anyone stands at the menu.
 var SENTS_KEPT=10;
 function fullCards(list,wait){
  var by={},order=[];
  list.forEach(function(x){if(!x||x.html||!x.lesson)return;
   if(!by[x.lesson]){by[x.lesson]=[];order.push(x.lesson);}by[x.lesson].push(x);});
  if(!order.length)return Promise.resolve(list);
  function one(lesson){
   var url;try{url=new URL((base()||'.')+'/'+lesson+'/',location.href).href;}catch(e){return Promise.resolve();}
   return fetch(url).then(function(r){if(!r.ok)throw 0;return r.text();}).then(function(h){
    var d=new DOMParser().parseFromString(h,'text/html');
    // the card's other sentences are in the lesson's sents.json; bring them
    // in before the copy so they travel with it (or not, offline)
    return window.wbSmore.fill(d,url).catch(function(){}).then(function(){return d;});
   }).then(function(d){
    var byId={},byWord={};
    [].forEach.call(d.querySelectorAll('article.card'),function(a){
     var id=a.getAttribute('data-wid')||'',alt=a.getAttribute('data-alt')||'',cut=alt.lastIndexOf(' \u2014 ');
     if(id&&!byId[id])byId[id]=a;
     if(cut>=0){var w=alt.slice(cut+3).trim();if(w&&!byWord[w])byWord[w]=a;}
    });
    by[lesson].forEach(function(x){
     var a=(x.id&&byId[x.id])||byWord[x.word];if(!a)return;
     var c=a.cloneNode(true);
     // its moment in the lesson's video means nothing on a page with no video
     ['data-at','data-end','data-v'].forEach(function(k){c.removeAttribute(k);});
     c.removeAttribute('hidden');
     // A word's sentence slider carries every sentence it is in — 30 or 40
     // for a common word, most of a card's 60KB. A study list holds dozens
     // of cards in sessionStorage, so it keeps the first SENTS_KEPT.
     [].forEach.call(c.querySelectorAll('.sents'),function(bx){
      var live=bx.querySelectorAll('.sent').length,kept=live;
      [].forEach.call(bx.querySelectorAll('template.smore'),function(t){
       [].forEach.call(t.content.querySelectorAll('.sent'),function(st){
        if(kept>=SENTS_KEPT)st.remove();else kept++;});
       if(!t.content.querySelector('.sent'))t.remove();
      });
      bx.setAttribute('data-n',String(kept));
      var sc=bx.querySelector('.scount');if(sc)sc.textContent='1 / '+kept;
      if(kept<2)[].forEach.call(bx.querySelectorAll('[data-sdir]'),function(b){b.hidden=true;});
     });
     // addresses the lesson page wrote relative to itself
     var fix=function(el){['href','src','data-play','data-img','poster','data-src'].forEach(function(k){
      var v=el.getAttribute&&el.getAttribute(k);
      if(!v||/^(?:[a-z][a-z0-9+.-]*:|\/\/|\/|#)/i.test(v))return;
      try{el.setAttribute(k,new URL(v,url).href);}catch(e){}
     });};
     fix(c);[].forEach.call(c.querySelectorAll('*'),fix);
     [].forEach.call(c.querySelectorAll('template'),function(t){
      [].forEach.call(t.content.querySelectorAll('*'),fix);});
     x.html=c.outerHTML;
    });
   }).catch(function(){});
  }
  var work=new Promise(function(fin){
   var at=0,done=0;
   function next(){
    if(at>=order.length)return;
    one(order[at++]).then(function(){done++;if(done>=order.length)fin();else next();});
   }
   for(var k=0;k<4;k++)next();
  });
  return Promise.race([work,new Promise(function(r){setTimeout(r,wait||8000);})])
   .then(function(){return list;});
 }
 // Store a study list; if the full cards make it too big for this browser,
 // drop them from the end of the list until it fits (those words keep the
 // short card). Returns false only when even the bare list will not fit.
 function stashList(key,obj,list){
  for(;;){
   try{sessionStorage.setItem(key,JSON.stringify(obj));return true;}catch(e){}
   var withHtml=list.filter(function(x){return x&&x.html;});
   if(!withHtml.length)return false;
   withHtml.slice(Math.floor(withHtml.length/2)).forEach(function(x){delete x.html;});
  }
 }
 // ---- Review · N due: the words whose review day has come, from every lesson
 // studied, as one quiz. The Problem words page does the work: it is already a
 // lesson whose cards are made from a list, and its quiz modes are the site's
 // own. With #review it makes its cards from the due words instead.
 function reviewList(e){
  var ids=e?e.dueIds(40):[],out=[],i,w;
  for(i=0;i<ids.length;i++){w=e.word(ids[i]);if(!w||!w.th||!w.en)continue;
   out.push({id:ids[i],word:w.th,rom:w.rom||'',mean:w.en,snd:w.audio||'',slow:w.slow||'',
             img:typeof w.img==='string'?w.img:'',ch:w.ch||'',lesson:w.lesson||'',
             title:(w.lesson||'').replace(/^\d+-/,'').replace(/-/g,' ')});}
  return out;
 }
 var REVIEW=document.body.dataset.kind==='problems'&&location.hash==='#review';
 // #section: a section from My sections, its words gathered by the menu
 // (sessionStorage wb.section) and studied here like Review
 var SECTION=document.body.dataset.kind==='problems'&&location.hash==='#section';
 if(document.body.dataset.kind==='problems')window.addEventListener('hashchange',function(){
  if((location.hash==='#review')!==REVIEW||(location.hash==='#section')!==SECTION)location.reload();});
 document.addEventListener('click',function(e){
  var a=e.target.closest?e.target.closest('a.mrev'):null;if(!a)return;
  // the list is made here, from this page's engine, so the review page can
  // draw it at once; without one it makes its own and reloads
  var eng=Learn.engine();
  if(!eng){try{sessionStorage.removeItem('wb.review');}catch(x){}
   if(REVIEW){e.preventDefault();location.reload();}return;}
  var list=reviewList(eng);
  try{sessionStorage.setItem('wb.review',JSON.stringify(list));}catch(x){}
  // a new tab or window gets the short cards rather than a click that waits
  if(e.button||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey){if(REVIEW)e.preventDefault();return;}
  e.preventDefault();
  if(a.dataset.busy)return;a.dataset.busy='1';a.setAttribute('aria-busy','true');
  fullCards(list,6000).then(function(){
   stashList('wb.review',list,list);
   delete a.dataset.busy;a.removeAttribute('aria-busy');
   if(REVIEW)location.reload();else location.href=a.href;
  });
 });
 // Dan: "The problem list is a list you can add problems words to, you can
 // then study through these words." The page is built like a lesson, so it
 // reads, flips and quizzes like one; its cards come from the reader's list.
 if(document.body.dataset.kind==='problems'){
  (function(){
   var ph=document.querySelectorAll('.card'),host=ph.length?ph[0].parentNode:null;
   if(!host)return;
   for(var i=0;i<ph.length;i++)ph[i].remove();
   var list=readProblems();
   if(SECTION){
    var sx=null;try{sx=JSON.parse(sessionStorage.getItem('wb.section')||'null');}catch(x){}
    var md1=document.getElementById('modes');
    if(!sx||!sx.list||!sx.list.length){
     var e1=document.createElement('div');e1.className='pempty';
     e1.innerHTML='<h2>Open a section first</h2><p>Open one of <b>My sections</b> in the menu '
      +'and press <b>Study</b> \u2014 its words are gathered there and brought here.</p>';
     host.appendChild(e1);if(md1)md1.hidden=true;return;
    }
    var lt=document.querySelector('.slider .name .lt');if(lt)lt.textContent=sx.name;
    document.title=sx.name==='My lessons'?sx.name:sx.name+' \u00b7 My lessons';
    sx.list.forEach(function(x){host.appendChild(probCard(x));});
    var sc1=document.getElementById('scrub');if(sc1)sc1.max=String(sx.list.length);
    document.body.classList.add('reviewing','sectioning');
    setTimeout(function(){var q=document.querySelector('.modes [data-mode="'+(sx.mode==='quiz'?'quiz':'card')+'"]');if(q)q.click();},0);
    return;
   }
   if(REVIEW){
    var nt=document.querySelector('.slider .name .nt');
    if(nt)nt.innerHTML=nt.innerHTML.replace('My problem words','Review \u00b7 words due');
    document.title=document.title.replace('My problem words','Review');
    var snap=null;try{snap=JSON.parse(sessionStorage.getItem('wb.review')||'null');}catch(x){}
    if(!snap){
     // opened by its address: make the list once the engine is up, then draw it
     // (later: the engine is set up further down this script)
     setTimeout(function(){Learn.ready.then(function(eng){
      if(!eng)return;
      var rl=reviewList(eng);
      fullCards(rl,6000).then(function(){
       if(stashList('wb.review',rl,rl))location.reload();
      });
     });},0);
     list=[];
    }else list=snap;
    if(snap&&!list.length){
     var e0=document.createElement('div');e0.className='pempty';
     e0.innerHTML='<h2>Nothing to review right now</h2><p>Every word you have studied is '
      +'up to date. Each one comes back on the day you are likely to start forgetting it, '
      +'so check back tomorrow — or carry on with a new lesson.</p>';
     host.appendChild(e0);
     var md0=document.getElementById('modes');if(md0)md0.hidden=true;
     return;
    }
    if(!snap)return;
    list.forEach(function(x){host.appendChild(probCard(x));});
    var sc0=document.getElementById('scrub');if(sc0)sc0.max=String(list.length);
    document.body.classList.add('reviewing');
    // straight into the quiz: a review is answering, not reading
    setTimeout(function(){var q=document.querySelector('[data-mode="quiz"]');if(q)q.click();},0);
    return;
   }
   if(!list.length){
    var e=document.createElement('div');e.className='pempty';
    e.innerHTML='<h2>No problem words yet</h2><p>Mark a word with <b>⚑ Problem word</b> on any card, '
     +'or tick the ones you missed at the end of a quiz. They collect here, to study together — '
     +'and they turn up now and then in your other quizzes. A word leaves the list once you get it right three times in a row.</p>';
    host.appendChild(e);
    var md=document.getElementById('modes');if(md)md.hidden=true;
    return;
   }
   list.forEach(function(x){host.appendChild(probCard(x));});
   var sc=document.getElementById('scrub');if(sc)sc.max=String(list.length);
  })();
 }

 var cards=[].slice.call(document.querySelectorAll('.card')),at=0,
     prev=document.getElementById('prev'),next=document.getElementById('next'),
     count=document.getElementById('count'),scrub=document.getElementById('scrub'),
     pic=document.getElementById('pic');
 // Pictures or emoji. Read before the first card is drawn so a reader who
 // turned the pictures off never sees one flash up, and read defensively:
 // in a private window localStorage throws rather than returning nothing.
 // Three things a card can show, not two. It began as a boolean — the drawn
 // picture or the bare character — and then cards gained a visual recipe,
 // which is a third genuinely different answer: a simple drawn card rather
 // than an AI illustration. A reader who found the illustrations too much
 // (which is why the toggle exists) usually wants the simple one, not none.
 //   art    the AI picture, falling back to the drawn one
 //   simple the drawn card, even where a picture exists
 //   off    neither — just the word
 var PICMODES=['art','simple','off'];
 var picMode='art';
 try{
  var raw=localStorage.getItem('wb.pics');
  // the old boolean, read once so nobody's setting is lost in the upgrade
  if(raw==='0')picMode='off';
  else if(raw==='1')picMode='art';
  else if(PICMODES.indexOf(raw)>=0)picMode=raw;
 }catch(e){}
 var picsOff=false;      // kept for the places that only ask "any picture?"
 // WHAT A CARD SHOWS, decided once.
 //
 // Dan: "quiz/flashcard mode needs to show the users chosen art style. We will
 // include ascii art also."
 //
 // It did not, and the reason it did not is that there were two answers to the
 // same question. The reading pane worked through artwork, then the drawn
 // recipe, then the ASCII art, then the bare letter, honouring the reader's
 // Pictures setting at every step; a flashcard face asked only `data-img` and
 // showed nothing at all when there was no photograph — which on this course
 // is most words. One function now, used by both, so "the picture" means the
 // same thing in all three modes and a fourth stand-in only has to be added
 // once.
 //
 // `big` is the reading pane, which gets the figure and the lazy <img>
 // fallback; a card face gets the same contents without them.
 // The reader's own pictures, by word: Dan, "need option to allow user to
 // edit img.. add there own easily". A photo from their device, a link, or an
 // emoji; kept on the word's row in their browser, never sent anywhere.
 var MYPIC={};
 function picFrom(id,v){
  var was=MYPIC[id];
  if(was&&was.obj)try{URL.revokeObjectURL(was.url);}catch(e){}
  if(!v){delete MYPIC[id];return;}
  if(typeof Blob!=='undefined'&&v instanceof Blob){MYPIC[id]={url:URL.createObjectURL(v),obj:true};return;}
  if(typeof v==='string'&&v.indexOf('emoji:')===0){MYPIC[id]={emoji:v.slice(6)};return;}
  if(typeof v==='string'&&/^https?:\/\//.test(v)){MYPIC[id]={url:v};return;}
  delete MYPIC[id];
 }
 function pictureFor(me,big){
  var box=document.createElement(big?'figure':'div');
  if(!big)box.className='f-img';
  var ch=me.dataset.ch||'',alt=me.dataset.alt||'',
      src=(picMode==='art')?(me.dataset.img||''):'';
  // theirs first, in any picture style but "no pictures"
  var mine=MYPIC[me.dataset.wid||''];
  if(mine&&picMode!=='off'){
   if(mine.emoji){var em=document.createElement('div');em.className='nopic mine';
    em.textContent=mine.emoji;box.appendChild(em);return box;}
   src=mine.url;
  }

  function blank(){
   var v=me.querySelector('.vis'),d;
   if(picMode==='off'){
    var t=document.createElement('div');t.className='nopic';
    t.textContent=ch;return t;}
   // Three stand-ins, in the order of how much they say. A recipe is a
   // deliberate picture of the meaning; ASCII art is a deliberate picture
   // drawn a different way; and the `.vis` of a word with neither is only the
   // emoji or the first letter in a frame, so the art beats it. Both ship
   // inside the card already, so this moves markup rather than fetching.
   if(!me.dataset.vis&&me.dataset.asc){
    var a=me.querySelector('.asc');
    if(a){
     d=document.createElement('div');d.className='nopic ascii';
     // A box, then the <pre> inside it. The box is the card-shaped frame;
     // the <pre> is the drawing, sized off the box's own width so it fills
     // the frame whatever the column is doing.
     var bx=document.createElement('div');bx.className='asciibox';
     var pr=document.createElement('pre'),txt=a.textContent||'';
     pr.textContent=txt;
     // How wide and how tall the drawing is, handed to the stylesheet so it
     // can size the type to fill the frame. CSS cannot measure text; without
     // these two numbers the only option is a fixed size, which is a speck
     // for a six-column drawing and an overflow for a forty-column one.
     var ls=txt.split('\n'),wide=0,li;
     for(li=0;li<ls.length;li++)if(ls[li].length>wide)wide=ls[li].length;
     bx.style.setProperty('--cols',Math.max(1,wide));
     bx.style.setProperty('--rows',Math.max(1,ls.length));
     bx.appendChild(pr);d.appendChild(bx);return d;}
   }
   if(v&&v.firstChild){
    d=document.createElement('div');d.className='nopic drawn';
    d.innerHTML=v.innerHTML;return d;}
   var t2=document.createElement('div');t2.className='nopic';
   t2.textContent=ch;return t2;
  }

  if(src){
   var im=new Image();im.alt=alt;im.loading=big?'eager':'lazy';
   // a picture that will not load leaves the alt text sitting in the middle
   // of an empty column, which reads as a broken page rather than as a word
   // without a picture yet
   im.onerror=function(){box.innerHTML='';box.appendChild(blank());};
   im.src=src;box.appendChild(im);
  }else{box.appendChild(blank());}
  return box;
 }

 // `byUser` marks a move somebody made themselves — a button, a key, the
 // scrubber. It matters only while the video is the one leading: without it,
 // pressing → moved the card and the next tick of the video moved it straight
 // back, which reads as a broken arrow rather than as the video being in
 // charge. So a deliberate move takes the video with it.
 document.body.classList.toggle('pics-off',picMode==='off');
 function show(n,byUser){
  if(!cards.length)return;
  at=Math.max(0,Math.min(cards.length-1,n));
  // `at` is a position in the running order, not an index into the markup.
  // They are the same until somebody shuffles, and keeping them apart is what
  // lets a shuffled pass leave the page's own order alone for a crawler.
  var meIdx=(typeof order!=='undefined'&&order&&order.length)?order[at]:at;
  for(var i=0;i<cards.length;i++)cards[i].hidden=(i!==meIdx);
  // the lesson's introduction belongs to its first word only (see #about-lesson)
  document.body.classList.toggle('past-first',at>0);
  var ab=document.getElementById('about-lesson');
  if(ab&&ab.classList.contains('asked')){ab.classList.remove('asked');if(at>0)ab.open=false;}
  if(count)count.textContent=(at+1)+' / '+cards.length;
  if(prev)prev.disabled=at===0;
  if(next){
   // At the last word › carries on into the next lesson when the reader has
   // asked for that (Auto-start next lesson); otherwise it stops, and the
   // end-of-lesson bar offers the next lesson instead.
   var onward=at===cards.length-1&&autoNext&&nextLesson&&quizDone();
   next.disabled=at===cards.length-1&&!onward&&quizDone();
   next.classList.toggle('tonext',!!onward);
   next.title=onward?'Next lesson: '+nextTitle():'';
   next.setAttribute('aria-label',onward?'Next lesson':'Next word');
  }
  if(scrub){scrub.value=at+1;
   // how far along, for the phone's line-shaped scrubber (style.css)
   scrub.style.setProperty('--p',(cards.length>1?at/(cards.length-1)*100:100)+'%');}
  if(pic){
   pic.innerHTML='';
   pic.appendChild(pictureFor(cards[meIdx],true));
   picButton(pic,cards[meIdx]);
  }
  // (a review keeps its #review, so a reload is still the review)
  if(history.replaceState&&!REVIEW&&!SECTION)history.replaceState(null,'','#'+(at+1));
  if(window.wbGame){wbGame.saw(cards[meIdx],byUser);
   if(byUser&&document.body.classList.contains('mode-info'))wbGame.study('lesson',meIdx);}
  try{document.dispatchEvent(new CustomEvent('wb:card',{detail:{card:cards[meIdx]}}));}catch(e){}
  cue(byUser);
  // A new word is a new card to turn over and a new question to ask.
  if(typeof mode!=='undefined'&&mode!=='info')draw();
  paintEnd();
  warmNear();      // keep the sounds ahead of the reader loading (when Preload is on)
 }

 // ------------------------------------------------ the end of a lesson
 //
 // Dan: "when we get to the end of a lesson, we need some kind of next
 // button/option.. Or in the menu we can have 'auto change/start next
 // lesson'". Both. At the last word a bar says the lesson is done and offers
 // the next one; and with Auto-start next lesson on (☰ menu, remembered in
 // this browser), going on past the last word — ›, the → key, a swipe —
 // opens the next lesson in the same mode. The next lesson is the menu's own
 // "Next" step, so it is the course order and never a guess.
 var nextLesson=document.querySelector('.menu .where a.step.nx');
 var autoNext=false;
 try{autoNext=localStorage.getItem('wb.autonext')==='1';}catch(e){}
 var endBox=null;
 function atEnd(){return cards.length>0&&at===cards.length-1;}
 // Dan: "quiz, should only stop if all questions answered". In a quiz the
 // lesson is not over at its last card but at its last answer, so nothing
 // moves on to the next lesson before then.
 function quizDone(){
  if(typeof mode==='undefined'||mode!=='quiz')return true;
  return typeof asked!=='undefined'&&asked>=cards.length;
 }
 function nextTitle(){return nextLesson?(nextLesson.getAttribute('title')||''):'';}
 function goNext(){if(nextLesson)location.href=nextLesson.href;}
 function stepOn(){
  if(atEnd()&&autoNext&&nextLesson&&quizDone()){goNext();return;}
  // the last card of an unfinished quiz: on to the first unanswered one
  if(atEnd()&&typeof mode!=='undefined'&&mode==='quiz'&&!quizDone()){
   for(var q=0;q<cards.length;q++)if(!answered[q]){show(q,true);return;}
  }
  show(at+1,true);
 }
 function paintEnd(){
  var r=document.querySelector('.right');
  var m=(typeof mode!=='undefined')?mode:'info';
  if(!r||!atEnd()||m==='quiz'||cards.length<1){if(endBox){endBox.remove();endBox=null;}return;}
  if(!endBox){endBox=document.createElement('div');endBox.className='lend';}
  var t=nextTitle();
  endBox.innerHTML='';
  var msg=document.createElement('div');msg.className='lend-msg';
  msg.textContent=nextLesson?'That was the last word of this lesson.':'That was the last word of the last lesson.';
  endBox.appendChild(msg);
  if(nextLesson){
   var a=document.createElement('a');a.className='lend-go';a.href=nextLesson.href;
   a.innerHTML='Next lesson: <b></b> →';a.querySelector('b').textContent=t;
   endBox.appendChild(a);
   var tip=document.createElement('div');tip.className='lend-tip';
   tip.textContent=autoNext?'Auto-start is on: › or → opens it.':'Tip: ☰ Menu → Auto-start next lesson, to go straight on.';
   endBox.appendChild(tip);
  }
  r.appendChild(endBox);
 }
 if(prev)prev.onclick=function(){show(at-1,true);};
 if(next)next.onclick=function(){stepOn();};
 if(scrub)scrub.oninput=function(){show(+scrub.value-1,true);};
 document.addEventListener('keydown',function(e){
  // typing, or a slider, keeps its arrow keys; a checkbox (the menu's settings)
  // does not need them, and holding on to them left ← → dead after ticking one
  if(e.target&&/INPUT|TEXTAREA/.test(e.target.tagName)&&e.target.type!=='checkbox')return;
  if(e.key==='ArrowLeft')show(at-1,true);
  if(e.key==='ArrowRight')stepOn();
 });
 // ------------------------------------------------------ swiping
 //
 // Dan: "in mobile we should be able to navigate by swiping." A flick left is
 // the next word and a flick right is the one before, the way every card app
 // on a phone works. It has to be a deliberate flick and not a scroll: mostly
 // sideways, long enough, and quick — otherwise the learner's thumb dragging
 // the page down to read the example sentence turns the card over their head.
 // Not from the scrubber, the menus or a text box, which use sideways drags
 // themselves, nor from anything that scrolls sideways.
 (function(){
  var zone=document.querySelector('.page');
  if(!zone||cards.length<2)return;
  var sx=0,sy=0,st=0,live=false;
  function sideways(el){
   for(;el&&el!==document.body;el=el.parentElement){
    var o=getComputedStyle(el).overflowX;
    if((o==='auto'||o==='scroll')&&el.scrollWidth>el.clientWidth+2)return true;
   }
   return false;
  }
  zone.addEventListener('touchstart',function(e){
   live=false;
   if(e.touches.length!==1)return;
   var t=e.target;
   if(t.closest&&t.closest('.slider,.menu,.mainmenu,.rail,input,textarea,select,.modal,[contenteditable],iframe'))return;
   if(sideways(t))return;
   sx=e.touches[0].clientX;sy=e.touches[0].clientY;st=Date.now();live=true;
  },{passive:true});
  zone.addEventListener('touchend',function(e){
   if(!live)return;live=false;
   var t=e.changedTouches[0],dx=t.clientX-sx,dy=t.clientY-sy;
   if(Date.now()-st>700)return;
   if(Math.abs(dx)<50||Math.abs(dx)<Math.abs(dy)*1.6)return;
   if(dx<0)stepOn();else show(at-1,true);
  },{passive:true});
  zone.addEventListener('touchcancel',function(){live=false;},{passive:true});
 })();

 if(cards.length){
  var start=parseInt((location.hash||'').slice(1),10);
  show(isFinite(start)&&start>0?start-1:0);
 }
 // The reader's own version, over the published one. Applied to every card at
 // once rather than per render, because the card elements are what the
 // flashcard, the quiz and the search all read from — so one pass here means
 // an edit reaches the rest of the page without any of it knowing.
 //
 // Deferred by a tick because `Edits` is declared further down this file: the
 // `var` is hoisted, so reaching for it here reads undefined rather than
 // throwing a name error, which is a worse failure — the whole script after
 // the exception stops running and the menu never gets wired up.
 setTimeout(function(){
  if(typeof Edits==='undefined'||!Edits)return;
  Edits.load().then(function(){ if(cards.length)show(at,false); });
 },0);
 function playHit(e){
  return e.target.closest?e.target.closest('[data-play]'):null;
 }
 // ---- sounds
 //
 // "Audio seems quite slow, on the site." A button used to make a brand new
 // Audio on every press, so the clip started downloading only once it was
 // pressed, and downloaded again each time. Now one element per clip is kept:
 // the second press is instant, a press that follows a pointer arriving on
 // the button has a head start, and a reader who wants it can have the whole
 // page's sounds fetched ahead of time (menu: Preload sounds).
 var SND={},SNDN=[];
 // A clip the reader has chosen to keep on this device plays from there (see
 // "Keep sounds on this device" below) rather than from the network.
 var KEPT={};
 function abs(u){try{return new URL(u,location.href).href;}catch(e){return u;}}
 // Play a clip n times over, with a breath between. A newer play — another
 // button, the next card — cancels the rest of the run.
 var REP=0;
 function playTimes(u,n){
  var t=++REP,a=snd(u),k=0;
  function once(){
   if(t!==REP)return;
   try{a.currentTime=0;}catch(e){}
   var p=a.play();if(p&&p.catch)p.catch(function(){});
  }
  a.onended=function(){
   if(t!==REP)return;
   k++;if(k<n)setTimeout(once,650);else a.onended=null;
  };
  once();
  return a;
 }
 window.wbPlayTimes=playTimes;
 window.wbStopRepeats=function(){REP++;};
 function snd(u){
  var a=SND[u];
  if(!a){
   a=new Audio();a.preload='auto';a.src=KEPT[abs(u)]||u;SND[u]=a;SNDN.push(u);
   // a long session should not hold every clip it ever met
   if(SNDN.length>500){var old=SNDN.shift();delete SND[old];}
  }
  return a;
 }
 var preloadOn=false;
 try{preloadOn=localStorage.getItem('wb.preload')==='1';}catch(e){}
 function lean(){
  // saving data is a choice the reader made in their browser; honour it
  try{return !!(navigator.connection&&navigator.connection.saveData);}catch(e){return false;}
 }
 // Preloading, nearest first. The page's clips are queued starting at the card
 // being read (and wrapping round), not at the top of the page, so the words
 // you are about to meet are ready before the ones you have passed — and
 // moving to another card re-queues from there. Six at a time: the connection
 // is HTTP/2, and three left a long page still loading when its reader got
 // to the end of it. A clip counts as ready at `canplay`; these are a second
 // long, and waiting for `canplaythrough` only held the queue up.
 var PQ=[],PBUSY=0,PLIMIT=6,PMAX=240;
 function pump(){
  while(preloadOn&&PBUSY<PLIMIT&&PQ.length)begin(PQ.shift());
 }
 function begin(u){
  var a=snd(u);
  if(a.readyState>=3||a._w)return;
  a._w=1;PBUSY++;
  var done=false,fin=function(){if(done)return;done=true;PBUSY--;pump();};
  a.addEventListener('canplay',fin,{once:true});
  a.addEventListener('error',fin,{once:true});
  setTimeout(fin,5000);
 }
 // The page's clips, the ones nearest the card being read first.
 function nearUrls(max){
  var n=cards.length,list=[],seen={},k,j,u,card,els;
  if(!n){els=document.querySelectorAll('[data-play]');
   for(k=0;k<els.length;k++){u=els[k].dataset.play;if(u&&!seen[u]){seen[u]=1;list.push(u);}}}
  for(k=0;k<n&&list.length<max;k++){
   var pos=(at+k)%n,idx=(typeof order!=='undefined'&&order&&order.length)?order[pos]:pos;
   card=cards[idx];if(!card)continue;
   els=card.querySelectorAll('[data-play]');
   for(j=0;j<els.length;j++){u=els[j].dataset.play;if(u&&!seen[u]){seen[u]=1;list.push(u);}}
  }
  // anything playable that is not on a card (a page with no cards, or extras)
  els=document.querySelectorAll('[data-play]');
  for(k=0;k<els.length&&list.length<max;k++){u=els[k].dataset.play;if(u&&!seen[u]){seen[u]=1;list.push(u);}}
  return list;
 }
 function warm(){
  if(!preloadOn||lean())return;
  PQ=nearUrls(PMAX);pump();
 }
 var warmT=0;
 function warmNear(){
  if(!preloadOn)return;
  clearTimeout(warmT);warmT=setTimeout(warm,150);
 }
 var preBtn=document.getElementById('mm-preload');
 function paintPre(){if(preBtn)preBtn.checked=!!preloadOn;}
 if(preBtn){
  preBtn.addEventListener('change',function(){
   preloadOn=preBtn.checked;
   try{localStorage.setItem('wb.preload',preloadOn?'1':'0');}catch(e){}
   if(preloadOn)warm();
  });
  paintPre();
 }
 var anBtn=document.getElementById('mm-autonext');
 function paintAuto(){if(anBtn)anBtn.checked=!!autoNext;}
 if(anBtn){
  anBtn.addEventListener('change',function(){
   autoNext=anBtn.checked;
   try{localStorage.setItem('wb.autonext',autoNext?'1':'0');}catch(e){}
   if(cards.length)show(at);
  });
  paintAuto();
 }
 // ---- keep sounds on this device
 //
 // "Is there a way to download directly into the browser? Downloading files
 // might put people off." The clips are saved into the browser's own storage
 // (IndexedDB), not as files in Downloads, and played from there: instant,
 // and they work offline. Nothing is saved until the reader ticks the box in
 // the menu; the choice is theirs and stays in their browser.
 //   - Reading the clips needs the sound host to allow it (CORS); WordBase's
 //     Cloudflare panel has a button for that. Without it, the browser refuses
 //     the fetch and the box says so, rather than failing quietly.
 //   - The store is IndexedDB, db "wb-sounds": `clips` {u, blob} keyed by the
 //     clip's full address, `sizes` {u, size} so the total is counted without
 //     reading the sound files.
 var keepOn=false,keepRun=0,keepAll=false,KDB=null;
 try{keepOn=localStorage.getItem('wb.keep')==='1';}catch(e){}
 function kdb(){
  if(KDB)return KDB;
  KDB=new Promise(function(ok,no){
   try{
    var r=indexedDB.open('wb-sounds',1);
    r.onupgradeneeded=function(){
     var d=r.result;
     d.createObjectStore('clips',{keyPath:'u'});
     d.createObjectStore('sizes',{keyPath:'u'});
    };
    r.onsuccess=function(){ok(r.result);};
    r.onerror=function(){no(r.error||new Error('no storage'));};
    r.onblocked=function(){no(new Error('blocked'));};
   }catch(e){no(e);}
  });
  KDB.catch(function(){KDB=null;});
  return KDB;
 }
 // run fn(transaction, box) and resolve with box when the transaction is done
 function ktx(stores,mode,fn){
  return kdb().then(function(d){
   return new Promise(function(ok,no){
    var t=d.transaction(stores,mode),box={};
    fn(t,box);
    t.oncomplete=function(){ok(box);};
    t.onabort=t.onerror=function(){no(t.error||new Error('storage'));};
   });
  });
 }
 function kSaved(){
  return ktx(['sizes'],'readonly',function(t,box){
   var r=t.objectStore('sizes').getAll();
   r.onsuccess=function(){box.rows=r.result||[];};
  }).then(function(b){
   var set={},bytes=0,n=0,rows=b.rows||[];
   for(var i=0;i<rows.length;i++){set[rows[i].u]=1;bytes+=rows[i].size||0;n++;}
   return {set:set,bytes:bytes,n:n};
  });
 }
 // bring the saved clips of this page back as playable addresses
 function kLoad(urls){
  return ktx(['clips'],'readonly',function(t){
   var s=t.objectStore('clips');
   urls.forEach(function(u){
    var k=abs(u);if(KEPT[k])return;
    var r=s.get(k);
    r.onsuccess=function(){
     if(r.result&&r.result.blob){KEPT[k]=URL.createObjectURL(r.result.blob);delete SND[u];}
    };
   });
  });
 }
 var kBox=document.getElementById('keepbox'),kMsg=document.getElementById('keepmsg'),
     kBar=document.getElementById('keepbar'),kAll=document.getElementById('keep-all'),
     kClr=document.getElementById('keep-clear'),kChk=document.getElementById('mm-keep');
 function mb(b){return b>=1048576?(b/1048576).toFixed(b>=10485760?0:1)+' MB':Math.max(1,Math.round(b/1024))+' KB';}
 function kPaint(text,done,total){
  if(!kMsg)return;
  kMsg.textContent=text;
  if(kBar){
   if(total>0){kBar.hidden=false;kBar.firstElementChild.style.width=Math.min(100,Math.round(100*done/total))+'%';}
   else kBar.hidden=true;
  }
 }
 function kIdle(){
  // what is on this device, when nothing is running
  if(!kMsg)return Promise.resolve();
  keepAsk=null;if(kAll&&!keepAll)kAll.textContent='Keep every lesson';
  if(!window.indexedDB){kPaint('This browser cannot keep sounds.',0,0);return Promise.resolve();}
  return kSaved().then(function(a){
   if(kBox)kBox.hidden=!(keepOn||a.n);
   // Dan: "if I already have the audio (downloaded), the system should say
   // that" — so this page's own count comes first.
   var pg=Object.keys(kPage),have=0,i;
   for(i=0;i<pg.length;i++)if(a.set[pg[i]])have++;
   var here=pg.length?(have===pg.length?'\u2713 All '+pg.length+' sounds on this page are on this device. '
                       :have?'This page: '+have+' of '+pg.length+' sounds on this device. ':''):'';
   kPaint(a.n?here+a.n+' sound'+(a.n===1?'':'s')+' kept in all ('+mb(a.bytes)+').'
              :'Nothing kept yet.',0,0);
   if(kMsg)kMsg.classList.toggle('allhere',!!pg.length&&have===pg.length);
   if(kClr)kClr.hidden=!a.n;
  },function(){
   kPaint('This browser will not keep sounds here (private window?).',0,0);
  });
 }
 var kPage={};
 function kMark(){
  var urls=nearUrls(100000),i;
  kPage={};
  for(i=0;i<urls.length;i++)kPage[abs(urls[i])]=1;
  return urls;
 }
 function onPage(urls){return urls.filter(function(u){return kPage[abs(u)];});}
 // Save `urls` (the full list for this run), three at a time.
 function kSave(urls,what){
  var me=++keepRun,total=urls.length,done=0,bytes=0,fails=0,cursor=0,live=0,quit='',gone=0;
  if(kBox)kBox.hidden=false;
  return kSaved().then(function(a){
   var todo=[];
   for(var i=0;i<urls.length;i++){
    if(a.set[abs(urls[i])])done++;else todo.push(urls[i]);
   }
   bytes=a.bytes;
   var step=function(){kPaint('Saving '+what+': '+done+' of '+total+' · '+mb(bytes),done,total);};
   step();
   if(!todo.length){return kLoad(onPage(urls)).then(function(){
    if(me!==keepRun)return;
    return kIdle();
   });}
   return new Promise(function(finish){
    function end(){
     if(me!==keepRun){finish();return;}
     kLoad(onPage(urls)).then(function(){
      return kIdle();
     }).then(function(){
      if(me!==keepRun)return;
      if(quit)kPaint(quit,0,0);
      else kPaint(done+' of '+total+' kept on this device ('+mb(bytes)+').'
       +(gone?' '+gone+' are not on the sound server yet, so they were skipped.':''),done,total);
     }).then(finish,finish);
    }
    function next(){
     if(me!==keepRun||quit||cursor>=todo.length){if(!live)end();return;}
     var u=todo[cursor++],k=abs(u);live++;
     // `no-store`: the browser may already hold this clip from playing it,
     // stored WITHOUT the header that lets a page read it (the bucket does not
     // say Vary: Origin). Reusing that copy is refused even once the bucket
     // allows the site — which is how "0 of 12050 are kept" happened after the
     // rule was set. A fresh request carries the header.
     fetch(k,{mode:'cors',credentials:'omit',cache:'no-store'}).then(function(r){
      // a clip the course lists but the bucket does not have (not uploaded
      // yet): skipped and counted, not a reason to stop the other thousands.
      // "Could not keep more sounds (HTTP 404). 7752 of 14910 are kept."
      if(r.status===404||r.status===410){var g=new Error('gone');g.name='Gone';throw g;}
      if(!r.ok)throw new Error('HTTP '+r.status);
      return r.blob();
     }).then(function(blob){
      return ktx(['clips','sizes'],'readwrite',function(t){
       t.objectStore('clips').put({u:k,blob:blob});
       t.objectStore('sizes').put({u:k,size:blob.size});
      }).then(function(){
       if(me!==keepRun)return;
       fails=0;done++;bytes+=blob.size;
       if(kPage[k])kLoad([u]);
       step();
      });
     }).catch(function(e){
      if(me!==keepRun)return;
      var name=e&&e.name;
      if(name==='Gone'){gone++;step();}
      else if(name==='QuotaExceededError'){
       quit='This device has no more room for sounds. '+done+' of '+total+' are kept.';
      }else if(name==='TypeError'){
       // not reachable, or not allowed: the browser does not say which
       if(++fails>=4)quit=(navigator.onLine===false)
        ?'You are offline, so no more could be kept. '+done+' of '+total+' are kept.'
        :'The sound host refused. '+done+' of '+total+' are kept. If the site owner has just allowed it, reload the page and try again.';
      }else if(++fails>=6)quit='Could not keep more sounds ('+(e&&e.message||'error')+'). '+done+' of '+total+' are kept.';
     }).then(function(){live--;next();});
    }
    for(var w=0;w<3;w++)next();
   });
  },function(){
   kPaint('This browser will not keep sounds here (private window?).',0,0);
  });
 }
 function kPageRun(force){
  if(!keepOn||(lean()&&!force))return;
  var urls=kMark();
  kLoad(urls).then(function(){return kSave(urls,'this page');},function(){kIdle();});
 }
 function siteRoot(){
  var l=document.querySelector('link[rel="stylesheet"][href*="style.css"]');
  try{return new URL(l?l.getAttribute('href').replace(/style\.css.*$/,''):'./',location.href).href;}
  catch(e){return location.href;}
 }
 // The whole course is a lot of sound (tens of thousands of clips on a big
 // course), so the first press only says how much, and the second starts.
 var keepAsk=null;
 function kEvery(){
  if(keepAll){keepRun++;keepAll=false;keepAsk=null;kIdle();return;}
  if(keepAsk){
   var list=keepAsk;keepAsk=null;keepAll=true;
   if(kAll)kAll.textContent='Stop';
   kSave(list,'the whole course').then(function(){
    keepAll=false;if(kAll)kAll.textContent='Keep every lesson';
   });
   return;
  }
  var root=siteRoot();
  kMark();
  kPaint('Counting…',0,0);
  fetch(root+'sounds.json',{credentials:'omit'}).then(function(r){
   if(!r.ok)throw new Error('missing');return r.json();
  }).then(function(m){
   var list=[],i;
   for(i=0;i<(m.u||[]).length;i++){try{list.push(new URL(m.u[i],root).href);}catch(e){}}
   return kSaved().then(function(a){
    var left=0;
    for(i=0;i<list.length;i++)if(!a.set[list[i]])left++;
    if(!left){kPaint('Every sound in this course is already kept.',0,0);return;}
    var avg=a.n?a.bytes/a.n:15360;
    keepAsk=list;
    if(kAll)kAll.textContent='Yes, keep them all';
    kPaint(left.toLocaleString()+' sounds to keep, roughly '+mb(left*avg)+'. Press again to start.',0,0);
   });
  }).catch(function(){
   kPaint('The list of this course\'s sounds could not be read.',0,0);
  });
 }
 if(kChk){
  kChk.checked=keepOn;
  kChk.addEventListener('change',function(){
   keepOn=kChk.checked;
   try{localStorage.setItem('wb.keep',keepOn?'1':'0');}catch(e){}
   if(keepOn){
    try{if(navigator.storage&&navigator.storage.persist)navigator.storage.persist();}catch(e){}
    kPageRun(true);
   }else{keepRun++;kIdle();}
  });
  if(kAll)kAll.addEventListener('click',kEvery);
  if(kClr)kClr.addEventListener('click',function(){
   keepRun++;keepAll=false;keepAsk=null;if(kAll)kAll.textContent='Keep every lesson';
   ktx(['clips','sizes'],'readwrite',function(t){
    t.objectStore('clips').clear();t.objectStore('sizes').clear();
   }).then(function(){
    for(var k in KEPT){try{URL.revokeObjectURL(KEPT[k]);}catch(e){}delete KEPT[k];}
    SND={};SNDN=[];
    kIdle();
   },function(){kIdle();});
  });
 }
 // Clips this reader kept before play from here. The store is only opened when
 // the reader has ever chosen, so a page nobody asked anything of does nothing.
 var keepChosen=false;
 try{keepChosen=localStorage.getItem('wb.keep')!==null;}catch(e){}
 if(keepChosen&&window.indexedDB){
  setTimeout(function(){
   var urls=kMark();
   kLoad(urls).then(function(){kIdle();if(keepOn)kPageRun();},function(){kIdle();});
  },300);
 }
 // after the page has settled, not while it is still drawing
 setTimeout(warm,900);
 document.addEventListener('pointerover',function(e){
  var b=playHit(e);
  if(b&&b.dataset.play&&!lean())snd(b.dataset.play);
 },true);
 document.addEventListener('click',function(e){
  var b=playHit(e);
  if(!b)return;
  // It is only ever a sound. A clip that will not load should not take the
  // rest of the click down with it. In Read it, "Play it N times" repeats
  // whatever button was pressed.
  try{var ro=window.WBRead||{};
      var n=(ro.rep&&document.body.classList.contains('mode-info')&&b.closest('.info'))?(ro.n||1):1;
      playTimes(b.dataset.play,n);}catch(err){}
  if(window.wbGame)wbGame.study('audio');
 },true);

 // ‹ the sentence › under a word. Every sentence is in the markup; this
 // shows one of them and moves between them, wrapping at the ends.
 // Only the first sentence is live in the page; the others wait in a
 // <template class="smore"> (course.py, _sentence_slider) so a lesson does not
 // build ~700 hidden sentences before its first card shows. Brought in on the
 // first ‹ ›; sentsOf reads them without bringing them in (the quiz).
 //
 // On a word lesson the template is empty and says where its sentences are:
 // data-src (the lesson's sents.json) and data-k (this card's entry in it).
 // wbSmore.fill(scope) fetches each file once and puts the sentences into
 // the templates, so everything below works on them as before; offline or on
 // a missing file the card simply keeps its first sentence.
 window.wbSmore=(function(){
  var got={};
  function load(url){
   if(!got[url])got[url]=fetch(url).then(function(r){return r.ok?r.json():{};})
    .catch(function(){delete got[url];return {};});
   return got[url];
  }
  function fill(scope,base){
   var ts=[].slice.call(scope.querySelectorAll('template.smore[data-src]'));
   if(!ts.length)return Promise.resolve();
   return Promise.all(ts.map(function(t){
    var u;try{u=new URL(t.getAttribute('data-src'),base||location.href).href;}catch(e){return null;}
    return load(u).then(function(j){
     if(!t.hasAttribute('data-src'))return;
     var h=j&&j[t.getAttribute('data-k')];
     if(typeof h!=='string')return;
     t.innerHTML=h;t.removeAttribute('data-src');t.removeAttribute('data-k');
    });
   }));
  }
  return {fill:fill,load:load};
 })();
 function sentsIn(box){
  var t=box.querySelectorAll('template.smore');
  for(var i=0;i<t.length;i++)t[i].replaceWith(t[i].content);
 }
 window.wbSentsOf=function(scope){
  var out=[].slice.call(scope.querySelectorAll('.sents .sent')),
      t=scope.querySelectorAll('.sents template.smore');
  for(var i=0;i<t.length;i++)out=out.concat([].slice.call(t[i].content.querySelectorAll('.sent')));
  return out;
 };
 document.addEventListener('click',function(e){
  var b=e.target.closest?e.target.closest('.sents [data-sdir]'):null;
  if(!b)return;
  var box=b.closest('.sents');
  if(box.querySelector('template.smore[data-src]')){
   if(box.dataset.loading)return;
   box.dataset.loading='1';
   window.wbSmore.fill(box).then(function(){delete box.dataset.loading;sentStep(box,b);});
   return;
  }
  sentStep(box,b);
 });
 // start fetching as the finger or mouse goes down, not when the click lands
 document.addEventListener('pointerdown',function(e){
  var b=e.target.closest?e.target.closest('.sents [data-sdir]'):null;
  if(b)window.wbSmore.fill(b.closest('.sents'));
 },true);
 function sentStep(box,b){
  sentsIn(box);
  var all=box.querySelectorAll('.sent'),i=0,n=all.length;
  if(n<2)return;
  for(var k=0;k<n;k++)if(all[k].classList.contains('on')){i=k;break;}
  all[i].classList.remove('on');
  i=(i+(+b.dataset.sdir)+n)%n;
  all[i].classList.add('on');
  var c=box.querySelector('.scount');if(c)c.textContent=(i+1)+' / '+n;
 }

 // "about" beside the lesson's title: what the lesson is for, in a pop-up. The
 // text is in the page all the time (#about-lesson, not shown); this only
 // reveals it. It also opens when the address ends in #about-lesson.
 (function(){
  var pop=null;
  function close(){if(pop)pop.hidden=true;}
  function open(a){
   var src=document.getElementById('about-lesson');if(!src)return;
   // Reading: open the folded block where it is, on whichever card, and go to
   // it. The flashcards and the quiz hide it, so there it is a pop-up.
   if(!document.body.classList.contains('mode-card')&&!document.body.classList.contains('mode-quiz')
      &&src.tagName==='DETAILS'){
    src.classList.add('asked');src.open=true;
    try{src.scrollIntoView({behavior:'smooth',block:'nearest'});}catch(x){src.scrollIntoView();}
    return;
   }
   if(!pop){pop=document.createElement('div');pop.className='aboutpop';pop.setAttribute('role','dialog');
    pop.setAttribute('aria-label','About this lesson');document.body.appendChild(pop);}
   pop.innerHTML=src.innerHTML;pop.hidden=false;
   var sm=pop.querySelector('summary');if(sm)sm.remove();
   var r=a.getBoundingClientRect();
   pop.style.top=Math.min(r.bottom+8,window.innerHeight-pop.offsetHeight-8)+'px';
   pop.style.left=Math.max(8,Math.min(r.left,window.innerWidth-pop.offsetWidth-8))+'px';
  }
  document.addEventListener('click',function(e){
   var a=e.target.closest?e.target.closest('#aboutlink'):null;
   if(a){e.preventDefault();
    var src2=document.getElementById('about-lesson');
    if(src2&&src2.open&&src2.classList.contains('asked')&&!(pop&&!pop.hidden)){src2.open=false;src2.classList.remove('asked');return;}
    if(pop&&!pop.hidden)close();else open(a);return;}
   if(pop&&!pop.hidden&&!(e.target.closest&&e.target.closest('.aboutpop')))close();
  });
  document.addEventListener('keydown',function(e){if(e.key==='Escape')close();});
  if(location.hash==='#about-lesson'){var l=document.getElementById('aboutlink');if(l)setTimeout(function(){open(l)},50);}
 })();

 // Underlined male / female words: the other version in a pop-up. One box for
 // the whole page, placed beside whichever word is hovered, focused or tapped;
 // it stays open while the pointer is on it so its links can be followed.
 (function(){
  var box=null,tm=0,cur=null;
  function mk(){
   if(box)return box;
   box=document.createElement('div');box.className='gtipbox';box.setAttribute('role','tooltip');box.hidden=true;
   document.body.appendChild(box);
   box.addEventListener('mouseenter',function(){clearTimeout(tm)});
   box.addEventListener('mouseleave',function(){hide(150)});
   return box;
  }
  var data=null;
  function tipOf(w){
   if(data===null){try{data=JSON.parse(document.getElementById('gtips').textContent)}catch(e){data={}}}
   return data[w.getAttribute('data-gd')]||'';
  }
  function show(w){
   clearTimeout(tm);var b=mk();
   if(cur&&cur!==w)cur.classList.remove('on');
   if(cur!==w){var h=tipOf(w);if(!h)return;b.innerHTML=h;cur=w;}
   w.classList.add('on');b.hidden=false;
   var r=w.getBoundingClientRect(),bw=b.offsetWidth,bh=b.offsetHeight;
   var x=Math.max(8,Math.min(r.left+r.width/2-bw/2,window.innerWidth-bw-8));
   // above the word when there is room, so the line being read stays in view
   var y=r.top-bh-6;
   if(y<8)y=r.bottom+6;
   b.style.left=x+'px';b.style.top=y+'px';
  }
  function hide(ms){
   clearTimeout(tm);
   tm=setTimeout(function(){if(box)box.hidden=true;if(cur)cur.classList.remove('on');cur=null},ms||0);
  }
  function gw(e){return e.target&&e.target.closest?e.target.closest('.gw'):null}
  document.addEventListener('mouseover',function(e){var w=gw(e);if(w)show(w);});
  document.addEventListener('mouseout',function(e){if(gw(e))hide(150);});
  document.addEventListener('focusin',function(e){var w=gw(e);if(w)show(w);});
  document.addEventListener('focusout',function(e){if(gw(e))hide(150);});
  document.addEventListener('click',function(e){
   var w=gw(e);
   if(w){show(w);return;}
   if(box&&!box.hidden&&!(e.target.closest&&e.target.closest('.gtipbox')))hide(0);
  });
  document.addEventListener('keydown',function(e){if(e.key==='Escape')hide(0);});
  window.addEventListener('scroll',function(){hide(0)},true);
 })();

 // ♂ male | ♀ female — the other version of a sentence, in place. Under a
 // word both versions are in the markup and one is hidden; on a sentence card
 // the other version waits in a <template> and is swapped in.
 document.addEventListener('click',function(e){
  var b=e.target.closest?e.target.closest('.gsw [data-gv]'):null;
  if(!b)return;
  e.preventDefault();
  var v=b.dataset.gv,sw=b.closest('.gsw');
  sw.querySelectorAll('[data-gv]').forEach(function(x){
   var on=x.dataset.gv===v;x.classList.toggle('on',on);x.setAttribute('aria-pressed',on?'true':'false');});
  var slide=sw.closest('.sent');
  if(slide){
   var parts=slide.querySelectorAll(':scope > .stext');
   for(var i=0;i<parts.length;i++)parts[i].hidden=String(i)!==v;
   return;
  }
  var card=sw.closest('.card'),t=card?card.querySelector('template.galt'):null;
  if(!t)return;
  // the quiz and the flashcards label the version that is showing
  if(b.dataset.side)card.dataset.gnow=b.dataset.side;
  if(!card._g0){card._g0={};['.th','.rom','.en','.plays'].forEach(function(k){
   var el=card.querySelector(k);card._g0[k]=el?el.innerHTML:null;});}
  ['.th','.rom','.en','.plays'].forEach(function(k){
   var el=card.querySelector(k);if(!el)return;
   if(v==='1'){var n=t.content.querySelector(k);el.innerHTML=n?n.innerHTML:'';}
   else if(card._g0[k]!==null)el.innerHTML=card._g0[k];
  });
 });

 // Remember where the reader got to, so the front page can send them back.
 // Only a real lesson page writes it: the front page renders lesson one for
 // everyone who has not been here, and it should not thereby claim that
 // lesson one is where they left off.
 try{var mine=document.body.dataset.lesson;
     if(mine)localStorage.setItem('wb.last',mine);}catch(e){}

 // The lessons panel. The ☰ used to collapse it; the ☰ now opens the site's
 // own menu, and "Hide the lessons" in there is the one thing that puts this
 // away — on a laptop by taking its column back, on a phone by sliding the
 // drawer shut. One state, `no-lessons`, however wide the screen is.
 var scrim=document.getElementById('scrim'),
     phone=function(){return matchMedia('(max-width:900px)').matches;};
 if(scrim)scrim.onclick=function(){if(typeof setLessons==='function')
                                    setLessons(false);};
 if(nav)nav.addEventListener('click',function(e){
  if(e.target.closest&&e.target.closest('a')&&phone()
     &&typeof setLessons==='function')setLessons(false);});

 // ------------------------------------------------------- what you know
 //
 // A row per word in this browser's own IndexedDB: how often it has been put
 // in front of you, how often you got it, how long your current run is, and
 // what that adds up to. Nothing leaves the machine and nothing needs an
 // account — the course is a static site and this is the reader's own record
 // of how they are getting on with it.
 //
 // Dexie does the work when it is there. It is a proper query layer over
 // IndexedDB — indexes, a where clause, a promise that behaves — which is
 // what detailed statistics want. But it arrives from a CDN, and a course
 // whose progress quietly stops being kept because a script did not load is
 // worse than one that keeps it plainly. So the same table is also written
 // against raw IndexedDB, and whichever is available answers. One database,
 // one shape of row, either way.
 // Which days anybody studied, and how many in a row.
 //
 // Not derivable from the word rows: each one keeps only the LAST time it was
 // touched, so a month of daily practice and one long session yesterday look
 // identical. A list of dates is small, answers the question exactly, and
 // survives in localStorage where IndexedDB would be a second schema for
 // thirty bytes.
 var Days=(function(){
  var KEY='wb.days';
  function today(){var d=new Date();
   return d.getFullYear()+'-'+('0'+(d.getMonth()+1)).slice(-2)
          +'-'+('0'+d.getDate()).slice(-2);}
  function read(){try{var v=JSON.parse(localStorage.getItem(KEY)||'[]');
   return Object.prototype.toString.call(v)==='[object Array]'?v:[];}
   catch(e){return [];}}
  return {
   today:today,
   all:read,
   mark:function(){
    var days=read(),t=today();
    if(days[days.length-1]===t)return;        // already counted today
    days.push(t);
    // two years is plenty, and keeps the string short
    if(days.length>800)days=days.slice(-800);
    try{localStorage.setItem(KEY,JSON.stringify(days));}catch(e){}
   },
   // Days in a row up to today. Yesterday still counts — a streak that
   // breaks at midnight punishes somebody who studies at 11pm and then at
   // 1am, which is the same evening to everyone but a clock.
   streak:function(){
    var days=read();if(!days.length)return 0;
    var seen={},i;for(i=0;i<days.length;i++)seen[days[i]]=1;
    var d=new Date(),n=0;
    function key(x){return x.getFullYear()+'-'+('0'+(x.getMonth()+1)).slice(-2)
                           +'-'+('0'+x.getDate()).slice(-2);}
    if(!seen[key(d)])d.setDate(d.getDate()-1);   // not yet today: start at yesterday
    while(seen[key(d)]){n++;d.setDate(d.getDate()-1);}
    return n;
   }
  };
 })();

 var Progress=(function(){
  var NAME='wordbase-progress',STORE='words',engine='none';

  // --- Dexie, when the page managed to fetch it
  function viaDexie(){
   if(typeof Dexie==='undefined')return null;
   try{
    var db=new Dexie(NAME);
    // Version 1 is what the plain writer made: a store keyed by id and no
    // indexes. Saying so lets Dexie upgrade an existing one rather than
    // failing on a schema it did not expect.
    db.version(1).stores({words:'id'});
    db.version(2).stores({words:'id,state,lesson,at'});
    return {
     put:function(row){return db.words.put(row);},
     all:function(){return db.words.toArray();},
     get:function(id){return db.words.get(id);},
     clear:function(){return db.words.clear();}
    };
   }catch(e){return null;}
  }

  // --- and the one that needs nothing
  function viaRaw(){
   var ready=null;
   function open(){
    if(ready)return ready;
    ready=new Promise(function(res){
     var req;
     // No version: take the database as it stands, whatever Dexie may have
     // made of it. A store is only created when there is not one.
     try{req=indexedDB.open(NAME);}catch(e){return res(null);}
     req.onsuccess=function(e){
      var d=e.target.result;
      if(d.objectStoreNames.contains(STORE))return res(d);
      var v=d.version+1;d.close();
      var up;
      try{up=indexedDB.open(NAME,v);}catch(e2){return res(null);}
      up.onupgradeneeded=function(e2){
       var d2=e2.target.result;
       if(!d2.objectStoreNames.contains(STORE))
        d2.createObjectStore(STORE,{keyPath:'id'});
      };
      up.onsuccess=function(e2){res(e2.target.result);};
      up.onerror=function(){res(null);};
     };
     // Private windows, blocked storage, an old browser: the site keeps
     // working and the record lives only as long as the tab.
     req.onerror=function(){res(null);};
     req.onblocked=function(){res(null);};
    });
    return ready;
   }
   function store(mode){
    return open().then(function(d){
     if(!d)return null;
     try{return d.transaction(STORE,mode).objectStore(STORE);}
     catch(e){return null;}
    });
   }
   var mem={};
   return {
    put:function(row){
     mem[row.id]=row;
     return store('readwrite').then(function(st){
      if(st)try{st.put(row);}catch(e){}
      return row;
     });
    },
    all:function(){
     return store('readonly').then(function(st){
      if(!st)return Object.keys(mem).map(function(k){return mem[k];});
      return new Promise(function(res){
       var out=[],c=st.openCursor();
       c.onsuccess=function(e){
        var cur=e.target.result;
        if(cur){out.push(cur.value);cur.continue();}else res(out);
       };
       c.onerror=function(){res([]);};
      });
     });
    },
    get:function(id){
     return store('readonly').then(function(st){
      if(!st)return mem[id];
      return new Promise(function(res){
       var r=st.get(id);
       r.onsuccess=function(){res(r.result);};
       r.onerror=function(){res(undefined);};
      });
     });
    },
    clear:function(){
     mem={};
     return store('readwrite').then(function(st){
      if(st)try{st.clear();}catch(e){}
     });
    }
   };
  }

  var impl=viaDexie();
  engine=impl?'dexie':'plain';
  if(!impl)impl=viaRaw();

  return {
   engine:function(){return engine;},
   all:impl.all,
   get:impl.get,
   clear:impl.clear,
   put:function(row){return impl.put(row);},
   // Merge fields into a word's row without touching the counters. The
   // reader's own edits live on the same row their progress does — one
   // record per word, one store, no second schema to version.
   patch:function(id,fields){
    return Promise.resolve(impl.get(id)).then(function(was){
     var row=was||{id:id,seen:0,right:0,wrong:0,streak:0,best:0,
                   first:Date.now()};
     for(var k in fields)if(fields.hasOwnProperty(k))row[k]=fields[k];
     return Promise.resolve(impl.put(row)).then(function(){return row;});
    });
   },
   // One answer, folded into what is already known about the word. The
   // counts are what turn "I got it" into a statistic worth showing.
   note:function(id,right,extra){
    return Promise.resolve(impl.get(id)).then(function(was){
     var row=was||{id:id,seen:0,right:0,wrong:0,streak:0,best:0,first:Date.now()};
     row.seen=(row.seen||0)+1;
     if(right){row.right=(row.right||0)+1;row.streak=(row.streak||0)+1;}
     else{row.wrong=(row.wrong||0)+1;row.streak=0;}
     if(row.streak>(row.best||0))row.best=row.streak;
     // Two in a row is the line between "got it once" and "knows it". One
     // right answer is luck as often as it is knowledge, and a word you have
     // seen twenty times and still miss is not known however often it has
     // come up.
     var wasKnown=row.state==='known';
     row.state=row.streak>=2?'known':'learning';
     // The moment it crossed, kept once. `at` is only the LAST time a word
     // was touched, so it cannot say when something was learned — and "eleven
     // words this week" is the number a learner actually feels.
     if(row.state==='known'&&!wasKnown)row.knownAt=Date.now();
     row.at=Date.now();
     Days.mark();
     if(extra)for(var k in extra)if(extra.hasOwnProperty(k))row[k]=extra[k];
     return Promise.resolve(impl.put(row)).then(function(){return row;});
    });
   },
   // And the reader's own word on it, which outranks any count.
   say:function(id,state,extra){
    return Promise.resolve(impl.get(id)).then(function(was){
     var row=was||{id:id,seen:0,right:0,wrong:0,streak:0,best:0,first:Date.now()};
     row.state=state;row.said=state;row.at=Date.now();
     var wasKnown2=row.state==='known';
     if(state==='known'&&!row.streak)row.streak=1;
     if(state==='known'&&!wasKnown2)row.knownAt=Date.now();
     Days.mark();
     // "Not sure" is not "no" — it keeps the word out of the known pile
     // without pretending you have never met it.
     if(state==='learning'||state==='unsure')row.streak=0;
     if(extra)for(var k in extra)if(extra.hasOwnProperty(k))row[k]=extra[k];
     return Promise.resolve(impl.put(row)).then(function(){return row;});
    });
   }
  };
 })();

 // ------------------------------------------------- the learning engine
 // Dan: "I want to implement a science backed system, for repetition, like in
 // the flash the cat game, but for the whole site" and "get everything
 // 'communicating', or getting data from one place". This is that place: the
 // game's engine (learn/learn.js, the same file the game runs), on the game's
 // store (IndexedDB "ftc-learn"), so a word answered on a lesson page and the
 // same word answered in Flash the Cat are one record with one review day.
 //
 // Only retrieval moves a word: a quiz answer, "I know it" / "Not yet" on a
 // flashcard, a question in the game. Reading a card only marks it met.
 // Every change, here or in another tab or the game beside this frame, is
 // announced on window as `learn:changed` ({ids, from}), so a menu or a stats
 // panel listens rather than asks.
 //
 // `Progress` (above) still keeps its row per word: the reader's own edits and
 // notes live there, and the stats panel reads it until it moves over here.
 var Learn=(function(){
  var LEARN_V='?v=64c756a0';          // the engine's version, written in by Publish (course.py)
  var eng=null;
  var ready=new Promise(function(done){
   function make(){
    var L=window.FlashLearn;if(!L||!L.create){done(null);return;}
    try{
     var st=(L.dexieStore&&L.dexieStore('ftc-learn'))||L.lsStore('ftc.learn');
     var e=L.create({store:st,fallback:L.lsStore('ftc.learn')});
     // a store that never answers must not hold the page's answers hostage
     Promise.race([e.ready,new Promise(function(r){setTimeout(r,3000);})]).then(function(){
      return moveOld(e);
     }).then(function(){
      eng=e;
      // The store writes a moment after each answer; a page closed or left in
      // that moment must not lose it.
      var fl=function(){try{e.flush();}catch(x){}};
      window.addEventListener('pagehide',fl);
      document.addEventListener('visibilitychange',function(){if(document.hidden)fl();});
      e.onChange(function(ev){
       try{window.dispatchEvent(new CustomEvent('learn:changed',{detail:ev}));}catch(x){}});
      done(e);
     });
    }catch(x){done(null);}
   }
   if(window.FlashLearn)return make();
   var sc=document.createElement('script');
   sc.src=(base()||'.')+'/learn/learn.js'+LEARN_V;sc.async=true;
   sc.onload=make;sc.onerror=function(){done(null);};
   (document.head||document.body).appendChild(sc);
  });
  // Step 2 of the plan, once per browser: the course's record from before the
  // engine (wordbase-progress: "two right in a row = known") comes in. Known
  // words start at recall with a short stability, so their first review is
  // soon and FSRS finds their level from there; the rest are met. The old
  // database is left as it is, as a backup. `learn.moved` (not a wb. key, so
  // a backup file does not carry it to another browser) says it is done.
  function moveOld(e){
   var was=null;try{was=localStorage.getItem('learn.moved');}catch(x){}
   if(was||typeof Progress==='undefined')return Promise.resolve(null);
   return Promise.resolve(Progress.all()).then(function(rows){
    var r=e.importOld(rows||[]);
    try{localStorage.setItem('learn.moved',JSON.stringify({at:Date.now(),known:r.known,met:r.met}));}catch(x){}
    return r;
   }).catch(function(){return null;});
  }
  function when(f){return ready.then(function(e){if(!e)return null;try{return f(e);}catch(x){return null;}});}
  return {
   ready:ready,
   importOld:function(rows){return when(function(e){return e.importOld(rows);});},
   engine:function(){return eng;},
   // one answer to a question about the word: dir th | en | au | cx ...,
   // o.kind 'pick' (o.choices of them) or 'recall', o.src where it was asked
   // Saved at once rather than a moment later: on a lesson page the next
   // thing is often a link to another page. Resolves once it is written.
   answer:function(id,dir,right,o){o=o||{};
    return when(function(e){var r=e.record(id,dir,o.kind==='recall'?'recall':'pick',!!right,o);
     return e.flush().then(function(){return r;});});},
   met:function(id,word){return when(function(e){var r=e.met(id,word);return e.flush().then(function(){return r;});});},
   // {total, met, learned, pct, metPct, due ...} for a list of word ids (Thai -> meaning)
   lessonStats:function(ids){return when(function(e){return e.stats(ids);});},
   // reviews waiting now, across every lesson studied
   due:function(){return when(function(e){return e.dueSoon().now;});},
   label:function(id,dir){return when(function(e){return e.label(id,dir);});},
   // for Back up & restore
   dump:function(){return when(function(e){return e.dump();});},
   restore:function(data,how){return when(function(e){return e.restore(data,how);});}
  };
 })();
 // for the console, the tests, and any page script that wants the numbers
 window.wbLearn=Learn;
 Prog.start();
 // What the engine keeps about a word, read off its card (the game reads the
 // same things, so either of them may be the first to tell the engine).
 function learnWord(card){
  if(!card||card.classList.contains('sc'))return null;
  function txt(el){if(!el)return '';var c=el.cloneNode(true);
   c.querySelectorAll('.tm,svg,.gtip,.aidedit,button').forEach(function(x){x.remove();});
   return (c.textContent||'').replace(/\s+/g,' ').trim();}
  var th=txt(card.querySelector('.throw .th')||card.querySelector('.th')),
      en=txt(card.querySelector('.en')),
      rom=txt(card.querySelector(':scope > .rom')||card.querySelector('.rom')),
      pl=card.querySelector('.plays [data-play]'),au='';
  if(!th||!en)return null;
  try{au=pl?new URL(pl.dataset.play,location.href).href:'';}catch(e){}
  return {th:th,en:en,rom:rom,audio:au,lesson:card.dataset.lesson||document.body.dataset.lesson||''};
 }

 // What this lesson's words are called in the store. The display id is the
 // one thing a word carries that survives a rebuild of the site.
 function wordKey(card){
  return (card&&card.dataset&&card.dataset.wid)||
   ((card&&card.querySelector('.th')?card.querySelector('.th').textContent:'')
    .trim());
 }
 function cardFacts(card){
  var th=card.querySelector('.th'),en=card.querySelector('.en');
  return {word:th?th.textContent.trim():'',
          mean:en?en.textContent.trim():'',
          // a problem word asked on another page still belongs to its lesson
          lesson:card.dataset.lesson||document.body.dataset.lesson||''};
 }
 // An answer, right or wrong — the quiz's business. `q` says what was asked
 // ({kind, typed, choices}), which is what the engine needs to know: the
 // meaning picked from four is not the meaning typed from memory.
 function scored(card,right,q){
  var k=wordKey(card);if(!k)return;
  if(typeof Problems!=='undefined')Problems.answered(k,right);
  Progress.note(k,right,cardFacts(card)).then(function(row){
   if(typeof knownNow!=='undefined')knownNow[k]=row.state;
  });
  var how=quizLearn(q);
  if(how)Learn.answer(k,how.dir,right,{kind:how.kind,choices:how.choices,src:'quiz',word:learnWord(card)});
 }
 // A quiz question, as the engine sees it. Tones, romanization, word order and
 // the grammar gap are practice of something else, not this word's memory.
 function quizLearn(q){
  if(!q)return null;
  var k=q.kind,dir=null;
  if(k==='meaning'||k==='thai')dir=((k==='meaning')!==!!reversed)?'th':'en';
  else if(k==='listen')dir='au';
  else if(k==='gap')dir='cx';
  else if(k==='say')dir='en';         // meaning -> Thai, out loud: recall
  else if(k==='clip')dir='au';        // heard (in the wild), named
  if(!dir)return null;
  return {dir:dir,kind:(q.typed||!q.choices)?'recall':'pick',choices:q.choices||0};
 }
 // And what the reader says themselves, on a card.
 function remember(card,state){
  var k=wordKey(card);if(!k)return;
  Progress.say(k,state,cardFacts(card)).then(function(row){
   if(typeof knownNow!=='undefined')knownNow[k]=row.state;
  });
  // Turning a card over to check is recall with no choices. "Not sure" is not
  // a yes, so to the scheduler it is a "Not yet": the word comes back soon.
  var dir=cardDir();
  if(dir)Learn.answer(k,dir,state==='known',{kind:'recall',src:'card',word:learnWord(card)});
 }
 // What the front of a flashcard asks: the Thai (-> meaning), the meaning or
 // picture (-> Thai), the sound alone; nothing when it shows both sides' answers.
 function cardDir(){
  var f=(typeof sides!=='undefined'&&sides&&sides.front)||['word'];
  var thai=f.indexOf('word')>=0||f.indexOf('rom')>=0,mean=f.indexOf('mean')>=0||f.indexOf('image')>=0;
  if(thai&&mean)return null;
  if(thai)return 'th';
  if(mean)return 'en';
  if(f.indexOf('sound')>=0)return 'au';
  return null;
 }
 // A card shown on the reading pane or as a flashcard: met. Not while the
 // page is out of sight (Flash the Cat full screen keeps this page playing in
 // a hidden frame), and never in a quiz, where the card is the question.
 document.addEventListener('wb:card',function(e){
  var card=e.detail&&e.detail.card;if(!card)return;
  if(document.hidden||window.__ftcMute)return;
  if(typeof mode!=='undefined'&&mode!=='info'&&mode!=='card')return;
  var k=wordKey(card),w=learnWord(card);
  if(k&&w)Learn.met(k,w);
 });

 // --------------------------------------------------------- the reader's own
 // Every field on a card can be changed by the person reading it, and a word
 // can carry a note that has no equivalent in the course at all.
 //
 // It is THEIRS. Nothing is sent anywhere — there is no endpoint to send it
 // to — and it is stored on the same row their progress is, in the same local
 // database, so an edit survives a reload, a republish, and a change Dan
 // makes to that word. That last one is the deliberate part: once somebody
 // has corrected a meaning, a later publish does not quietly take it back.
 //
 // Applied to the DOM once, at load, rather than at render time. The card
 // elements are the source every other mode reads from — the flashcard copies
 // text out of them, the quiz builds its options from them, the search reads
 // them — so changing them in place means an edit reaches all of it without
 // any of it knowing this feature exists.
 // The Remember it by box says whether it has anything in it, and its button
 // says Add yours or Edit to match.
 function aidState(card){
  var a=card&&card.querySelector('.aid');if(!a)return;
  var t=a.querySelector('.aidtx'),has=!!(t&&(t.textContent||'').trim());
  a.classList.toggle('empty',!has);
  var l=a.querySelector('.aidedit span');if(l)l.textContent=has?'Edit':'Add yours';
 }
 var Edits=(function(){
  // `:scope > .rom` — the card's own line, not the opposite version's romanization
  // that sits in the male / female pop-up beside the word
  // `.aid .aidtx`: the words of the memory hook, not its "Remember it by" label
  var FIELDSEL={word:'.th',rom:':scope > .rom',pos:'.pos',mean:'.en',hook:'.aid .aidtx',ex:'.ex'};
  var cache={},on=false;

  function idOf(card){return (card&&card.dataset&&card.dataset.wid)||'';}

  function applyTo(card){
   var id=idOf(card);if(!id)return;
   var e=cache[id],k,el;
   if(e){
    for(k in FIELDSEL)if(e.f&&e.f[k]!==undefined){
     el=card.querySelector(FIELDSEL[k]);
     if(el){el.textContent=e.f[k];el.classList.add('mine');if(k==='hook')aidState(card);}
    }
   }
   // Always, even with nothing stored: turning editing on has to offer an
   // empty note on a word nobody has touched, which is most of them. Bailing
   // out above meant the box only ever appeared where it was already needed.
   noteInto(card,(e&&e.note)||'');
  }

  function noteInto(card,text){
   var box=card.querySelector('.mynote');
   if(!text&&!on){if(box)box.remove();return;}
   if(!box){
    box=document.createElement('div');
    box.className='mynote';
    card.appendChild(box);
   }
   box.textContent=text;
   box.classList.toggle('empty',!text);
  }

  function applyAll(){
   var cs=document.querySelectorAll('.card'),i;
   for(i=0;i<cs.length;i++)applyTo(cs[i]);
  }

  function load(){
   if(typeof Progress==='undefined')return Promise.resolve();
   return Promise.resolve(Progress.all()).then(function(rows){
    cache={};
    for(var i=0;i<(rows||[]).length;i++){
     var r=rows[i];
     if(r&&(r.edits||r.note))cache[r.id]={f:r.edits||{},note:r.note||''};
     if(r&&r.pic)picFrom(r.id,r.pic);
    }
    applyAll();
   }).catch(function(){});
  }

  function setField(card,k,value){
   var id=idOf(card);if(!id)return;
   var e=cache[id]||(cache[id]={f:{},note:''});
   e.f[k]=value;
   var el=card.querySelector(FIELDSEL[k]);
   if(el)el.classList.add('mine');
   if(typeof Backup!=='undefined')Backup.touched();
   Progress.patch(id,{edits:e.f,note:e.note});
  }
  function setNote(card,value){
   var id=idOf(card);if(!id)return;
   var e=cache[id]||(cache[id]={f:{},note:''});
   e.note=value;
   if(typeof Backup!=='undefined')Backup.touched();
   Progress.patch(id,{edits:e.f,note:e.note});
  }

  // Putting a word back means reloading the page for that card: the published
  // text is in the HTML the server sent and nowhere else, so it cannot be
  // restored from memory once it has been written over.
  function reset(id){
   var e=cache[id];if(!e)return Promise.resolve();
   delete cache[id];
   return Promise.resolve(Progress.patch(id,{edits:null,note:''}));
  }
  function resetAll(){
   var ids=Object.keys(cache),i,all=[];
   for(i=0;i<ids.length;i++)all.push(reset(ids[i]));
   return Promise.all(all);
  }

  return {
   load:load, applyTo:applyTo, applyAll:applyAll,
   setField:setField, setNote:setNote,
   reset:reset, resetAll:resetAll,
   count:function(){return Object.keys(cache).length;},
   list:function(){return cache;},
   editing:function(){return on;},
   setEditing:function(v){
    on=!!v;
    document.body.classList.toggle('editing',on);
    applyAll();
    return on;
   },
   fields:FIELDSEL
  };
 })();

 // ------------------------------------------------------------- the modes
 //
 // Three ways to look at one lesson. Reading keeps the two panels — the
 // picture belongs beside the word. A flashcard IS the picture and the word,
 // and a question needs the room for its options, so both of those take the
 // whole width.
 //
 // The flashcard and the quiz are the ones from inaflash.cards: the same
 // shell you drag by its bar and resize by its corner, the same 3D turn, the
 // same shuffle and reverse, the same choice of how many wrong answers.
 var modes=document.getElementById('modes'),
     right=document.querySelector('.right'),
     mode='info',fcWrap=null,quizBox=null,barEl=null,
     order=[],shuffled=false,reversed=false,wrongs=3,knownNow={},
     score=0,asked=0,answered={},sides=null;

 // Every field a card carries, and where each one lives in the markup that is
 // already on the page. One list, so the flashcard, the quiz and the chooser
 // can never disagree about what a card is made of.
 var FIELDS=[
  {k:'word',  label:'The word',       sel:'.th',  cls:'f-word'},
  {k:'rom',   label:'Romanization',   sel:':scope > .rom', cls:'f-rom'},
  // Dan: "Tone needs to be a separate thing, it will be part of the show
  // menu", and then: "We need tone in flashcard/quiz mode, wherever there is
  // Thai." It is its own element on the card now rather than a band drawn
  // inside the picture, so it is a field like any other: it can be hidden,
  // and it can be put on either side of a flashcard. `node:true` says it is
  // copied as markup — it is a drawing, and `textContent` on an <svg> is the
  // empty string.
  //
  // Listed here, next to the romanization, because this order is the order a
  // face is built in: at the end of the list the contour came out below the
  // play buttons, a long way from the word it describes.
  {k:'tone',  label:'Tone contour',   sel:'.tone', cls:'f-tone', node:true},
  {k:'pos',   label:'Part of speech', sel:'.pos', cls:'f-pos'},
  {k:'mean',  label:'English meaning',sel:'.en',  cls:'f-mean'},
  {k:'image', label:'Picture',        img:true},
  {k:'sound', label:'Sound',          snd:true},
  {k:'hook',  label:'Memory hook',    sel:'.aid .aidtx', cls:'f-hook'},
  {k:'ex',    label:'Example sentence',sel:'.ex', cls:'f-ex'}
 ];
 // Thai one side, English and the picture the other. What a vocabulary card
 // is for, and what the quiz then asks in that direction by default.
 // Thai one side, English and the picture the other — and the tone goes with
// the Thai, because หมา and ม้า are different words and a card that asks you
// to read one without it is asking the wrong question.
var SIDES_DEFAULT={front:['word','rom','tone','sound'],back:['mean','image']};

 // Info mode shows the whole card, so its chooser is a single list of what
 // is visible rather than a front and a back. It was the one mode without the
 // control at all: card and quiz both have ⚙ Show and info had nothing, so
 // the one mode you spend most of your time in was the one you could not
 // quieten down.
 //
 // It then had the control and Dan still reported it missing, twice, which was
 // fair: a gear in a four-button toolbar is not where anybody looks for a
 // setting on this page, because every other setting is in the ☰ menu. So the
 // same panel opens from "What to show" there as well — see mm-show below.
 var infoShow=null;
 // What was saved, PLUS anything that did not exist when it was saved.
 //
 // The stored value is an allow-list, so a field added to the card after a
 // reader last touched this panel is a field they never said yes to — and it
 // arrives switched off, invisibly, on every card. Tone was the first one to
 // hit that: the control was added because the tone band needed a switch, and
 // the switch would have started in the off position for everybody who had
 // ever opened the panel. `known` records which fields the reader was actually
 // offered, so a new one is new rather than refused.
 function loadInfo(){
  var all=FIELDS.map(function(f){return f.k;}),i;
  try{
   var raw=localStorage.getItem('wb.info');
   if(raw){
    var got=JSON.parse(raw);
    // the original shape: a bare array, from before `known` was recorded
    var show=got&&got.length!==undefined?got:(got&&got.show)||null;
    if(show){
     var known=(got&&got.known&&got.known.length!==undefined)?got.known:show;
     for(i=0;i<all.length;i++)
      if(known.indexOf(all[i])<0&&show.indexOf(all[i])<0)show.push(all[i]);
     return show;
    }
   }
  }catch(e){}
  return all;                                       // everything, to start
 }
 function saveInfo(){
  try{localStorage.setItem('wb.info',JSON.stringify({
   show:infoShow,
   known:FIELDS.map(function(f){return f.k;})}));}
  catch(e){}
 }
 function applyInfo(){
  for(var i=0;i<FIELDS.length;i++){
   var k=FIELDS[i].k;
   document.body.classList.toggle('hide-'+k,infoShow.indexOf(k)<0);
  }
 }

 function loadSides(){
  try{var raw=localStorage.getItem('wb.sides');
      if(raw){var got=JSON.parse(raw);
        if(got&&got.front&&got.back)return got;}}catch(e){}
  return {front:SIDES_DEFAULT.front.slice(),back:SIDES_DEFAULT.back.slice()};
 }
 function saveSides(){try{localStorage.setItem('wb.sides',JSON.stringify(sides));}
                      catch(e){}}
 sides=loadSides();
 infoShow=loadInfo();
 applyInfo();

 // The same panel as the card's, with one column instead of two.
 function infoPanel(){
  var old2=right.querySelector('.sides');if(old2){old2.remove();return;}
  var box=document.createElement('div');
  box.className='sides';
  var rows='',i;
  for(i=0;i<FIELDS.length;i++){
   var f=FIELDS[i];
   rows+='<tr><td>'+f.label+'</td><td class="c">'
    +'<input type="checkbox" data-info="1" data-k="'+f.k+'"'
    +(infoShow.indexOf(f.k)>=0?' checked':'')+'/></td></tr>';
  }
  box.innerHTML='<h3>What to show</h3>'
   +'<p>Turn off whatever you are not using. Hiding the English is how you '
   +'test yourself without leaving this view.</p>'
   +'<table><tr><th>Field</th><th>Show</th></tr>'+rows+'</table>'
   +'<div class="row"><button data-x="reset">Show everything</button>'
   +'<button class="primary" data-x="close">Done</button></div>';
  box.addEventListener('change',function(e){
   var c=e.target;if(!c.dataset||!c.dataset.info)return;
   var k=c.dataset.k,j=infoShow.indexOf(k);
   if(c.checked&&j<0)infoShow.push(k);
   if(!c.checked&&j>=0)infoShow.splice(j,1);
   saveInfo();applyInfo();
  });
  box.addEventListener('click',function(e){
   var b=e.target.closest?e.target.closest('[data-x]'):null;if(!b)return;
   if(b.dataset.x==='reset'){
    infoShow=FIELDS.map(function(f){return f.k;});
    saveInfo();applyInfo();box.remove();infoPanel();return;
   }
   box.remove();
  });
  right.appendChild(box);
 }

 // A face of a card, built from whichever fields that side is set to show.
 function noStandIn(c){var d=c.dataset||{};return !(d.img||d.vis||d.asc||d.ch);}
 function faceInto(host,card,which){
  host.innerHTML='';
  var want=sides[which]||[],n=0,i,j;
  // A sentence page's cards (class `sc`): the Thai is coloured by tone with
  // marks above each word, so it is copied as markup, not as text.
  var isS=!!(card&&card.classList&&card.classList.contains('sc'));
  host.classList.toggle('sface',isS);
  for(i=0;i<FIELDS.length;i++){
   var f=FIELDS[i];
   if(want.indexOf(f.k)<0)continue;
   // A sentence with no picture of any kind shows none — not a letter.
   if(f.img&&isS&&noStandIn(card))continue;
   if(f.img){
    // The reader's chosen art style, the same resolution the reading pane
    // uses — artwork, then the drawn recipe, then the ASCII drawing, then the
    // letter. It used to ask for `data-img` and give up, so on a course where
    // most words have no photograph yet the picture side of a flashcard was
    // simply blank.
    host.appendChild(pictureFor(card,false));n++;continue;
   }
   if(f.snd){
    // The play buttons themselves, copied over. They carry the clip's URL on
    // a data attribute and the page already listens for a click on one
    // anywhere, so a copy works exactly as the original does.
    var plays=card.querySelector('.plays');
    if(!plays)continue;
    var box=plays.cloneNode(true);
    box.className='f-snd';
    // the sound buttons only: the Read it options and the problem button
    // belong to the reading pane
    box.querySelectorAll('.ropts,.probbtn').forEach(function(x){x.remove();});
    host.appendChild(box);n++;continue;
   }
   var el=card.querySelector(f.sel);
   if(!el)continue;
   // A sentence's Thai is coloured by tone with the marks above each word,
   // so it is copied as markup; the marks go with the Tone field's tick.
   if(isS&&f.k==='word'){
    var sw=el.cloneNode(true);sw.className='f-word';
    sw.setAttribute('lang',document.documentElement.lang||'');
    if(want.indexOf('tone')<0)sw.querySelectorAll('.tm').forEach(function(x){x.remove();});
    host.appendChild(sw);n++;continue;
   }
   if(f.node){
    // A drawing, not a line of text: copied as markup, because
    // `textContent` on an <svg> is the empty string and the field would
    // silently never appear.
    var g=el.cloneNode(true);
    // ADDED to the original class, not instead of it. Replacing it dropped
    // `.tone`, so every rule that sizes the contour stopped matching and the
    // mark rendered at whatever width its box happened to be — a tone
    // contour the height of the question it belonged to.
    g.className=el.className+' '+f.cls;
    host.appendChild(g);n++;continue;
   }
   var txt=(el.textContent||'').trim();
   if(!txt)continue;
   var d=document.createElement('div');
   d.className=f.cls;
   // the tone colours travel with the word and its romanization: copied as
   // markup / class so a flashcard and a quiz show the same colours as the page
   if(f.k==='rom'&&el.querySelector('.rt'))d.innerHTML=el.innerHTML;
   else d.textContent=txt;
   if(f.k==='word'){
    var tm=(el.className||'').match(/\bt-(?:mid|low|falling|high|rising)\b/);
    if(tm)d.className+=' tc '+tm[0];
   }
   if(f.k==='word')d.setAttribute('lang',document.documentElement.lang||'');
   host.appendChild(d);n++;
  }
  if(!n){var e2=document.createElement('div');e2.className='f-empty';
         e2.textContent='Nothing on this side yet — press ⚙ to choose.';
         host.appendChild(e2);}
 }

 // ------------------------------------------------------- order and sharing
 //
 // Shuffle and reverse belong to both modes, so they live here rather than in
 // either one. `order` is a list of card indexes: shuffling moves the list,
 // never the cards, so the markup a crawler reads stays in lesson order.
 function buildOrder(){
  order=[];for(var i=0;i<cards.length;i++)order.push(i);
  if(shuffled)for(var j=order.length-1;j>0;j--){
   var k=Math.floor(Math.random()*(j+1)),t=order[j];order[j]=order[k];order[k]=t;
  }
 }
 function cardAtPos(p){return cards[order[p]]||cards[p];}

 function toggleShuffle(){
  shuffled=!shuffled;buildOrder();
  if(barEl){var b=barEl.querySelector('[data-act=shuffle]');
            if(b)b.classList.toggle('on',shuffled);}
  if(mode==='quiz')resetQuiz();
  show(0,true);
 }
 function toggleReverse(){
  reversed=!reversed;
  if(barEl){var b=barEl.querySelector('[data-act=reverse]');
            if(b)b.classList.toggle('on',reversed);}
  if(mode==='quiz')resetQuiz();
  draw();
 }

 function bar(kind){
  var b=document.createElement('div');
  b.className='mbar';
  var html='';
  // How many wrong answers, and what goes on each side, are settings for
  // the run rather than controls you reach for mid-question — so they live
  // in the panel under Reset, not up here beside it.
  if(kind==='quiz')html+='<span class="score"></span><span class="qstreak" hidden></span>';
  // Shuffle, reverse and reset sit at the right-hand end: they are what you
  // do to the whole run, not to the word in front of you.
  html+='<span class="sp"></span>'
   +'<button data-act="shuffle" title="Mix the order of the words">'
   +'⇄ Shuffle</button>'
   +'<button data-act="reverse" title="'
   +(kind==='card'?'Start on the back and turn to the front'
                  :'Ask it the other way round')+'">⇋ Reverse</button>'
   +'<button data-act="reset" title="Start again">↺ Reset</button>';
  b.innerHTML=html;
  b.querySelector('[data-act=shuffle]').classList.toggle('on',shuffled);
  b.querySelector('[data-act=reverse]').classList.toggle('on',reversed);
  b.addEventListener('click',function(e){
   var t=e.target.closest?e.target.closest('[data-act],[data-n]'):null;
   if(!t)return;t.blur();
   if(t.dataset.n){setWrongs(parseInt(t.dataset.n,10));return;}
   if(t.dataset.act==='shuffle')toggleShuffle();
   if(t.dataset.act==='reverse')toggleReverse();
   if(t.dataset.act==='sides')sidesPanel();
   if(t.dataset.act==='reset'){
    if(mode==='quiz')resetQuiz();
    show(0,true);
   }
  });
  return b;
 }

 function setWrongs(n){
  wrongs=n;
  if(quizBox)quizBox.querySelectorAll('.nbtn').forEach(function(b){
   b.classList.toggle('on',parseInt(b.dataset.n,10)===n);});
  try{localStorage.setItem('wb.wrongs',String(n));}catch(e){}
  if(!answered[at])draw();
 }
 try{var wn=parseInt(localStorage.getItem('wb.wrongs'),10);
     if(wn>=2&&wn<=5)wrongs=wn;}catch(e){}

 // ------------------------------------------------------------ the chooser
 function sidesPanel(){
  var old=right.querySelector('.sides');if(old){old.remove();return;}
  var box=document.createElement('div');
  box.className='sides';
  var rows='';
  for(var i=0;i<FIELDS.length;i++){
   var f=FIELDS[i];
   rows+='<tr><td>'+f.label+'</td>'
    +'<td class="c"><input type="checkbox" data-side="front" data-k="'+f.k+'"'
    +(sides.front.indexOf(f.k)>=0?' checked':'')+'/></td>'
    +'<td class="c"><input type="checkbox" data-side="back" data-k="'+f.k+'"'
    +(sides.back.indexOf(f.k)>=0?' checked':'')+'/></td></tr>';
  }
  box.innerHTML='<h3>What goes on each side</h3>'
   +'<p>The front is the question; the back is the answer. A field can sit on '
   +'both, or on neither.</p>'
   +'<table><tr><th>Field</th><th>Front</th><th>Back</th></tr>'+rows+'</table>'
   +'<div class="row"><button data-x="reset">Back to the usual</button>'
   +'<button class="primary" data-x="close">Done</button></div>';
  box.addEventListener('change',function(e){
   var c=e.target;if(!c.dataset||!c.dataset.side)return;
   var list=sides[c.dataset.side],k=c.dataset.k,i2=list.indexOf(k);
   if(c.checked&&i2<0)list.push(k);
   if(!c.checked&&i2>=0)list.splice(i2,1);
   saveSides();draw();
  });
  box.addEventListener('click',function(e){
   var b=e.target.closest?e.target.closest('[data-x]'):null;if(!b)return;
   if(b.dataset.x==='reset'){
    sides={front:SIDES_DEFAULT.front.slice(),back:SIDES_DEFAULT.back.slice()};
    saveSides();box.remove();draw();sidesPanel();return;
   }
   box.remove();
  });
  right.appendChild(box);
 }

 // ---------------------------------------------------------- the flashcard
 function buildCard(){
  if(fcWrap)return;
  barEl=bar('card');
  fcWrap=document.createElement('div');
  fcWrap.className='fcwrap';
  fcWrap.innerHTML='<div class="grab"><div class="fshell">'
   +'<div class="fbar"><div class="fdots"><span></span><span></span>'
   +'<span></span></div><div class="fbadge">Front</div>'
   +'<button class="fcog" data-act="sides" title="Choose what to show">'
   +'⚙ Show</button></div>'
   +'<div class="fbody"><div class="finner">'
   +'<div class="fface ffront"></div><div class="fface fback"></div>'
   +'</div></div>'
   // At the foot of the card, because that is where you are looking when you
   // have just turned it over and are deciding.
   +'<div class="fknow">'
   +'<button class="kno" data-know="learning">✗ Not yet</button>'
   +'<button class="kno" data-know="unsure">~ Not sure</button>'
   +'<button class="kno" data-know="known">✓ I know it</button>'
   +'</div>'
   +'<div class="fresize"></div></div></div>'
   +'<div class="fhint"><span>← → navigate</span>'
   +'<span>space turns it over</span>'
   +'<span>drag the bar, pull the corner</span></div>';
  right.appendChild(barEl);right.appendChild(fcWrap);

  var grab=fcWrap.querySelector('.grab'),shell=fcWrap.querySelector('.fshell'),
      inner=fcWrap.querySelector('.finner'),
      dragBar=fcWrap.querySelector('.fbar'),
      handle=fcWrap.querySelector('.fresize');
  // Put it where it was left, or in the middle of the room.
  var kept=null;try{kept=JSON.parse(localStorage.getItem('wb.fc')||'null');}
                catch(e){}
  if(kept&&typeof kept.x==='number'){
   grab.style.left=kept.x+'px';grab.style.top=kept.y+'px';
   if(kept.w)shell.style.width=kept.w+'px';
   if(kept.h)shell.style.height=kept.h+'px';
  }else{
   grab.style.left='50%';grab.style.top='24px';
   grab.style.transform='translateX(-50%)';
  }
  // keepPlace, not remember: `remember` is already how a word's state is
  // written down, and an inner function of the same name shadowed it — so
  // pressing "I know it" quietly saved the card's position instead.
  function keepPlace(){
   var r=grab.getBoundingClientRect(),p=fcWrap.getBoundingClientRect();
   try{localStorage.setItem('wb.fc',JSON.stringify({
    x:Math.round(r.left-p.left),y:Math.round(r.top-p.top),
    w:shell.offsetWidth,h:shell.offsetHeight}));}catch(e){}
  }
  // A drag must not also turn the card over, so a move of more than three
  // pixels disarms the click that follows it.
  var moved=false,resizing=false,dragging=false,x0=0,y0=0,ox=0,oy=0,
      rx=0,ry=0,rw=0,rh=0;
  function pin(){
   if(grab.style.transform){
    var r=grab.getBoundingClientRect(),p=fcWrap.getBoundingClientRect();
    grab.style.transform='';
    grab.style.left=Math.round(r.left-p.left)+'px';
    grab.style.top=Math.round(r.top-p.top)+'px';
   }
   ox=parseInt(grab.style.left,10)||0;oy=parseInt(grab.style.top,10)||0;
  }
  dragBar.addEventListener('pointerdown',function(e){
   e.preventDefault();pin();dragging=true;moved=false;x0=e.clientX;y0=e.clientY;
   try{dragBar.setPointerCapture(e.pointerId);}catch(err){}
  });
  handle.addEventListener('pointerdown',function(e){
   e.preventDefault();e.stopPropagation();resizing=true;
   rx=e.clientX;ry=e.clientY;rw=shell.offsetWidth;rh=shell.offsetHeight;
   try{handle.setPointerCapture(e.pointerId);}catch(err){}
  });
  function move(e){
   if(dragging){
    var dx=e.clientX-x0,dy=e.clientY-y0;
    if(Math.abs(dx)>3||Math.abs(dy)>3)moved=true;
    grab.style.left=(ox+dx)+'px';grab.style.top=(oy+dy)+'px';
   }
   if(resizing){
    shell.style.width=Math.max(300,rw+(e.clientX-rx))+'px';
    shell.style.height=Math.max(260,rh+(e.clientY-ry))+'px';
   }
  }
  function up(){
   if(dragging||resizing)keepPlace();
   dragging=false;resizing=false;
   setTimeout(function(){moved=false;},0);
  }
  document.addEventListener('pointermove',move);
  document.addEventListener('pointerup',up);
  document.addEventListener('pointercancel',up);
  inner.addEventListener('click',function(e){
   // A sound button is on the face; pressing it plays the word, and turning
   // the card over at the same time would hide what you just asked to hear.
   if(!playHit(e)&&!moved&&!resizing)flip();
   e.stopPropagation();});
  fcWrap.querySelector('.fcog').addEventListener('click',function(e){
   e.stopPropagation();e.target.blur();sidesPanel();
  });
  // and it must not start a drag of the bar it sits in
  fcWrap.querySelector('.fcog').addEventListener('pointerdown',function(e){
   e.stopPropagation();
  });
  fcWrap.querySelector('.fknow').addEventListener('click',function(e){
   var b=e.target.closest?e.target.closest('[data-know]'):null;
   if(!b)return;b.blur();
   remember(cardAtPos(at),b.dataset.know);
   markKnown(b.dataset.know);
   if(at<cards.length-1)show(at+1,true);
  });
  fcWrap._shell=shell;
 }

 function flip(on){
  if(mode!=='card'||!fcWrap)return;
  var shell=fcWrap._shell,
      want=(on===undefined)?!shell.classList.contains('flipped'):!!on;
  if(want&&!shell.classList.contains('flipped')&&window.wbGame)wbGame.study('flashcard');
  shell.classList.toggle('flipped',want);
  // Reverse starts you on the back, so what the badge should say is not
  // simply "flipped or not".
  var showFront=reversed?want:!want;
  fcWrap.querySelector('.fbadge').textContent=showFront?'Front':'Back';
 }

 // Put the card face up with no turn at all: kill the transition, take the
 // class off, force the browser to work out the new geometry there and then,
 // and only give the transition back afterwards.
 function faceUp(){
  if(!fcWrap)return;
  var shell=fcWrap._shell,inner=fcWrap.querySelector('.finner');
  if(!shell.classList.contains('flipped'))return flip(false);
  inner.classList.add('noturn');
  flip(false);
  void inner.offsetWidth;
  inner.classList.remove('noturn');
 }

 function markKnown(state){
  if(!fcWrap)return;
  var b=fcWrap.querySelectorAll('[data-know]'),i;
  for(i=0;i<b.length;i++)
   b[i].classList.toggle('on',b[i].dataset.know===state);
 }

 function drawCard(){
  if(!fcWrap||!cards.length)return;
  var card=cardAtPos(at);
  if(!card)return;
  faceUp();
  markKnown(knownNow[wordKey(card)]||'');
  // Reverse swaps what is written on each face, not which face you are
  // looking at — so you still start on the side facing you.
  faceInto(fcWrap.querySelector('.ffront'),card,reversed?'back':'front');
  gLabel(fcWrap.querySelector('.ffront'),card);
  faceInto(fcWrap.querySelector('.fback'),card,reversed?'front':'back');
 }

 // ♂ / ♀ on the question. Dan: "the question should be labeled either
 // male/female if applicable". A sentence and its opposite mean the same, so
 // the question says which one it is asking for; the other version is never
 // one of the options, because a pair is one card.
 var G_ICON={male:'\u2642',female:'\u2640',neutral:'\u2640\u2642'};
 function gLabel(face,card){
  if(!face||!card)return;
  var old=face.querySelector('.qg');if(old)old.remove();
  var g=card.dataset.gnow||card.dataset.g;
  if(!G_ICON[g])return;
  var words=card.dataset.gw
   ?{male:'said by men',female:'said by women',neutral:'said by women (men too, informally)'}
   :{male:'male speaker',female:'female speaker',neutral:'female speaker'};
  var el=document.createElement('div');
  el.className='qg';
  el.innerHTML='<span class="gicon g-'+g+'">'+G_ICON[g]+'</span> '+words[g];
  face.insertBefore(el,face.firstChild);
 }

 // --------------------------------------------------------------- the quiz
 function buildQuiz(){
  if(quizBox)return;
  barEl=bar('quiz');
  quizBox=document.createElement('div');
  quizBox.className='quiz';
  // Built once and left alone. Every question redraws .qbody underneath it,
  // so these keep their place and their handlers instead of being thrown
  // away and rebuilt five times a lesson.
  quizBox.innerHTML='<div class="qtools">'
   +(qstyle==='listen'?'<div class="qlisten">\uD83C\uDFA7 Listening</div>'
     :'<div class="qstyles" role="group" aria-label="Kinds of question">'
     +'<button class="nbtn" data-qs="mix" title="Every kind of question, mixed">Mixed</button>'
     +'<button class="nbtn" data-qs="classic" title="Only: what does it mean?">Classic</button></div>')
   +'<button class="nbtn qtypebtn" data-act="type" aria-pressed="false" title="Type your answer before you see the choices">\u2328 Type first</button>'
   +'<button class="nbtn qautobtn" data-act="auto" aria-pressed="false" title="Play the Thai word as soon as a question shows it">\uD83D\uDD0A Auto-play Thai</button>'
   +'<div class="qwrongs"><b>Wrong answers</b>'
   +'<button class="nbtn" data-n="2">2</button>'
   +'<button class="nbtn" data-n="3">3</button>'
   +'<button class="nbtn" data-n="4">4</button>'
   +'<button class="nbtn" data-n="5">5</button></div>'
   +'<button class="qshow" data-act="sides" title="Choose what to show">'
   +'⚙ Show</button></div><div class="qbody"></div>';
  quizBox.querySelector('.qtools').addEventListener('click',function(e){
   var t=e.target.closest?e.target.closest('[data-n],[data-act],[data-qs]'):null;
   if(!t)return;t.blur();
   if(t.dataset.n)setWrongs(parseInt(t.dataset.n,10));
   else if(t.dataset.qs){
    qstyle=t.dataset.qs;try{localStorage.setItem('wb.qstyle',qstyle);}catch(e2){}
    paintQtools();resetQuiz();show(0,true);
   }else if(t.dataset.act==='type'){
    typeFirst=!typeFirst;try{localStorage.setItem('wb.qtype',typeFirst?'1':'0');}catch(e2){}
    paintQtools();if(!answered[at])drawQuiz();
   }else if(t.dataset.act==='auto'){
    qAuto=!qAuto;try{localStorage.setItem('wb.qauto',qAuto?'1':'0');}catch(e2){}
    paintQtools();
    if(qAuto&&!answered[at]){delete autoPlayed[at];drawQuiz();}
   }else sidesPanel();
  });
  right.appendChild(barEl);right.appendChild(quizBox);
  setWrongs(wrongs);
  paintQtools();
 }
 function paintQtools(){
  if(!quizBox)return;
  quizBox.querySelectorAll('[data-qs]').forEach(function(b){b.classList.toggle('on',b.dataset.qs===qstyle);});
  var tb=quizBox.querySelector('[data-act=type]');
  if(tb){tb.classList.toggle('on',typeFirst);tb.setAttribute('aria-pressed',typeFirst?'true':'false');}
  var ab=quizBox.querySelector('[data-act=auto]');
  if(ab){ab.classList.toggle('on',qAuto);ab.setAttribute('aria-pressed',qAuto?'true':'false');}
 }

 // A fixed shuffle per question, so the options stay put when you come back
 // to a word instead of jumping under a pointer already on its way.
 function seeded(list,seed){
  var a=list.slice(),r=seed*9301+49297,i,j,t;
  for(i=a.length-1;i>0;i--){
   r=(r*9301+49297)%233280;j=Math.floor(r/233280*(i+1));
   t=a[i];a[i]=a[j];a[j]=t;
  }
  return a;
 }

 // ============================================================ quiz 2.0
 //
 // Dan's list: "need listening quiz, need to create a lot of question forms",
 // "try a sentence", "quiz needs typing mode, aswell as multiple choice",
 // "need a better way of showing right, need some small animation, something
 // to make the user feel good? Also, some sort of streak counter", and "need
 // review after finishing quiz, offer to add wrong words to problem list".
 //
 // One question per card, as before, but each card is asked in one of several
 // ways, chosen per card and kept (so coming back to a question shows the
 // same question). A question is a spec: what to show, the options, which
 // option is right, and what a typed answer may be checked against.
 //
 //   meaning  the word → what it means          (the classic quiz; ⚙ Show applies)
 //   thai     what it means → the word
 //   listen   hear it → what it means            (all of the 🎧 Listening mode)
 //   rom      the romanization → the Thai script
 //   tone     the Thai, heard → which tone
 //   gap      a sentence with the word missing → the word
 //   order    "try a sentence": the words of a sentence, mixed → in order
 //   say      "say it in Thai": the meaning → say it aloud, then hear it and
 //            say how it went (audit, 9 Dec 2026: no production beyond
 //            picking). Recorded as recall in the meaning → Thai direction.
 var qstyle='mix',typeFirst=false,qkind={},typedMiss={},autoPlayed={},
     // Dan: "with quiz mode, when the word is Thai, can we have an autoplay
     // option." Off until the reader turns it on; remembered.
     qAuto=(function(){try{return localStorage.getItem('wb.qauto')==='1';}catch(e){return false;}})(),
     qrun=0,qbest=0;
 try{qstyle=localStorage.getItem('wb.qstyle')||'mix';}catch(e){}
 try{typeFirst=localStorage.getItem('wb.qtype')==='1';}catch(e){}
 try{qrun=parseInt(localStorage.getItem('wb.qrun'),10)||0;
     qbest=parseInt(localStorage.getItem('wb.qbest'),10)||0;}catch(e){}
 var TONES=['mid','low','falling','high','rising'];
 var KLABEL={meaning:'What does it mean?',thai:'Which is the Thai?',listen:'Listen — what does it mean?',
  rom:'Which Thai word is this?',tone:'Which tone is it?',gap:'Which word fills the gap?',order:'Try a sentence: put the words in order',
  say:'Say it in Thai',clip:'Hear it in the real clip \u2014 which word is it?'};
 // A grammar lesson names its grammar words (ไม่, ไม่ได้, ไม่ใช่): its quiz asks
 // which of them fills the gap, on the example sentences as well as the words.
 var GW=(function(){try{return JSON.parse(document.body.getAttribute('data-grammar')||'[]');}catch(e){return [];}})();
 KLABEL.ggap='Which word fills the gap?';
 function gwIn(toks){for(var i=0;i<toks.length;i++)if(GW.indexOf(toks[i])>=0)return toks[i];return null;}

 // The text of an element without its tone marks: the marks are drawings,
 // and their <title> ("rising tone") is text that would end up in the answer.
 function qtxt(el){
  if(!el)return '';
  var c=el.cloneNode(true);
  c.querySelectorAll('.tm,svg,.gtip,.aidedit').forEach(function(x){x.remove();});
  return (c.textContent||'').replace(/\s+/g,' ').trim();
 }
 function cdata(card){
  if(card._qd)return card._qd;
  var isS=card.classList.contains('sc'),d={isS:isS,
   word:qtxt(card.querySelector(isS?'.th':'.throw .th')||card.querySelector('.th')),
   rom:qtxt(card.querySelector(':scope > .rom')),mean:qtxt(card.querySelector('.en')),
   snd:null,slow:null,tone:'',sents:[]};
  var ps=card.querySelectorAll('.plays [data-play]');
  if(ps[0])d.snd=ps[0].dataset.play;if(ps[1])d.slow=ps[1].dataset.play;
  var tn=card.querySelector('.tone .tname');d.tone=tn?qtxt(tn).toLowerCase():'';
  if(isS){
   var tk=[].map.call(card.querySelectorAll('.th .tw'),qtxt).filter(Boolean);
   if(tk.length)d.sents.push({toks:tk,text:d.word,tr:d.mean,snd:d.snd,rom:d.rom});
  }
  window.wbSentsOf(card).forEach(function(s){
   var st=s.querySelector('.stext:not([hidden])');if(!st)return;
   var sx=st.querySelector('.sx');if(!sx)return;
   var toks=[].map.call(sx.querySelectorAll('.tw'),qtxt).filter(Boolean);
   var tr=st.querySelector('.st'),pl=st.querySelector('[data-play]'),sr=st.querySelector('.sr');
   d.sents.push({toks:toks,text:qtxt(sx),tr:tr?qtxt(tr):'',snd:pl?pl.dataset.play:null,rom:sr?qtxt(sr):''});
  });
  card._qd=d;return d;
 }
 function kindsFor(card,meIdx){
  var d=cdata(card),k=['meaning'];
  if(cards.length>2)k.push('thai');
  if(d.snd)k.push('listen');
  if(!d.isS&&d.rom&&cards.length>2)k.push('rom');
  if(!d.isS&&TONES.indexOf(d.tone)>=0)k.push('tone');
  var i;
  for(i=0;i<d.sents.length;i++)if(!d.isS&&d.sents[i].toks.indexOf(d.word)>=0&&d.sents[i].toks.length>=3){k.push('gap');break;}
  for(i=0;i<d.sents.length;i++)if(d.sents[i].toks.length>=3&&d.sents[i].toks.length<=8&&d.sents[i].tr){k.push('order');break;}
  if(GW.length>=2&&d.isS&&d.sents[0]&&gwIn(d.sents[0].toks))k.push('ggap');
  // saying it needs a recording to check against, and a meaning to say
  if(d.snd&&d.mean)k.push('say');
  // a lesson made from a video: the word as it was said in it (audit, 9 Dec
  // 2026, "real listening"), when this card knows its moment
  // or a moment someone found in another video and accepted (the Clip
  // Finder, WordBase): the card names that video itself, in data-v
  if((document.body.dataset.yt||card.dataset.v)&&card.dataset.at&&!d.isS&&cards.length>2)k.push('clip');
  return k;
 }
 var KWEIGHT={meaning:3,thai:2,listen:2,rom:1,tone:1,gap:2,order:1,say:1,clip:2};
 function kindAt(pos,card,meIdx){
  if(qkind[pos])return qkind[pos];
  var ok=kindsFor(card,meIdx),k;
  if(qstyle==='listen')k=ok.indexOf('listen')>=0?'listen':'meaning';
  else if(qstyle==='classic'||pos===0)k='meaning';   // a mixed quiz starts gently
  else{
   var bag=[],i,j;
   // on a grammar lesson the gap is the point of the quiz
   for(i=0;i<ok.length;i++)for(j=0;j<(GW.length&&(ok[i]==='gap'||ok[i]==='ggap')?6:(KWEIGHT[ok[i]]||1));j++)bag.push(ok[i]);
   k=seeded(bag,pos*7+3)[0]||'meaning';
  }
  qkind[pos]=k;return k;
 }
 function resetQuiz(){answered={};score=0;asked=0;qkind={};typedMiss={};autoPlayed={};}

 // ---- checking a typed answer, forgivingly
 function normMean(t){
  return (t||'').toLowerCase().replace(/\[[^\]]*\]|\([^)]*\)/g,' ')
   .replace(/^(to|a|an|the)\s+/,'').replace(/[^a-z0-9\s']/g,' ').replace(/\s+/g,' ').trim();
 }
 function meanings(m){
  return (m||'').replace(/\[[^\]]*\]|\([^)]*\)/g,' ').split(/[,;\/]| or /).map(normMean).filter(Boolean);
 }
 function normRom(t){
  return (t||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase()
   .replace(/ɔ/g,'o').replace(/ɛ/g,'e').replace(/ʉ/g,'u').replace(/ə/g,'e').replace(/ŋ/g,'ng')
   .replace(/[^a-z]/g,'');
 }
 function lev(a,b){
  if(Math.abs(a.length-b.length)>2)return 9;
  var m=[],i,j;for(i=0;i<=a.length;i++){m[i]=[i];}for(j=0;j<=b.length;j++)m[0][j]=j;
  for(i=1;i<=a.length;i++)for(j=1;j<=b.length;j++)
   m[i][j]=Math.min(m[i-1][j]+1,m[i][j-1]+1,m[i-1][j-1]+(a[i-1]===b[j-1]?0:1));
  return m[a.length][b.length];
 }
 function typedRight(spec,raw){
  var t=(raw||'').trim();if(!t)return false;
  var i,c;
  if(spec.typeMean){
   var n=normMean(t),ms=meanings(spec.typeMean);
   for(i=0;i<ms.length;i++){c=ms[i];
    if(n===c||(c.length>=5&&lev(n,c)<=1)||(c.length>=9&&lev(n,c)<=2))return true;}
  }
  if(spec.typeThai){
   if(t.replace(/\s/g,'')===spec.typeThai.replace(/\s/g,''))return true;
   if(spec.typeRom&&normRom(t)&&normRom(t)===normRom(spec.typeRom))return true;
  }
  return false;
 }

 // ---- the question, as a spec
 function others(meIdx,n,seed,keyOf){
  var pool=[],i,seen={},mine=keyOf(meIdx);seen[mine]=1;
  for(i=0;i<cards.length;i++)if(i!==meIdx)pool.push(i);
  pool=seeded(pool,seed);
  var out=[];
  for(i=0;i<pool.length&&out.length<n;i++){var k=keyOf(pool[i]);if(k&&!seen[k]){seen[k]=1;out.push(pool[i]);}}
  return out;
 }
 function playBtns(snd,slow){
  var h='';
  if(snd)h+='<button type="button" class="qplay" data-play="'+esc(snd)+'" aria-label="Play it">🔊 Play</button>';
  if(slow)h+='<button type="button" class="qplay" data-play="'+esc(slow)+'" aria-label="Play it slowly">🐢 Slowly</button>';
  return h?'<div class="qplays">'+h+'</div>':'';
 }
 // Fill the gap, for a reader who can't read Thai yet. Dan: "with the missing
 // words in the sentences, we need the romanization of the words. We can't
 // read Thai atm." Each choice gets its romanization under the Thai, and the
 // sentence its romanization with the same word blanked out - only when that
 // word can be found in it; otherwise the line would give the answer away.
 // Both follow the Show choice: no romanization there, none here.
 function romShown(){var a=(sides&&sides.front||[]).concat(sides&&sides.back||[]);return a.indexOf('rom')>=0;}
 function romFirst(r){return String(r||'').split(/\s*[\/;]\s*/)[0].trim();}
 function romGapLine(srom,wrom){
  srom=String(srom||'').normalize('NFC');wrom=romFirst(wrom).normalize('NFC');
  if(!srom||!wrom)return null;
  var parts=wrom.split(/[-\s]+/).filter(Boolean).map(function(x){return x.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');});
  if(!parts.length)return null;
  // a whole word first (spaces or punctuation round it); only then one joined
  // to its neighbours by hyphens, so กับ (gàp) is not found inside กับข้าว (gàp-khâao)
  var m=null;
  ['[\\s.,!?…"“”\'‘’()]','[\\s\\-.,!?…"“”\'‘’()]'].some(function(edge){
   m=new RegExp('(^|'+edge+')('+parts.join('[-\\s]+')+')(?=$|'+edge+')','i').exec(srom);return !!m;});
  if(!m)return null;
  var at=m.index+m[1].length;
  return {before:srom.slice(0,at),after:srom.slice(at+m[2].length)};
 }
 function romGapHtml(srom,wrom){
  if(!romShown())return '';
  var g=romGapLine(srom,wrom);
  return g?'<div class="qsrom">'+esc(g.before)+'<span class="qgap">＿＿</span>'+esc(g.after)+'</div>':'';
 }
 function thaiRomOpt(key,word,rom,lang){return {key:key,draw:function(el){
  var x=document.createElement('span');x.className='f-word qthai';if(lang)x.setAttribute('lang',lang);
  x.textContent=word;el.appendChild(x);
  if(rom&&romShown()){var r=document.createElement('span');r.className='f-rom qorom';r.textContent=romFirst(rom);el.appendChild(r);}
 }};}
 function romOfWord(w){for(var i=0;i<cards.length;i++){var c=cdata(cards[i]);if(c.word===w)return c.rom;}return '';}
 function specFor(kind,card,meIdx){
  var d=cdata(card),seed=at+1,s={kind:kind,opts:[],right:'c'+meIdx},ws;
  var cardOpt=function(k,side){return {key:'c'+k,draw:function(el){faceInto(el,cards[k],side);}};};
  var textOpt=function(k,text,cls,lang){return {key:'c'+k,draw:function(el){
   var x=document.createElement('span');x.className=cls||'';if(lang)x.setAttribute('lang',lang);
   x.textContent=text;el.appendChild(x);}};};
  var lang=document.documentElement.lang||'';
  if(kind==='meaning'||kind==='thai'){
   var qs=(kind==='meaning')!==reversed?'front':'back',as=qs==='front'?'back':'front';
   s.face=function(el){faceInto(el,card,qs);gLabel(el,card);};
   ws=others(meIdx,wrongs,seed,function(i){return cdata(cards[i])[as==='back'?'mean':'word'];});
   s.opts=ws.concat([meIdx]).map(function(k){return cardOpt(k,as);});
   if(as==='back')s.typeMean=d.mean;else{s.typeThai=d.word;s.typeRom=d.rom;}
   // the question shows the Thai word: Auto-play Thai may say it
   if((sides[qs]||[]).indexOf('word')>=0)s.thaiSnd=d.snd;
  }else if(kind==='listen'){
   s.face=function(el){el.innerHTML='<div class="qear" aria-hidden="true">🎧</div>'+playBtns(d.snd,d.slow);};
   s.autoplay=d.snd;
   ws=others(meIdx,wrongs,seed,function(i){return cdata(cards[i]).mean;});
   s.opts=ws.concat([meIdx]).map(function(k){return textOpt(k,cdata(cards[k]).mean,'f-mean');});
   s.typeMean=d.mean;s.typeThai=d.word;s.typeRom=d.rom;
  }else if(kind==='rom'){
   s.face=function(el){el.innerHTML='<div class="f-rom qbig"></div>';el.firstChild.textContent=d.rom;};
   ws=others(meIdx,wrongs,seed,function(i){return cdata(cards[i]).word;});
   s.opts=ws.concat([meIdx]).map(function(k){return textOpt(k,cdata(cards[k]).word,'f-word qthai',lang);});
   s.typeThai=d.word;
  }else if(kind==='tone'){
   s.face=function(el){el.innerHTML='<div class="f-word" lang="'+lang+'"></div>'+playBtns(d.snd,d.slow);
    el.firstChild.textContent=d.word;};
   s.right='t:'+d.tone;s.thaiSnd=d.snd;
   s.opts=TONES.map(function(t){return {key:'t:'+t,draw:function(el){
    el.innerHTML='<span class="tc t-'+t+' qtone">'+t+'</span>';}};});
   s.fixed=true;
  }else if(kind==='gap'){
   var sn=null,i;
   for(i=0;i<d.sents.length;i++)if(d.sents[i].toks.indexOf(d.word)>=0&&d.sents[i].toks.length>=3){sn=d.sents[i];break;}
   s.face=function(el){
    var h='<div class="qsent" lang="'+lang+'">',done=false;
    sn.toks.forEach(function(t){h+=(!done&&t===d.word)?(done=true,'<span class="qgap">＿＿</span>'):'<span>'+esc(t)+'</span>';});
    el.innerHTML=h+'</div>'+romGapHtml(sn.rom,d.rom)+(sn.tr?'<div class="qtr"></div>':'');
    if(sn.tr)el.querySelector('.qtr').textContent=sn.tr;
   };
   ws=others(meIdx,wrongs,seed,function(i){return cdata(cards[i]).word;});
   s.opts=ws.concat([meIdx]).map(function(k){var c=cdata(cards[k]);return thaiRomOpt('c'+k,c.word,c.rom,lang);});
   s.typeThai=d.word;s.typeRom=d.rom;s.after=sn;
  }else if(kind==='ggap'){
   var sg=d.sents[0],gw=gwIn(sg.toks);
   s.face=function(el){
    var h='<div class="qsent" lang="'+lang+'">',done=false;
    sg.toks.forEach(function(t){h+=(!done&&t===gw)?(done=true,'<span class="qgap">＿＿</span>'):'<span>'+esc(t)+'</span>';});
    el.innerHTML=h+'</div>'+romGapHtml(sg.rom,romOfWord(gw))+(sg.tr?'<div class="qtr"></div>':'');
    if(sg.tr)el.querySelector('.qtr').textContent=sg.tr;
   };
   s.right='g:'+gw;
   s.opts=seeded(GW.filter(function(w){return w!==gw;}),seed).slice(0,wrongs).concat([gw]).map(function(w){
    return thaiRomOpt('g:'+w,w,romOfWord(w),lang);});
   s.typeThai=gw;s.after=sg;
  }else if(kind==='clip'){
   var cAt=parseInt(card.dataset.at,10),cEnd=parseInt(card.dataset.end||'0',10)||(cAt+1800);
   // A clip from the lesson's own video plays in its pane; one from any
   // other video plays right here, in a small player of its own, cut to the
   // moment by YouTube's start and end (whole seconds, so a second either
   // side is what the padding is anyway).
   var cV=card.dataset.v||'',cOwn=!cV||cV===document.body.dataset.yt;
   s.face=function(el){
    el.innerHTML='<div class="qear" aria-hidden="true">\uD83C\uDFAC</div>'
     +'<div class="qplays"><button type="button" class="qplay qclip">\u25B6 Play the clip</button></div>'
     +(cOwn?'':'<div class="qclipbox"></div>')
     +'<div class="qclipnote">The real video, a second either side of the word.</div>';
    var go=cOwn?function(){if(window.wbClip)window.wbClip(cAt,cEnd);}:function(){
     var box=el.querySelector('.qclipbox');if(!box)return;
     var f=document.createElement('iframe');
     f.className='qclipframe';f.setAttribute('allow','autoplay; encrypted-media');
     f.setAttribute('title','The clip');
     f.src='https://www.youtube-nocookie.com/embed/'+encodeURIComponent(cV)
      +'?start='+Math.max(0,Math.floor((cAt-1000)/1000))+'&end='+Math.ceil((cEnd+1000)/1000)
      +'&autoplay=1&rel=0&playsinline=1&modestbranding=1&_='+Date.now();
     box.innerHTML='';box.appendChild(f);};
    el.querySelector('.qclip').onclick=go;
    setTimeout(go,200);
   };
   ws=others(meIdx,wrongs,seed,function(i){return cdata(cards[i]).word;});
   s.opts=ws.concat([meIdx]).map(function(k){var c=cdata(cards[k]);return thaiRomOpt('c'+k,c.word,c.rom,lang);});
   s.typeThai=d.word;s.typeRom=d.rom;
  }else if(kind==='say'){
   s.face=function(el){el.innerHTML='<div class="qtr qbigtr"></div>';el.firstChild.textContent=d.mean;gLabel(el,card);};
   s.right='said';s.snd=d.snd;s.slow=d.slow;s.word=d.word;s.rom=d.rom;
  }else if(kind==='order'){
   var so=null,j;
   for(j=0;j<d.sents.length;j++)if(d.sents[j].toks.length>=3&&d.sents[j].toks.length<=8&&d.sents[j].tr){so=d.sents[j];break;}
   s.sent=so;s.right='order';
   s.face=function(el){el.innerHTML='<div class="qtr qbigtr"></div>';el.firstChild.textContent=so.tr;};
  }
  if(!s.fixed&&s.opts.length)s.opts=seeded(s.opts,at+7);
  s.short=d.word;
  return s;
 }

 // ---- one question
 function drawQuiz(){
  if(!quizBox||!cards.length)return;
  var meIdx=order[at],card=cards[meIdx];
  if(!card)return;
  var kind=kindAt(at,card,meIdx),spec=specFor(kind,card,meIdx),already=answered[at];
  quizBox.querySelector('.qbody').innerHTML=
   '<div class="qsplit"><div class="qask"></div><div class="qcard"><div class="qface"></div></div>'
   +'<div class="qtyp"></div><div class="qopts"></div><div class="qresult"></div></div>';
  quizBox.querySelector('.qask').textContent=(card.classList.contains('injected')?'\u2691 One of your problem words \u00b7 ':'')+(KLABEL[kind]||'');
  spec.face(quizBox.querySelector('.qface'));
  var opts=quizBox.querySelector('.qopts'),res=quizBox.querySelector('.qresult'),
      typ=quizBox.querySelector('.qtyp');

  if(kind==='order')drawOrder(spec,meIdx,opts,already);
  else if(kind==='say')drawSay(spec,meIdx,opts,already);
  else{
   spec.opts.forEach(function(o,n){
    var b=document.createElement('button');
    b.className='qopt';b.type='button';
    var key=document.createElement('span');key.className='qkey';key.textContent=String(n+1);
    var txt=document.createElement('span');txt.className='qtext';
    o.draw(txt);
    b.appendChild(key);b.appendChild(txt);
    if(already){
     // Answered, but NOT disabled: a disabled button swallows every click
     // inside it, and the play buttons are inside it. Dan: "audio stops
     // working on answer.. the audio should always work".
     b.classList.add('qlocked');
     if(o.key===spec.right)b.classList.add('qok');
     else if(already.picked===o.key)b.classList.add('qno');
    }else b.onclick=function(ev){
     // asking to hear a word is not choosing it
     if(playHit(ev))return;
     b.blur();answer(o.key,spec,meIdx,{btn:b});
    };
    opts.appendChild(b);
   });
   // Typing first: the choices wait until the reader has had a go.
   var canType=typeFirst&&(spec.typeMean||spec.typeThai);
   if(canType&&!already&&!typedMiss[at]){
    opts.hidden=true;
    typ.innerHTML='<label class="qtlab"><span></span><input type="text" class="qin" autocomplete="off" '
     +'autocapitalize="off" spellcheck="false"></label><div class="qtbtns">'
     +'<button type="button" class="qnext qcheck">Check</button>'
     +'<button type="button" class="qskip">Show the choices</button></div>';
    typ.querySelector('span').textContent=spec.typeMean&&!spec.typeThai?'Type what it means'
     :spec.typeThai&&!spec.typeMean?'Type it — in Thai or in romanization':'Type what it means, or the word';
    var inp=typ.querySelector('.qin');
    var go=function(){
     if(!inp.value.trim())return;
     if(typedRight(spec,inp.value)){answer(spec.right,spec,meIdx,{typed:true,said:inp.value});}
     else{typedMiss[at]=inp.value;drawQuiz();}
    };
    typ.querySelector('.qcheck').onclick=go;
    inp.addEventListener('keydown',function(e){if(e.key==='Enter'){e.preventDefault();go();}});
    typ.querySelector('.qskip').onclick=function(){typedMiss[at]=' ';drawQuiz();};
    setTimeout(function(){try{inp.focus();}catch(e){}},30);
   }else if(typedMiss[at]&&typedMiss[at]!==' '&&!already){
    typ.innerHTML='<div class="qmiss"></div>';
    typ.firstChild.textContent='Not quite (“'+typedMiss[at].trim()+'”). Pick it from these:';
   }
  }
  var auto=spec.autoplay||(qAuto?spec.thaiSnd:null);
  if(auto&&!already&&!autoPlayed[at]){
   autoPlayed[at]=1;
   setTimeout(function(){try{var a=snd(auto);a.currentTime=0;var p=a.play();if(p&&p.catch)p.catch(function(){});}catch(e){}},150);
  }
  if(already){
   var say=document.createElement('span');
   say.className=already.right?'qsay ok':'qsay no';
   say.textContent=kind==='say'?(already.right?'Good \u2014 you said it.':'Not yet \u2014 it comes back soon.')
    :already.right?(already.typed?'Right — and you typed it.':'Right.'):'Not that one.';
   res.appendChild(say);
   // what the answer was, with its sound, for every kind that hid something
   if(kind!=='meaning'&&kind!=='thai'){
    var d=cdata(card),rv=document.createElement('div');rv.className='qreveal';
    rv.innerHTML='<b lang="'+(document.documentElement.lang||'')+'"></b> <span class="f-rom"></span> — <span class="m"></span>'
     +playBtns(kind==='order'&&spec.sent?spec.sent.snd:(spec.after&&spec.after.snd)||d.snd,null);
    rv.querySelector('b').textContent=kind==='order'&&spec.sent?spec.sent.toks.join(''):d.word;
    rv.querySelector('.f-rom').textContent=kind==='order'?'':d.rom;
    rv.querySelector('.m').textContent=kind==='order'&&spec.sent?spec.sent.tr:d.mean;
    res.appendChild(rv);
   }
   var nxt=nextOpen(at);
   if(nxt>=0){
    var nx=document.createElement('button');
    nx.className='qnext';nx.type='button';
    nx.textContent=nxt===at+1?'Next →':(cards.length-asked)+' still to answer →';
    nx.onclick=function(){nx.blur();show(nxt,true);};
    res.appendChild(nx);
    setTimeout(function(){try{if(!document.activeElement||document.activeElement===document.body)nx.focus();}catch(e){}},50);
   }
  }
  document.body.classList.toggle('answered',!!already);
  drawScore();
  if(asked>=cards.length)finish();
 }
 // the next question still to answer, after this one and then from the top
 function nextOpen(pos){
  var i;
  for(i=pos+1;i<cards.length;i++)if(!answered[i])return i;
  for(i=0;i<pos;i++)if(!answered[i])return i;
  return -1;
 }

 // "Say it in Thai": say it out loud, then the Thai and its recording, then
 // the reader says how it went. No microphone: the ear is the check, and the
 // honest answer is the reader's own. "Nearly" counts as not yet, as "Not
 // sure" does on a flashcard, so the word comes back soon.
 function drawSay(spec,meIdx,opts,already){
  if(already)return;
  var lang=document.documentElement.lang||'';
  var box=document.createElement('div');box.className='qsayit';
  box.innerHTML='<p class="qsayhow">Say it out loud first. Then check.</p>'
   +'<div class="qsayans" hidden><b lang="'+lang+'"></b> <span class="f-rom"></span>'+playBtns(spec.snd,spec.slow)+'</div>'
   +'<div class="qtbtns"><button type="button" class="qnext qcheck">I\u2019ve said it \u2014 show me</button></div>'
   +'<div class="qtbtns qsaygrade" hidden><button type="button" class="qnext qsayok">\u2713 I said it right</button>'
   +'<button type="button" class="qskip qsayno">Not quite</button></div>';
  box.querySelector('b').textContent=spec.word||'';
  box.querySelector('.f-rom').textContent=spec.rom||'';
  opts.appendChild(box);
  box.querySelector('.qcheck').onclick=function(){
   box.querySelector('.qsayans').hidden=false;this.parentNode.hidden=true;
   box.querySelector('.qsaygrade').hidden=false;
   if(spec.snd){try{var a=snd(spec.snd);a.currentTime=0;var p=a.play();if(p&&p.catch)p.catch(function(){});}catch(e){}}
  };
  box.querySelector('.qsayok').onclick=function(){answer('said',spec,meIdx,{said:'said'});};
  box.querySelector('.qsayno').onclick=function(){answer('said:no',spec,meIdx,{said:'not yet'});};
 }

 // "Try a sentence": tap the words in order; tap a placed one to take it back.
 function drawOrder(spec,meIdx,opts,already){
  var so=spec.sent,lang=document.documentElement.lang||'';
  var box=document.createElement('div');box.className='qorder';
  box.innerHTML='<div class="qline" lang="'+lang+'"></div><div class="qtiles" lang="'+lang+'"></div>'
   +'<div class="qtbtns"><button type="button" class="qnext qcheck">Check</button>'
   +'<button type="button" class="qskip">Start again</button></div>';
  opts.appendChild(box);
  var line=box.querySelector('.qline'),tiles=box.querySelector('.qtiles');
  if(already){
   (already.said||[]).forEach(function(t){var s=document.createElement('span');s.className='qtile placed';s.textContent=t;line.appendChild(s);});
   line.classList.add(already.right?'ok':'no');
   box.querySelector('.qtbtns').remove();
   return;
  }
  var order2=seeded(so.toks.map(function(t,i){return i;}),at+11),placed=[];
  // never already in order
  if(order2.join()===so.toks.map(function(t,i){return i;}).join())order2.push(order2.shift());
  function paint(){
   line.innerHTML='';tiles.innerHTML='';
   placed.forEach(function(i,n){var b=document.createElement('button');b.type='button';b.className='qtile placed';
    b.textContent=so.toks[i];b.onclick=function(){placed.splice(n,1);paint();};line.appendChild(b);});
   order2.forEach(function(i){if(placed.indexOf(i)>=0)return;var b=document.createElement('button');b.type='button';
    b.className='qtile';b.textContent=so.toks[i];b.onclick=function(){placed.push(i);paint();};tiles.appendChild(b);});
   box.querySelector('.qcheck').disabled=placed.length!==so.toks.length;
  }
  box.querySelector('.qcheck').onclick=function(){
   var said=placed.map(function(i){return so.toks[i];});
   // two words that are the same word may swap places and still be right
   var ok=said.join('')===so.toks.join('');
   answer(ok?'order':'order:wrong',spec,meIdx,{said:said,box:line});
  };
  box.querySelector('.qskip').onclick=function(){placed=[];paint();};
  paint();
 }

 function drawScore(){
  if(!barEl)return;
  var el=barEl.querySelector('.score');
  if(el)el.textContent=asked?(score+' of '+asked+' right'):'';
  var st=barEl.querySelector('.qstreak');
  if(st){st.hidden=!qrun&&!qbest;
   st.innerHTML=(qrun?'<b>🔥 '+qrun+'</b> in a row':'')+(qbest?' <span>best '+qbest+'</span>':'');}
 }

 function answer(picked,spec,me,extra){
  if(answered[at])return;
  extra=extra||{};
  var right=picked===spec.right;
  answered[at]={picked:picked,right:right,kind:spec.kind,typed:!!extra.typed,
                said:extra.said,me:me};
  asked++;if(right)score++;
  // a run of right answers, kept across lessons, and the best one ever
  qrun=right?qrun+1:0;if(qrun>qbest)qbest=qrun;
  try{localStorage.setItem('wb.qrun',String(qrun));localStorage.setItem('wb.qbest',String(qbest));}catch(e){}
  scored(cards[me],right,{kind:spec.kind,typed:!!extra.typed,choices:(spec.opts||[]).length});
  if(window.wbGame)wbGame.quiz(right,qrun,cards[me]);
  drawQuiz();
  cheer(right,extra);
 }
 // Something to feel: a pop and a tick for right (and a little buzz on a
 // phone), a shake for wrong. Brief, and never in the way of the next press.
 function cheer(right,extra){
  var hit=quizBox&&(quizBox.querySelector(right?'.qopt.qok':'.qopt.qno')||quizBox.querySelector('.qline'));
  if(hit){hit.classList.add(right?'qyay':'qshake');}
  var res=quizBox&&quizBox.querySelector('.qresult');
  if(right&&res){
   var b=document.createElement('span');b.className='qburst';b.setAttribute('aria-hidden','true');
   b.textContent=qrun>=5&&qrun%5===0?'🔥 '+qrun+'!':'✓';
   res.appendChild(b);setTimeout(function(){b.remove();},900);
  }
  try{if(navigator.vibrate)navigator.vibrate(right?25:[12,40,12]);}catch(e){}
 }

 // The end: how it went, every question with your answer beside the right
 // one, and the words you missed already ticked to go on your Problem list.
 function finish(){
  var was=quizBox.querySelector('.qdone');if(was)was.remove();
  var done=document.createElement('div');
  done.className='qdone';
  var pct=Math.round(100*score/Math.max(1,cards.length)),days=(typeof Days!=='undefined')?Days.streak():0;
  done.innerHTML='<h2>'+score+' of '+cards.length+' — '+pct+'%</h2><p class="qdp"></p>'
   +'<div class="qrev"></div><div class="qdbtns"></div>';
  done.querySelector('.qdp').textContent=(pct===100?'Every one. ':pct>=70?'Most of them. ':'Worth another go. ')
   +(qbest?'Best run: '+qbest+' in a row. ':'')+(days>1?days+' days in a row studying.':'');
  var rev=done.querySelector('.qrev'),wrong=[],pos;
  for(pos=0;pos<cards.length;pos++){
   var a=answered[pos];if(!a)continue;
   var d=cdata(cards[a.me]),row=document.createElement('label');
   row.className='qrow '+(a.right?'ok':'no');
   row.innerHTML=(a.right?'<span class="qmark">✓</span>':'<input type="checkbox" checked>')
    +'<span class="qw" lang="'+(document.documentElement.lang||'')+'"></span><span class="qr"></span>'
    +'<span class="qm"></span><span class="qk"></span>';
   row.querySelector('.qw').textContent=d.word;row.querySelector('.qr').textContent=d.rom;
   row.querySelector('.qm').textContent=d.mean;row.querySelector('.qk').textContent=(KLABEL[a.kind]||'').replace(/\?.*$/,'?');
   if(!a.right){row.dataset.me=String(a.me);wrong.push(row);}
   rev.appendChild(row);
  }
  var bt=done.querySelector('.qdbtns');
  if(wrong.length&&typeof Problems!=='undefined'){
   var add=document.createElement('button');add.type='button';add.className='qadd';
   add.textContent='Add the ticked words to my Problem list';
   add.onclick=function(){
    var n=0;wrong.forEach(function(r){var cb=r.querySelector('input');
     if(cb&&cb.checked){Problems.add(cards[+r.dataset.me]);n++;}});
    add.textContent=n?n+' added to your Problem list ✓':'Nothing ticked';add.disabled=!!n;
   };
   bt.appendChild(add);
  }
  var again=document.createElement('button');
  again.type='button';again.textContent='Go again';
  again.onclick=function(){resetQuiz();show(0,true);};
  var read=document.createElement('button');
  read.type='button';read.textContent='Read the lesson';
  read.onclick=function(){setMode('info');};
  bt.appendChild(again);bt.appendChild(read);
  if(nextLesson){
   var on=document.createElement('a');
   on.className='qnextlesson';on.href=nextLesson.href;
   on.textContent='Next lesson: '+nextTitle()+' →';
   bt.appendChild(on);
  }
  quizBox.appendChild(done);
 }

 // ---------------------------------------------------------- problem words
 // Dan: "The problem list is a list you can add problems words to, you can
 // then study through these words. problem words, can randomly appear in
 // other quizes." Each word is kept with what is needed to show it anywhere
 // on the site — its Thai, romanization, meaning, sound and picture — so a
 // page that is not its lesson can still ask it. In this browser only.
 var Problems=(function(){
  var KEY='wb.problems';
  function all(){try{var v=JSON.parse(localStorage.getItem(KEY)||'[]');
   return Object.prototype.toString.call(v)==='[object Array]'?v:[];}catch(e){return [];}}
  function put(l){try{localStorage.setItem(KEY,JSON.stringify(l.slice(0,500)));}catch(e){}
   if(typeof Backup!=='undefined')Backup.touched();
   window.dispatchEvent(new Event('wb:problems'));}
  function snap(card){
   var d=cdata(card),im=card.getAttribute('data-img')||'';
   return {id:card.dataset.wid||d.word,word:d.word,rom:d.rom,mean:d.mean,
           snd:d.snd?abs(d.snd):'',slow:d.slow?abs(d.slow):'',img:im?abs(im):'',ch:card.dataset.ch||'',
           tone:d.tone,lesson:card.dataset.lesson||document.body.dataset.lesson||'',
           title:card.dataset.lesson?((card.querySelector('.pfrom a')||{}).textContent||''):document.title,
           at:Date.now(),ok:0};
  }
  return {
   all:all,
   has:function(id){return all().some(function(x){return x.id===id;});},
   add:function(card){var r=snap(card),l=all().filter(function(x){return x.id!==r.id;});l.unshift(r);put(l);return r;},
   remove:function(id){put(all().filter(function(x){return x.id!==id;}));},
   // Right three times running and it has stopped being a problem.
   answered:function(id,right){
    var l=all(),i,hit=false;
    for(i=0;i<l.length;i++)if(l[i].id===id){hit=true;l[i].ok=right?(l[i].ok||0)+1:0;
     if(l[i].ok>=3){l.splice(i,1);}break;}
    if(hit)put(l);
    return hit;
   }
  };
 })();

 // A few of the reader's problem words, mixed into another lesson's quiz —
 // "problem words, can randomly appear in other quizes". Up to three, never
 // one this lesson already has, put in at places of their own, and taken out
 // again when the quiz is left.
 var injected=[];
 function injectProblems(){
  if(injected.length||document.body.dataset.kind==='problems'||!cards.length)return;
  var here={},i;for(i=0;i<cards.length;i++)here[cards[i].dataset.wid]=1;
  var pool=readProblems().filter(function(x){return x.id&&!here[x.id]&&x.word&&x.mean;});
  if(!pool.length)return;
  var day=Math.floor(Date.now()/864e5),n=Math.min(3,pool.length,Math.max(1,Math.round(cards.length/8)));
  pool=seeded(pool,day).slice(0,n);
  var host=cards[0].parentNode;
  pool.forEach(function(x){var c=probCard(x);c.hidden=true;c.classList.add('injected');host.appendChild(c);
   cards.push(c);injected.push(c);});
  buildOrder();
  // spread through the run rather than all at the end
  var extra=order.splice(order.length-injected.length,injected.length);
  extra.forEach(function(ix,k){var at2=Math.min(order.length,Math.round((k+1)*order.length/(extra.length+1))+1);
   order.splice(at2,0,ix);});
  if(scrub)scrub.max=String(cards.length);
  resetQuiz();
 }
 function dropInjected(){
  if(!injected.length)return;
  injected.forEach(function(c){var i=cards.indexOf(c);if(i>=0)cards.splice(i,1);c.remove();});
  injected=[];buildOrder();
  if(scrub)scrub.max=String(cards.length);
  if(at>=cards.length)at=cards.length-1;
  resetQuiz();
 }
 // ⚑ Problem word, on every card in the reading pane
 function probButtons(){
  cards.forEach(function(c){
   if(c.classList.contains('sc')||c.querySelector('.probbtn'))return;
   var id=c.dataset.wid;if(!id)return;
   var b=document.createElement('button');b.type='button';b.className='probbtn';
   var paint=function(){var on=Problems.has(id);b.setAttribute('aria-pressed',on?'true':'false');
    b.innerHTML=on?'⚑<span class="pt"> On your problem list</span>':'⚐<span class="pt"> Problem word</span>';
    b.setAttribute('aria-label',on?'On your problem list':'Problem word');
    b.title=on?'Take it off your problem list':'Put it on your problem list, to study with the others';};
   b.addEventListener('click',function(e){e.stopPropagation();
    if(Problems.has(id))Problems.remove(id);else Problems.add(c);paint();});
   paint();
   // Dan: "needs to be moved all the way to the right, it can go on the same
   // line as say it/slowly, but needs to be really far away"
   var pl=c.querySelector('.plays');
   if(!pl){
    pl=document.createElement('div');pl.className='plays';
    var en=c.querySelector('.en');
    if(en&&en.parentNode)en.parentNode.insertBefore(pl,en.nextSibling);else c.appendChild(pl);
   }
   pl.appendChild(b);
  });
 }

 // 🔁 Read it: Auto-play as each card opens, and Play it N times. Dan: "play it
 // [x] times works on auto load, plus whenever you press an audio button, if
 // turned on." Remembered in this browser; one setting for every card.
 var RO={auto:false,rep:false,n:2};
 try{var ro0=JSON.parse(localStorage.getItem('wb.readplay')||'{}');
  RO.auto=!!ro0.auto;RO.rep=!!ro0.rep;RO.n=Math.max(1,Math.min(9,+ro0.n||2));}catch(e){}
 window.WBRead=RO;
 function roSave(){try{localStorage.setItem('wb.readplay',JSON.stringify(RO));}catch(e){}}
 function roPaint(){
  var w=document.querySelectorAll('.ropts');
  for(var i=0;i<w.length;i++){
   w[i].querySelector('.ro-auto').checked=RO.auto;
   w[i].querySelector('.ro-rep').checked=RO.rep;
   w[i].querySelector('.ro-n').value=RO.n;
  }
 }
 function readOpts(){
  cards.forEach(function(c){
   var pl=c.querySelector('.plays');
   if(!pl||c.querySelector('.ropts'))return;
   var btns=pl.querySelectorAll('[data-play]');
   if(!btns.length)return;
   var last=btns[btns.length-1];
   pl.insertBefore(roMake(),last.nextSibling);
  });
  roPaint();
 }
 // the two settings, for a card's own row and for the phone's "Read" menu
 function roMake(){
   var w=document.createElement('span');w.className='ropts';
   // full words when the pane is wide; on a narrow one the CSS keeps the
   // short forms, so the row still fits on one line
   w.innerHTML='<label title="Auto-play: play the word as each card opens"><input type="checkbox" class="ro-auto"> '
    +'<span class="lg">Auto-play</span><span class="sh">Auto</span></label>'
    +'<label title="Play it this many times — on Auto-play and on every sound button"><input type="checkbox" class="ro-rep"> '
    +'<span class="lg">Play it</span><span class="sh">🔁</span> '
    +'<input type="number" class="ro-n" min="1" max="9" inputmode="numeric" aria-label="how many times"> '
    +'<span class="lg">times</span><span class="sh">×</span></label>';
   return w;
 }
 function autoPlayCard(card){
  if(!RO.auto||!card||!document.body.classList.contains('mode-info'))return;
  // game mode with the game full screen: this page is out of sight behind it,
  // and Dan heard its first word on a loop ("it keeps repeating a word, arai")
  try{if(window.parent!==window&&window.parent.FTC_LAYOUT==='full')return;}catch(e){}
  var b=card.querySelector('.plays [data-play]');
  if(!b||!window.wbPlayTimes)return;
  setTimeout(function(){
   if(card.hidden)return;                    // moved on already
   try{window.wbPlayTimes(b.dataset.play,RO.rep?RO.n:1);}catch(e){}
  },250);
 }
 document.addEventListener('change',function(e){
  var t=e.target;if(!t||!t.closest||!t.closest('.ropts'))return;
  if(t.classList.contains('ro-auto')){RO.auto=t.checked;
   if(RO.auto)autoPlayCard(t.closest('.card'));}
  if(t.classList.contains('ro-rep'))RO.rep=t.checked;
  if(t.classList.contains('ro-n')){RO.n=Math.max(1,Math.min(9,+t.value||1));RO.rep=true;}
  roSave();roPaint();
 });
 document.addEventListener('wb:card',function(e){
  if(window.wbStopRepeats)window.wbStopRepeats();
  autoPlayCard(e.detail&&e.detail.card);
 });
 // the count beside "Problem words" in the menu
 function paintProbCount(){
  var m=document.getElementById('m-prob');if(!m)return;
  var n=readProblems().length,el=m.querySelector('.n');
  if(el)el.textContent=n?String(n):'';
 }
 window.addEventListener('wb:problems',paintProbCount);

 // ------------------------------------------------------------- the switch
 function draw(){
  if(mode==='card')drawCard();
  if(mode==='quiz')drawQuiz();
 }

 function setMode(m){
  // 🎧 Listening is the quiz, every question heard first. Dan: "We will need
  // a separate quiz mode, listening. Which in the beginning will play audio,
  // and the user can answer a multiple choice."
  var listen=m==='listen';
  if(listen||m==='quiz'){
   var want=listen?'listen':(function(){try{return localStorage.getItem('wb.qstyle')||'mix';}catch(e){return 'mix';}})();
   if(want!==qstyle){qstyle=want;if(quizBox){quizBox.remove();quizBox=null;}resetQuiz();}
   qstyle=want;m='quiz';
  }
  mode=(m==='card'||m==='quiz')?m:'info';
  if(mode==='quiz'&&qstyle!=='listen')injectProblems();else dropInjected();
  var panel=right?right.querySelector('.sides'):null;if(panel)panel.remove();
  if(barEl){barEl.remove();barEl=null;}
  if(fcWrap&&mode!=='card'){fcWrap.remove();fcWrap=null;}
  if(quizBox&&mode!=='quiz'){quizBox.remove();quizBox=null;}
  document.body.classList.remove('mode-info','mode-card','mode-quiz','answered');
  document.body.classList.add('mode-'+mode);
  if(modes){
   // [data-mode] only: the 🎮 game mode button sits in this row but is not a
   // way of studying, and says for itself whether it is on
   var b=modes.querySelectorAll('.md[data-mode]'),i;
   for(i=0;i<b.length;i++){
    var bm=b[i].dataset.mode,on=mode==='quiz'?(bm===(qstyle==='listen'?'listen':'quiz')):bm===mode;
    b[i].setAttribute('aria-pressed',on?'true':'false');
   }
   paintModeBtn();
  }
  if(mode==='card')buildCard();
  if(mode==='quiz')buildQuiz();
  // the gap and word-order questions are made from a card's sentences, and on
  // a word lesson all but the first are in sents.json until something asks
  if(mode==='quiz'&&window.wbSmore&&document.querySelector('template.smore[data-src]'))
   window.wbSmore.fill(document).then(function(){
    [].forEach.call(document.querySelectorAll('article.card'),function(c){delete c._qd;});});
  paintEnd();
  draw();
  try{localStorage.setItem('wb.mode',mode==='quiz'&&qstyle==='listen'?'listen':mode);}catch(e){}
 }

 var infoCog=document.getElementById('info-show');
 if(infoCog)infoCog.addEventListener('click',function(e){
  e.preventDefault();e.stopPropagation();infoPanel();
 });
 if(modes)modes.addEventListener('click',function(e){
  var b=e.target.closest?e.target.closest('[data-mode]'):null;
  if(!b)return;
  setMode(b.dataset.mode);
  // Let the button go: a toolbar button that keeps focus swallows the space
  // bar, and the space bar is how a card is turned over.
  b.blur();
 });

 document.addEventListener('keydown',function(e){
  if(e.target&&/INPUT|TEXTAREA|BUTTON/.test(e.target.tagName))return;
  if(e.key===' '&&mode==='card'){e.preventDefault();flip();}
  // The options are numbered, so the numbers answer.
  if(mode==='quiz'&&e.key>='1'&&e.key<='9'){
   var b=quizBox?quizBox.querySelectorAll('.qopt')[+e.key-1]:null;
   if(b&&!b.disabled){e.preventDefault();b.click();}
  }
 });

 if(cards.length&&typeof Problems!=='undefined')probButtons();
 if(cards.length)readOpts();
 paintProbCount();
 if(cards.length){
  buildOrder();
  try{setMode(localStorage.getItem('wb.mode')||'info');}catch(e){setMode('info');}
 }

 // ---------------------------------------------------------- the ☰ menu
 //
 // Everything here is the site rather than the course: how it looks, what it
 // shows, and how you are getting on. Each one does its work and says it has
 // in the same breath, and each is remembered.
 var rail=document.getElementById('rail'),
     mmBtn=document.getElementById('burger'),
     mmEl=document.getElementById('mainmenu');

 function mmOpen(on){
  document.body.classList.toggle('mm-open',on);
  if(mmBtn)mmBtn.setAttribute('aria-expanded',on?'true':'false');
 }
 if(mmBtn)mmBtn.addEventListener('click',function(e){
  e.stopPropagation();mmOpen(!document.body.classList.contains('mm-open'));
 });
 document.addEventListener('click',function(e){
  if(!document.body.classList.contains('mm-open'))return;
  if(rail&&rail.contains(e.target))return;
  mmOpen(false);
 });
 document.addEventListener('keydown',function(e){
  if(e.key==='Escape'&&document.body.classList.contains('mm-open'))mmOpen(false);
 });

 // --- light and dark
 function setTheme(light){
  document.body.classList.toggle('light',light);
  var b=document.getElementById('mm-theme');
  if(b){b.setAttribute('aria-pressed',light?'true':'false');
        b.querySelector('.t').textContent=light?'Dark mode':'Light mode';
        b.querySelector('.i').textContent=light?'◑':'◐';}
  try{localStorage.setItem('wb.theme',light?'light':'dark');}catch(e){}
 }
 var themeBtn=document.getElementById('mm-theme');
 if(themeBtn)themeBtn.addEventListener('click',function(){
  setTheme(!document.body.classList.contains('light'));
 });

 // --- pictures, or the emoji that stands in for them
 //
 // Not a different site: every card already carries both, so this only says
 // which of the two to draw. It takes effect on the card in front of you
 // rather than on the next one, because a setting you have to go and find
 // the result of does not read as having worked.
 // ---- editing: a click opens the field, blur or Enter saves it -----------
 // Only in info mode and only while editing is on. A field you can change by
 // brushing past it is a field you will change by accident, and the whole
 // value of this is that the reader trusts what is on the card.
 (function(){
  var right2=document.querySelector('.right');
  if(!right2)return;

  function keyFor(el){
   for(var k in Edits.fields){
    if(Edits.fields.hasOwnProperty(k)&&el.matches&&el.matches(Edits.fields[k]))
     return k;
   }
   return null;
  }

  function openEditor(el,card,k){
   if(el.querySelector('textarea'))return;
   var was=(el.textContent||'').trim();
   // a hook and its story are two lines, not one run-together string
   if(k==='hook'&&el.children.length)
    was=[].map.call(el.children,function(x){return (x.textContent||'').trim();})
     .filter(Boolean).join('\n');
   var ta=document.createElement('textarea');
   ta.className='edin';ta.value=was;ta.rows=k==='hook'?3:1;
   if(k==='hook'){ta.placeholder='A sound, a picture, a story: whatever makes it stick';el.classList.add('aidopen');}
   el.textContent='';el.appendChild(ta);
   ta.style.height=Math.max(ta.scrollHeight,28)+'px';
   ta.focus();ta.select();
   function finish(save){
    var v=save?ta.value.trim():was;
    // a memory hook may be emptied; every other field keeps its words
    el.textContent=(k==='hook')?v:(v||was);
    if(save&&v!==was&&(v||k==='hook')){
     Edits.setField(card,k,v);
     toastEdit('Saved on this device');
    }
    if(k==='hook'){aidState(card);el.classList.remove('aidopen');}
   }
   ta.addEventListener('keydown',function(e){
    if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();finish(true);}
    if(e.key==='Escape'){e.preventDefault();e.stopPropagation();finish(false);}
   });
   ta.addEventListener('input',function(){
    ta.style.height='auto';ta.style.height=Math.max(ta.scrollHeight,28)+'px';
   });
   ta.addEventListener('blur',function(){finish(true);});
  }

  function openNote(box,card){
   if(box.querySelector('textarea'))return;
   var was=(box.classList.contains('empty')?'':(box.textContent||'')).trim();
   var ta=document.createElement('textarea');
   ta.className='edin';ta.value=was;ta.placeholder='Your own note about this word';
   box.textContent='';box.classList.remove('empty');box.appendChild(ta);
   ta.style.height=Math.max(ta.scrollHeight,52)+'px';
   ta.focus();
   function finish(save){
    var v=save?ta.value.trim():was;
    box.textContent=v;
    box.classList.toggle('empty',!v);
    if(save&&v!==was){Edits.setNote(card,v);toastEdit('Note saved');}
   }
   ta.addEventListener('keydown',function(e){
    if(e.key==='Escape'){e.preventDefault();e.stopPropagation();finish(false);}
   });
   ta.addEventListener('input',function(){
    ta.style.height='auto';ta.style.height=Math.max(ta.scrollHeight,52)+'px';
   });
   ta.addEventListener('blur',function(){finish(true);});
  }

  // ✎ on Remember it by works at any time, not only in Edit mode: writing
  // your own way to remember a word is studying, not correcting the course.
  right2.addEventListener('click',function(e){
   var ab=e.target.closest?e.target.closest('.aidedit'):null;
   if(!ab||mode!=='info')return;
   e.preventDefault();e.stopPropagation();
   var card=ab.closest('.card'),tx=card&&card.querySelector('.aid .aidtx');
   if(tx)openEditor(tx,card,'hook');
  },true);
  right2.addEventListener('click',function(e){
   if(!Edits.editing()||mode!=='info')return;
   var card=e.target.closest?e.target.closest('.card'):null;
   if(!card)return;
   var note=e.target.closest?e.target.closest('.mynote'):null;
   if(note)return openNote(note,card);
   var el=e.target.closest
    ? e.target.closest('.th,.rom,.pos,.en,.aidtx,.ex') : null;
   if(!el)return;
   var k=keyFor(el);
   if(k)openEditor(el,card,k);
  });
 })();

 // ✎ Picture, on the picture itself
 function picButton(host,card){
  var id=card&&card.dataset.wid;if(!id)return;
  var b=document.createElement('button');
  b.type='button';b.className='picedit';
  b.innerHTML='\u270e <span>'+(MYPIC[id]?'Your picture':'Change picture')+'</span>';
  b.title='Use your own picture for this word';
  b.addEventListener('click',function(e){e.stopPropagation();picPanel(card);});
  host.appendChild(b);
 }
 function savePic(card,v){
  var id=card.dataset.wid;if(!id)return Promise.resolve();
  return Promise.resolve(Progress.patch(id,{pic:v||null})).then(function(){
   picFrom(id,v);
   if(typeof Backup!=='undefined')Backup.touched();
   var s2=document.querySelector('.sheet');if(s2)s2.remove();
   show(at);
   toastEdit(v?'Picture saved on this device':'Back to the course picture');
  });
 }
 // A photo is shrunk here, before it is stored: a phone's 4000-pixel picture
 // is several megabytes, and the card shows it a few hundred pixels wide.
 function shrink(file){
  return new Promise(function(ok,no){
   var url=URL.createObjectURL(file),im=new Image();
   im.onload=function(){
    var M=720,w=im.naturalWidth,h=im.naturalHeight,r=Math.min(1,M/Math.max(w,h));
    var c=document.createElement('canvas');c.width=Math.round(w*r);c.height=Math.round(h*r);
    c.getContext('2d').drawImage(im,0,0,c.width,c.height);
    URL.revokeObjectURL(url);
    c.toBlob(function(b){
     if(b)return ok(b);
     c.toBlob(function(b2){b2?ok(b2):no(new Error('could not read the picture'));},'image/jpeg',0.85);
    },'image/webp',0.85);
   };
   im.onerror=function(){URL.revokeObjectURL(url);no(new Error('That file is not a picture this browser can read'));};
   im.src=url;
  });
 }
 function picPanel(card){
  var word=(card.querySelector('.th')||{}).textContent||'this word',id=card.dataset.wid;
  panel('Picture for '+word.trim(),function(body){
   body.classList.add('picsheet');
   body.innerHTML='<p class="sheet-p">Use a picture that helps you remember it. It is kept in this '
    +'browser only and shows instead of the course\'s picture, for you.</p>'
    +'<div class="ppv"></div>'
    +'<div class="prow"><button type="button" class="cbtn primary pup">Upload a photo</button>'
    +'<input type="file" accept="image/*" class="pfile" hidden></div>'
    +'<label class="bl"><span>Or a link to a picture</span><span class="prow">'
    +'<input type="url" class="purl" placeholder="https://\u2026"><button type="button" class="cbtn plink">Use it</button></span></label>'
    +'<label class="bl"><span>Or an emoji</span><span class="prow">'
    +'<input type="text" class="pemo" maxlength="8" placeholder="\ud83c\udf5c"><button type="button" class="cbtn pem">Use it</button></span></label>'
    +'<p class="perr" hidden></p><div class="sheet-row prow"></div>';
   body.querySelector('.ppv').appendChild(pictureFor(card,false));
   var err=body.querySelector('.perr');
   function bad(m){err.hidden=false;err.textContent=m;}
   var fi=body.querySelector('.pfile');
   body.querySelector('.pup').addEventListener('click',function(){fi.click();});
   fi.addEventListener('change',function(){
    var f=fi.files&&fi.files[0];if(!f)return;
    shrink(f).then(function(b){return savePic(card,b);}).catch(function(e){bad(e.message);});
   });
   body.querySelector('.plink').addEventListener('click',function(){
    var u=(body.querySelector('.purl').value||'').trim();
    if(!/^https:\/\//.test(u))return bad('A link starting https:// is needed.');
    savePic(card,u);
   });
   body.querySelector('.pem').addEventListener('click',function(){
    var e2=(body.querySelector('.pemo').value||'').trim();
    if(!e2)return bad('Type or paste an emoji first.');
    savePic(card,'emoji:'+e2);
   });
   if(MYPIC[id]){
    var rs=document.createElement('button');rs.type='button';rs.className='cbtn';
    rs.textContent='Back to the course picture';
    rs.addEventListener('click',function(){savePic(card,null);});
    body.querySelector('.sheet-row').appendChild(rs);
   }
  });
 }

 var toastT=null;
 function toastEdit(msg){
  var t=document.getElementById('edtoast');
  if(!t){t=document.createElement('div');t.id='edtoast';document.body.appendChild(t);}
  t.textContent=msg;t.classList.add('on');
  clearTimeout(toastT);
  toastT=setTimeout(function(){t.classList.remove('on');},1800);
 }

 var PICLABEL={art:['\uD83C\uDF04','Pictures'],
               simple:['\u25D1','Simple visuals'],
               off:['\uD83D\uDE42','No pictures']};
 function paintPics(){
  var b=document.getElementById('mm-pics');
  if(!b)return;
  var l=PICLABEL[picMode]||PICLABEL.art;
  b.setAttribute('aria-pressed',picMode==='off'?'false':'true');
  b.querySelector('.i').textContent=l[0];
  b.querySelector('.t').textContent=l[1];
  b.title='Press to cycle: pictures, simple visuals, none';
 }
 function setPics(m){
  picMode=(PICMODES.indexOf(m)>=0)?m:'art';
  picsOff=(picMode==='off');
  document.body.classList.toggle('pics-off',picsOff);
  paintPics();
  try{localStorage.setItem('wb.pics',picMode);}catch(e){}
  show(at,true);
 }
 // ---- the two menu entries -----------------------------------------------
 var editBtn=document.getElementById('mm-edit');
 function paintEdit(){
  if(!editBtn)return;
  var on=Edits.editing();
  editBtn.setAttribute('aria-pressed',on?'true':'false');
  editBtn.querySelector('.t').textContent=on?'Done editing':'Edit this course';
 }
 if(editBtn)editBtn.addEventListener('click',function(){
  var on=Edits.setEditing(!Edits.editing());
  paintEdit();
  if(on)toastEdit('Click any line on a card to change it. Only you see this.');
 });

 var myEditsBtn=document.getElementById('mm-myedits');
 if(myEditsBtn)myEditsBtn.addEventListener('click',function(){
  var box=document.querySelector('.myedits');
  if(box){box.remove();return;}
  var all=Edits.list(),ids=Object.keys(all),i;
  box=document.createElement('div');
  box.className='sides myedits';
  var rows='';
  for(i=0;i<ids.length;i++){
   var id=ids[i],e=all[id],bits=[],k;
   for(k in e.f)if(e.f.hasOwnProperty(k))bits.push(k+': '+e.f[k]);
   if(e.note)bits.push('note: '+e.note);
   rows+='<tr><td><b>'+id+'</b><br><span class="dim">'
        +bits.join(' &middot; ').replace(/</g,'&lt;')+'</span></td>'
        +'<td class="c"><button data-undo="'+id+'">Undo</button></td></tr>';
  }
  box.innerHTML='<h3>My changes</h3>'
   +(ids.length
     ? '<p>'+ids.length+' word'+(ids.length===1?'':'s')+' you have changed.'
       +' These live on this device only — they are not sent anywhere,'
       +' and they stay even when the course is updated.</p>'
       +'<table>'+rows+'</table>'
       +'<div class="row"><button data-x="all">Undo everything</button>'
       +'<button class="primary" data-x="close">Done</button></div>'
     : '<p>You have not changed anything yet. Turn on <b>Edit this course</b>'
       +' and click any line on a card.</p>'
       +'<div class="row"><button class="primary" data-x="close">Done</button>'
       +'</div>');
  box.addEventListener('click',function(e){
   var u=e.target.closest?e.target.closest('[data-undo]'):null;
   if(u){Edits.reset(u.dataset.undo).then(function(){
     box.remove();location.reload();});return;}
   var b=e.target.closest?e.target.closest('[data-x]'):null;if(!b)return;
   if(b.dataset.x==='all'){
    Edits.resetAll().then(function(){box.remove();location.reload();});return;
   }
   box.remove();
  });
  (document.querySelector('.right')||document.body).appendChild(box);
 });

 var picsBtn=document.getElementById('mm-pics');
 if(picsBtn){
  picsBtn.addEventListener('click',function(){
   setPics(PICMODES[(PICMODES.indexOf(picMode)+1)%PICMODES.length]);
  });
  picsOff=(picMode==='off');
  paintPics();
 }

 // --- what to show, from the menu rather than from the gear
 //
 // The same two panels the toolbar opens, chosen by the mode you are in,
 // because "what to show" means a different list in each: in read mode it is
 // which fields are visible, and in flashcards it is which side each one is
 // on. Opening the wrong one of those is worse than not having the button.
 var showBtn=document.getElementById('mm-show');
 if(showBtn)showBtn.addEventListener('click',function(){
  mmOpen(false);
  if(typeof mode!=='undefined'&&(mode==='card'||mode==='quiz'))sidesPanel();
  else infoPanel();
 });

 // --- the lessons panel
 function setLessons(on,unsaved){
  document.body.classList.toggle('no-lessons',!on);
  var b=document.getElementById('mm-lessons');
  if(b){b.setAttribute('aria-pressed',on?'true':'false');
        b.querySelector('.t').textContent=on?'Hide the lessons'
                                            :'Show the lessons';}
  // The header's own button stays on screen when the rest of the menu is put
  // away, so it has to say which way it will go.
  var mcb=document.getElementById('menu-collapse');
  if(mcb){
   var t=on?'Collapse the menu':'Expand the menu';
   mcb.setAttribute('aria-expanded',on?'true':'false');
   mcb.setAttribute('aria-label',t);mcb.title=t;
   mcb.textContent=on?'\u25e8':'\u25e7';
  }
  if(!unsaved)try{localStorage.setItem('wb.lessons',on?'1':'0');}catch(e){}
 }
 var lesBtn=document.getElementById('mm-lessons');
 if(lesBtn)lesBtn.addEventListener('click',function(){
  setLessons(document.body.classList.contains('no-lessons'));
 });

 // ------------------------------------------------- the phone's one menu
 //
 // Dan: "We just need the important information. Menus can collapse to give
 // us more space." On a phone the modes and their settings are put away
 // behind one button at the end of the bar, which says the mode you are in:
 // "Read ▾". Open (body.tools-open; style.css, "the phone, made roomy"), it
 // shows the five modes and that mode's settings. The flashcards' and the
 // quiz's are the rows they already had; reading gets one here, for what used
 // to sit on the card: What to show, Change picture, Auto-play, Play it N times.
 function paintModeBtn(){
  var b=document.getElementById('modebtn'),m=document.getElementById('modes');
  if(!b||!m)return;
  var on=m.querySelector('[data-mode][aria-pressed="true"]')||m.querySelector('[data-mode]');
  if(!on)return;
  var ic=on.querySelector('.mi'),t=on.getAttribute('aria-label')||'';
  b.innerHTML='';
  if(ic)b.appendChild(ic.cloneNode(true));
  var s=document.createElement('span');s.textContent=t;b.appendChild(s);
  b.setAttribute('aria-label',t+' \u2014 change how you study, and its settings');
 }
 function toolsOpen(on){
  if(on)readTools();
  document.body.classList.toggle('tools-open',on);
  var b=document.getElementById('modebtn');
  if(b)b.setAttribute('aria-expanded',on?'true':'false');
  if(!on)return;
  var pe=document.getElementById('mo-pic');
  if(pe)pe.hidden=!document.querySelector('.left .picedit');
 }
 // reading's own settings, made the first time the menu opens
 function readTools(){
  if(document.querySelector('.mopts'))return;
  var o=document.createElement('div');o.className='mopts';
  o.innerHTML='<button type="button" id="mo-show">\u2699 What to show</button>'
   +'<button type="button" id="mo-pic">\u270e Change picture</button>';
  if(document.querySelector('.card .ropts'))o.appendChild(roMake());
  document.querySelector('.slider').appendChild(o);roPaint();
  o.querySelector('#mo-show').addEventListener('click',function(){toolsOpen(false);infoPanel();});
  o.querySelector('#mo-pic').addEventListener('click',function(){
   var p=document.querySelector('.left .picedit');toolsOpen(false);if(p)p.click();
  });
 }
 (function(){
  var sl=document.querySelector('.slider'),md=document.getElementById('modes');
  if(!sl||!md)return;
  var b=document.createElement('button');
  b.type='button';b.id='modebtn';b.className='modebtn';
  b.setAttribute('aria-expanded','false');b.setAttribute('aria-controls','modes');
  sl.appendChild(b);paintModeBtn();
  b.addEventListener('click',function(){
   toolsOpen(!document.body.classList.contains('tools-open'));b.blur();
  });
  // choosing a mode is the end of it; so is a tap on the card, or Escape.
  // The settings stay open, because they are changed two at a time.
  document.addEventListener('click',function(e){
   if(!document.body.classList.contains('tools-open'))return;
   var t=e.target;if(!t||!t.closest||!document.contains(t))return;
   if(t.closest('.modes [data-mode]')||!t.closest('.slider,.mbar,.qtools,.fbar,.sides,.sheet'))toolsOpen(false);
  });
  document.addEventListener('keydown',function(e){
   if(e.key==='Escape'&&document.body.classList.contains('tools-open'))toolsOpen(false);
  });
 })();

 // ------------------------------------------------- the phone's top bar
 //
 // Dan: "On mobile the menus are taking up way too much space." On a phone
 // the bar is one line (style.css, "the phone, made roomy"). Two things the
 // stylesheet cannot do:
 // - the strip that held the lessons' button is gone, so the lesson's title
 //   opens them - it is what a reader taps to ask "where am I, what else?";
 // - the bar steps out of the way while the reader goes down the page, and
 //   comes back the moment they scroll up. Not while a menu is open, and
 //   never within the first 80px, so the top of the page always has it.
 (function(){
  var narrow=function(){return matchMedia('(max-width:900px)').matches;},
      body=document.body,nm=document.querySelector('.slider .name');
  if(nm&&document.querySelector('aside.menu'))nm.addEventListener('click',function(e){
   if(!narrow()||(e.target.closest&&e.target.closest('.aboutlink')))return;
   e.preventDefault();mmOpen(false);setLessons(true);
  });
  // "Show the lessons" in the ☰ sheet: the lessons come up as their own
  // sheet, so the menu one goes down rather than staying open underneath.
  if(lesBtn)lesBtn.addEventListener('click',function(){if(narrow())mmOpen(false);});
  var last=window.scrollY||0,tick=false;
  window.addEventListener('scroll',function(){
   if(tick)return;tick=true;
   requestAnimationFrame(function(){
    tick=false;
    var y=window.scrollY||0,d=y-last;
    if(!narrow()||y<80||body.classList.contains('mm-open')||body.classList.contains('tools-open')
       ||!body.classList.contains('no-lessons'))body.classList.remove('bar-off');
    else if(d>8)body.classList.add('bar-off');
    else if(d<-8)body.classList.remove('bar-off');
    if(Math.abs(d)>8||y<80)last=y;
   });
  },{passive:true});
 })();

 // --- a panel, for the three that open one
 function panel(title,build){
  var old=document.querySelector('.sheet');if(old)old.remove();
  var back=document.createElement('div');
  back.className='sheet';
  var box=document.createElement('div');
  box.className='sheet-box';
  var head=document.createElement('div');
  head.className='sheet-head';
  head.innerHTML='<b></b><button class="x" aria-label="Close">✕</button>';
  head.querySelector('b').textContent=title;
  var body=document.createElement('div');
  body.className='sheet-body';
  box.appendChild(head);box.appendChild(body);back.appendChild(box);
  back.addEventListener('click',function(e){if(e.target===back)back.remove();});
  head.querySelector('.x').addEventListener('click',function(){back.remove();});
  document.body.appendChild(back);
  build(body);
  return back;
 }

 // --- how you are getting on
 //
 // Dan: "people like stats, and to see progress, we need a section showing
 // them what they have learnt", and "we should be able to select today,
 // weekly, and forever". Everything here comes from the learning engine, the
 // same record the menus' bars and Flash the Cat use: its labels for each
 // word (met, recognises, recalls, learned, long-term) and its log of answers,
 // which has the time of each one, so Today and This week are real counts.
 var PLAB={met:'met',recognises:'recognises',recalls:'recalls',learned:'learned',longterm:'long-term'};
 function progressPanel(){
  mmOpen(false);
  var per='week';
  try{per=localStorage.getItem('wb.pper')||'week';}catch(e){}
  panel('My progress',function(body){
   body.innerHTML='<p class="sheet-p">Kept in this browser only. Nothing is '
    +'sent anywhere, and clearing your browser data clears it.</p>'
    +'<div class="pper" role="tablist" aria-label="Which period">'
    +'<button type="button" data-per="day">Today</button>'
    +'<button type="button" data-per="week">This week</button>'
    +'<button type="button" data-per="all">All time</button></div>'
    +'<div class="pstat"><p class="sheet-p">Loading…</p></div><div class="psince"></div>'
    +'<div class="pshare"></div><div class="plabels"></div><div class="pbyl"></div><div class="plist"></div>';
   Learn.ready.then(function(e){
    if(!e){body.querySelector('.pstat').innerHTML='<p class="sheet-p">Your progress could not be '
      +'opened in this browser (private browsing, or storage turned off).</p>';return;}
    return Promise.resolve(e.attempts()).catch(function(){return [];}).then(function(att){
     draw(e,att||[]);
    });
   });
   function since(p){
    if(p==='all')return 0;
    var d=new Date();d.setHours(0,0,0,0);
    return p==='day'?d.getTime():d.getTime()-6*864e5;
   }
   // when a word became learned: its first right answer a day or more after the first
   function learnedAt(it){
    var ok=it.ok||[],i,gap=(e0().S.learned_gap_h||20)*36e5;
    for(i=1;i<ok.length;i++)if(ok[i]-ok[0]>=gap)return ok[i];
    return it.last||0;
   }
   var E=null;function e0(){return E;}
   function draw(e,att){
    E=e;
    var t0=since(per),items=e.items(),th=items.filter(function(x){return x.dir==='th'&&e.word(x.id);}),
        asked=att.filter(function(a){return a.kind!=='meet'&&(a.at||0)>=t0;}),
        right=asked.filter(function(a){return a.right;}).length,
        acc=asked.length?Math.round(100*right/asked.length):null,
        reviews=asked.filter(function(a){return a.review;}).length,
        metN=th.filter(function(x){var w=x.met||(x.seen?x.born:0);return (x.seen||x.met)&&(w||0)>=t0;}).length,
        learnedN=th.filter(function(x){var L=e.label(x.id,'th');
          return (L==='learned'||L==='longterm')&&learnedAt(x)>=t0;}).length,
        days=Days.all(),d0=new Date(t0),key0=t0?d0.getFullYear()+'-'+('0'+(d0.getMonth()+1)).slice(-2)+'-'+('0'+d0.getDate()).slice(-2):'',
        studied=days.filter(function(d){return d>=key0;}).length,
        run=Days.streak(),soon=e.dueSoon(),dueN=e.dueIds().length,
        word={day:'today',week:'this week',all:'in all'}[per];
    body.querySelectorAll('.pper button').forEach(function(b){
     b.classList.toggle('on',b.dataset.per===per);b.setAttribute('aria-selected',b.dataset.per===per?'true':'false');});
    var st=body.querySelector('.pstat');
    st.innerHTML='<div class="pc ok"><b>'+learnedN+'</b>words learned '+word+'</div>'
     +'<div class="pc"><b>'+metN+'</b>new words met</div>'
     +'<div class="pc"><b>'+asked.length+'</b>answers</div>'
     +'<div class="pc"><b>'+(acc===null?'—':acc+'%')+'</b>answered right</div>'
     +'<div class="pc"><b>'+reviews+'</b>reviews done</div>'
     +'<div class="pc'+(dueN?' warn':'')+'"><b>'+dueN+'</b>due now'+(soon.tomorrow?' · '+soon.tomorrow+' tomorrow':'')+'</div>'
     +'<div class="pc'+(run>1?' ok':'')+'"><b>'+run+'</b>day'+(run===1?'':'s')+' in a row</div>'
     +'<div class="pc"><b>'+(per==='day'?(studied?'yes':'not yet'):studied)+'</b>'+(per==='day'?'studied today':'day'+(studied===1?'':'s')+' studied')+'</div>';
    if(dueN){var rv=document.createElement('a');rv.className='mrev pgo';rv.href=base()+'/problems/#review';
     rv.textContent='Review the '+dueN+' due now →';st.appendChild(rv);}
    // the answer log is only as old as the engine on this site: say so
    var first=att.length?att[0].at:0,ps=body.querySelector('.psince');
    ps.textContent=first&&per==='all'?'Answers counted since '+new Date(first).toLocaleDateString()+'.':'';
    // every word by how well it is known (all time)
    var sm=e.summary().th,lab=body.querySelector('.plabels'),
        rows=[['met','met at least once'],['recognises','picked out of four'],['recalls','remembered with no help'],
              ['learned','remembered on two different days'],['longterm','learned, and still there weeks later']];
    lab.innerHTML='<div class="ph">Your words, all time</div>'+rows.map(function(r){
     return '<div class="plab"><b>'+sm[r[0]]+'</b><span>'+PLAB[r[0]]+'</span><small>'+r[1]+'</small></div>';}).join('');
    // the lessons studied, each with the same bar as the menu
    var byl=body.querySelector('.pbyl');byl.innerHTML='';
    var L=(mnu&&mnu.lessons)||(idx&&idx.lessons)||[],names={},i;
    for(i=0;i<L.length;i++)names[L[i].folder]=L[i].title;
    var mine=[];
    Object.keys(names).forEach(function(f){var s2=Prog.lesson(f);if(s2&&s2.met)mine.push([f,s2]);});
    if(!L.length){var seenL={};th.forEach(function(x){var w=e.word(x.id);if(w&&w.lesson&&!seenL[w.lesson]){seenL[w.lesson]=1;
     var s3=Prog.lesson(w.lesson);if(s3&&s3.met)mine.push([w.lesson,s3]);}});}
    mine.sort(function(a,b){return b[1].pct-a[1].pct||b[1].met-a[1].met;});
    if(mine.length){
     byl.innerHTML='<div class="ph">By lesson</div>';
     mine.slice(0,60).forEach(function(m){
      var a=document.createElement('a');a.className='pl';a.href=base()+'/'+m[0]+'/';
      var n=document.createElement('span');n.className='pln';
      n.textContent=names[m[0]]||m[0].replace(/^\d+-/,'').replace(/-/g,' ');
      var c=document.createElement('span');c.className='plc';c.textContent=m[1].learned+'/'+m[1].total;
      a.appendChild(n);a.appendChild(Prog.bar(m[1]));a.appendChild(c);byl.appendChild(a);
     });
    }
    // and every word, the ones not sticking first
    var list=body.querySelector('.plist'),v=e.vocab();
    if(!v.length){
     list.innerHTML='<p class="sheet-p">Nothing yet. Answer a question, or '
      +'press <b>✓ I know it</b> on a card, and it will show up here.</p>';
    }else{
     var rank={met:0,recognises:1,recalls:2,learned:3,longterm:4};
     v.sort(function(a,b){var la=rank[a.dirs.th]||0,lb=rank[b.dirs.th]||0;
      return la-lb||(b.wrong-a.wrong)||(b.last-a.last);});
     var now=Date.now(),html='<div class="ph">Every word</div><table class="ptab"><tr><th>Word</th><th>Meaning</th>'
      +'<th>Right</th><th>Wrong</th><th>How it stands</th><th>Next review</th></tr>';
     for(i=0;i<v.length&&i<400;i++){
      var r=v[i],it=e.item(r.id,'th')||{},L2=r.dirs.th||'met',due=it.due&&it.box?Math.round((it.due-now)/864e5):null;
      html+='<tr><td lang="'+(document.documentElement.lang||'')+'">'+esc(r.word.th)+'</td><td>'+esc(r.word.en)+'</td>'
       +'<td class="n">'+r.right+'</td><td class="n">'+r.wrong+'</td>'
       +'<td class="'+(rank[L2]>=3?'ok':'warn')+'">'+(PLAB[L2]||L2)+'</td>'
       +'<td class="n">'+(due===null?'—':due<=0?'now':due===1?'tomorrow':'in '+due+' days')+'</td></tr>';
     }
     list.innerHTML=html+'</table>'
      +'<p class="sheet-p" style="margin:14px 0 0">A word is <b>learned</b> once you have remembered it '
      +'on two different days, and comes back to review just as you are likely to start forgetting it. '
      +'The same record is used by every lesson, the quiz and Flash the Cat.</p>'
      +'<div class="sheet-row"><button class="wipe">Forget all of it</button></div>';
     list.querySelector('.wipe').addEventListener('click',function(){
      if(!this.dataset.sure){this.dataset.sure='1';
       this.textContent='Forget every word, here and in the game — press again to be sure';return;}
      e.resetAll();
      Promise.resolve(Progress.clear()).then(function(){knownNow={};progressPanel();});
     });
    }
    // share the numbers, never the words
    var sh=body.querySelector('.pshare'),host=location.host||'this site',
        lang=document.documentElement.lang==='th'?'Thai ':'';
    var text=per==='day'?'I learned '+learnedN+' '+lang+'words today on '+host+' ('+sm.learned+' so far).'
     :per==='week'?'I learned '+learnedN+' '+lang+'words this week on '+host+', '+run+' day'+(run===1?'':'s')+' in a row ('+sm.learned+' so far).'
     :'I have learned '+sm.learned+' '+lang+'words on '+host+'.';
    sh.innerHTML='<button type="button" class="cbtn pshb">Share this</button><span class="pshm"></span>';
    sh.querySelector('.pshb').onclick=function(){
     var m=sh.querySelector('.pshm'),url=location.origin+(base()?new URL((base()||'.')+'/',location.href).pathname:'/');
     if(navigator.share)navigator.share({title:document.title,text:text,url:url}).catch(function(){});
     else if(navigator.clipboard)navigator.clipboard.writeText(text+' '+url).then(function(){m.textContent='Copied.';},
      function(){m.textContent=text;});
     else m.textContent=text;
    };
   }
   body.querySelector('.pper').addEventListener('click',function(ev){
    var b=ev.target.closest?ev.target.closest('[data-per]'):null;if(!b||!E)return;
    per=b.dataset.per;try{localStorage.setItem('wb.pper',per);}catch(x){}
    Promise.resolve(E.attempts()).catch(function(){return [];}).then(function(a){draw(E,a||[]);});
   });
  });
 }
 function esc(t){var d=document.createElement('div');d.textContent=t||'';
                 return d.innerHTML;}

 var pBtn=document.getElementById('mm-progress');
 if(pBtn)pBtn.addEventListener('click',progressPanel);

 // --- About and Guide are one page: the start-here guide
 var aBtn=document.getElementById('mm-about');
 if(aBtn)aBtn.addEventListener('click',function(){
  location.href=base()+'/start/#about';
 });
 // --- how big the words are
 //
 // Not the browser's zoom, which scales the gaps and the pictures with it
 // and eventually pushes the columns off the screen. This turns type size
 // alone: one number, which every size in the stylesheet is a multiple of.
 var FS=[0.85,0.925,1,1.1,1.25,1.4,1.6],FSDEF=2;
 function setFS(i,save){
  i=Math.max(0,Math.min(FS.length-1,i));
  fsAt=i;
  document.documentElement.style.setProperty('--fs',FS[i]);
  var row=document.getElementById('mm-text');
  if(row){
   row.querySelector('.fsnow').textContent=Math.round(FS[i]*100)+'%';
   row.querySelector('[data-fs="-1"]').disabled=(i===0);
   row.querySelector('[data-fs="1"]').disabled=(i===FS.length-1);
  }
  if(save)try{localStorage.setItem('wb.fs',String(i));}catch(e){}
 }
 var fsAt=FSDEF,fsRow=document.getElementById('mm-text');
 if(fsRow)fsRow.addEventListener('click',function(e){
  var b=e.target.closest?e.target.closest('[data-fs]'):null;
  if(!b||b.disabled)return;
  b.blur();
  setFS(fsAt+parseInt(b.dataset.fs,10),true);
 });

 // --- everything back where it started
 //
 // Four separate things get moved about — the width of the columns, where the
 // card sits and how big it is, what is written on each side of it, and how
 // many wrong answers the quiz offers. One press puts all four back, because
 // a reader who has made a mess of the layout does not want to hunt for four
 // different ways out of it.
 function resetLayout(){
  mmOpen(false);
  // Cleared first, because the card reads where it was left when it is built
  // and would otherwise be rebuilt back into the corner it was dragged to.
  try{localStorage.removeItem('wb.fc');localStorage.removeItem('wb.cols');
      localStorage.removeItem('wb.sides');
      localStorage.removeItem('wb.wrongs');}catch(e){}
  resetWidths();
  sides={front:SIDES_DEFAULT.front.slice(),back:SIDES_DEFAULT.back.slice()};
  wrongs=3;
  // Rebuilding the mode is what actually moves the card back to the middle:
  // its position is set when it is made, not on every draw.
  var was=mode;
  setMode('info');
  setMode(was);
  // And cleared again: resetWidths and the rebuilt quiz bar each write down
  // what they have just set. What is wanted is no preference at all, so that
  // a later change of default is picked up rather than overwritten.
  try{localStorage.removeItem('wb.cols');
      localStorage.removeItem('wb.wrongs');}catch(e){}
  // and say so, briefly, on the button that was pressed
  if(lBtn){var t=lBtn.querySelector('.t'),was2=t.textContent;
           t.textContent='Layout reset';
           setTimeout(function(){t.textContent=was2;},1600);}
 }
 var lBtn=document.getElementById('mm-reset');
 if(lBtn)lBtn.addEventListener('click',resetLayout);

 var gBtn=document.getElementById('mm-guide');
 if(gBtn)gBtn.addEventListener('click',function(){
  location.href=base()+'/start/';
 });

 // What was chosen last time, before the first paint has anything to argue
 // with. The theme is also set in the head, so the page never flashes dark.
 try{document.documentElement.classList.remove('light-pre');
     setTheme(localStorage.getItem('wb.theme')==='light');
     var fk=parseInt(localStorage.getItem('wb.fs'),10);
     setFS(isNaN(fk)?FSDEF:fk,false);
     // On a wide screen the lessons are a column beside the lesson and start
     // open, unless the reader put them away last time. On a phone they are
     // a sheet over the whole lesson, and one left open would greet the next
     // page with a wall of links, so a phone always starts with them put
     // away - without writing that down, so it does not undo the choice made
     // on a laptop sharing the same browser profile.
     var lk=localStorage.getItem('wb.lessons');
     if(phone())setLessons(false,true);
     else setLessons(lk===null?true:lk!=='0');}catch(e){}
 // and what you already know, so a card can say so the moment it is drawn
 Progress.all().then(function(rows){
  for(var i=0;i<rows.length;i++)knownNow[rows[i].id]=rows[i].state;
  if(mode==='card')drawCard();
 });

 // ----------------------------------------------------- the video column
 //
 // Only on a lesson made from a video, and only once asked for. Two ways to
 // run it, which are the same two facts in opposite orders: the cards lead
 // and the video follows them, or the video leads and the cards follow it.
 //
 // Called `sync`, not `mode`: this file already has modes — info, card and
 // quiz — and one shared scope. Two `setMode` functions in it meant the later
 // one silently replaced the earlier, and the view modes stopped working the
 // moment a video lesson was built.
 var ytbtn=document.getElementById('ytbtn'),
     ytpane=document.getElementById('ytpane'),
     ytframe=document.getElementById('ytframe'),
     gripa=document.getElementById('gripa'),gripb=document.getElementById('gripb'),
     page=document.querySelector('.page'),
     vid=document.body.dataset.yt||'',
     player=null,sync='slide',ticker=null,seeking=0;

 function atOf(c){var v=c&&c.dataset.at;return v?parseInt(v,10):null;}
 var stops=[];                                  // [ms, cardIndex], in order
 for(var ci=0;ci<cards.length;ci++){
  var ms=atOf(cards[ci]);
  if(ms!==null&&isFinite(ms))stops.push([ms,ci]);
 }
 stops.sort(function(a,b){return a[0]-b[0];});

 function cardAt(ms){                           // the last word said by now
  var lo=0,hi=stops.length-1,best=-1;
  while(lo<=hi){var mid=(lo+hi)>>1;
   if(stops[mid][0]<=ms){best=stops[mid][1];lo=mid+1;}else hi=mid-1;}
  return best;
 }

 // Moving to a card seeks the video, unless the video is the one moving us —
 // otherwise the two would chase each other a quarter of a second apart.
 function cue(byUser){
  if(!player||!player.seekTo)return;
  if(sync!=='slide'&&!(sync==='video'&&byUser))return;
  var ms=atOf(cardAtPos(at));
  if(ms===null)return;
  seeking=Date.now();
  player.seekTo(ms/1000,true);
 }

 function follow(){
  if(sync!=='video'||!player||!player.getCurrentTime)return;
  if(Date.now()-seeking<700)return;
  var t=player.getCurrentTime();
  if(typeof t!=='number')return;
  var want=cardAt(Math.round(t*1000));
  if(want>=0&&want!==at)show(want);
 }

 function setSync(m){
  sync=(m==='slide'||m==='video')?m:'';
  var b=ytpane?ytpane.querySelectorAll('.ymode'):[];
  for(var i=0;i<b.length;i++)
   b[i].classList.toggle('on',b[i].dataset.sync===sync);
  document.body.classList.toggle('yt-lead',sync==='video');
  try{localStorage.setItem('wb.ytmode',sync);}catch(e){}
  if(sync==='slide')cue();
 }

 // The player is built the first time the column is opened and never before,
 // so a reader who leaves it shut never fetches anything from YouTube.
 function makePlayer(){
  if(player||!vid)return;
  function build(){
   if(!window.YT||!window.YT.Player)return;
   ytframe.innerHTML='';
   var host=document.createElement('div');ytframe.appendChild(host);
   player=new YT.Player(host,{videoId:vid,
    host:'https://www.youtube-nocookie.com',
    playerVars:{rel:0,modestbranding:1,playsinline:1},
    events:{onReady:function(){if(sync==='slide')cue();}}});
   if(ticker)clearInterval(ticker);
   ticker=setInterval(follow,250);
  }
  if(window.YT&&window.YT.Player){build();return;}
  var prev=window.onYouTubeIframeAPIReady;
  window.onYouTubeIframeAPIReady=function(){if(prev)prev();build();};
  if(!document.getElementById('ytapi')){
   var s=document.createElement('script');s.id='ytapi';
   s.src='https://www.youtube.com/iframe_api';
   s.onerror=function(){ytframe.innerHTML=
     '<div class="ytload">The video could not be loaded.</div>';};
   document.head.appendChild(s);
  }
 }

 // "Hear it in the real clip" (the quiz): open the video, play the moment the
 // word is said with a second either side, then stop. The reader's own way of
 // following the video is put back afterwards.
 var clipStop=null;
 window.wbClip=function(ms,endMs){
  if(!vid)return;
  if(!document.body.classList.contains('yt-on'))ytOn(true);
  var was=sync;sync='';
  var t0=Math.max(0,ms-1000)/1000,len=Math.max(1500,(endMs||ms+1500)-ms)+1800;
  var go=function(){
   if(!player||!player.seekTo){setTimeout(go,300);return;}
   seeking=Date.now();
   try{player.seekTo(t0,true);player.playVideo();}catch(e){}
   clearTimeout(clipStop);
   clipStop=setTimeout(function(){try{player.pauseVideo();}catch(e){}sync=was;},len);
  };
  go();
 };
 function ytOn(on){
  document.body.classList.toggle('yt-on',on);
  if(ytpane)ytpane.hidden=!on;
  if(gripa)gripa.hidden=!on;
  if(ytbtn)ytbtn.setAttribute('aria-pressed',on?'true':'false');
  try{localStorage.setItem('wb.yt',on?'1':'0');}catch(e){}
  if(on)makePlayer();
 }
 if(ytbtn){
  ytbtn.onclick=function(){
   ytOn(!document.body.classList.contains('yt-on'));};
  if(ytpane)ytpane.addEventListener('click',function(e){
   var m=e.target.closest?e.target.closest('[data-sync]'):null;
   // pressing the mode you are already in turns it off: watch the video
   // without it moving anything, and move the cards without it seeking
   if(m)setSync(sync===m.dataset.sync?'':m.dataset.sync);
   if(e.target.id==='ytreset')resetWidths();
  });
  try{var mm=localStorage.getItem('wb.ytmode');
      if(mm!==null)setSync(mm);
      if(localStorage.getItem('wb.yt')==='1')ytOn(true);}catch(e){}
 }

 // ------------------------------------------------------------ the grips
 //
 // Three panels, two handles, and a way back. What is remembered is the
 // proportions, not the pixels, so the same reader on a different window
 // gets the same balance rather than a column that no longer fits.
 var WIDTHS=['--wyt','--wa','--wb'],DEF=[1.15,1,1];
 function panes(){
  var on=document.body.classList.contains('yt-on');
  return on?[ytpane,document.getElementById('pic'),
             document.querySelector('.right')]
           :[null,document.getElementById('pic'),
             document.querySelector('.right')];
 }
 function saveWidths(v){
  try{localStorage.setItem('wb.cols',JSON.stringify(v));}catch(e){}
 }
 function applyWidths(v){
  for(var i=0;i<WIDTHS.length;i++)
   page.style.setProperty(WIDTHS[i],v[i]+'fr');
 }
 function resetWidths(){
  applyWidths(DEF);saveWidths(DEF);
 }
 try{var kept=JSON.parse(localStorage.getItem('wb.cols')||'null');
     if(kept&&kept.length===3&&kept.every(function(n){
       return typeof n==='number'&&n>0.05&&n<20;}))applyWidths(kept);
 }catch(e){}

 function drag(grip,lower){
  if(!grip)return;
  grip.addEventListener('dblclick',resetWidths);
  grip.addEventListener('keydown',function(e){
   var d=e.key==='ArrowLeft'?-24:e.key==='ArrowRight'?24:0;
   if(!d)return;e.preventDefault();nudge(lower,d);
  });
  grip.addEventListener('pointerdown',function(e){
   if(phone())return;
   e.preventDefault();
   // Capture keeps the drag alive when the pointer outruns the 6px handle.
   // It is a nicety, not the mechanism, and it throws on a pointer the
   // browser no longer recognises — so losing it must not lose the drag.
   try{grip.setPointerCapture(e.pointerId);}catch(err){}
   grip.classList.add('dragging');
   document.body.classList.add('resizing');
   var x=e.clientX;
   function move(ev){var dx=ev.clientX-x;x=ev.clientX;nudge(lower,dx);}
   function up(ev){
    grip.classList.remove('dragging');
    document.body.classList.remove('resizing');
    grip.removeEventListener('pointermove',move);
    grip.removeEventListener('pointerup',up);
    grip.removeEventListener('pointercancel',up);
    try{grip.releasePointerCapture(ev.pointerId);}catch(err){}
   }
   grip.addEventListener('pointermove',move);
   grip.addEventListener('pointerup',up);
   grip.addEventListener('pointercancel',up);
  });
 }
 // `lower` is which of the three panes gives room up when you drag right.
 function nudge(lower,dx){
  var p=panes(),MIN=150,w=[],i;
  for(i=0;i<3;i++)w.push(p[i]?p[i].getBoundingClientRect().width:0);
  var a=lower,b=lower+1;
  if(!p[a]||!p[b])return;
  if(w[a]+dx<MIN||w[b]-dx<MIN)return;
  w[a]+=dx;w[b]-=dx;
  var total=w[0]+w[1]+w[2];
  if(!total)return;
  var v=[w[0]/total*3,w[1]/total*3,w[2]/total*3];
  if(!p[0])v[0]=DEF[0];              // the video column is shut; leave it be
  applyWidths(v);saveWidths(v);
 }
 drag(gripa,0);            // between the video and the picture
 drag(gripb,1);            // between the picture and the word
 // ================================================ the menu's own record
 //
 // Dan's new menu: "Continue where you left off", how far the reader has got
 // in each lesson, and courses of their own — "I want users to be able to
 // build their own course using our data, we can save what they create using
 // dexiejs". All of it is the reader's, kept in their browser and never sent
 // anywhere; there is nothing to send it to.
 (function(){
  if(!nav)return;
  // ---- how far: words LEARNED per lesson, from the learning engine (Prog
  // works it out; this keeps the old name for the bits below that count)
  function known(){
   function upd(){
    var L=(mnu&&mnu.lessons)||(idx&&idx.lessons)||[],k={},i,st;
    for(i=0;i<L.length;i++){st=Prog.lesson(L[i].folder);if(st)k[L[i].folder]=st.learned;}
    if(!L.length&&typeof NAVJ==='object'&&NAVJ)for(i=0;i<(NAVJ.l||[]).length;i++){
     st=Prog.lesson(NAVJ.l[i][0]);if(st)k[NAVJ.l[i][0]]=st.learned;}
    KNOWN=k;paintCont();paintToday();paintCourses();
   }
   window.addEventListener('wb:prog',upd);
   if(Prog.ready())upd();
   return Promise.resolve();
  }
  function lessonOf(folder){
   var L=(mnu&&mnu.lessons)||(idx&&idx.lessons)||[],i;
   for(i=0;i<L.length;i++)if(L[i].folder===folder)return L[i];
   return null;
  }
  function catName(folder){
   var w=nav.querySelector('.catwrap[data-cat="'+folder+'"]');
   if(w)return w.dataset.name;
   var a=nav.querySelector('a.item[href$="/'+folder+'/"] .lb');
   return a?a.textContent:folder.replace(/^c-/,'').replace(/-/g,' ');
  }
  function withMenu(cb){
   if(mnu||idx){cb();return;}
   var once=function(){window.removeEventListener('wb:index',once);cb();};
   window.addEventListener('wb:index',once);
   loadMenu();
  }

  // ---- Continue where you left off. Not on a lesson page — there, where
  // you are is the lesson in front of you and the block at the foot.
  var cont=document.getElementById('m-cont');
  function paintCont(){
   if(!cont)return;
   if(document.body.dataset.lesson){cont.hidden=true;return;}
   var r=recents()[0];
   if(!r||!r.folder){cont.hidden=true;return;}
   cont.hidden=false;
   cont.href=base()+'/'+r.folder+'/';
   cont.querySelector('.ctt').textContent=r.title||r.folder;
   var ctn=cont.querySelector('.ctn'),cs=cont.querySelector('.cs'),
       bar=cont.querySelector('.cbar'),L=(NAVJ&&NAVJ.l)||[],cat='',i,at=0,tot=0;
   for(i=0;i<L.length;i++)if(L[i][0]===r.folder)cat=L[i][1];
   if(cat)for(i=0;i<L.length;i++)if(L[i][1]===cat){tot++;if(L[i][0]===r.folder)at=tot;}
   ctn.textContent=tot?at+' of '+tot:'';
   cs.textContent=cat?catName(cat):'';
   var st=Prog.lesson(r.folder),w=st?st.total:0,k=st?st.learned:0;
   bar.hidden=!w;
   if(w)bar.firstElementChild.style.width=Math.min(100,Math.round(100*k/w))+'%';
  }

  // ---- Today's session (audit plan item 5: "make a daily session the
  // default: due reviews, then new items from the next path lesson, studied
  // in the engine"). The words due come first, most at risk first; then up to
  // TODAY_NEW words not met yet, from the first lesson in the course (menu
  // order: the path comes first) that still has some. Studied as flashcards
  // on the Review page, so every answer goes into the engine.
  var today=document.getElementById('m-today'),TODAY_NEW=8,TODAY_DUE=30;
  function nextLesson(eng){
   var L=(NAVJ&&NAVJ.l)||[],i,st;
   for(i=0;i<L.length;i++){
    st=Prog.lesson(L[i][0]);
    if(st&&st.total&&st.met<st.total)return L[i][0];
   }
   return '';
  }
  function paintToday(){
   if(!today)return;
   var eng=Learn.engine();
   if(!eng||!Prog.ready()){today.hidden=true;return;}
   var due=Math.min(TODAY_DUE,Prog.due()),nf=nextLesson(eng),L=nf?lessonOf(nf):null,
       st=nf?Prog.lesson(nf):null,nn=st?Math.min(TODAY_NEW,st.total-st.met):0;
   if(!due&&!nn){today.hidden=true;return;}
   today.hidden=false;
   today.querySelector('.ctt').textContent=(due?due+' to review':'')+(due&&nn?' + ':'')+(nn?nn+' new':'');
   var la=nn&&!(L&&L.title)?nav.querySelector('a.item[href$="/'+nf+'/"] .lb'):null,
       nm=(L&&L.title)||(la&&la.textContent)||nf.replace(/^\d+-/,'').replace(/-/g,' ');
   today.querySelector('.cs').textContent=nn?'New from: '+nm.charAt(0).toUpperCase()+nm.slice(1):'Reviews only';
  }
  if(today)today.addEventListener('click',function(e){
   e.preventDefault();
   var eng=Learn.engine();if(!eng)return;
   if(today.dataset.busy)return;today.dataset.busy='1';
   var list=reviewList(eng).slice(0,TODAY_DUE),seen={},nf=nextLesson(eng);
   list.forEach(function(x){seen[x.id]=1;});
   var go=function(){
    if(!list.length){location.href=base()+'/problems/#review';return;}
    today.querySelector('.cs').textContent='Getting the cards\u2026';
    fullCards(list).then(function(){
     stashList('wb.section',{id:'today',name:'Today\u2019s session',mode:'card',list:list},list);
     location.href=base()+'/problems/#section';
    });
   };
   if(!nf){go();return;}
   today.querySelector('.cs').textContent='Getting the new words\u2026';
   cardsOf(nf).then(function(cs){
    var n=0;
    cs.forEach(function(x){
     if(n>=TODAY_NEW||!x.id||seen[x.id])return;
     var s1=eng.stats([x.id]);if(s1&&s1.met)return;
     seen[x.id]=1;list.push(x);n++;
    });
    go();
   });
  });

  // ---- My lessons (it began as "My sections")
  //
  // Dan: "Build your own course is too complicated. I want to replace it with
  // My sections: we can create folders, and drop lessons/whole categories
  // into these, also remove them. They only help with grouping lessons for the
  // user. The lessons stay located in their original place." And "the user
  // can flashcard/quiz through the whole section" — "test everything, the
  // whole section, or categories/lessons".
  //
  // Dan, after the first version: "my sections should just be like windows
  // explorer, just drag and drop lessons/categories into it". So on a
  // computer dragging is the whole interface: drag a lesson or a category in
  // from anywhere (the list, All lessons, a category page), drag an item to a
  // new place in its folder, drag it to another folder to move it (Ctrl to
  // copy), drag it out of the folders to take it out (with Undo). A line
  // shows where it will land, and a closed folder opens if you hold an item
  // over it. Phones cannot drag reliably, so on a touch screen the small +
  // buttons stay (on a category's line, beside the heart on a lesson).
  //
  // A section is a name and a list of pointers: {type:'lesson',ref:folder} or
  // {type:'cat',ref:'c-beginner' | 's:c-beginner'}. A category is kept as a
  // category, so a lesson published into it later is in the section too.
  // Same database as the courses were (and the backup file still calls them
  // courses); a course saved before sections is read as a section of lessons.
  //
  // Dexie when the page managed to fetch it, plain IndexedDB when it did not,
  // one database either way — the same arrangement the progress table has,
  // and for the same reason: a section that disappears because a script did
  // not load is worse than one kept plainly.
  var Courses=(function(){
   var NAME='wordbase-courses',STORE='courses',impl=null;
   try{
    if(typeof Dexie!=='undefined'){
     var db=new Dexie(NAME);
     db.version(1).stores({courses:'id,at'});
     impl={all:function(){return db.courses.toArray();},
           put:function(c){return db.courses.put(c);},
           del:function(id){return db.courses.delete(id);}};
    }
   }catch(e){impl=null;}
   if(impl)return impl;
   var ready=null,mem={};
   function open(){
    if(ready)return ready;
    ready=new Promise(function(res){
     var req;
     try{req=indexedDB.open(NAME);}catch(e){return res(null);}
     req.onsuccess=function(e){
      var d=e.target.result;
      if(d.objectStoreNames.contains(STORE))return res(d);
      var v=d.version+1;d.close();
      var up;try{up=indexedDB.open(NAME,v);}catch(e2){return res(null);}
      up.onupgradeneeded=function(e2){var d2=e2.target.result;
       if(!d2.objectStoreNames.contains(STORE))d2.createObjectStore(STORE,{keyPath:'id'});};
      up.onsuccess=function(e2){res(e2.target.result);};
      up.onerror=function(){res(null);};
     };
     req.onerror=function(){res(null);};
     req.onblocked=function(){res(null);};
    });
    return ready;
   }
   function st(mode){return open().then(function(d){
    if(!d)return null;try{return d.transaction(STORE,mode).objectStore(STORE);}catch(e){return null;}});}
   return {
    all:function(){return st('readonly').then(function(s){
     if(!s)return Object.keys(mem).map(function(k){return mem[k];});
     return new Promise(function(res){var r=s.getAll();
      r.onsuccess=function(){res(r.result||[]);};r.onerror=function(){res([]);};});});},
    put:function(c){mem[c.id]=c;return st('readwrite').then(function(s){
     return new Promise(function(res){if(!s)return res(c);var r=s.put(c);
      r.onsuccess=function(){res(c);};r.onerror=function(){res(c);};});});},
    del:function(id){delete mem[id];return st('readwrite').then(function(s){
     return new Promise(function(res){if(!s)return res();var r=s.delete(id);
      r.onsuccess=function(){res();};r.onerror=function(){res();};});});}
   };
  })();
  CoursesStore=Courses;
  function chosen(){var v=false;try{v=!!localStorage.getItem('wb.courses');}catch(e){}return v;}
  function touched(){try{localStorage.setItem('wb.courses','1');}catch(e){}}
  var LIST=[],OPEN={};
  function newId(){return 'c'+Date.now().toString(36)+Math.random().toString(36).slice(2,6);}
  // whatever a row was saved as, a section: a course from before sections
  // (lessons:[...]) is a section of lessons, in its order
  function norm(c){
   if(!c||!c.id)return null;
   var items=Array.isArray(c.items)
    ?c.items.filter(function(x){return x&&typeof x.ref==='string'&&(x.type==='lesson'||x.type==='cat');})
    :(c.lessons||[]).filter(function(f){return typeof f==='string';})
      .map(function(f){return {type:'lesson',ref:f};});
   return {id:c.id,name:String(c.name||'My section').slice(0,80),items:items,
           made:c.made||c.at||Date.now(),at:c.at||0};
  }
  function sentOf(folder){
   var S=(mnu&&mnu.sentences)||(idx&&idx.sentences)||[],i;
   for(i=0;i<S.length;i++)if(S[i].folder===folder)return S[i];
   return null;
  }
  function lessonAny(f){return lessonOf(f)||sentOf(f);}
  function isCat(ref){return !!nav.querySelector('.catwrap[data-cat="'+ref.replace(/"/g,'')+'"]');}
  function catLabel(ref){
   var n=catName(ref);
   return ref.indexOf('s:')===0?n+' · sentences':n;
  }
  function itemTitle(it){
   if(it.type==='cat')return catLabel(it.ref);
   var l=lessonAny(it.ref),sx=it.ref.indexOf('sentences/')===0?' · sentences':'';
   return (l?l.title:it.ref.replace(/^.*\//,'').replace(/^\d+-/,'').replace(/-/g,' '))+sx;
  }
  function has(s,r){return s.items.some(function(x){return x.type===r.type&&x.ref===r.ref;});}
  // the lessons a list of items comes to, each once, in order
  function folders(items){
   var out=[],seen={};
   items.forEach(function(it){
    var fs=it.type==='cat'?(catRows(it.ref)||[]).map(function(l){return l.folder;}):[it.ref];
    fs.forEach(function(f){if(f&&!seen[f]){seen[f]=1;out.push(f);}});
   });
   return out;
  }
  function sizeOf(items){
   var fs=folders(items),w=0,ids=[],seen={};
   fs.forEach(function(f){var l=lessonAny(f);w+=l&&l.w||0;
    (Prog.ids(f)||[]).forEach(function(id){if(!seen[id]){seen[id]=1;ids.push(id);}});});
   var e=Learn.engine(),st=e&&ids.length?e.stats(ids):null;
   return {n:fs.length,w:st?st.total:w,st:st};
  }
  function itemSize(it){return sizeOf([it]);}
  function words(n){return n+' word'+(n===1?'':'s');}

  // ---- My lessons: the reader's part of the column, above a line, with the
  // course under it
  //
  // Dan: "make the whole categories area like windows explorer. We have the
  // user editable area, where they can drag whatever they want, add folders
  // etc, then a line clearly marking it off. And then our structured course
  // area." So the column is one tree in two parts:
  //   My lessons — yours: shortcuts (↗) to lessons and whole categories,
  //     loose or in folders (one level), in the order you drop them
  //   ─── the line ───
  //   The course — ours, as published; things are dragged out of it, never
  //     into it. Dropping one of your shortcuts back into it takes it out.
  // Loose shortcuts are kept as one more row of the same table, id 'root'.
  var TOUCH=false;
  try{TOUCH=!!(window.matchMedia&&!window.matchMedia('(hover:hover) and (pointer:fine)').matches);}catch(e){}
  var ROOT={id:'root',name:'My lessons',items:[],made:0};
  function isRoot(s){return !!s&&s.id==='root';}
  function nameOf(s){return isRoot(s)?'My lessons':s.name;}
  var OPENCAT={};

  var clist=document.getElementById('m-clist'),box0=document.getElementById('m-courses');
  function el2(tag,cls,text){var e=document.createElement(tag);if(cls)e.className=cls;
   if(text!==undefined)e.textContent=text;return e;}
  function btn(box,label,fn,cls){
   var b=document.createElement('button');b.type='button';b.className=cls||'cbtn';
   b.textContent=label;b.addEventListener('click',fn);if(box)box.appendChild(b);return b;
  }
  // The heading: "My lessons", with Study and + Folder beside it. A page
  // published before this has "My sections" and a big button under the
  // list; this file is newer than that page, so it puts them right.
  var mch=box0&&box0.querySelector('.mch');
  if(mch){var sp0=mch.querySelector('span');if(sp0)sp0.textContent='My lessons';
   var sm0=mch.querySelector('small');if(sm0)sm0.remove();}
  var mb=document.getElementById('m-newsec')||document.getElementById('m-build');
  if(mb){mb.id='m-newsec';mb.className='mnew';mb.textContent='+ Folder';mb.title='New folder';
   if(mch&&mb.parentNode!==mch)mch.appendChild(mb);}
  var mst=mch?el2('button','mnew mstudy','Study'):null;
  if(mst){mst.type='button';mst.title='Study everything in My lessons';mst.hidden=true;
   mch.insertBefore(mst,mb||null);}
  // the line between yours and ours: the course's own heading, made into one
  var cg=nav.querySelector('.grp');
  if(cg){cg.classList.add('course');
   var tn=cg.firstChild;if(tn&&tn.nodeType===3&&/Categories/.test(tn.nodeValue))tn.nodeValue='The course';}

  // A one-line name box. Typing only: a lesson dropped on it would otherwise
  // be pasted into it as its web address (Dan's screenshot, 8 Dec).
  function askName(anchor,start,done,host,before){
   var f=el2('form','secname'),i=el2('input');i.type='text';i.maxLength=80;
   i.placeholder='Folder name, e.g. My Bangkok trip';i.value=start||'';
   var ok=el2('button','cbtn primary','Save');ok.type='submit';
   var no=el2('button','cbtn','Cancel');no.type='button';
   f.appendChild(i);f.appendChild(ok);f.appendChild(no);
   i.addEventListener('drop',function(e){e.preventDefault();});
   anchor.hidden=true;
   if(host)host.insertBefore(f,before||null);
   else anchor.parentNode.insertBefore(f,anchor.nextSibling);
   function close(){f.remove();anchor.hidden=false;}
   f.addEventListener('submit',function(e){e.preventDefault();
    var v=(i.value||'').trim();if(!v){i.focus();return;}close();done(v);});
   no.addEventListener('click',close);
   i.addEventListener('keydown',function(e){if(e.key==='Escape'){e.preventDefault();close();}});
   setTimeout(function(){try{i.focus();i.select();}catch(e){}},30);
  }
  function allItems(){
   var out=[];
   [ROOT].concat(LIST).forEach(function(s){s.items.forEach(function(it){if(!has({items:out},it))out.push(it);});});
   return out;
  }
  function hrefOf(it){
   return base()+'/'+(it.type==='cat'
    ?(it.ref.indexOf('s:')===0?'sentences/'+it.ref.slice(2):it.ref):it.ref)+'/';
  }

  function paintCourses(){
   if(!clist)return;
   clist.innerHTML='';
   LIST.sort(function(a,b){return a.name.localeCompare(b.name,undefined,{sensitivity:'base',numeric:true});});
   LIST.forEach(function(s){clist.appendChild(drawSection(s));});
   clist.appendChild(drawRoot());
   if(mst)mst.hidden=!allItems().length;
  }
  // the shortcuts of one folder (or the loose ones), as rows
  function drawItems(s,ul){
   s.items.forEach(function(it,i){
    var row=el2('div','si'+(it.type==='cat'?' cat':''));row.dataset.i=String(i);
    var line=el2('div','sil');row.appendChild(line);
    var key=s.id+'|'+it.ref,copen=it.type==='cat'&&!!OPENCAT[key];
    if(it.type==='cat'){
     var cx=btn(line,'›',function(){if(OPENCAT[key])delete OPENCAT[key];else OPENCAT[key]=1;paintCourses();},
      'sicx'+(copen?' open':''));
     cx.setAttribute('aria-expanded',copen?'true':'false');cx.title=(copen?'Close ':'Open ')+catLabel(it.ref);
    }else line.appendChild(el2('span','sicx none'));
    var a=document.createElement('a');a.href=hrefOf(it);a.draggable=true;
    var t=el2('span','t');t.appendChild(el2('span','sc','↗'));
    t.appendChild(document.createTextNode(it.type==='cat'?catLabel(it.ref):itemTitle(it)));
    a.appendChild(t);
    var iz=it.type==='cat'?itemSize(it):null,L=it.type==='lesson'?lessonAny(it.ref):null;
    a.appendChild(el2('span','m',it.type==='cat'
      ?'Category · '+iz.n+' lessons'
      :(L?catLabel(L.folder.indexOf('sentences/')===0?'s:'+L.cat:L.cat)+(L.w?' · '+words(L.w):'')
         :'no longer on the site')));
    a.appendChild(Prog.bar(it.type==='cat'?Prog.cat(it.ref):Prog.lesson(it.ref)));
    line.appendChild(a);
    var rm=btn(line,'✕',function(){takeOut(s,i);},'sirm');
    rm.title='Take it out of My lessons (the lesson stays in the course)';
    rm.setAttribute('aria-label','Take '+itemTitle(it)+' out');
    if(copen){
     var sub=el2('div','sisub');
     (catRows(it.ref)||[]).forEach(function(l){
      var la=document.createElement('a');la.className='sil2';la.href=base()+'/'+l.folder+'/';
      la.appendChild(el2('span','t',l.title));la.appendChild(Prog.bar(Prog.lesson(l.folder)));
      sub.appendChild(la);
     });
     row.appendChild(sub);
    }
    ul.appendChild(row);
   });
  }
  function drawSection(s){
   var z=sizeOf(s.items),open=!!OPEN[s.id];
   var w=el2('div','sec'+(open?' open':''));w.dataset.id=s.id;
   var line=el2('div','secline');
   var x=el2('button','secx','›');x.type='button';
   x.setAttribute('aria-expanded',open?'true':'false');
   x.title=(open?'Close ':'Open ')+s.name;
   var h=el2('button','sech');h.type='button';
   var sn=el2('span','sn');sn.appendChild(el2('span','fic','📁'));
   sn.appendChild(document.createTextNode(s.name));h.appendChild(sn);
   h.appendChild(el2('span','sm',s.items.length
    ?z.n+' lesson'+(z.n===1?'':'s')+(z.w?' · '+words(z.w):'')
    :'empty'));
   if(z.st)h.appendChild(Prog.bar(z.st));
   function toggle(){if(OPEN[s.id])delete OPEN[s.id];else OPEN[s.id]=1;paintCourses();}
   x.addEventListener('click',toggle);h.addEventListener('click',toggle);
   line.appendChild(x);line.appendChild(h);
   w.appendChild(line);
   if(!open)return dropOn(w,s);
   var box=el2('div','secbox');
   var ul=el2('div','secitems');drawItems(s,ul);box.appendChild(ul);
   if(!s.items.length)box.appendChild(el2('p','secempty',TOUCH
    ?'Empty folder. Press and hold a lesson or a category in the course to put it here.'
    :'Empty folder. Drag lessons or whole categories into it.'));
   var bt=el2('div','secbtns');
   var st=btn(bt,'Study',function(){studyPanel(s);},'cbtn primary');
   st.disabled=!s.items.length;
   var more=btn(bt,'⋯',function(){mm.hidden=!mm.hidden;},'cbtn secmore');
   more.title='Rename, export or delete';more.setAttribute('aria-label','More for '+s.name);
   box.appendChild(bt);
   var mm=el2('div','secmenu');mm.hidden=true;
   var rn=btn(mm,'Rename',function(){askName(rn,s.name,function(v){s.name=v;save(s);});});
   btn(mm,'Export file',function(){exportCourse(s);});
   btn(mm,'Delete folder',function(){
    if(this.dataset.sure){delete OPEN[s.id];
     Promise.resolve(Courses.del(s.id)).then(loadCourses);return;}
    this.dataset.sure='1';this.textContent='Delete — press again (lessons are not touched)';
   },'cbtn danger');
   box.appendChild(mm);
   w.appendChild(box);
   return dropOn(w,s);
  }
  // the loose shortcuts, under the folders, and the place to drop
  function drawRoot(){
   var w=el2('div','sec root');w.dataset.id='root';
   var ul=el2('div','secitems');drawItems(ROOT,ul);w.appendChild(ul);
   var nothing=!ROOT.items.length&&!LIST.length;
   w.appendChild(el2('div','secstrip'+(nothing?' big':''),nothing
    ?(TOUCH?'Press and hold a lesson or a category in the course below to add it here.'
           :'Drag lessons or whole categories here from the course below.')
    :'Drop here'));
   return dropOn(w,ROOT);
  }
  function loadCourses(){
   return Promise.resolve(Courses.all()).then(function(rows){
    var all=(rows||[]).map(norm).filter(Boolean);
    ROOT=all.filter(isRoot)[0]||{id:'root',name:'My lessons',items:[],made:0};
    LIST=all.filter(function(s){return !isRoot(s);});
    paintCourses();})
    .catch(function(){});
  }
  function rowOf(s){return {id:s.id,name:isRoot(s)?'My lessons':s.name,items:s.items,
   made:s.made||Date.now(),at:s.at,kind:isRoot(s)?'root':'section'};}
  function save(s){return saveAll([s]);}
  function saveAll(list){
   touched();if(typeof Backup!=='undefined')Backup.touched();
   return Promise.all(list.map(function(s){s.at=Date.now();return Promise.resolve(Courses.put(rowOf(s)));}))
    .then(loadCourses);
  }
  function add(s,r){
   if(!r||has(s,r))return Promise.resolve(false);
   s.items.push({type:r.type,ref:r.ref});if(!isRoot(s))OPEN[s.id]=1;
   return save(s).then(function(){return true;});
  }
  function makeSection(name,first){
   var s={id:newId(),name:name,items:first?[{type:first.type,ref:first.ref}]:[],made:Date.now()};
   OPEN[s.id]=1;
   return save(s).then(function(){return s;});
  }
  function exportCourse(c){
   try{
    var blob=new Blob([JSON.stringify({kind:'wordbase-course',v:2,
     site:location.host,course:{name:c.name,items:c.items,
      lessons:c.items.filter(function(x){return x.type==='lesson';}).map(function(x){return x.ref;})}},null,1)],
     {type:'application/json'});
    var a=document.createElement('a');a.href=URL.createObjectURL(blob);
    a.download=(c.name||'folder').replace(/[^\w\- ]+/g,'').trim().replace(/\s+/g,'-')+'.course.json';
    document.body.appendChild(a);a.click();
    setTimeout(function(){URL.revokeObjectURL(a.href);a.remove();},1000);
   }catch(e){}
  }

  // ---- dragging, the Explorer way
  //
  // DRAG is what is being carried: {type,ref} from the course (or any lesson
  // link on the page), plus {from,i} when it is one of your shortcuts. Where
  // it lands is worked out on every dragover and drawn as a line (.ins-b /
  // .ins-a on a row) or as the folder lit up (.over).
  function rootPath(){
   try{return new URL((base()||'.')+'/',location.href).pathname;}catch(e){return '/';}
  }
  function refFromUrl(u){
   var p;try{var U=new URL(u,location.href);if(U.origin!==location.origin&&!/inaflash\.cards$/.test(U.hostname))return null;p=U.pathname;}catch(e){return null;}
   var r=rootPath();if(p.indexOf(r)===0)p=p.slice(r.length);
   p=p.replace(/index\.html$/,'').replace(/^\/+|\/+$/g,'');
   if(!p)return null;
   if(isCat(p))return {type:'cat',ref:p};
   if(p.indexOf('sentences/')===0&&isCat('s:'+p.slice(10)))return {type:'cat',ref:'s:'+p.slice(10)};
   if(lessonAny(p))return {type:'lesson',ref:p};
   return null;
  }
  function byId(id){if(id==='root')return ROOT;
   for(var i=0;i<LIST.length;i++)if(LIST[i].id===id)return LIST[i];return null;}
  // what a link stands for: one of your shortcuts, or a lesson or category
  function refAt(a){
   var row=a.closest('.si'),w=row&&row.closest('.sec');
   if(row&&w&&!a.closest('.sisub')){
    var s=byId(w.dataset.id),it=s&&s.items[+row.dataset.i];
    return it?{type:it.type,ref:it.ref,from:s.id,i:+row.dataset.i}:null;
   }
   var cw=a.closest('.catline')?a.closest('.catwrap'):null;
   return cw?{type:'cat',ref:cw.dataset.cat}:refFromUrl(a.getAttribute('href')||'');
  }
  var DRAG=null,AT=null,spring=null;
  function marks(off){
   var o=document.querySelectorAll('.sec.over,.si.ins-b,.si.ins-a,.mnew.over');
   for(var i=0;i<o.length;i++)o[i].classList.remove('over','ins-b','ins-a');
   if(off){document.body.classList.remove('sec-drag','sec-out');clearTimeout(spring);spring=null;}
  }
  function zone(t){
   if(!t||!t.closest)return null;
   if(box0&&box0.contains(t))return 'mine';
   if(t.closest('#nav'))return 'course';
   return null;
  }
  document.addEventListener('dragstart',function(e){
   var a=e.target&&e.target.closest?e.target.closest('a[href]'):null;
   DRAG=a?refAt(a):null;
   if(!DRAG)return;
   try{e.dataTransfer.effectAllowed='copyMove';}catch(x){}
   document.body.classList.add('sec-drag');
   // My lessons is out of sight when the column is scrolled down; it is
   // where things go, so it comes into view
   if(box0&&!DRAG.from&&box0.getBoundingClientRect().bottom<60)try{box0.scrollIntoView({block:'nearest'});}catch(x){}
  });
  document.addEventListener('dragend',function(){DRAG=null;AT=null;marks(true);});
  // Not over a folder or a row: in My lessons that means "loose, at the
  // end"; in the course it means "take it out" (only for your shortcuts —
  // nothing is ever dropped into the course).
  function own(t){return t&&t.closest&&(t.closest('.sec')||t.closest('#m-newsec'));}
  document.addEventListener('dragover',function(e){
   if(!DRAG||own(e.target))return;
   var z=zone(e.target);
   if(z==='mine'){
    e.preventDefault();try{e.dataTransfer.dropEffect=DRAG.from&&!e.ctrlKey?'move':'copy';}catch(x){}
    marks();document.body.classList.remove('sec-out');
    var rw=clist&&clist.querySelector('.sec.root');if(rw)rw.classList.add('over');
    AT={id:'root',i:ROOT.items.length};return;
   }
   if(z==='course'&&DRAG.from){
    e.preventDefault();try{e.dataTransfer.dropEffect='move';}catch(x){}
    marks();document.body.classList.add('sec-out');AT=null;return;
   }
   marks();document.body.classList.remove('sec-out');
  });
  document.addEventListener('drop',function(e){
   if(!DRAG||own(e.target))return;
   var z=zone(e.target),r=DRAG;
   if(z==='mine'){e.preventDefault();DRAG=null;AT=null;marks(true);
    dropInto(ROOT,ROOT.items.length,r,!!e.ctrlKey);return;}
   if(z==='course'&&r.from){e.preventDefault();DRAG=null;marks(true);
    var s=byId(r.from);if(s)takeOut(s,r.i);}
  });
  function where(w,s,e){
   // over a row: before or after it, by which half
   var row=e.target&&e.target.closest?e.target.closest('.si'):null;
   if(row&&w.contains(row)){
    var b=row.getBoundingClientRect(),after=e.clientY>b.top+b.height/2;
    return {i:+row.dataset.i+(after?1:0),row:row,after:after};
   }
   return {i:s.items.length,row:null};
  }
  function dropOn(w,s){
   w.addEventListener('dragover',function(e){
    if(!DRAG)return;
    e.preventDefault();
    var copy=!!(DRAG.from&&DRAG.from!==s.id&&e.ctrlKey);
    try{e.dataTransfer.dropEffect=DRAG.from&&!copy?'move':'copy';}catch(x){}
    marks();document.body.classList.remove('sec-out');
    var p=where(w,s,e);AT={id:s.id,i:p.i};
    if(p.row)p.row.classList.add(p.after?'ins-a':'ins-b');
    else w.classList.add('over');
    // hold it over a closed folder and the folder opens (Explorer does too)
    if(!isRoot(s)&&!OPEN[s.id]&&!spring)spring=setTimeout(function(){spring=null;
     if(!DRAG||OPEN[s.id])return;OPEN[s.id]=1;
     var nw=drawSection(s);if(w.parentNode)w.parentNode.replaceChild(nw,w);},700);
   });
   w.addEventListener('dragleave',function(e){
    if(w.contains(e.relatedTarget))return;
    w.classList.remove('over');clearTimeout(spring);spring=null;
   });
   w.addEventListener('drop',function(e){
    if(!DRAG)return;e.preventDefault();e.stopPropagation();
    var r=DRAG,at=AT&&AT.id===s.id?AT.i:s.items.length,copy=!!e.ctrlKey;
    DRAG=null;AT=null;marks(true);
    dropInto(s,at,r,copy);
   });
   return w;
  }
  function dropInto(s,at,r,copy){
   var label=r.type==='cat'?catLabel(r.ref):itemTitle(r);
   if(r.from===s.id){
    // a new place in the same folder
    var it=s.items.splice(r.i,1)[0];if(!it)return;
    if(at>r.i)at--;
    s.items.splice(Math.max(0,Math.min(at,s.items.length)),0,it);
    if(at===r.i)return paintCourses();
    return save(s);
   }
   var src=r.from?byId(r.from):null;
   if(has(s,r)){
    flash(s.id,'Already in '+nameOf(s));
    // moved onto a folder that has it already: it leaves the old one
    if(src&&!copy){src.items.splice(r.i,1);save(src);}
    return;
   }
   s.items.splice(Math.max(0,Math.min(at,s.items.length)),0,{type:r.type,ref:r.ref});
   if(!isRoot(s))OPEN[s.id]=1;
   var jobs=[];
   if(src&&!copy){src.items.splice(r.i,1);jobs.push(src);}
   jobs.push(s);
   saveAll(jobs).then(function(){
    flash(s.id,(src?(copy?'Copied: ':'Moved: '):'Added: ')+label);
   });
  }
  // Out of My lessons (✕, or dragged back into the course), with a moment to
  // change your mind
  var undoT=null;
  function takeOut(s,i){
   var it=s.items[i];if(!it)return;
   s.items.splice(i,1);
   save(s).then(function(){
    if(!box0)return;
    var old=box0.querySelector('.secundo');if(old)old.remove();clearTimeout(undoT);
    var u=el2('div','secundo');u.setAttribute('role','status');
    u.appendChild(el2('span','',itemTitle(it)+' taken out of '+nameOf(s)));
    btn(u,'Undo',function(){u.remove();var t=byId(s.id)||s;
     if(!has(t,it)){t.items.splice(Math.min(i,t.items.length),0,it);save(t);}},'secundob');
    box0.insertBefore(u,mch?mch.nextSibling:box0.firstChild);
    undoT=setTimeout(function(){u.remove();},6000);
   });
  }
  // dropped on "+ Folder": a new folder with it in
  function newSecDrop(b){
   b.addEventListener('dragover',function(e){if(!DRAG)return;e.preventDefault();
    try{e.dataTransfer.dropEffect=DRAG.from&&!e.ctrlKey?'move':'copy';}catch(x){}
    marks();b.classList.add('over');document.body.classList.remove('sec-out');});
   b.addEventListener('dragleave',function(){b.classList.remove('over');});
   b.addEventListener('drop',function(e){
    if(!DRAG)return;e.preventDefault();e.stopPropagation();
    var r=DRAG,copy=!!e.ctrlKey;DRAG=null;marks(true);
    askName(b,r.type==='cat'?catName(r.ref):'',function(v){
     makeSection(v,r).then(function(){
      var src=r.from?byId(r.from):null;
      if(src&&!copy){src.items.splice(r.i,1);save(src);}
     });
    },box0,clist);
   });
  }
  function flash(id,msg){
   var w=clist&&clist.querySelector('.sec[data-id="'+id+'"]');if(!w)return;
   var n=el2('div','secflash',msg);n.setAttribute('role','status');w.appendChild(n);
   setTimeout(function(){n.remove();},2200);
  }

  // ---- phones: press and hold instead of dragging
  //
  // Touch screens do not drag reliably, so holding a lesson or a category
  // (in the course, or one of your shortcuts) opens "Add to My lessons":
  // loose, or in which folder — tick and untick, which also moves things.
  function pickPanel(r){
   if(typeof mmOpen==='function')mmOpen(false);
   var label=r.type==='cat'?catLabel(r.ref):itemTitle(r);
   panel('Add to My lessons',function(body){
    body.classList.add('secpick');
    var p=el2('p','sheet-p');p.appendChild(el2('b','',label));
    p.appendChild(document.createTextNode(' — where should the shortcut go? '
     +'The lesson itself stays in the course.'));
    body.appendChild(p);
    var list=el2('div','pklist');body.appendChild(list);
    function draw(){
     list.innerHTML='';
     [ROOT].concat(LIST).forEach(function(s){
      var lab=el2('label','bopt'+(has(s,r)?' on':''));
      var cb=el2('input');cb.type='checkbox';cb.checked=has(s,r);
      cb.addEventListener('change',function(){
       if(cb.checked)add(s,r).then(draw);
       else{s.items=s.items.filter(function(x){return !(x.type===r.type&&x.ref===r.ref);});save(s).then(draw);}
      });
      var tx=el2('span','tx');
      tx.appendChild(el2('span','t',isRoot(s)?'My lessons (not in a folder)':'📁 '+s.name));
      tx.appendChild(el2('span','m',s.items.length+' item'+(s.items.length===1?'':'s')));
      lab.appendChild(cb);lab.appendChild(tx);list.appendChild(lab);
     });
    }
    draw();
    var row=el2('div','sheet-row');body.appendChild(row);
    var nb=btn(row,'+ New folder with it',function(){
     askName(nb,r.type==='cat'?catName(r.ref):'',function(v){makeSection(v,r).then(draw);});
    },'cbtn primary');
   });
  }
  if(TOUCH){
   var lpT=null,lpDone=false;
   nav.addEventListener('touchstart',function(e){
    var a=e.target&&e.target.closest?e.target.closest('a[href]'):null;
    lpDone=false;clearTimeout(lpT);if(!a)return;
    lpT=setTimeout(function(){
     var r=refAt(a);if(!r)return;
     lpDone=true;setTimeout(function(){lpDone=false;},1200);try{if(navigator.vibrate)navigator.vibrate(15);}catch(x){}
     withMenu(function(){pickPanel({type:r.type,ref:r.ref});});
    },550);
   },{passive:true});
   ['touchend','touchmove','touchcancel'].forEach(function(n){
    nav.addEventListener(n,function(){clearTimeout(lpT);},{passive:true});});
   // the tap that ends a long press is not a click — not on the link, and
   // not on the sheet that has just opened under the finger (whose backdrop
   // would close it again)
   document.addEventListener('click',function(e){if(lpDone){lpDone=false;e.preventDefault();e.stopPropagation();}},true);
   nav.addEventListener('contextmenu',function(e){
    var a=e.target&&e.target.closest?e.target.closest('a[href]'):null;if(a&&refAt(a))e.preventDefault();});
  }

  // ---- studying a section: all of it, or the parts you tick
  //
  // The Problem words page is a lesson whose cards are made from a list, with
  // the site's own flashcards and quiz (Review uses it the same way). The
  // words of the chosen lessons are gathered here and handed to it.
  function cardsOf(folder){
   var root=(base()||'.')+'/'+folder+'/',L=lessonAny(folder),title=L?L.title:folder;
   function page(){
    return fetch(root).then(function(r){if(!r.ok)throw 0;return r.text();}).then(function(h){
     var d=new DOMParser().parseFromString(h,'text/html'),out=[];
     [].forEach.call(d.querySelectorAll('article.card'),function(a){
      var alt=a.getAttribute('data-alt')||'',cut=alt.lastIndexOf(' — ');
      if(cut<0)return;
      var pl=a.querySelectorAll('.plays [data-play]'),rm=a.querySelector('.rom');
      out.push({id:a.getAttribute('data-wid')||'',word:alt.slice(cut+3).trim(),mean:alt.slice(0,cut).trim(),
       rom:rm?rm.textContent.replace(/\s+/g,' ').trim():'',
       snd:pl[0]?pl[0].getAttribute('data-play'):'',slow:pl[1]?pl[1].getAttribute('data-play'):'',
       img:a.getAttribute('data-img')||'',ch:a.getAttribute('data-ch')||'',lesson:folder,title:title});
     });
     return out;
    });
   }
   if(folder.indexOf('/')>=0)return page().catch(function(){return [];});
   return fetch(root+'words.json').then(function(r){if(!r.ok)throw 0;return r.json();}).then(function(j){
    return (j.words||[]).filter(function(w){return w.th&&w.en;}).map(function(w){
     return {id:w.id||'',word:w.th,rom:w.rom||'',mean:w.en,tone:w.tone||'',snd:w.audio||'',slow:w.slow||'',
             img:typeof w.img==='string'?w.img:'',ch:w.ch||'',lesson:folder,title:title};});
   }).catch(function(){return page().catch(function(){return [];});});
  }
  function gather(fs,tell){
   var out=[],seen={},at=0,done=0;
   return new Promise(function(fin){
    function next(){
     if(at>=fs.length){if(done>=fs.length)fin(out);return;}
     var f=fs[at++];
     cardsOf(f).then(function(list){
      list.forEach(function(x){var k=x.id||x.word;if(seen[k])return;seen[k]=1;out.push(x);});
     }).then(function(){done++;tell(done,fs.length);if(done>=fs.length)fin(out);else next();});
    }
    if(!fs.length)return fin(out);
    for(var w=0;w<4;w++)next();
   });
  }
  function studyPanel(s){
   if(typeof mmOpen==='function')mmOpen(false);
   panel('Study · '+s.name,function(body){
    body.classList.add('secstudy');
    var z=sizeOf(s.items);
    body.innerHTML='<p class="sheet-p">What to study, then how.</p>'
     +'<label class="bopt on sall"><input type="radio" name="sscope" value="all" checked>'
     +'<span class="tx"><span class="t">Everything here</span><span class="m"></span></span></label>'
     +'<label class="bopt ssome"><input type="radio" name="sscope" value="some">'
     +'<span class="tx"><span class="t">Only some of it</span><span class="m">tick the categories or lessons</span></span></label>'
     +'<div class="spick" hidden></div>'
     +'<div class="sheet-row sgo"></div><p class="sstat" role="status" aria-live="polite"></p>';
    body.querySelector('.sall .m').textContent=z.n+' lesson'+(z.n===1?'':'s')+(z.w?' · '+words(z.w):'');
    var pick=body.querySelector('.spick'),stat=body.querySelector('.sstat'),
        rAll=body.querySelector('input[value="all"]'),rSome=body.querySelector('input[value="some"]');
    var ticks=s.items.map(function(it){
     var lab=el2('label','bopt on'),cb=el2('input');cb.type='checkbox';cb.checked=true;
     var iz=itemSize(it),tx=el2('span','tx');
     tx.appendChild(el2('span','t',(it.type==='cat'?'▦ ':'')+itemTitle(it)));
     var SL=it.type==='lesson'&&it.ref.indexOf('sentences/')===0?lessonAny(it.ref):null;
     tx.appendChild(el2('span','m',(it.type==='cat'?'Category · '+iz.n+' lessons · ':'')
      +(SL&&SL.w?SL.w+' sentences':words(iz.w))));
     cb.addEventListener('change',function(){lab.classList.toggle('on',cb.checked);count();});
     lab.appendChild(cb);lab.appendChild(tx);pick.appendChild(lab);
     return {it:it,cb:cb};
    });
    function chosenItems(){
     return rAll.checked?s.items:ticks.filter(function(t){return t.cb.checked;}).map(function(t){return t.it;});
    }
    function count(){
     var c=chosenItems(),zz=sizeOf(c);
     stat.textContent=c.length?zz.n+' lesson'+(zz.n===1?'':'s')+(zz.w?', '+words(zz.w):'')+' chosen.':'Nothing ticked.';
     go1.disabled=go2.disabled=!c.length;
    }
    [rAll,rSome].forEach(function(r){r.addEventListener('change',function(){
     pick.hidden=!rSome.checked;
     body.querySelector('.sall').classList.toggle('on',rAll.checked);
     body.querySelector('.ssome').classList.toggle('on',rSome.checked);
     count();});});
    var row=body.querySelector('.sgo'),busy=false;
    function go(mode){
     if(busy)return;busy=true;go1.disabled=go2.disabled=true;
     var fs=folders(chosenItems());
     stat.textContent='Getting the words…';
     gather(fs,function(d,n){stat.textContent='Getting the words… '+d+' of '+n+' lessons';})
      .then(function(list){
       busy=false;
       if(!list.length){stat.textContent='No words could be read from those lessons. Are you online?';count();return;}
       for(var i=list.length-1;i>0;i--){var j=Math.floor(Math.random()*(i+1)),t=list[i];list[i]=list[j];list[j]=t;}
       stat.textContent='Getting the cards…';
       fullCards(list,15000).then(function(){
        if(!stashList('wb.section',{id:s.id,name:s.name,mode:mode,list:list},list)){
         stat.textContent='That is too many words to study at once in this browser — tick fewer.';count();return;}
        location.href=base()+'/problems/#section';
       });
      });
    }
    var go1=btn(row,'🃏 Flashcards',function(){go('card');},'cbtn primary');
    var go2=btn(row,'❓ Quiz',function(){go('quiz');},'cbtn primary');
    count();
   });
  }

  // ---- the old builder: name it, find lessons, put them in order, save.
  // Kept for readers who want to pick from a searchable list ("Build a
  // course" in the main menu); what it saves is a section.
  function builder(c){
   if(typeof mmOpen==='function')mmOpen(false);
   var draft={id:c&&c.id||newId(),name:c&&c.name||'',
              items:(c&&c.items||[]).map(function(x){return {type:x.type,ref:x.ref};}),made:c&&c.made||Date.now()};
   panel(c?'Reorder · '+c.name:'Build a course',function(body){
    body.classList.add('builder');
    body.innerHTML='<p class="sheet-p">Pick lessons from anywhere on the site and put them in '
     +'your own order. It is saved as a folder in My lessons, in this browser — no account, nothing sent anywhere.</p>'
     +'<label class="bl"><span>Name</span><input type="text" class="bname" maxlength="80" '
     +'placeholder="My Bangkok trip"></label>'
     +'<div class="bcols"><div class="bpick"><label class="bl"><span>Find lessons</span>'
     +'<input type="search" class="bq" placeholder="Search by title or category"></label>'
     +'<div class="bres"></div></div>'
     +'<div class="bmine"><div class="bh"><b>In order</b><span class="btot"></span></div>'
     +'<ol class="bsel"></ol><p class="bempty">Nothing yet — tick lessons on the left.</p></div></div>'
     +'<div class="sheet-row bbtns"></div>';
    var nm=body.querySelector('.bname'),q=body.querySelector('.bq'),
        res=body.querySelector('.bres'),sel=body.querySelector('.bsel'),
        tot=body.querySelector('.btot'),empty=body.querySelector('.bempty');
    nm.value=draft.name;
    nm.addEventListener('input',function(){draft.name=nm.value;});
    var ALL=((mnu&&mnu.lessons)||(idx&&idx.lessons)||[]).concat((mnu&&mnu.sentences)||(idx&&idx.sentences)||[]);
    function hasL(f){return draft.items.some(function(x){return x.type==='lesson'&&x.ref===f;});}
    function drawRes(){
     var t=(q.value||'').trim().toLowerCase(),out=[],i,l;
     for(i=0;i<ALL.length&&out.length<60;i++){l=ALL[i];
      if(!t||(l.title||'').toLowerCase().indexOf(t)>=0||catName(l.cat).toLowerCase().indexOf(t)>=0)out.push(l);}
     res.innerHTML='';
     out.forEach(function(l){
      var lab=document.createElement('label');lab.className='bopt'+(hasL(l.folder)?' on':'');
      var cb=document.createElement('input');cb.type='checkbox';cb.checked=hasL(l.folder);
      cb.addEventListener('change',function(){
       if(cb.checked){if(!hasL(l.folder))draft.items.push({type:'lesson',ref:l.folder});}
       else draft.items=draft.items.filter(function(x){return !(x.type==='lesson'&&x.ref===l.folder);});
       lab.classList.toggle('on',cb.checked);drawSel();
      });
      var t2=document.createElement('span');t2.className='t';
      t2.textContent=l.title+(l.folder.indexOf('sentences/')===0?' (sentences)':'');
      var m=document.createElement('span');m.className='m';m.textContent=catName(l.cat)+' · '+l.w+' words';
      var tx=document.createElement('span');tx.className='tx';tx.appendChild(t2);tx.appendChild(m);
      lab.appendChild(cb);lab.appendChild(tx);res.appendChild(lab);
     });
     if(!out.length)res.innerHTML='<p class="bempty">No lesson matches.</p>';
    }
    function move(i,d){var j=i+d;if(j<0||j>=draft.items.length)return;
     var x=draft.items[i];draft.items[i]=draft.items[j];draft.items[j]=x;drawSel();}
    function drawSel(){
     sel.innerHTML='';
     draft.items.forEach(function(it,i){
      var li=document.createElement('li');
      li.innerHTML='<span class="t"></span><span class="m"></span>';
      li.querySelector('.t').textContent=(it.type==='cat'?'▦ ':'')+itemTitle(it);
      var L=it.type==='lesson'?lessonAny(it.ref):null;
      li.querySelector('.m').textContent=L?String(L.w):'';
      var up=btn(li,'↑',function(){move(i,-1);});up.setAttribute('aria-label','Move up');up.disabled=i===0;
      var dn=btn(li,'↓',function(){move(i,1);});dn.setAttribute('aria-label','Move down');dn.disabled=i===draft.items.length-1;
      var rm=btn(li,'✕',function(){draft.items.splice(i,1);drawSel();drawRes();});rm.setAttribute('aria-label','Take it out');
      sel.appendChild(li);
     });
     empty.hidden=draft.items.length>0;
     var z=sizeOf(draft.items);
     tot.textContent=draft.items.length?z.n+' lessons · '+z.w+' words':'';
     sv.disabled=!draft.items.length;
    }
    q.addEventListener('input',drawRes);
    var bb=body.querySelector('.bbtns');
    var sv=btn(bb,'Save',function(){
     if(!draft.items.length)return;
     draft.name=(nm.value||'').trim()||'My folder';
     OPEN[draft.id]=1;
     save(draft).then(function(){var sh=document.querySelector('.sheet');if(sh)sh.remove();
      var w=clist&&clist.querySelector('.sec[data-id="'+draft.id+'"]');
      if(w&&w.scrollIntoView)try{w.scrollIntoView({block:'nearest'});}catch(e){}});
    });
    sv.classList.add('primary');
    // A file from Export, on this browser or another (a course or a section)
    var imp=btn(bb,'Import a file',function(){fi.click();});
    var fi=document.createElement('input');fi.type='file';fi.accept='.json,application/json';fi.hidden=true;
    fi.addEventListener('change',function(){
     var f=fi.files&&fi.files[0];if(!f)return;
     var rd=new FileReader();
     rd.onload=function(){
      try{var j=JSON.parse(rd.result),cc=j&&j.course,n=norm({id:'x',name:cc&&cc.name,items:cc&&cc.items,lessons:cc&&cc.lessons});
       if(!n||!n.items.length)throw 0;
       draft.name=n.name;nm.value=draft.name;
       draft.items=n.items.filter(function(x){return x.type==='cat'?isCat(x.ref):!!lessonAny(x.ref);});
       drawSel();drawRes();
      }catch(e){imp.textContent='That file is not a course or a folder';}
     };
     rd.readAsText(f);
    });
    bb.appendChild(fi);
    drawRes();drawSel();
    setTimeout(function(){try{nm.focus();}catch(e){}},50);
   });
  }

  // ---- the buttons that start it all
  if(mb){mb.addEventListener('click',function(){
   withMenu(function(){askName(mb,'',function(v){makeSection(v);},box0,clist);});
  });newSecDrop(mb);}
  if(mst)mst.addEventListener('click',function(){withMenu(function(){
   studyPanel({id:'all',name:'My lessons',items:allItems()});});});
  var mmb=document.getElementById('mm-build');
  if(mmb)mmb.addEventListener('click',function(){withMenu(function(){builder(null);});});

  // ---- start up, after the page has drawn
  window.addEventListener('wb:nav',paintCont);
  window.addEventListener('wb:index',function(){paintCont();paintCourses();});
  setTimeout(function(){
   known().then(paintCont);
   if(chosen())withMenu(loadCourses);
   else paintCourses();
  },250);
 })();
 // ================================================ backup and restore
 //
 // Dan: "All user data gets saved via dexie, we need to warn/remind the user
 // to backup if they make any changes" and "will need load/save system".
 // Everything the reader has made lives in this browser — their progress,
 // their own words and notes, their pictures, their courses, their problem
 // words — and a browser can lose it (cleared data, a new phone, Safari
 // tidying up after a week away). So: one file that holds all of it, one way
 // to load it back, and a quiet reminder when there is something unsaved.
 // Kept sounds are not in it; they can be fetched again.
 var Backup=(function(){
  var CK='wb.bk.changes',FK='wb.bk.first',LK='wb.bk.last',SK='wb.bk.snooze';
  function num(k){try{return parseInt(localStorage.getItem(k),10)||0;}catch(e){return 0;}}
  function set(k,v){try{localStorage.setItem(k,String(v));}catch(e){}}
  var asked=false;
  function touched(){
   set(CK,num(CK)+1);if(!num(FK))set(FK,Date.now());
   // the first thing worth keeping is the moment to ask the browser to keep it
   if(!asked){asked=true;try{if(navigator.storage&&navigator.storage.persist)navigator.storage.persist();}catch(e){}}
   setTimeout(nag,400);
  }
  function blobTo(b){
   return new Promise(function(ok){var r=new FileReader();r.onload=function(){ok(r.result);};
    r.onerror=function(){ok(null);};r.readAsDataURL(b);});
  }
  function toBlob(u){
   try{var p=u.split(','),m=/:(.*?);/.exec(p[0])[1],b=atob(p[1]),a=new Uint8Array(b.length);
    for(var i=0;i<b.length;i++)a[i]=b.charCodeAt(i);return new Blob([a],{type:m});}catch(e){return null;}
  }
  function collect(){
   var local={},i,k;
   try{for(i=0;i<localStorage.length;i++){k=localStorage.key(i);
    if(k&&k.indexOf('wb.')===0&&k.indexOf('wb.bk.')!==0)local[k]=localStorage.getItem(k);}}catch(e){}
   return Promise.resolve(Progress.all()).then(function(rows){
    rows=rows||[];
    return Promise.all(rows.map(function(r){
     var c={};for(var x in r)if(r.hasOwnProperty(x))c[x]=r[x];
     if(typeof Blob!=='undefined'&&r.pic instanceof Blob)return blobTo(r.pic).then(function(d){c.pic=d?{dataUrl:d}:null;return c;});
     return c;
    }));
   }).then(function(rows){
    return Promise.all([Promise.resolve(CoursesStore?CoursesStore.all():[]),Learn.dump()]).then(function(got){
     return {kind:'wordbase-backup',v:1,site:location.host,at:new Date().toISOString(),
             progress:rows,courses:got[0]||[],local:local,learn:got[1]||null};
    });
   });
  }
  function save(){
   return collect().then(function(data){
    var blob=new Blob([JSON.stringify(data)],{type:'application/json'}),
        a=document.createElement('a'),d=new Date(),
        day=d.getFullYear()+'-'+('0'+(d.getMonth()+1)).slice(-2)+'-'+('0'+d.getDate()).slice(-2);
    a.href=URL.createObjectURL(blob);
    a.download=(location.host||'site').split('.')[0]+'-inaflash-backup-'+day+'.json';
    document.body.appendChild(a);a.click();
    setTimeout(function(){URL.revokeObjectURL(a.href);a.remove();},1500);
    set(CK,0);set(FK,0);set(LK,Date.now());
    nag();
    return data;
   });
  }
  // merge: what the file has is added, and a row is replaced only by a newer
  // one; replace: what is here goes, and the file's is put in its place
  function load(data,how){
   if(!data||data.kind!=='wordbase-backup')return Promise.reject(new Error('That file is not a backup from this site.'));
   var rows=data.progress||[],courses=data.courses||[],local=data.local||{};
   var start=how==='replace'?Promise.resolve(Progress.clear()):Promise.resolve();
   return start.then(function(){return Promise.resolve(Progress.all());}).then(function(have){
    var by={};(have||[]).forEach(function(r){by[r.id]=r;});
    return rows.reduce(function(pr,r){
     return pr.then(function(){
      if(!r||!r.id)return;
      var mine=by[r.id];
      if(how!=='replace'&&mine&&(mine.at||0)>(r.at||0))return;
      var c={};for(var x in r)if(r.hasOwnProperty(x))c[x]=r[x];
      if(c.pic&&c.pic.dataUrl)c.pic=toBlob(c.pic.dataUrl);
      return Progress.put(c);
     });
    },Promise.resolve());
   }).then(function(){
    if(!CoursesStore)return;
    var pr=Promise.resolve();
    if(how==='replace')pr=Promise.resolve(CoursesStore.all()).then(function(cs){
     return Promise.all((cs||[]).map(function(c){return CoursesStore.del(c.id);}));});
    return pr.then(function(){return Promise.all(courses.map(function(c){return CoursesStore.put(c);}));})
     .then(function(){if(courses.length)try{localStorage.setItem('wb.courses','1');}catch(e){}});
   }).then(function(){
    // every word's steps and review days; a backup from before 28 Nov has
    // none, so its rows are brought in the way this browser's own old rows were
    if(data.learn)return Learn.restore(data.learn,how);
    return Learn.importOld(rows);
   }).then(function(){
    Object.keys(local).forEach(function(k){
     if(k.indexOf('wb.')!==0)return;
     var cur=null;try{cur=localStorage.getItem(k);}catch(e){}
     // the lists are joined rather than one replacing the other
     if(how!=='replace'&&(k==='wb.problems'||k==='wb.recent'||k==='wb.fav'||k==='wb.days')&&cur){
      try{var a=JSON.parse(cur),b=JSON.parse(local[k]),seen={},outl=[];
       a.concat(b).forEach(function(x){var id=typeof x==='string'?x:(x.id||x.folder);if(!seen[id]){seen[id]=1;outl.push(x);}});
       if(k==='wb.days')outl.sort();
       localStorage.setItem(k,JSON.stringify(outl));}catch(e){}
      return;
     }
     if(how==='replace'||cur===null)try{localStorage.setItem(k,local[k]);}catch(e){}
    });
    set(CK,0);set(FK,0);set(LK,Date.now());
    return {rows:rows.length,courses:courses.length};
   });
  }
  // The reminder: a slim bar, when there are ten changes unsaved, or any
  // change unsaved for three days. "Later" puts it away for a day.
  function nag(){
   var n=num(CK),first=num(FK),snooze=num(SK),now=Date.now(),
       due=n>0&&(n>=10||(first&&now-first>3*864e5))&&now>snooze;
   var bar=document.getElementById('bknag');
   if(!due){if(bar)bar.remove();return;}
   if(!bar){
    bar=document.createElement('div');bar.id='bknag';bar.setAttribute('role','status');
    bar.innerHTML='<span class="bt"></span><button type="button" class="bs">Save a backup</button>'
     +'<button type="button" class="bl">Later</button>';
    bar.querySelector('.bs').onclick=function(){save();};
    bar.querySelector('.bl').onclick=function(){set(SK,Date.now()+864e5);bar.remove();};
    document.body.appendChild(bar);
   }
   bar.querySelector('.bt').textContent=n+' change'+(n===1?'':'s')+' to your notes, pictures, courses or problem words '
    +'are only in this browser. A backup file keeps them safe.';
  }
  function panelOpen(){
   if(typeof mmOpen==='function')mmOpen(false);
   panel('Back up and restore',function(body){
    var n=num(CK),last=num(LK);
    body.innerHTML='<p class="sheet-p">Everything you make here — your progress, your own words and notes, '
     +'your pictures, your courses and your problem words — is kept in this browser only. Save a backup file '
     +'now and then, and you can load it back here or on another device.</p>'
     +'<p class="sheet-p bkstat"></p>'
     +'<div class="sheet-row bkrow"><button type="button" class="cbtn primary bksave">Save a backup</button></div>'
     +'<div class="sheet-row bkrow"><button type="button" class="cbtn bkload">Load a backup…</button>'
     +'<label class="bkhow"><input type="checkbox" class="bkrep"> Replace what is here (otherwise the two are joined)</label>'
     +'<input type="file" accept=".json,application/json" class="bkfile" hidden></div>'
     +'<p class="sheet-p bkmsg" hidden></p>';
    body.querySelector('.bkstat').textContent=(last?'Last backup: '+new Date(last).toLocaleDateString()+'. ':'No backup saved yet. ')
     +(n?n+' change'+(n===1?'':'s')+' since.':'Nothing changed since.');
    var msg=body.querySelector('.bkmsg');
    function say(t){msg.hidden=false;msg.textContent=t;}
    body.querySelector('.bksave').onclick=function(){
     save().then(function(d){say('Saved: '+d.progress.length+' words of progress, '+d.courses.length+' course'
      +(d.courses.length===1?'':'s')+'. Keep the file somewhere safe.');
      body.querySelector('.bkstat').textContent='Last backup: today.';});
    };
    var fi=body.querySelector('.bkfile');
    body.querySelector('.bkload').onclick=function(){fi.click();};
    fi.onchange=function(){
     var f=fi.files&&fi.files[0];if(!f)return;
     var rd=new FileReader();
     rd.onload=function(){
      var data=null;try{data=JSON.parse(rd.result);}catch(e){return say('That file could not be read.');}
      load(data,body.querySelector('.bkrep').checked?'replace':'merge').then(function(r){
       say('Loaded '+r.rows+' words of progress and '+r.courses+' course'+(r.courses===1?'':'s')+'. Reloading…');
       setTimeout(function(){location.reload();},900);
      },function(e){say(e.message||'That file could not be loaded.');});
     };
     rd.readAsText(f);
    };
   });
  }
  var mb=document.getElementById('mm-backup');
  if(mb)mb.addEventListener('click',panelOpen);
  setTimeout(nag,1500);
  return {touched:touched,save:save,load:load,collect:collect,open:panelOpen};
 })();
 // ------------------------------------------------------------ game mode
 //
 // Dan: "create a game mode icon, and put it near the other modes. But, the
 // user can freely navigate the site while playing."
 //
 // Game mode is a page of its own, /game/: Flash the Cat in a column on the
 // left and the site in a frame beside it. The game lives in the outer page,
 // so moving between lessons only reloads the frame and the game never
 // stops. This page, when it is the one inside that frame, tells the game
 // what the reader is doing; outside the frame everything here is idle.
 //
 // What counts, and for how much (Dan's rules):
 //   quiz answers      always full; a wrong one costs Flash his last buff
 //   reading words, audio, flashcards
 //                     full for the first 2 new lessons since the last quiz
 //                     answer, then ×0.7 per extra lesson (never under 0.2),
 //                     and slowly less after many in a row; any quiz answer
 //                     resets it. The first time it shrinks the game says so.
 // Each kind also has a short cool-down, so tapping fast is not a strategy.
 window.wbGame=(function(){
  var frame=null;
  try{if(window.parent!==window&&window.parent.FTC_FRAME)frame=window.parent;}catch(e){frame=null;}
  var KEY='wb.rewards',WKEY='wb.gamewords',FREE=2,SHRINK=0.7,FLOOR=0.2,RUN=25,
      GAP={lesson:2500,audio:2000,flashcard:1500},last={},seenCard={};
  function rootUrl(){try{return new URL((base()||'.')+'/',location.href);}catch(e){return new URL('/',location.href);}}
  function here(){var r=rootUrl().href,u=location.href;return u.indexOf(r)===0?u.slice(r.length):'';}
  function post(m){if(frame)try{frame.postMessage(m,location.origin);}catch(e){}}
  function state(){var s=read(KEY,null);
   return (s&&typeof s==='object')?s:{seen:{},since:0,n:0,warned:0};}
  function keep(s){var k=Object.keys(s.seen||{});
   if(k.length>400)k.slice(0,k.length-400).forEach(function(x){delete s.seen[x];});
   write(KEY,s);}
  function send(d){d.v=1;post({type:'inaflash:reward',detail:d});}
  function strength(s){
   var f=s.since<=FREE?1:Math.max(FLOOR,Math.pow(SHRINK,s.since-FREE));
   var g=s.n<=RUN?1:Math.max(FLOOR,Math.pow(0.96,s.n-RUN));
   return Math.round(Math.min(f,g)*100)/100;
  }
  function needQuiz(on){document.body.classList.toggle('game-needquiz',!!on);}
  function show(st){document.body.classList.toggle('game-danger',st==='danger');}
  // the 🎮 button beside the modes, and its row in the main menu
  function toggle(){
   if(frame){post({type:'ftc:exit'});return;}
   location.href=rootUrl().href+'game/?p='+encodeURIComponent(here());
  }
  var gb=document.getElementById('md-game'),gm=document.getElementById('mm-game');
  if(gb){gb.addEventListener('click',toggle);
   gb.setAttribute('aria-pressed',frame?'true':'false');
   gb.title=frame?'Leave game mode':'Game mode — Flash the Cat plays beside you while you study';}
  if(gm){gm.addEventListener('click',toggle);
   gm.setAttribute('aria-pressed',frame?'true':'false');
   var gt=gm.querySelector('.t');if(gt)gt.textContent=frame?'Leave game mode':'Game mode';}
  var off=function(){};
  if(!frame)return {study:off,quiz:off,saw:off,on:false};

  document.body.classList.add('in-game');
  // Inside the frame a link to another site would try to open in the
  // frame, and most of them (YouTube, the app) refuse to be framed.
  document.addEventListener('click',function(e){
   var a=e.target.closest?e.target.closest('a[href]'):null;
   if(a&&a.origin&&a.origin!==location.origin&&!a.target)a.target='_blank';
  },true);

  // ------------------------------------------------ the words being studied
  //
  // Dan: "add the words we are studying to the game environment, the Thai-
  // romanization, and then the english word. The player tries to match the
  // words." and pop-up questions "either about the current page, or the
  // previous ones".
  //
  // Every word card the reader has looked at (in any lesson) is remembered
  // here with what it needs to be asked about: Thai, romanization, meaning,
  // its recording. Mistakes are counted, so words that went wrong — in the
  // quiz, a pop quiz or a gem match — come back more often.
  var cfg={game_mode:'test',learn_shows:5,learn_relearn_shows:2,learned_after:2,pop_quiz:true,pop_quiz_every_words:8,pop_quiz_min_seconds:50,pop_quiz_max_backoff:4,
           pop_timer_new:30,pop_timer_min:6,pop_timer_shrink:0.7};
  function clean(el){if(!el)return '';var c=el.cloneNode(true);
   c.querySelectorAll('.tm,svg,.gtip,.aidedit,button').forEach(function(x){x.remove();});
   return (c.textContent||'').replace(/\s+/g,' ').trim();}
  function factsOf(card){
   if(!card||card.classList.contains('sc'))return null;
   var th=clean(card.querySelector('.throw .th')||card.querySelector('.th')),
       en=clean(card.querySelector('.en')),
       rom=clean(card.querySelector(':scope > .rom')||card.querySelector('.rom')),
       pl=card.querySelector('.plays [data-play]'),k=wordKey(card);
   if(!th||!en||!k)return null;
   var au='';try{au=pl?new URL(pl.dataset.play,location.href).href:'';}catch(e){}
   return {k:k,th:th,rom:rom,en:en,audio:au,lesson:document.body.dataset.lesson||''};
  }
  // Dan: "can we use data/divs from our site in the game?" What the game's
  // word card shows besides the word, read off the card itself: the picture
  // (the reader's own first, then the course's, else the card's emoji), the
  // "Remember it by" hook (their own edit if they made one), each syllable's
  // tone, and the slow recording.
  function extrasOf(card){
   var o={};
   try{
    var wid=card.dataset.wid||'',mine=MYPIC[wid],im=card.getAttribute('data-img')||'';
    if(mine&&mine.emoji)o.ch=mine.emoji;
    else if(mine&&mine.url)o[mine.obj?'imgNow':'img']=mine.url;   // a photo from their device only lives while this page is open
    if(!o.img&&im)o.img=new URL(im,location.href).href;
    if(!o.ch)o.ch=card.dataset.ch||'';
    var tx=card.querySelector('.aid .aidtx');
    if(tx){var hk=tx.querySelector('.hook'),c=tx.cloneNode(true),h2=c.querySelector('.hook');if(h2)h2.remove();
     o.hook=hk?(hk.textContent||'').replace(/\s+/g,' ').trim().slice(0,80):'';
     o.aid=(c.textContent||'').replace(/\s+/g,' ').trim().slice(0,320);}
    o.tones=[].map.call(card.querySelectorAll(':scope > .rom .rt'),function(r){var m=/\bt-([a-z]+)/.exec(r.className);return [(r.textContent||'').trim(),m?m[1]:''];})
     .filter(function(x){return x[0];}).slice(0,12);
    var pls=card.querySelectorAll('.plays [data-play]');if(pls[1])o.slow=new URL(pls[1].dataset.play,location.href).href;
   }catch(e){}
   return o;
  }
  function pool(){var p=read(WKEY,null);return (p&&typeof p==='object')?p:{};}
  function savePool(p){
   var ks=Object.keys(p);
   if(ks.length>400){ks.sort(function(a,b){return (p[a].t||0)-(p[b].t||0);});
    ks.slice(0,ks.length-400).forEach(function(k){delete p[k];});}
   write(WKEY,p);
  }
  // A word's game record: right / wrong / missed / helped (matched with the
  // answer showing, Learn mode) and a level 0-5 that rises with each right
  // answer made without help and drops with a wrong one. Learn mode's hints
  // fade by it. Kept here for speed (capped at 400 words) and, in full, on the
  // word's row in the reader's study progress database (IndexedDB through
  // Dexie: wordbase-progress, field `game`), so nothing is lost to the cap.
  function note(k,right){var p=pool(),w=p[k];if(!w)return;
   if(right==='missed')w.missed=(w.missed||0)+1;
   else if(right==='helped')w.helped=(w.helped||0)+1;
   else if(right){w.right=(w.right||0)+1;w.rs=(w.rs||0)+1;w.level=Math.min(5,(w.level||0)+1);}
   else{w.wrong=(w.wrong||0)+1;w.rs=0;w.level=Math.max(0,(w.level||0)-1);}
   savePool(p);pushSoon();keepGame(k,w);}
  function keepGame(k,w){
   try{Progress.patch(k,{game:{right:w.right||0,wrong:w.wrong||0,missed:w.missed||0,helped:w.helped||0,
    rs:w.rs||0,level:w.level||0,stage:w.stage||'',shows:w.shows||0,trs:w.trs||0,lt:w.lt||0,
    th:w.th,en:w.en,at:Date.now()}}).catch(function(){});}catch(e){}
  }
  // The word ladder (the game's Learn mode): learn (answer shows) → test
  // (after learn_shows shows) → learned (learned_after right in a row). The
  // game moves words along it for gem matches and tells us; pop quiz and
  // "Save Flash!" answers move them here, by the same rules.
  var LADDER=['stage','shows','trs','lt'];
  function ladderSet(k,m){var p=pool(),w=p[k];
   // a lesson word met first as a gem (its card not read yet) joins the list here
   if(!w){if(!m.th||!m.en)return;w=p[k]={k:k,th:m.th,rom:m.rom||'',en:m.en,audio:m.audio||'',lesson:document.body.dataset.lesson||'',
    t:Date.now(),wrong:0,right:0,missed:0,rs:0,helped:0,level:0};}
   if(m.lt&&w.lt&&w.lt>m.lt)return;
   LADDER.forEach(function(x){if(m[x]!==undefined)w[x]=m[x];});
   savePool(p);pushSoon();keepGame(k,w);}
  function ladderAnswer(k,right){var p=pool(),w=p[k];if(!w)return;
   var st=w.stage||(known[k]?'test':'learn');w.trs=w.trs||0;w.shows=w.shows||0;
   if(right){w.trs++;if(st==='learn')st='test';if(w.trs>=cfg.learned_after)st='learned';}
   else{w.trs=0;if(st!=='learn'){st='learn';w.shows=Math.max(0,cfg.learn_shows-cfg.learn_relearn_shows);}}
   w.stage=st;w.lt=Date.now();savePool(p);pushSoon();keepGame(k,w);}
  function ladderOf(w){return {stage:w.stage||'',shows:w.shows||0,trs:w.trs||0,lt:w.lt||0};}
  // words the reader already knows from the course's own quizzes and
  // flashcards (state 'known'): no Learn-mode hints for those
  var known={};
  function loadKnown(){try{Promise.resolve(Progress.all()).then(function(rows){var k={};
   (rows||[]).forEach(function(r){if(r&&r.state==='known')k[r.id]=1;});known=k;}).catch(function(){});}catch(e){}}
  loadKnown();setInterval(loadKnown,60000);
  // Dan: "a timer, super long at the beginning, or for new words, but gets
  // faster if correctly answered before." Seconds for a question about this
  // word: 30 for a word never answered right, ×0.7 for each right answer in a
  // row since its last mistake, never under 6.
  function timeFor(k){var w=pool()[k]||{};
   return Math.round(Math.max(cfg.pop_timer_min,cfg.pop_timer_new*Math.pow(cfg.pop_timer_shrink,w.rs||0)));}
  // Recent words first: what was just on screen is what the game repeats
  // (much more so in Learn mode).
  function recency(w){var a=Date.now()-(w.t||0),L=cfg.game_mode==='learn';
   return a<180000?(L?4:1):a<600000?(L?1.5:0.5):0;}
  function weight(w,les){
   return 1+(w.lesson===les?2:0)+Math.min(3,w.wrong||0)*1.5+Math.min(2,w.missed||0)*0.75-((w.right||0)>=3&&!(w.wrong||0)?0.5:0)+recency(w);
  }
  function listed(){
   var p=pool(),les=document.body.dataset.lesson||'';
   return Object.keys(p).map(function(k){return p[k];})
    .sort(function(a,b){return (b.t||0)-(a.t||0);}).slice(0,120)
    .map(function(w){return {id:w.k,th:w.th,rom:w.rom,en:w.en,audio:w.audio,lesson:w.lesson,weight:weight(w,les),
     level:Math.max(w.level||0,known[w.k]?2:0),known:!!known[w.k],t:w.t||0,
     stage:w.stage||'',shows:w.shows||0,trs:w.trs||0,lt:w.lt||0};});
  }
  var pushT=0;
  // Every word card on this page too (read yet or not), so the game has wrong
  // answers to mix in with the pairs.
  function pageWords(){
   var out=[],p0=pool();[].forEach.call(document.querySelectorAll('.card'),function(c){
    if(out.length>=200)return;var f=factsOf(c);
    if(!f)return;var pw=p0[f.k]||{};
    out.push(Object.assign({id:f.k,th:f.th,rom:f.rom,en:f.en,audio:f.audio,lesson:f.lesson,weight:1,known:!!known[f.k]},ladderOf(pw),extrasOf(c)));});
   return out;
  }
  // this lesson and the one after it, so the game can offer "next lesson" when this one is mastered
  function lessonInfo(){var nx=document.querySelector('.menu .where a.step.nx'),fav=document.getElementById('fav-btn'),h1=document.querySelector('h1');
   var title=(fav&&fav.dataset.title)||(h1&&h1.textContent)||document.title||'';
   return {id:document.body.dataset.lesson||location.pathname,title:title.trim().slice(0,80),
    next:nx?{title:(nx.getAttribute('title')||nx.textContent||'').trim().slice(0,80)}:null};}
  function pushWords(){post({type:'ftc:words',words:listed(),extra:pageWords(),lesson:lessonInfo()});}
  function pushSoon(){clearTimeout(pushT);pushT=setTimeout(pushWords,1200);}

  // A question about one of those words: Thai -> meaning, or meaning -> Thai.
  function shuffle(a){for(var i=a.length-1;i>0;i--){var j=Math.floor(Math.random()*(i+1)),t=a[i];a[i]=a[j];a[j]=t;}return a;}
  // "to get, receive, obtain, [past tense/completion]; can" -> "to get, receive, obtain"
  function shortEn(t,max){max=max||34;
   t=String(t||'').split(/;|\s\/\s/)[0].replace(/\s*[\[(][^\])]*[\])]/g,'').trim();
   var ps=t.split(/,\s*/),out=ps[0]||t;
   for(var i=1;i<ps.length&&i<3;i++){if((out+', '+ps[i]).length>max)break;out+=', '+ps[i];}
   return out.length>max+6?out.slice(0,max+5)+'…':out;}
  function question(){
   var ws=listed();
   // Learn mode never asks cold: only words seen in the last 10 minutes, when there are enough
   if(cfg.game_mode==='learn'){var rec=ws.filter(function(w){return Date.now()-(w.t||0)<600000;});if(rec.length>=4)ws=rec;}
   var seenEn={},cands=ws.filter(function(w){var e=shortEn(w.en).toLowerCase();
    if(!e||seenEn[e])return false;seenEn[e]=1;return true;});
   if(cands.length<4)return null;
   var sum=0;cands.forEach(function(w){sum+=w.weight;});
   var r=Math.random()*sum,target=cands[0];
   for(var i=0;i<cands.length;i++){r-=cands[i].weight;if(r<=0){target=cands[i];break;}}
   var others=shuffle(cands.filter(function(w){return w!==target;}));
   // distractors from the same lesson first, so the choice is a real one
   others.sort(function(a,b){return (b.lesson===target.lesson)-(a.lesson===target.lesson);});
   var opts=shuffle([target].concat(others.slice(0,3)));
   var th=Math.random()<0.6;
   return {id:target.id,prompt:th?'th':'en',th:target.th,rom:target.rom,en:shortEn(target.en),audio:target.audio,
    right:target.id,time:timeFor(target.id),
    can_quiz:!!(document.querySelector('.modes [data-mode="quiz"]'))&&!document.body.classList.contains('mode-quiz'),
    options:opts.map(function(w){return th?{id:w.id,label:shortEn(w.en)}:{id:w.id,label:w.th,sub:w.rom,audio:w.audio};})};
  }

  // ------------------------------------------------------- the pop quiz
  // Over the lesson, now and then while reading (Dan: "if the user is in
  // game mode, random pop up quiz divs are acceptable"). A right answer
  // powers Flash up; a wrong one only shows the answer — nobody asked for
  // this question, so it never costs anything. Closing it makes the next
  // one wait longer.
  var popEl=null,wordsSince=0,lastPop=Date.now(),backoff=1,curQ=null,sayA=null;
  function say(u){if(!u)return;try{if(!sayA)sayA=new Audio();sayA.src=u;var pp=sayA.play();if(pp&&pp.catch)pp.catch(function(){});}catch(e){}}
  function gameAsking(){try{return !!(frame.ftc&&frame.ftc.questionOpen&&frame.ftc.questionOpen());}catch(e){return false;}}
  // Dan: "when the game is paused, flash shouldn't get any xp/bonuses from
  // anything the user is doing." (The game ignores rewards while paused too;
  // this also keeps pausing from counting towards the shrinking rewards.)
  function gamePaused(){try{var g=frame.ftc;return !!(g&&g.sim&&g.sim.st&&(g.sim.st.paused||g.sim.st.phase==='start'||g.sim.st.phase==='over'));}catch(e){return false;}}
  function popDue(){
   if(!cfg.pop_quiz||popEl||document.hidden||gameAsking()||gamePaused())return false;
   if(document.body.classList.contains('mode-quiz'))return false;
   var a=document.activeElement;if(a&&/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)&&a.type!=='range')return false;
   return wordsSince>=cfg.pop_quiz_every_words*backoff&&Date.now()-lastPop>=cfg.pop_quiz_min_seconds*1000*backoff;
  }
  function closePop(how){
   if(!popEl)return;if(curQ&&curQ._tick)clearInterval(curQ._tick);popEl.remove();popEl=null;curQ=null;
   post({type:'ftc:slow',on:false});
   document.removeEventListener('keydown',popKeys,true);
   if(how==='closed'){if(curQ&&curQ._tick)clearInterval(curQ._tick);
    backoff=Math.min(cfg.pop_quiz_max_backoff||4,backoff*2);post({type:'ftc:popquiz',closed:true});}
  }
  function popKeys(e){
   if(!popEl)return;
   if(e.key==='Escape'){e.preventDefault();e.stopPropagation();closePop('closed');return;}
   if(e.key>='1'&&e.key<='4'){var b=popEl.querySelectorAll('.wbpop-o')[+e.key-1];
    if(b){e.preventDefault();e.stopPropagation();b.click();}}
  }
  function popQuiz(){
   var q=question();if(!q)return;
   curQ=q;wordsSince=0;lastPop=Date.now();
   popEl=document.createElement('div');popEl.className='wbpop';popEl.setAttribute('role','dialog');
   popEl.innerHTML='<div class="wbpop-h"><b>⚡ Pop quiz!</b> <span>A right answer powers up Flash</span>'
    +'<em class="wbpop-s"></em><button class="wbpop-x" title="Not now (Esc)">✕</button></div>'
    +'<div class="wbpop-t"><i></i></div><div class="wbpop-p"></div><div class="wbpop-os"></div>';
   var pr=popEl.querySelector('.wbpop-p');
   if(q.prompt==='th'){
    pr.innerHTML='<div class="wbpop-th" lang="th"></div><div class="wbpop-rom"></div><div class="wbpop-ask">means…?</div>';
    pr.querySelector('.wbpop-th').textContent=q.th;pr.querySelector('.wbpop-rom').textContent=q.rom||'';
    if(q.audio){var sb=document.createElement('button');sb.className='wbpop-say';sb.textContent='🔊';sb.title='Hear it';
     sb.onclick=function(){say(q.audio);};pr.querySelector('.wbpop-th').appendChild(sb);say(q.audio);}
   }else{
    pr.innerHTML='<div class="wbpop-en"></div><div class="wbpop-ask">in Thai is…?</div>';
    pr.querySelector('.wbpop-en').textContent=q.en;
   }
   var os=popEl.querySelector('.wbpop-os');
   q.options.forEach(function(o,i){
    var b=document.createElement('button');b.className='wbpop-o';b.type='button';
    b.innerHTML='<i>'+(i+1)+'</i><span></span>'+(o.sub?'<small></small>':'');
    b.querySelector('span').textContent=o.label;if(o.sub)b.querySelector('small').textContent=o.sub;
    if(o.sub)b.querySelector('span').setAttribute('lang','th');
    b.onclick=function(){popAnswer(q,o,b);};os.appendChild(b);
   });
   popEl.querySelector('.wbpop-x').onclick=function(){closePop('closed');};
   document.body.appendChild(popEl);
   document.addEventListener('keydown',popKeys,true);
   post({type:'ftc:slow',on:true});
   // the countdown: a bar that empties, and the seconds left
   var bar=popEl.querySelector('.wbpop-t i'),sec=popEl.querySelector('.wbpop-s'),t0=Date.now(),T=q.time*1000;
   bar.style.transition='none';bar.style.width='100%';void bar.offsetWidth;
   bar.style.transition='width '+q.time+'s linear';bar.style.width='0%';
   sec.textContent=q.time+'s';
   q._tick=setInterval(function(){
    if(curQ!==q){clearInterval(q._tick);return;}
    var left=Math.max(0,Math.ceil((T-(Date.now()-t0))/1000));
    sec.textContent=left+'s';popEl.classList.toggle('hurry',left<=3);
    if(left<=0){clearInterval(q._tick);popTimeout(q);}
   },250);
  }
  // the word a pop quiz was about, so the game can put it in learning mode
  function popWord(q){return {id:q.id,th:q.th,rom:q.rom||'',en:q.en,audio:q.audio||''};}
  function popTimeout(q){
   if(curQ!==q||!popEl)return;curQ=null;
   var bs=popEl.querySelectorAll('.wbpop-o');
   for(var i=0;i<bs.length;i++){bs[i].disabled=true;if(q.options[i].id===q.right)bs[i].classList.add('ok');}
   popEl.classList.add('timeout');popEl.querySelector('.wbpop-s').textContent='time!';
   note(q.id,false);ladderAnswer(q.id,false);
   // nobody answered: maybe nobody was looking, so the next one waits longer too
   backoff=Math.min(cfg.pop_quiz_max_backoff||4,backoff*2);
   post({type:'ftc:popquiz',timeout:true,w:popWord(q)});
   setTimeout(function(){closePop('timeout');},2000);
  }
  function popAnswer(q,o,btn){
   if(curQ!==q)return;curQ=null;clearInterval(q._tick);
   var tb=popEl.querySelector('.wbpop-t i');if(tb){tb.style.width=getComputedStyle(tb).width;tb.style.transition='none';}
   var right=o.id===q.right,bs=popEl.querySelectorAll('.wbpop-o');
   for(var i=0;i<bs.length;i++){bs[i].disabled=true;if(q.options[i].id===q.right)bs[i].classList.add('ok');}
   if(!right)btn.classList.add('no');
   if(o.audio)say(o.audio);
   note(q.id,right);ladderAnswer(q.id,right);backoff=1;quizReset();
   post({type:'ftc:popquiz',right:right,word:q.th,w:popWord(q)});
   setTimeout(function(){closePop('answered');},right?1100:2200);
  }
  setInterval(function(){if(popDue())popQuiz();},2000);

  // ------------------------------------------------------- auto-move
  // Dan: "On learn mode, if the user has read it mode on, we can
  // autoMove[x] @ 00:30 secs. Which just moves the slide." A bar along the
  // bottom of the course (not the game column): ⏩ Auto-move ☐ every 30 s.
  // It only shows in Learn mode with the course in reading mode (ℹ). The
  // count starts again whenever the slide moves; it waits while a question is
  // open, the game is paused or stopped, or the tab is hidden; and it stops at
  // the end of the lesson (unless Auto-start next lesson carries it on).
  // Auto-moves give no reading rewards: that would be the game playing itself.
  var autoMoving=false,AKEY='wb.automove',auto=read(AKEY,null)||{on:false,every:30},left=auto.every,autoBar=null;
  function autoSave(){write(AKEY,{on:!!auto.on,every:auto.every});}
  function autoBuild(){
   autoBar=document.createElement('div');autoBar.className='wbauto';autoBar.hidden=true;
   autoBar.innerHTML='<label><input type="checkbox"> ⏩ Auto-move</label> every <select>'+
    [15,30,45,60,90].map(function(n){return '<option value="'+n+'">'+n+' s</option>';}).join('')+
    '</select><span class="wbauto-n"></span>';
   var cb=autoBar.querySelector('input'),sel=autoBar.querySelector('select');
   cb.checked=!!auto.on;sel.value=String(auto.every);
   cb.onchange=function(){auto.on=cb.checked;left=auto.every;autoSave();autoTick(true);};
   sel.onchange=function(){auto.every=+sel.value||30;left=auto.every;autoSave();autoTick(true);};
   document.body.appendChild(autoBar);
  }
  function gameAsks(){try{var g=frame.ftc;return !!(g&&((g.questionOpen&&g.questionOpen())||(g.learnState&&g.learnState())));}catch(e){return false;}}
  function autoTick(now){
   if(!autoBar)autoBuild();
   var show=cfg.game_mode==='learn'&&document.body.classList.contains('mode-info')&&!!document.getElementById('next');
   autoBar.hidden=!show;document.body.classList.toggle('has-wbauto',show);
   if(!show)return;
   var n=autoBar.querySelector('.wbauto-n'),nb=document.getElementById('next');
   if(!auto.on){n.textContent='';return;}
   if(nb.disabled){n.textContent='· end of the lesson';return;}
   var wait=gamePaused()?'game paused':popEl||gameAsks()?'question open':document.hidden?'tab hidden':'';
   if(wait){n.textContent='· waiting ('+wait+')';return;}
   if(!now)left-=0.5;
   if(left<=0){left=auto.every;autoMoving=true;try{nb.click();}catch(e){}autoMoving=false;}
   var sec=Math.max(0,Math.ceil(left));
   n.textContent='· next in 0:'+(sec<10?'0':'')+sec;
  }
  // any move of the slide (the reader's own, or this one) starts the count again
  document.addEventListener('wb:card',function(){left=auto.every;});
  setInterval(function(){autoTick(false);},500);

  // ------------------------------------------------ messages from the game
  window.addEventListener('message',function(e){
   if(e.origin!==location.origin||e.source!==frame)return;
   var m=e.data||{};
   if(m.type==='ftc:state')show(m.state);
   else if(m.type==='ftc:config'){if(m.words)for(var k in cfg)if(m.words[k]!==undefined)cfg[k]=m.words[k];pushWords();}
   // one question at a time: no "Save Flash!" while a pop quiz is up
   else if(m.type==='ftc:ask')post({type:'ftc:question',req:m.req,q:popEl?null:question()});
   else if(m.type==='ftc:answered'){if(m.right!==null&&m.right!==undefined){note(m.id,!!m.right);ladderAnswer(m.id,!!m.right);quizReset();
    // "Save Flash!": a question about the word, Thai -> meaning out of a few
    Learn.answer(m.id,'th',!!m.right,{kind:'pick',choices:4,src:'game'});}}
   else if(m.type==='ftc:word'){if(m.result==='miss')note(m.id,false);else if(m.result==='match')note(m.id,m.helped?'helped':true);else if(m.result==='expired')note(m.id,'missed');else if(m.result==='ladder')ladderSet(m.id,m);}
   else if(m.type==='ftc:goto'&&m.where==='next'){var nx=document.querySelector('.menu .where a.step.nx');
    // the link is the site's full address; on another address for the same site (a preview, www.) keep the path
    if(nx)try{var u=new URL(nx.href,location.href);location.href=u.origin===location.origin?u.href:u.pathname+u.search;}catch(e){location.href=nx.href;}}
   else if(m.type==='ftc:mode'){var mb=document.querySelector('.modes [data-mode="'+m.mode+'"]');if(mb)mb.click();}
   // Dan: "whenever the user presses the arrow keys, we should move the
   // slider." After a click in the game column the keyboard is in the game
   // page, so it hands ← → (and the pop quiz's 1-4 / Esc) over to here.
   else if(m.type==='ftc:key'){
    if(popEl&&(/^[1-4]$/.test(m.key)||m.key==='Escape')){popKeys({key:m.key,preventDefault:off,stopPropagation:off});return;}
    var nb=document.getElementById(m.key==='ArrowLeft'?'prev':m.key==='ArrowRight'?'next':'');
    if(nb&&!nb.disabled)nb.click();
   }
  });
  try{show(frame.FTC_STATE);}catch(e){}
  // a lesson the reader has not opened since game mode started counting
  var s=state(),les=document.body.dataset.lesson;
  if(les&&!s.seen[les]){s.seen[les]=1;s.since++;keep(s);}
  needQuiz(s.warned);
  function quizReset(){var st=state();st.since=0;st.n=0;st.warned=0;keep(st);needQuiz(false);}
  // the card already on screen when the page opened
  setTimeout(function(){
   var c=[].filter.call(document.querySelectorAll('.card'),function(x){return !x.hidden;})[0];
   if(c&&window.wbGame&&wbGame.saw)wbGame.saw(c,false);
   pushWords();
  },300);

  return {on:true,
   // a card was put on screen
   saw:function(card,byUser){
    var f=factsOf(card);if(!f)return;
    var p=pool(),was=p[f.k];
    p[f.k]={k:f.k,th:f.th,rom:f.rom,en:f.en,audio:f.audio||(was&&was.audio)||'',lesson:f.lesson||(was&&was.lesson)||'',
     t:Date.now(),wrong:was?was.wrong||0:0,right:was?was.right||0:0,missed:was?was.missed||0:0,rs:was?was.rs||0:0,
     helped:was?was.helped||0:0,level:was?was.level||0:0,
     stage:was?was.stage||'':'',shows:was?was.shows||0:0,trs:was?was.trs||0:0,lt:was?was.lt||0:0};
    savePool(p);pushSoon();
    // a word the 400-word cache had dropped: its record comes back from the database
    if(!was)try{Promise.resolve(Progress.get(f.k)).then(function(row){var g=row&&row.game;if(!g)return;
     var p2=pool(),w2=p2[f.k];if(!w2)return;
     ['right','wrong','missed','helped','rs','level','shows','trs','lt'].forEach(function(x){w2[x]=g[x]||0;});if(g.stage)w2.stage=g.stage;savePool(p2);pushSoon();}).catch(function(){});}catch(e){}
    if(byUser&&!document.body.classList.contains('mode-quiz'))wordsSince++;
   },
   study:function(src,cardIdx){
    if(gamePaused()||autoMoving)return;
    if(src==='lesson'){if(seenCard[cardIdx])return;seenCard[cardIdx]=1;}
    var now=Date.now();
    if(now-(last[src]||0)<(GAP[src]||1500))return;
    last[src]=now;
    var st=state();st.n++;
    var k=strength(st);
    if(k<1&&!st.warned){
     st.warned=1;needQuiz(true);
     send({kind:'warning',message:'Flash is getting weaker! He needs quiz answers to stay strong. Try ❓ Quiz mode.'});
    }
    keep(st);
    send({kind:'reward',source:src,strength:k});
   },
   quiz:function(right,streak,card){
    var f=factsOf(card);
    if(f)note(f.k,right);              // the learner's own record of the word, paused or not
    if(gamePaused())return;
    quizReset();
    send(right?{kind:'reward',source:'quiz',strength:1,streak:streak||0,word:f?f.th:''}
              :{kind:'penalty',source:'quiz',streak:0});
   }};
 })();
})();

// A grammar lesson's "How it works" box: open the first time, and kept the way
// the reader left it on this lesson.
(function(){
 var g=document.getElementById('grammar');if(!g)return;
 var k='wb.gbox.'+location.pathname;
 try{if(localStorage.getItem(k)==='0')g.removeAttribute('open');}catch(e){}
 g.addEventListener('toggle',function(){try{localStorage.setItem(k,g.open?'1':'0');}catch(e){}});
})();

// New here? A first-time visitor lands on the front page straight into a
// card, with nothing to say what it is or what to press. One line above the
// card, once per browser: shown to someone with no history here, and never
// again after it has been shown (or closed). Only in Read mode.
(function(){
 var b=document.body;
 if(!b||b.dataset.root!=='.'||!document.getElementById('modes'))return;
 var right=document.querySelector('.right');if(!right)return;
 try{
  if(localStorage.getItem('wb.hello'))return;
  var rec=JSON.parse(localStorage.getItem('wb.recent')||'[]');
  if(rec&&rec.length>1)return;                 // been around: not new
  localStorage.setItem('wb.hello','1');
 }catch(e){return;}
 // the lesson's name is already in the bar above; this says what to press
 var el=document.createElement('div');el.className='hello';el.setAttribute('role','note');
 var p=document.createElement('p');
 p.innerHTML='<b>New here?</b> Press <b>Say it</b> to hear the word, then <b>›</b> '
  +'for the next one. Or <a href="lessons/">browse all lessons</a>.';
 var x=document.createElement('button');x.type='button';x.className='hellox';
 x.setAttribute('aria-label','Close');x.textContent='×';
 x.addEventListener('click',function(){el.remove();});
 el.appendChild(p);el.appendChild(x);
 right.insertBefore(el,right.firstChild);
})();

// My language (14 Dec 2026). English is the master copy of every course; a
// learner who reads another language better can have the meanings and the
// sentence translations in it. WordBase publishes meanings-<lang>.json for
// each language whose text has been checked, and lists them in nav.json
// ("lt"); a site with none lists none, and nothing here shows. Desktop Chrome
// also has a built-in translator: languages not done yet can use it, and say
// "automatic translation", since nobody has read it. It is never published,
// so search engines never see it.
(function(){
 var b=document.body;if(!b)return;
 var root=b.dataset.root||'';
 var KEY='wb.mylang',AUTO=['th','ja','ko','zh','es','it','fr','de','pt','vi','id','ru'];
 var NAMES={th:'ไทย',ja:'日本語',ko:'한국어',zh:'中文',es:'Español',it:'Italiano',fr:'Français',
  de:'Deutsch',pt:'Português',vi:'Tiếng Việt',id:'Bahasa Indonesia',ru:'Русский'};
 var LANG='en',DATA=null,STORED={},tr=null,trLang='',busy=false,pend=false;
 function norm(t){return String(t||'').replace(/\s+/g,' ').trim();}
 function hasTr(){return typeof self!=='undefined'&&'Translator' in self;}
 function load(l){
  if(!STORED[l])return Promise.resolve(null);
  return fetch(root+'/meanings-'+l+'.json').then(function(r){if(!r.ok)throw 0;return r.json();})
   .catch(function(){return null;});
 }
 function translator(l){
  if(!hasTr())return Promise.resolve(null);
  if(tr&&trLang===l)return Promise.resolve(tr);
  try{
   return self.Translator.create({sourceLanguage:'en',targetLanguage:l})
    .then(function(t){tr=t;trLang=l;return t;}).catch(function(){return null;});
  }catch(e){return Promise.resolve(null);}
 }
 // every place a meaning or a translation is printed, with the key it is
 // published under: [element, 'w'|'s', key, card or null]
 function targets(scope){
  var out=[];
  (scope.querySelectorAll?scope:document).querySelectorAll('article.card').forEach(function(c){
   var en=c.querySelector(':scope > .en');if(!en)return;
   var s=c.querySelector(':scope > .th.st');
   if(s)out.push([en,'s',norm(s.textContent),c]);
   else out.push([en,'w',c.dataset.wid||'',c]);
  });
  (scope.querySelectorAll?scope:document).querySelectorAll('.sx').forEach(function(x){
   var n=x.nextElementSibling;
   while(n&&!n.classList.contains('st')&&!n.classList.contains('sx'))n=n.nextElementSibling;
   if(n&&n.classList.contains('st'))out.push([n,'s',norm(x.textContent),null]);
  });
  return out;
 }
 function put(el,text,auto,card){
  if(el.dataset.ltEn!==undefined&&el.textContent===text)return;   // no change, no mutation
  if(el.dataset.ltEn===undefined)el.dataset.ltEn=el.textContent;
  el.textContent=text;el.classList.toggle('lt-auto',!!auto);
  if(auto)el.title='automatic translation';else el.removeAttribute('title');
  el.setAttribute('lang',LANG);
  var also=card&&card.querySelector(':scope > .also');
  if(also)also.hidden=true;           // the gloss carries every sense
 }
 function back(el,card){
  if(el.dataset.ltEn===undefined)return;
  el.textContent=el.dataset.ltEn;delete el.dataset.ltEn;
  el.classList.remove('lt-auto');el.removeAttribute('title');el.removeAttribute('lang');
  var also=card&&card.querySelector(':scope > .also');if(also)also.hidden=false;
 }
 function apply(scope){
  var list=targets(scope||document);
  if(LANG==='en'){list.forEach(function(t){back(t[0],t[3]);});return Promise.resolve();}
  var miss=[];
  list.forEach(function(t){
   var v=DATA&&(t[1]==='w'?DATA.w[t[2]]:DATA.s[t[2]]);
   if(v)put(t[0],v,false,t[3]);
   else if(t[0].dataset.ltDone!==LANG)miss.push(t);
  });
  if(!miss.length)return Promise.resolve();
  return translator(LANG).then(function(T){
   if(!T)return;
   return miss.reduce(function(p,t){return p.then(function(){
    var src=t[0].dataset.ltEn!==undefined?t[0].dataset.ltEn:t[0].textContent;
    if(!norm(src))return;
    return T.translate(src).then(function(out){if(LANG===trLang){put(t[0],out,true,t[3]);t[0].dataset.ltDone=LANG;}})
     .catch(function(){});
   });},Promise.resolve());
  });
 }
 function setLang(l){
  LANG=l||'en';
  try{localStorage.setItem(KEY,LANG);}catch(e){}
  document.querySelectorAll('[data-lt-done]').forEach(function(e){delete e.dataset.ltDone;});
  b.dataset.mylang=LANG;
  var note=document.getElementById('mm-lang-note');
  if(note)note.hidden=!(LANG!=='en'&&!STORED[LANG]);
  if(LANG==='en'){DATA=null;return apply(document);}
  return load(LANG).then(function(d){DATA=d||{w:{},s:{}};return apply(document);});
 }
 function picker(langs){
  var mm=document.getElementById('mainmenu');if(!mm)return;
  var row=document.createElement('div');row.className='mm-row mm-lang';row.id='mm-lang';
  var lab=document.createElement('label');
  var i=document.createElement('span');i.className='i';i.textContent='🌐';
  var t=document.createElement('span');t.className='t';t.textContent='My language';
  var sel=document.createElement('select');sel.id='mylang';sel.setAttribute('aria-label','My language');
  function opt(v,txt){var o=document.createElement('option');o.value=v;o.textContent=txt;sel.appendChild(o);}
  opt('en','English');
  langs.forEach(function(l){opt(l.code,l.native||NAMES[l.code]||l.code);});
  if(hasTr())AUTO.forEach(function(c){if(!STORED[c])opt(c,(NAMES[c]||c)+' — automatic');});
  lab.appendChild(i);lab.appendChild(t);lab.appendChild(sel);row.appendChild(lab);
  var note=document.createElement('div');note.id='mm-lang-note';note.className='mm-note';
  note.textContent='Automatic translation: made in your browser, not checked by anyone yet.';
  note.hidden=true;row.appendChild(note);
  var head=mm.querySelector('.mm-head');
  mm.insertBefore(row,head?head.nextSibling:mm.firstChild);
  var saved='en';try{saved=localStorage.getItem(KEY)||'en';}catch(e){}
  if(!sel.querySelector('option[value="'+saved+'"]'))saved='en';
  sel.value=saved;
  sel.addEventListener('change',function(){setLang(sel.value);});
  if(saved!=='en')setLang(saved);
  // cards drawn later (the next sentences, a quiz, a study session)
  if(typeof MutationObserver!=='undefined')new MutationObserver(function(){
   if(LANG==='en')return;
   if(busy){pend=true;return;}
   busy=true;requestAnimationFrame(function(){apply(document).then(function(){
    busy=false;if(pend){pend=false;apply(document);}});});
  }).observe(b,{childList:true,subtree:true});
 }
 fetch(root+'/nav.json').then(function(r){return r.ok?r.json():null;}).then(function(j){
  var langs=(j&&j.lt)||[];
  langs.forEach(function(l){STORED[l.code]=1;});
  if(langs.length)picker(langs);
 }).catch(function(){});
})();
