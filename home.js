/* Homepage-only interactions. All visuals and assets are local to the page. */
(function(){
  'use strict';
  function ready(fn){if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',fn);else fn();}
  ready(function(){
    var reduce=window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var reveals=document.querySelectorAll('.reveal');
    if(reduce||!('IntersectionObserver'in window)){reveals.forEach(function(el){el.classList.add('is-visible');});}
    else{
      var revealObserver=new IntersectionObserver(function(entries){
        entries.forEach(function(entry){if(entry.isIntersecting){entry.target.classList.add('is-visible');revealObserver.unobserve(entry.target);}});
      },{threshold:.12,rootMargin:'0px 0px -5% 0px'});
      reveals.forEach(function(el){revealObserver.observe(el);});
    }

    var stages=document.querySelectorAll('[data-scroll-assemble]');
    function setAssembled(){
      stages.forEach(function(el){el.setAttribute('data-scroll-p','20');});
    }
    function progressFor(el){
      var rect=el.getBoundingClientRect();
      var vh=window.innerHeight||1;
      var start=vh;
      var end=vh*0.42;
      var span=start-end;
      var p=span<=0?1:(start-rect.top)/span;
      if(p<0)p=0;
      if(p>1)p=1;
      return Math.round(p*20);
    }
    var ticking=false;
    function updateAssemble(){
      ticking=false;
      if(reduce){setAssembled();return;}
      stages.forEach(function(el){
        var step=String(progressFor(el));
        if(el.getAttribute('data-scroll-p')!==step)el.setAttribute('data-scroll-p',step);
      });
    }
    function onScroll(){
      if(ticking)return;
      ticking=true;
      window.requestAnimationFrame(updateAssemble);
    }
    if(reduce||!stages.length){setAssembled();}
    else{
      updateAssemble();
      window.addEventListener('scroll',onScroll,{passive:true});
      window.addEventListener('resize',onScroll);
      window.addEventListener('scrollend',updateAssemble);
    }

    var toggle=document.getElementById('glossary-toggle');
    var panel=document.getElementById('glossary-panel');
    var close=document.getElementById('glossary-close');
    var search=document.getElementById('glossary-search');
    var list=document.getElementById('glossary-list');
    var empty=document.getElementById('glossary-empty');
    function setGlossary(open){
      if(!toggle||!panel)return;
      toggle.setAttribute('aria-expanded',open?'true':'false');
      panel.hidden=!open;
      if(open){window.setTimeout(function(){if(search)search.focus();},80);}
      else if(toggle)toggle.focus();
    }
    if(toggle&&panel){toggle.addEventListener('click',function(){setGlossary(panel.hidden);});}
    if(close)close.addEventListener('click',function(){setGlossary(false);});
    if(search&&list){
      search.addEventListener('input',function(){
        var q=search.value.trim().toLowerCase(),shown=0;
        list.querySelectorAll('.glossary-item').forEach(function(item){
          var match=item.textContent.toLowerCase().indexOf(q)!==-1;
          item.hidden=!match;if(match)shown++;
        });
        if(empty)empty.hidden=shown!==0;
      });
    }
    document.addEventListener('keydown',function(e){if(e.key==='Escape'&&panel&&!panel.hidden)setGlossary(false);});
  });
})();
