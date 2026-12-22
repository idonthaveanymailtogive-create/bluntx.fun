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

    initField();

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

  function initField(){
    var canvas=document.getElementById('bx-field');
    if(!canvas||!canvas.getContext)return;
    var ctx=canvas.getContext('2d');
    if(!ctx)return;
    var reduce=window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var running=false;
    var raf=0;
    var t0=0;
    var cssW=0;
    var cssH=0;

    function isLight(){
      return document.documentElement.getAttribute('data-theme')==='light';
    }
    function sizeCanvas(){
      cssW=Math.max(1,Math.round(window.innerWidth||1));
      cssH=Math.max(1,Math.round(window.innerHeight||1));
      var dpr=Math.min(window.devicePixelRatio||1,2);
      var nextW=Math.max(1,Math.floor(cssW*dpr));
      var nextH=Math.max(1,Math.floor(cssH*dpr));
      if(canvas.width!==nextW)canvas.width=nextW;
      if(canvas.height!==nextH)canvas.height=nextH;
      ctx.setTransform(dpr,0,0,dpr,0,0);
    }
    function draw(now){
      var w=cssW;
      var h=cssH;
      var light=isLight();
      ctx.clearRect(0,0,w,h);
      var time=reduce?0.6:((now-t0)/1000);
      var nodes=[
        [0.18,0.22,1.6],[0.34,0.14,1.3],[0.62,0.18,1.8],[0.81,0.28,1.4],
        [0.12,0.48,1.5],[0.28,0.62,1.2],[0.47,0.44,1.7],[0.71,0.56,1.5],
        [0.88,0.68,1.3],[0.22,0.82,1.4],[0.53,0.78,1.6],[0.76,0.86,1.3]
      ];
      for(var i=0;i<nodes.length;i++){
        var pulse=reduce?0.7:0.45+0.55*(0.5+0.5*Math.sin(time*0.7+i*0.55));
        var x=nodes[i][0]*w;
        var y=nodes[i][1]*h;
        var r=nodes[i][2]+pulse*0.7;
        ctx.beginPath();
        ctx.fillStyle=light
          ? 'rgba(16, 185, 129, '+(0.22+pulse*0.28).toFixed(3)+')'
          : 'rgba(16, 185, 129, '+(0.28+pulse*0.42).toFixed(3)+')';
        ctx.arc(x,y,r,0,Math.PI*2);
        ctx.fill();
      }
    }
    function frame(now){
      if(!running)return;
      if(!t0)t0=now;
      draw(now);
      raf=window.requestAnimationFrame(frame);
    }
    function start(){
      if(reduce||running)return;
      running=true;
      raf=window.requestAnimationFrame(frame);
    }
    function onResize(){
      sizeCanvas();
      draw(performance.now());
    }

    sizeCanvas();
    draw(0);
    if(!reduce)start();

    window.addEventListener('resize',onResize);
    if(window.MutationObserver){
      var themeObserver=new MutationObserver(function(){
        sizeCanvas();
        draw(performance.now());
      });
      themeObserver.observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});
    }
  }
})();
