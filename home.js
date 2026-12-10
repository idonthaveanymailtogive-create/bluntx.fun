/* Homepage-only interactions. All visuals and assets are local to the page. */
(function(){
  'use strict';
  // Keep the page readable if this script fails before enhancement starts.
  document.documentElement.classList.add('js-ready');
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
    var scenes=document.querySelectorAll('.story-section[data-scene]');
    if(reduce||!('IntersectionObserver'in window)){
      scenes.forEach(function(section){section.setAttribute('data-active','true');});
    }else{
      var sceneObserver=new IntersectionObserver(function(entries){
        entries.forEach(function(entry){if(entry.isIntersecting){entry.target.setAttribute('data-active','true');}});
      },{threshold:.18});
      scenes.forEach(function(section){sceneObserver.observe(section);});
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