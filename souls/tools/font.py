"""Кириллица в японском шрифте стоит по полной ширине иероглифа. Ставим нормальные поля вокруг букв."""
import os,sys
from fontTools.ttLib import TTFont
from fontTools.pens.boundsPen import BoundsPen
from fontTools.ttLib.tables._g_l_y_f import GlyphCoordinates
P=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','game','font.ttf'); f=TTFont(P); c=f.getBestCmap(); gs=f.getGlyphSet(); hm=f['hmtx']; gl=f['glyf']; up=f['head'].unitsPerEm; done=set()
def fix(ch,pad,adv=None):
    n=c.get(ord(ch)); 
    if n is None or n in done: return
    done.add(n); b=BoundsPen(gs); gs[n].draw(b)
    if b.bounds is None: hm[n]=(int(adv or up*.28),0); return
    x0,y0,x1,y1=b.bounds; w=x1-x0; a=int(w+2*pad*up); d=int(pad*up-x0); g=gl[n]
    if g.isComposite():
        for k in g.components: k.x+=d
    else: g.coordinates.translate((d,0))
    g.recalcBounds(gl); hm[n]=(a,int(pad*up))
for o in list(range(0x410,0x450))+[0x401,0x451]: fix(chr(o),.045)
for ch in '«»—–…„“•·×→№': fix(ch,.06)
[fix(ch,.055) for ch in '.,:;!?()']; fix(' ',0,up*.25); print(len(done),'букв',up)
for t in ('GSUB','GPOS','kern','vhea','vmtx','VORG'):
    if t in f and t!='GSUB': del f[t]
f.save(P)
