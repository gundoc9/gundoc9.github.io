#!/usr/bin/env python3
# apply_ct.py: adds the CT slice mode to the page of Children's airways in 3D.
#
#   python3 apply_ct.py <index.html as it is on the site> <ct-index.json from pack_ct.py> <index.html to write>
#
# Every change is a named replacement that must find its place exactly once, so a page that has moved on fails loudly instead of
# being patched in the wrong spot. With no child in ct-index.json the page behaves as before (no CT button shows).
import sys, json, re

src, idx, dst = sys.argv[1], sys.argv[2], sys.argv[3]
s = open(src, encoding='utf-8').read()
index = json.load(open(idx))

def rep(name, old, new, count=1):
    global s
    n = s.count(old)
    assert n == count, '%s: found %d times, wanted %d' % (name, n, count)
    s = s.replace(old, new)

# ---------------------------------------------------------------- the children's CT entries
a = s.index('var KIDS=') + 9
kids, end = json.JSONDecoder().raw_decode(s, a)
assert json.dumps([{k: v for k, v in kid.items() if k != 'ct'} for kid in kids], separators=(',', ':'), ensure_ascii=False) == re.sub(r',"ct":\[[^\]]*\]', '', s[a:end]), 'the list of children does not survive a rewrite unchanged'
have = 0
for k in kids:
    k.pop('ct', None)
    if k['id'] in index: k['ct'] = index[k['id']]; have += 1
s = s[:a] + json.dumps(kids, separators=(',', ':'), ensure_ascii=False) + s[end:]

# ---------------------------------------------------------------- styles
rep('css row', '#pill,#simb,#tstb,#chb{position:fixed;', '#pill,#simb,#tstb,#chb,#ctb{position:fixed;')
rep('css row pad', '#simb,#tstb,#chb{align-items:center;', '#simb,#tstb,#chb,#ctb{align-items:center;')
rep('css pressed', '#chb[aria-pressed="true"]{background:#fff;color:#000;box-shadow:none}', '#chb[aria-pressed="true"],#ctb[aria-pressed="true"]{background:#fff;color:#000;box-shadow:none}')
rep('css opening', 'body.opening #chb,body.opening #olab,body.opening #bar{visibility:hidden}', 'body.opening #chb,body.opening #ctb,body.opening #ctp,body.opening #olab,body.opening #bar{visibility:hidden}')
CSS = r'''/* the CT: the child's own axial slice at the level. Under the 3D on a phone held upright, beside it on a wider screen */
#ctp{position:fixed;background:#000;touch-action:none;cursor:ns-resize;transition:opacity .15s}
body.loading #ctp{opacity:.35}
#ctp::before{content:"";position:absolute;left:0;right:0;bottom:100%;height:calc(34px*var(--u));background:linear-gradient(180deg,rgba(0,0,0,0),#000);pointer-events:none}
#ctp.side::before{left:auto;right:100%;top:0;bottom:0;width:calc(64px*var(--u));height:auto;background:linear-gradient(90deg,rgba(0,0,0,0),#000)}
#ctv{position:absolute;display:block}
#ctl{position:absolute;height:max(44px,calc(44px*var(--u)));min-width:48px;padding:0 calc(4px*var(--u));display:flex;align-items:center;justify-content:center;color:rgba(255,255,255,.62)}
#ctl span{display:block;padding:calc(6px*var(--u)) calc(12px*var(--u)) calc(7px*var(--u));border-radius:calc(16px*var(--u));background:rgba(0,0,0,.62);box-shadow:inset 0 0 0 1px rgba(255,255,255,.2);font:400 max(14px,calc(17px*var(--u)))/1 "Shoulders";white-space:nowrap}
#ctl[aria-pressed="true"]{color:#fff}#ctl[aria-pressed="true"] span{box-shadow:inset 0 0 0 1.5px rgba(255,255,255,.78)}
#ctl:focus-visible{outline:none}#ctl:focus-visible span{outline:2px solid #8FE0FF;outline-offset:2px}
#ctc{position:absolute;margin:0;font:400 max(11px,calc(11.5px*var(--u)))/1.35 "Work";color:rgba(255,255,255,.62);-webkit-user-select:text;user-select:text;cursor:auto;text-wrap:pretty}
#ctc a{color:inherit;text-underline-offset:2px}
#ctm{position:absolute;margin:0;transform:translate(-50%,-50%);font:400 calc(15.5px*var(--u))/1.35 "Work";color:rgba(255,255,255,.78);text-align:center;white-space:nowrap;pointer-events:none}
#ctm[hidden]{display:none}
body.ct #loupe{display:none}
/* four buttons on a narrow phone: their padding gives way first, then Test yourself is cut to Test */
#tstb .st{display:none}
body.row1 #simb,body.row1 #tstb,body.row1 #chb,body.row1 #ctb{padding-left:calc(12px*var(--u));padding-right:calc(12px*var(--u))}
body.row2 #tstb .lg{display:none}body.row2 #tstb .st{display:inline}
'''
rep('css block', '/* the opening screen, each time the tool opens:', CSS + '/* the opening screen, each time the tool opens:')

# ---------------------------------------------------------------- markup
rep('html pane', '<canvas id="gl" tabindex="0" role="img" aria-label="Airway and chest"></canvas>',
    '<canvas id="gl" tabindex="0" role="img" aria-label="Airway and chest"></canvas>\n'
    '<div id="ctp" hidden><canvas id="ctv" role="img" aria-label="The CT slice at this level, seen from below, the front of the child at the top"></canvas>'
    '<button id="ctl" type="button" aria-pressed="true" aria-label="Names on the slice"><span>Labels</span></button><p id="ctm" aria-live="polite" hidden></p>'
    '<p id="ctc">CT: Pediatric-CT-SEG, Jordan et al., The Cancer Imaging Archive, CC BY 4.0 (<a href="https://doi.org/10.7937/TCIA.X0H0-1706" target="_blank" rel="noopener">doi.org/10.7937/TCIA.X0H0-1706</a>)</p></div>')
rep('html level line', '<svg id="ov" class="hud" aria-hidden="true"><ellipse id="ring"', '<svg id="ov" class="hud" aria-hidden="true"><line id="lvl" stroke="#fff" stroke-opacity=".62" stroke-width="1.2" style="display:none"/><line id="lvr" stroke="#fff" stroke-opacity=".62" stroke-width="1.2" style="display:none"/><ellipse id="ring"')
rep('html test button', '<button id="tstb" type="button" hidden>Test yourself</button>', '<button id="tstb" type="button" hidden><span class="lg">Test yourself</span><span class="st">Test</span></button>')
rep('html ct button', '<button id="chb" type="button" aria-pressed="false" hidden>Chest</button>',
    '<button id="chb" type="button" aria-pressed="false" hidden>Chest</button>\n<button id="ctb" type="button" aria-pressed="false" aria-label="CT: the scan\'s own slice at this level" hidden>CT</button>')
ABOUT = ('<h3>The CT slices</h3>\n'
 '<p>CT, in the row with Chest, puts the child\'s own axial slice with the 3D: under it on a phone held upright, beside it on a wider screen. Drag up and down on either one to move the level. The line across the 3D marks the level of the slice. The slice is seen from below with the front of the child at the top, and R marks the child\'s right.</p>\n'
 '<p>The outline on the slice is the airway\'s trace at that level, the trace the 3D is built from. Nothing else on the slice is outlined. Labels names the trachea, the carina and the main bronchi, and the oesophagus where the experts\' outline gives its place. The scans carry no outline of the great vessels, so none are named.</p>\n'
 '<p>There is one slice for each level of the airway, from the top of the airway shown to about a centimetre below the carina. Each is made from the scan\'s own slices at that height, cropped to the trunk, with the scanner\'s table taken out. One grey scale serves the airway, the lungs and the mediastinum: air is black, lung is dark grey, bone is white. While the level moves, the two nearest slices are blended. CT is not offered inside a simulation, because the scan shows the child\'s own airway.</p>\n'
 '<p>CT: Pediatric-CT-SEG, Jordan et al., The Cancer Imaging Archive, CC BY 4.0 (<a href="https://doi.org/10.7937/TCIA.X0H0-1706" target="_blank" rel="noopener">doi.org/10.7937/TCIA.X0H0-1706</a>).</p>\n')
rep('html about', '<h3>The view down a fibrescope</h3>', ABOUT + '<h3>The view down a fibrescope</h3>')

# ---------------------------------------------------------------- script: the row of buttons
rep('js row', '''  var tb2=$("tstb");tb2.hidden=simb.hidden;if(!tb2.hidden){tb2.style.left=(side*u+I.l+simb.offsetWidth+10*u)+"px";tb2.style.bottom=simb.style.bottom;tb2.style.top="auto";}
  /* Chest: third in the row of buttons; with a simulation on it moves up beside the i, or stays at the bottom when the panel is along the top */
  chb.hidden=!S.c||TEST.on||!chestCan();chb.style.right="auto";
  if(!chb.hidden&&!SIM.on){chb.style.left=(side*u+I.l+simb.offsetWidth+10*u+tb2.offsetWidth+10*u)+"px";chb.style.bottom=simb.style.bottom;chb.style.top="auto";}
''', '''  var tb2=$("tstb");tb2.hidden=simb.hidden;
  /* Chest: third in the row of buttons; with a simulation on it moves up beside the i, or stays at the bottom when the panel is along the top */
  chb.hidden=!S.c||TEST.on||!chestCan();chb.style.right="auto";
  /* CT: fourth in the row. It has no place in a simulation, which changes the airway the scan shows */
  ctb.hidden=!S.c||SIM.on||!ctCan();
  /* where four buttons are too many for a narrow phone, their padding gives way first, then Test yourself is cut to Test */
  body.classList.remove("row1");body.classList.remove("row2");var gapB=10*u;
  if(!simb.hidden&&!ctb.hidden){var rowW=function(){return simb.offsetWidth+gapB+tb2.offsetWidth+(chb.hidden?0:gapB+chb.offsetWidth)+gapB+ctb.offsetWidth;},rowRoom=W-2*side*u-I.l-I.r;
    if(rowW()>rowRoom){body.classList.add("row1");gapB=7*u;if(rowW()>rowRoom)body.classList.add("row2");}}
  L.gapB=gapB;
  if(!tb2.hidden){tb2.style.left=(side*u+I.l+simb.offsetWidth+gapB)+"px";tb2.style.bottom=simb.style.bottom;tb2.style.top="auto";}
  if(!chb.hidden&&!SIM.on){chb.style.left=(side*u+I.l+simb.offsetWidth+gapB+tb2.offsetWidth+gapB)+"px";chb.style.bottom=simb.style.bottom;chb.style.top="auto";}
  if(!ctb.hidden){ctb.style.left=(side*u+I.l+simb.offsetWidth+gapB+tb2.offsetWidth+gapB+(chb.hidden?0:chb.offsetWidth+gapB))+"px";ctb.style.bottom=simb.style.bottom;ctb.style.top="auto";}
''')
rep('js row right edge', 'var btnR=tb2.hidden?0:side*u+I.l+simb.offsetWidth+10*u+tb2.offsetWidth+(chb.hidden?0:10*u+chb.offsetWidth),',
    'var btnR=tb2.hidden?0:side*u+I.l+simb.offsetWidth+gapB+tb2.offsetWidth+(chb.hidden?0:gapB+chb.offsetWidth)+(ctb.hidden?0:gapB+ctb.offsetWidth),')

# ---------------------------------------------------------------- script: layout
rep('js layout frame', '''  L.bot=bot;L.chest=false;
  lay:{
  if(chestOn()&&!OW){''', '''  L.bot=bot;L.chest=false;
  /* the CT: its slice takes the foot of the screen or its right side, and the 3D keeps to the rest */
  L.ct=ctOn()&&!OW;ctp.hidden=!L.ct;body.classList.toggle("ct",L.ct);if(!L.ct){lvl.style.display="none";lvr.style.display="none";}
  lay:{
  if(L.ct)ctFrame(W,H,I,u,rowB,side);
  if(chestOn()&&!OW){''')
rep('js layout air', 'chestLayout(W,H,I,u,rowB,side,cpw,cph,pr,ir,bot,topX);break lay;}', 'chestLayout(W,H,I,u,rowB,side,cpw,cph,pr,ir,bot,topX);break lay;}\n  if(L.ct){ctAir(W,H,I,u,rowB);break lay;}')
rep('js layout end', '  S.shownK=-1;if(S.mj>=0&&simOn())setModel(S.mj);else{S.mj=-1;setSlice(S.k);}redraw();\n}', '  S.shownK=-1;if(S.mj>=0&&simOn())setModel(S.mj);else{S.mj=-1;setSlice(S.k);}if(L.ct)ctPaint();redraw();\n}')
rep('js chest layout', '''  L.chest=true;L.pad=0;L.gapR=18*u;
  if(!L.wide){''', '''  L.chest=true;L.pad=0;L.gapR=18*u;
  if(L.ct){
    /* with the CT up: the chest keeps to the 3D's part of the screen, the number at its top right (ctFrame has placed it) */
    var cA=L.ctA;L.LR=chipW/2;L.lcx=cA.r-12*u-chipW/2;L.lmin=L.lmax=cA.t+chipH/2;L.side=true;
    aL=cA.l+6*u;aR=cA.r-6*u;aT=cA.t;aB=cA.b;
  }else if(!L.wide){''')

# ---------------------------------------------------------------- script: levels
rep('js curU', 'function curU(){return S.mj>=0?S.mj:nModel()+S.k-S.c.m.kmin;}', 'function curU(){if(ctOn()&&CTS.to!==null)return CTS.to-S.c.m.kmin;return S.mj>=0?S.mj:nModel()+S.k-S.c.m.kmin;}')
rep('js setU', 'function setU(u){if(massOn())MASS.follow=false;', 'function setU(u){if(ctOn()){ctGo(S.c.m.kmin+Math.round(u),true);return;}if(massOn())MASS.follow=false;')

# ---------------------------------------------------------------- script: drawing
rep('js ring', '  else{var K=S.k;lx=sl.X[K];lz=sl.Z[K];lY=sl.Y[K];le=sl.e[K]>0?sl.e[K]:d.expD/2;}',
    '  else{var K=S.k;lx=sl.X[K];lz=sl.Z[K];lY=sl.Y[K];le=sl.e[K]>0?sl.e[K]:d.expD/2;\n    /* with the CT up the level moves smoothly between the slices, and the ring with it */\n    if(L.ct){var cq=ctRing(sl,d);if(cq){lx=cq[0];lz=cq[1];lY=cq[2];le=cq[3];}}}')
rep('js draw ct', '  var lcy=clamp(ry0,L.lmin,L.lmax);\n', '  if(L.ct){ctLevel(rx0,ry0,rx,ryE);cv.setAttribute("data-f",++frames);return;}\n  var lcy=clamp(ry0,L.lmin,L.lmax);\n')

# ---------------------------------------------------------------- script: children, simulations, tests
rep('js show', 'S.i=i;S.c=c;S.yaw=0;S.k=c.d.tk;S.mj=-1;S.shownK=-1;', 'S.i=i;S.c=c;S.yaw=0;S.k=c.d.tk;S.mj=-1;S.shownK=-1;CTS.to=null;CTS.f=CTS.on?S.k:null;')
rep('js show ct', '''if(CST.on&&!KIDS[i].c){CST.on=false;CST.vis=0;chb.setAttribute("aria-pressed","false");}chestNote();}
''', '''if(CST.on&&!KIDS[i].c){CST.on=false;CST.vis=0;chb.setAttribute("aria-pressed","false");}chestNote();}
  /* the CT stays up from child to child: this child's slices are fetched now. A child with no slices sends it down */
  if(CTS.on){if(KIDS[i].ct)ctLoad(c.d.id);else ctDrop();}else if(CTS.id&&CTS.id!==c.d.id)ctFree();
''')
rep('js sim enter', '  if(!S.c)return;stopIntro();if(CST.on){chestSelect(0,null);CST.k=1;CST.o=[0,0];}SIM.on=true;', '  if(!S.c)return;stopIntro();ctDrop();if(CST.on){chestSelect(0,null);CST.k=1;CST.o=[0,0];}SIM.on=true;')
rep('js test start', '  if(!S.c)return;stopIntro();chestDrop();TEST.on=true;', '  if(!S.c)return;stopIntro();chestDrop();ctDrop();TEST.on=true;')

# ---------------------------------------------------------------- script: the CT itself (before the first-turn section)
CTJS = r'''/* CT-PAGE-BEGIN */
/* ---------------- the CT: the child's own axial slice at the level, with the 3D ---------------- */
/* One sheet of slices to a child (data/ct/<id>.webp), fetched when CT is first opened on that child and let go when another child
   comes up with CT down. Each slice lies at one of the airway's own levels, in the tool's frame. A child's ct entry in the list of
   children holds: a slice's width and height on the sheet, the sheet's columns, where the slice's top left corner lies (X to the
   child's left, Z to the front, mm) and the millimetres to a pixel. The level moves smoothly between slices: while it moves the
   two nearest are blended, and it comes to rest on one. */
var CTS={on:false,id:null,st:"",img:null,f:null,to:null,raf:0,last:0,lab:true,k:1,oy:0,step:10};
var ctb=$("ctb"),ctp=$("ctp"),ctv=$("ctv"),ctl=$("ctl"),ctm=$("ctm"),ctc=$("ctc"),lvl=$("lvl"),lvr=$("lvr"),ctx2=null;
try{ctx2=ctv.getContext("2d");}catch(e){ctx2=null;}
function ctCan(){return !!ctx2&&!!S.c&&S.i>=0&&!!KIDS[S.i].ct;}
/* the CT is up: never in a simulation or a test, nor behind the opening screen */
function ctOn(){return CTS.on&&!SIM.on&&!TEST.on&&!opening&&ctCan();}
function ctFree(){if(CTS.img)CTS.img.onload=CTS.img.onerror=null;CTS.img=null;CTS.id=null;CTS.st="";}
function ctLoad(id){
  if(CTS.id===id&&(CTS.st==="loading"||CTS.st==="ready"))return;
  ctFree();CTS.id=id;CTS.st="loading";var im=new Image();CTS.img=im;ctNote();
  var ok=function(){if(CTS.img!==im||CTS.st==="ready")return;CTS.st="ready";ctNote();ctPaint();};
  im.onload=function(){if(im.decode)im.decode().then(ok,ok);else ok();};
  im.onerror=function(){if(CTS.img!==im)return;CTS.st="failed";ctNote();ctPaint();};
  im.src="data/ct/"+id+".webp";
}
/* what the page tells a test, and the words where the slices are on their way or could not be fetched */
function ctNote(){
  cv.setAttribute("data-ct",JSON.stringify({on:CTS.on,st:CTS.st,id:CTS.id,lab:CTS.lab}));
  var t=!CTS.on?"":CTS.st==="failed"?(navigator.onLine===false?"No signal. Tap CT to try again.":"Could not load the scan. Tap CT to try again."):CTS.st==="loading"?"Loading the scan":"";
  ctm.textContent=t;ctm.hidden=!t;
}
function ctSet(on){
  on=!!on&&ctCan()&&!SIM.on&&!TEST.on&&!opening;if(on===CTS.on){ctb.setAttribute("aria-pressed",on?"true":"false");return;}
  stopIntro();easing++;CTS.on=on;CTS.to=null;CTS.f=on?S.k:null;ctb.setAttribute("aria-pressed",on?"true":"false");
  if(CST.on){CST.k=1;CST.o=[0,0];chestKT++;}
  if(on)ctLoad(S.c.d.id);
  layout();ctNote();if(CST.on)chestRun();
}
/* down at once: a simulation, a test or the opening screen takes the picture over (each lays the page out again itself) */
function ctDrop(){if(!CTS.on)return;CTS.on=false;CTS.to=null;CTS.f=null;ctb.setAttribute("aria-pressed","false");ctNote();}
/* where the slice and the 3D stand. Upright: the slice across the foot of the screen above the row of buttons, the 3D above it.
   On a wider screen: the 3D on the left, the slice on the right. The number goes to the top right of the 3D. */
function ctFrame(W,H,I,u,rowB,side){
  var k=KIDS[S.i].ct,asp=k[0]/k[1],wide=L.wide,r,A,cl,ctop,cap=Math.round(22*u);
  pdv.textContent="18.8";pdu.textContent="mm";pev.textContent=ev.textContent;pwhy.hidden=true;
  var chipW=probe.offsetWidth||Math.round(190*u),chipH=probe.offsetHeight||Math.round(117*u);
  ctp.classList.toggle("side",wide);
  if(!wide){
    var rowT=H-I.b-12*u-44*u,full=W-I.l-I.r;
    ctc.style.width=(full-24*u)+"px";var credH=ctc.offsetHeight||Math.round(31*u);
    var hMax=Math.max(110,0.44*(rowT-rowB-16*u)-credH),w=Math.min(full,hMax*asp),h=w/asp,top=rowT-10*u-credH-6*u-h;
    r={x:I.l+(full-w)/2,y:top,w:w,h:h};A={l:I.l,r:W-I.r,t:rowB+8*u,b:top-cap-18*u};
    ctp.style.left="0px";ctp.style.top=(top-cap-6*u)+"px";ctp.style.width=W+"px";ctp.style.height=(H-top+cap+6*u)+"px";
    cl=I.l+12*u;ctop=top+h+6*u;
  }else{
    var x0=Math.round(I.l+(W-I.l-I.r)*0.44),wMax=W-I.r-side*u-x0-14*u;
    var tMin=rowB+12*u+cap,credH2=Math.round(17*u),bMax,w2,h2,pass;
    /* the credit is as wide as the slice, and the slice gives it the height it needs */
    for(pass=0;pass<2;pass++){bMax=H-I.b-12*u-credH2-8*u;w2=Math.min(wMax,(bMax-tMin)*asp);h2=w2/asp;ctc.style.width=w2+"px";credH2=ctc.offsetHeight||credH2;}
    r={x:x0+14*u+(wMax-w2)/2,y:tMin+(bMax-tMin-h2)/2,w:w2,h:h2};A={l:I.l,r:x0-34*u,t:rowB+8*u,b:H-I.b-12*u-44*u-14*u};
    ctp.style.left=x0+"px";ctp.style.top="0px";ctp.style.width=(W-x0)+"px";ctp.style.height=H+"px";
    cl=r.x;ctop=r.y+h2+8*u;
  }
  var px=parseFloat(ctp.style.left),py=parseFloat(ctp.style.top);
  /* the canvas holds a strip above the slice for the line that says how high the slice lies, so the words never lie on the child */
  ctv.style.left=(r.x-px)+"px";ctv.style.top=(r.y-cap-py)+"px";ctv.style.width=r.w+"px";ctv.style.height=(r.h+cap)+"px";
  /* drawn at the screen's own pixels, up to three to a point: a slice has 448 across, and one clean enlargement is kinder to it than two */
  var kk=Math.min(window.devicePixelRatio||1,3),cw=Math.round(r.w*kk),oy=Math.round(cap*kk),ch=Math.round(r.h*kk)+oy;if(ctv.width!==cw)ctv.width=cw;if(ctv.height!==ch)ctv.height=ch;CTS.k=kk;CTS.oy=oy;
  ctc.style.left=(cl-px)+"px";ctc.style.top=(ctop-py)+"px";
  ctl.style.left=(r.x+r.w-ctl.offsetWidth-4*u-px)+"px";ctl.style.top=(r.y-py)+"px";
  ctm.style.left=(r.x+r.w/2-px)+"px";ctm.style.top=(r.y+r.h/2-py)+"px";
  L.ctR=r;L.ctA=A;L.ctSide=wide;L.ctChip=[chipW,chipH];
  L.numX=A.r-12*u-chipW;L.numY=A.t+4*u;L.ctNum={l:L.numX,t:L.numY,r:L.numX+chipW,b:L.numY+chipH};
  CTS.step=clamp(r.h*1.1/Math.max(1,nLev()),6,18);
}
/* the airway alone, fitted into the 3D's part of the screen: its whole height, to the left of the number */
function ctAir(W,H,I,u,rowB){
  var d=S.c.d,mm=S.c.m,sl=d.sl,V=d.view,A=L.ctA,cw=L.ctChip[0];
  var top=sl.Y[mm.kmin],Ytop=Math.min(V.Y1,top+Math.max(7,0.14*(top-mm.ymin))),Yb=Math.max(V.Y0,mm.ymin-5),hp=Math.max(80,A.b-A.t),sc=(Ytop-Yb)/hp;
  var free=Math.max(90,(A.r-A.l)-cw-30*u),across=(mm.xmax-mm.xmin)+8;if(across/sc>free)sc=across/free;
  var spare=Math.max(0,(hp-(Ytop-Yb)/sc)/2);
  L.pad=A.t;L.hv=A.b;L.sc=sc;L.Y1=Ytop+(A.t+spare)*sc;L.Ytop=Ytop;L.Yb=Yb;L.scv=sc;L.Y1v=L.Y1;L.rowB=rowB;
  /* the number stands where the circle stands in the plain picture, so the picture keeps clear of it as it turns */
  L.side=true;L.gapR=10*u;L.LR=cw/2;L.lcx=A.r-12*u-cw/2;L.lmin=L.lmax=A.t+L.ctChip[1]/2;
  L.ax=A.l+10*u+free/2-((mm.xmin+mm.xmax)/2)/sc;
  var axLow=-(mm.trL/sc-5)+6*u+I.l;if(L.ax<axLow)L.ax=axLow;
}
/* where the level is, in levels: between two slices while it moves */
function ctF(){var m=S.c.m;if(CTS.f===null||Math.round(CTS.f)!==S.k)CTS.f=S.k;return clamp(CTS.f,m.kmin,m.kmax);}
function ctAt(y){var d=S.c.d,m=S.c.m,Y=(L.Y1v||L.Y1)-y*(L.scv||L.sc);return clamp((d.sl.Y[0]-Y)/d.dz,m.kmin,m.kmax);}
function ctGo(f,glide){
  if(!S.c)return;var m=S.c.m;f=clamp(f,m.kmin,m.kmax);ctF();
  if(glide&&!reduce&&Math.abs(f-CTS.f)>0.01){CTS.to=f;if(!CTS.raf)CTS.raf=requestAnimationFrame(ctTick);return;}
  CTS.to=null;CTS.f=f;setSlice(Math.round(f));ctPaint();redraw();
}
function ctTick(now){
  CTS.raf=0;if(!ctOn()||CTS.to===null){CTS.last=0;CTS.to=null;return;}
  var dt=CTS.last?Math.min(50,now-CTS.last):16;CTS.last=now;
  /* quicker the further there is to go, and never slower than ten levels a second */
  var d=CTS.to-CTS.f,st=Math.max(0.010*dt,Math.abs(d)*(1-Math.exp(-dt/75)));
  if(Math.abs(d)<=st){CTS.f=CTS.to;CTS.to=null;CTS.last=0;}else CTS.f+=d>0?st:-st;
  var fk=CTS.f;setSlice(Math.round(fk));CTS.f=fk;ctPaint();redraw();
  if(CTS.to!==null)CTS.raf=requestAnimationFrame(ctTick);
}
/* the level ring between two of the airway's levels */
function ctRing(sl,d){
  if(CTS.f===null||Math.round(CTS.f)!==S.k)return null;var m=S.c.m,f=clamp(CTS.f,m.kmin,m.kmax),a=Math.floor(f),b=Math.min(a+1,m.kmax),w=f-a;if(w<0.002||a===b)return null;
  var ea=sl.e[a]>0?sl.e[a]:d.expD/2,eb=sl.e[b]>0?sl.e[b]:d.expD/2;
  return[sl.X[a]+(sl.X[b]-sl.X[a])*w,sl.Z[a]+(sl.Z[b]-sl.Z[a])*w,sl.Y[a]+(sl.Y[b]-sl.Y[a])*w,ea+(eb-ea)*w];
}
/* the level on the 3D with the CT up: the ring round the airway, and a fine line carrying it right across the picture, as a scan's
   own level line does (it passes behind the number) */
function ctLevel(rx0,ry0,rx,ryE){
  var A=L.ctA,u=L.u,nr=L.ctNum,seg=function(e,x1,x2){if(x2-x1>10){e.setAttribute("x1",x1.toFixed(1));e.setAttribute("x2",x2.toFixed(1));e.setAttribute("y1",ry0.toFixed(1));e.setAttribute("y2",ry0.toFixed(1));e.style.display="";}else e.style.display="none";};
  var xa=Math.max(rx0-rx,3+L.I.l),xb=rx0+rx;
  if(ry0+ryE>nr.t-4&&ry0-ryE<nr.b+4)xb=Math.min(xb,nr.l-8);
  if(xb<xa+14){var mid=Math.min(Math.max(rx0,xa+7),Math.max(xa+7,xb-7));xa=mid-7;xb=mid+7;}
  var rxx=(xb-xa)/2,ryy=clamp(Math.min(rx,rxx)*0.24,3.5,16*u);
  ring.setAttribute("cx",((xa+xb)/2).toFixed(1));ring.setAttribute("cy",ry0.toFixed(1));ring.setAttribute("rx",rxx.toFixed(1));ring.setAttribute("ry",ryy.toFixed(1));
  num.style.left=L.numX+"px";num.style.top=L.numY+"px";tipm.style.display="none";link.style.display="none";$("clk").style.display="none";
  if(ry0>A.t-8&&ry0<A.b+12){seg(lvl,A.l+8*u,xa-5);seg(lvr,xb+5,L.ctSide?A.r+26*u:A.r-8*u);}else{lvl.style.display="none";lvr.style.display="none";}
  addrSoon();
}
/* the slice: the two nearest levels blended, the airway's own outline for the nearer one, and the names */
function ctPaint(){
  if(!L.ct||!S.c||!ctx2)return;var x=ctx2,W=ctv.width,oy=CTS.oy||0,H=ctv.height-oy,k=KIDS[S.i].ct;
  x.setTransform(1,0,0,1,0,0);x.globalAlpha=1;x.fillStyle="#000";x.fillRect(0,0,W,H+oy);x.setTransform(1,0,0,1,0,oy);
  if(CTS.st!=="ready"||CTS.id!==S.c.d.id||!CTS.img)return;
  var d=S.c.d,sl=d.sl,m=S.c.m,n=sl.Y.length,f=ctF(),a=clamp(Math.floor(f),0,n-1),b=Math.min(a+1,m.kmax,n-1),w=f-a,cw=k[0],ch=k[1],cols=k[2],kk=CTS.k*Math.max(1,L.u);
  x.imageSmoothingEnabled=true;x.imageSmoothingQuality="high";
  x.drawImage(CTS.img,(a%cols)*cw,Math.floor(a/cols)*ch,cw,ch,0,0,W,H);
  if(w>0.004&&b!==a){x.globalAlpha=w;x.drawImage(CTS.img,(b%cols)*cw,Math.floor(b/cols)*ch,cw,ch,0,0,W,H);x.globalAlpha=1;}
  var K=Math.round(f),s=W/(cw*k[5]),px=function(X){return(X-k[3])*s;},py=function(Z){return(k[4]-Z)*s;},P=sl.c[K]||[],cen=[],j;
  /* the airway's trace at this level, in the colour it has in the circle */
  x.lineJoin="round";x.lineWidth=2.1*kk;x.strokeStyle=sl.hot[K]?HOT:COOL;
  P.forEach(function(p){if(p.length<6)return;var sx=0,sz=0,r=0;x.beginPath();
    for(j=0;j<p.length;j+=2){var X=sl.X[K]+p[j]/10,Z=sl.Z[K]-p[j+1]/10;sx+=X;sz+=Z;if(j)x.lineTo(px(X),py(Z));else x.moveTo(px(X),py(Z));}
    x.closePath();x.stroke();sx/=p.length/2;sz/=p.length/2;
    for(j=0;j<p.length;j+=2){var q=Math.sqrt(Math.pow(sl.X[K]+p[j]/10-sx,2)+Math.pow(sl.Z[K]-p[j+1]/10-sz,2));if(q>r)r=q;}
    cen.push([sx,sz,r]);});
  /* R: the child's right is on the left of the slice */
  var halo=function(t,tx,ty){x.lineJoin="round";x.lineWidth=3.4*kk;x.strokeStyle="rgba(0,0,0,.9)";x.strokeText(t,tx,ty);x.fillStyle="#fff";x.fillText(t,tx,ty);};
  x.textAlign="left";x.textBaseline="alphabetic";x.font="700 "+(19*kk).toFixed(1)+'px "Shoulders",sans-serif';halo("R",9*kk,H*0.14+7*kk);
  /* how high the slice lies: the same line as on the 3D */
  var yq=Math.round(sl.Y[K]);x.textAlign="center";x.font="400 "+(17*kk).toFixed(1)+'px "Shoulders",sans-serif';
  halo(Math.abs(sl.Y[K])<=0.6*d.dz||yq===0?"At the carina":yq>0?yq+" mm above the carina":(-yq)+" mm below the carina",W/2,-6*kk);
  if(!CTS.lab)return;
  /* a name stands off its structure along a short line: nm, the structure's middle (mm), which way, how far out the structure reaches (mm) */
  x.font="400 "+(15.5*kk).toFixed(1)+'px "Shoulders",sans-serif';
  var name=function(nm,X,Z,dx,dy,r){
    var cx=px(X),cy=py(Z),q=Math.sqrt(dx*dx+dy*dy),ux=dx/q,uy=dy/q,r0=r*s+3.5*kk,r1=r0+15*kk,ex=cx+ux*r1,ey=cy+uy*r1;
    x.beginPath();x.moveTo(cx+ux*r0,cy+uy*r0);x.lineTo(ex,ey);x.lineWidth=3*kk;x.strokeStyle="rgba(0,0,0,.6)";x.stroke();x.lineWidth=1.1*kk;x.strokeStyle="#fff";x.stroke();
    x.textAlign=dx>0.3?"left":dx<-0.3?"right":"center";x.textBaseline=dy>0.3?"top":dy<-0.3?"alphabetic":"middle";
    halo(nm,ex+(dx>0.3?4:dx<-0.3?-4:0)*kk,ey+(dy>0.3?3:dy<-0.3?-4:0)*kk);
  };
  var atC=Math.abs(sl.Y[K])<=0.6*d.dz;
  if(cen.length===1)name(atC?"Carina":sl.d[K]>0?"Trachea":"Airway",cen[0][0],cen[0][1],-0.8,-1,cen[0][2]);
  else if(cen.length>1){var c0=cen[0],c1=cen[1];if(c0[0]>c1[0]){var t=c0;c0=c1;c1=t;}
    if(atC)name("Carina",(c0[0]+c1[0])/2,(c0[1]+c1[1])/2,0,-1,Math.max(c0[2],c1[2])*0.8);
    else{name("Right main bronchus",c0[0],c0[1],-0.7,-1,c0[2]);name("Left main bronchus",c1[0],c1[1],0.7,-1,c1[2]);}}
  /* the oesophagus, only where the experts' own outline gives its place at this level */
  if(d.oe&&d.oe.q&&d.oe.q[K]===2)name("Oesophagus",d.oe.X[K],d.oe.Z[K],0.9,1,0.2*d.expD);
}
ctb.addEventListener("click",function(){if(CTS.on&&CTS.st==="failed"&&S.c){ctLoad(S.c.d.id);return;}ctSet(!CTS.on);});
ctl.addEventListener("click",function(){CTS.lab=!CTS.lab;ctl.setAttribute("aria-pressed",CTS.lab?"true":"false");ctNote();ctPaint();});
/* for the tests: where the slice and the 3D's part of the screen stand, and where the level is */
cv.ctInfo=function(){return{on:ctOn(),st:CTS.st,f:CTS.f,to:CTS.to,k:S.k,slice:L.ctR||null,area:L.ctA||null,num:L.ctNum||null,side:!!L.ctSide,step:CTS.step};};
/* CT-PAGE-END */
'''
rep('js ct section', '/* ---------------- a first turn, so it is plain the airway is 3D ---------------- */', CTJS + '/* ---------------- a first turn, so it is plain the airway is 3D ---------------- */')

# ---------------------------------------------------------------- script: touch, mouse and keys
rep('js pointer exclude', 'if(!S.c||(e.target.closest&&e.target.closest("button,.sheet,#bar")))return;\n  if(e.pointerType==="mouse"&&e.button!==0)return;', 'if(!S.c||(e.target.closest&&e.target.closest("button,.sheet,#bar,#ctc")))return;\n  if(e.pointerType==="mouse"&&e.button!==0)return;')
rep('js pointer down', 'pd={id:e.pointerId,x:e.clientX,y:e.clientY,yaw:S.yaw,u:curU(),ax:null,lp:inside(loupe,e.clientX,e.clientY)};',
    'pd={id:e.pointerId,x:e.clientX,y:e.clientY,yaw:S.yaw,u:curU(),ax:null,lp:inside(loupe,e.clientX,e.clientY),ct:false,f:0};\n  /* on the slice, a drag moves the level from where it is; a level on its way stops where the finger finds it */\n  if(ctOn()){CTS.to=null;pd.lp=false;pd.ct=inside(ctp,e.clientX,e.clientY);pd.f=ctF();}')
rep('js pointer axis', 'pd.ax=(Math.abs(dx)>Math.abs(dy)&&turns())?"t":"s";}', 'pd.ax=(!pd.ct&&Math.abs(dx)>Math.abs(dy)&&turns())?"t":"s";}')
rep('js pointer move', '  else if(pd.lp)setU(pd.u+dy/L.step);\n  else setU(uAt(e.clientY));', '  else if(ctOn())ctGo(pd.ct?pd.f+dy/CTS.step:ctAt(e.clientY),false);\n  else if(pd.lp)setU(pd.u+dy/L.step);\n  else setU(uAt(e.clientY));')
rep('js pointer tap', 'else{lastTap=now;if(chestPlain()){if(!pd.lp)chestTap(e.clientX,e.clientY);}else if(!pd.lp)setU(uAt(e.clientY));}}',
    'else{lastTap=now;if(pd.ct){}else if(chestPlain()){if(!pd.lp)chestTap(e.clientX,e.clientY);}else if(!pd.lp)setU(uAt(e.clientY));}}\n  /* with the CT up, a drag that ends between two slices comes to rest on the nearer */\n  if(pd.ax==="s"&&ctOn())ctGo(Math.round(ctF()),true);')
rep('js pointer dbl', 'if(now-lastTap<330){lastTap=0;easeYaw();', 'if(now-lastTap<330&&!pd.ct){lastTap=0;easeYaw();')
rep('js escape', '  if(e.key==="Escape"&&CST.on){chestSet(false);e.preventDefault();return;}', '  if(e.key==="Escape"&&CTS.on){ctSet(false);e.preventDefault();return;}\n  if(e.key==="Escape"&&CST.on){chestSet(false);e.preventDefault();return;}')

# ---------------------------------------------------------------- script: the link to the case on screen
rep('js link code', '  if(!SIM.on)return id+ch;', '  if(!SIM.on)return id+ch+(CTS.on&&ctCan()?"-ct":"");')
rep('js link parse', 'var o={id:id,mode:null,chest:false};if(a.length>1&&a[a.length-1]==="c"){o.chest=true;a.pop();}', 'var o={id:id,mode:null,chest:false,ct:false};if(a.length>1&&a[a.length-1]==="ct"){o.ct=true;a.pop();}if(a.length>1&&a[a.length-1]==="c"){o.chest=true;a.pop();}')
rep('js link apply 1', '  LINK=null;if(!o.mode&&!o.chest)return;', '  LINK=null;if(!o.mode&&!o.chest&&!o.ct)return;')
rep('js link apply 2', '  if(!o.mode){layout();redraw();return;}', '  /* the CT as the link has it: never with a simulation */\n  if(o.ct&&!o.mode&&ctCan()){if(!CTS.on)ctSet(true);}else if(CTS.on){ctDrop();layout();}\n  if(!o.mode){layout();redraw();return;}')
rep('js link hash', '  if(o.mode||o.chest){LINK=o;', '  if(o.mode||o.chest||o.ct){LINK=o;')
rep('js link first', 'if(hs&&(hs.mode||hs.chest))LINK=hs;', 'if(hs&&(hs.mode||hs.chest||hs.ct))LINK=hs;')
rep('js link comment', '/* The address after # names the child, and the simulation with its settings when one is on: 920AD27A, 920AD27A-mass-1-60.', '/* The address after # names the child, and the simulation with its settings when one is on: 920AD27A, 920AD27A-mass-1-60. A last -c is the whole chest, a last -ct the CT.')

# ---------------------------------------------------------------- script: sheets and the opening screen
rep('js inert', 'BG=[cv,pill,info,loupe,num,simb,$("tstb"),chb,bar];', 'BG=[cv,pill,info,loupe,num,simb,$("tstb"),chb,ctb,ctp,bar];')
rep('js opening', '  chestDrop();\n  stopIntro();easing++;S.yaw=0;swayT=0;opening=true;', '  chestDrop();ctDrop();\n  stopIntro();easing++;S.yaw=0;swayT=0;opening=true;')

open(dst, 'w', encoding='utf-8').write(s)
print('written %s: %d characters, %d children with CT' % (dst, len(s), have))
