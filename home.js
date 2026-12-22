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
    var hero=canvas.parentElement;
    var reduce=window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var running=false;
    var visible=true;
    var raf=0;
    var t0=0;
    var cssW=0;
    var cssH=0;

    function isLight(){
      return document.documentElement.getAttribute('data-theme')==='light';
    }
    function palette(){
      if(isLight()){
        return {
          bg:'#F4F7F6',
          emerald:'5, 150, 105',
          silver:'15, 23, 42',
          arc:'rgba(15, 23, 42, 0.22)',
          arcSoft:'rgba(5, 150, 105, 0.28)',
          node:'rgba(5, 150, 105, 0.72)'
        };
      }
      return {
        bg:'#050807',
        emerald:'52, 211, 153',
        silver:'215, 224, 222',
        arc:'rgba(215, 224, 222, 0.20)',
        arcSoft:'rgba(52, 211, 153, 0.26)',
        node:'rgba(52, 211, 153, 0.78)'
      };
    }
    function sizeCanvas(){
      var rect=canvas.getBoundingClientRect();
      cssW=Math.max(1,Math.round(rect.width||hero.clientWidth||window.innerWidth||1));
      cssH=Math.max(1,Math.round(rect.height||hero.clientHeight||1));
      var dpr=Math.min(window.devicePixelRatio||1,2);
      var nextW=Math.max(1,Math.floor(cssW*dpr));
      var nextH=Math.max(1,Math.floor(cssH*dpr));
      if(canvas.width!==nextW)canvas.width=nextW;
      if(canvas.height!==nextH)canvas.height=nextH;
      ctx.setTransform(dpr,0,0,dpr,0,0);
    }
    function draw(now){
      var pal=palette();
      var w=cssW;
      var h=cssH;
      ctx.clearRect(0,0,w,h);
      ctx.fillStyle=pal.bg;
      ctx.fillRect(0,0,w,h);

      var gap=w<520?22:28;
      var cols=Math.ceil(w/gap)+2;
      var rows=Math.ceil(h/gap)+2;
      var cx=w*0.62;
      var cy=h*0.46;
      var maxR=Math.sqrt(cx*cx+cy*cy)||1;
      var time=reduce?0.85:((now-t0)/1000);
      var wave=time*0.55;

      for(var y=0;y<rows;y++){
        for(var x=0;x<cols;x++){
          var px=x*gap-gap*0.5;
          var py=y*gap-gap*0.5;
          var dx=px-cx;
          var dy=py-cy;
          var dist=Math.sqrt(dx*dx+dy*dy);
          var breath=0.5+0.5*Math.sin(wave-dist/maxR*4.2);
          var silver=((x+y)&1)===0;
          var alpha=(silver?0.10:0.16)+breath*(silver?0.10:0.18);
          var radius=0.85+breath*0.55;
          ctx.beginPath();
          ctx.fillStyle='rgba('+(silver?pal.silver:pal.emerald)+', '+alpha.toFixed(3)+')';
          ctx.arc(px,py,radius,0,Math.PI*2);
          ctx.fill();
        }
      }

      var rotA=reduce?0.35:time*0.08;
      var rotB=reduce?-0.55:-time*0.055;
      drawArc(cx,cy,Math.min(w,h)*0.28,rotA,pal.arc,1.05);
      drawArc(cx,cy,Math.min(w,h)*0.40,rotB,pal.arcSoft,0.9);

      var nodes=[
        [cx+Math.cos(rotA)*Math.min(w,h)*0.28, cy+Math.sin(rotA)*Math.min(w,h)*0.28*0.72],
        [cx+Math.cos(rotB+2.1)*Math.min(w,h)*0.40, cy+Math.sin(rotB+2.1)*Math.min(w,h)*0.40*0.68],
        [cx-Math.min(w,h)*0.18, cy+Math.min(w,h)*0.12]
      ];
      for(var i=0;i<nodes.length;i++){
        ctx.beginPath();
        ctx.fillStyle=pal.node;
        ctx.arc(nodes[i][0],nodes[i][1],1.7,0,Math.PI*2);
        ctx.fill();
      }
    }
    function drawArc(cx,cy,radius,rot,stroke,width){
      ctx.save();
      ctx.translate(cx,cy);
      ctx.rotate(rot);
      ctx.scale(1,0.70);
      ctx.beginPath();
      ctx.strokeStyle=stroke;
      ctx.lineWidth=width;
      ctx.arc(0,0,radius,0.18,Math.PI*1.42);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0,0,radius,Math.PI*1.58,Math.PI*2.05);
      ctx.stroke();
      ctx.restore();
    }
    function frame(now){
      if(!running)return;
      if(!t0)t0=now;
      draw(now);
      raf=window.requestAnimationFrame(frame);
    }
    function start(){
      if(reduce||running||!visible)return;
      running=true;
      raf=window.requestAnimationFrame(frame);
    }
    function stop(){
      running=false;
      if(raf)window.cancelAnimationFrame(raf);
      raf=0;
    }
    function renderStatic(){
      sizeCanvas();
      draw(0);
    }
    function onResize(){
      sizeCanvas();
      if(reduce||!running)draw(performance.now());
    }

    sizeCanvas();
    draw(0);

    if(reduce){
      renderStatic();
    }else if('IntersectionObserver'in window){
      var fieldObserver=new IntersectionObserver(function(entries){
        entries.forEach(function(entry){
          visible=entry.isIntersecting;
          if(visible)start();
          else stop();
        });
      },{threshold:0.02});
      fieldObserver.observe(hero||canvas);
    }else{
      start();
    }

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
