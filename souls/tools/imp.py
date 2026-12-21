"""Настройки импорта Godot для текстур и звуков: python3 imp.py"""
import glob,os
G=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','game')
def tex(f,mode,nor=0,mip=True):
    r='res://'+os.path.relpath(f,G); p=f+'.import'
    b=f'[remap]\n\nimporter="texture"\ntype="CompressedTexture2D"\n\n[deps]\n\nsource_file="{r}"\n\n[params]\n\ncompress/mode={mode}\ncompress/high_quality=false\ncompress/lossy_quality=0.8\ncompress/normal_map={nor}\nmipmaps/generate={"true" if mip else "false"}\nroughness/mode=1\nprocess/fix_alpha_border=true\ndetect_3d/compress_to=0\n'
    if not os.path.exists(p) or f'compress/mode={mode}\n' not in open(p).read(): open(p,'w').write(b)
for f in glob.glob(G+'/tex/*.jpg')+glob.glob(G+'/tex/*.png'): tex(f,2,1 if '_nor' in f else 2)
for f in glob.glob(G+'/ui/*.png'): tex(f,0,2,False)
for f in glob.glob(G+'/snd/*.ogg'):
    p=f+'.import'; loop=os.path.basename(f).startswith(('mus_','amb_'))
    if not os.path.exists(p): open(p,'w').write(f'[remap]\n\nimporter="oggvorbisstr"\ntype="AudioStreamOggVorbis"\n\n[deps]\n\nsource_file="res://{os.path.relpath(f,G)}"\n\n[params]\n\nloop={"true" if loop else "false"}\nloop_offset=0\nbpm=0\nbeat_count=0\nbar_beats=4\n')
