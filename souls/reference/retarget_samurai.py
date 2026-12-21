import bpy,sys,math,time
from mathutils import Vector
src,out=sys.argv[1:3]; t0=time.time()
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
arm=[o for o in bpy.data.objects if o.type=='ARMATURE'][0]
for o in list(bpy.data.objects):
    if o is not arm: bpy.data.objects.remove(o)
LEG=2.2
def sc(n):  # scale of offset from parent to this bone
    if n.startswith(('lowerleg','foot')): return LEG
    if n.startswith('toes'): return 1.0
    if n.startswith('upperleg'): return .62
    if n.startswith(('lowerarm','wrist')): return 1.12
    if n.startswith('hand'): return 1.0
    if n.startswith('upperarm'): return .85
    if n in('spine','chest','head'): return .85
    return 1.0
old={b.name:b.head_local.copy() for b in arm.data.bones}
bpy.context.view_layer.objects.active=arm; bpy.ops.object.mode_set(mode='EDIT')
eb=arm.data.edit_bones
for n in [b.name for b in eb if 'IK' in b.name or 'control' in b.name]: eb.remove(eb[n])
new={}
def walk(b):
    p=b.parent
    h=old[b.name]
    if b.name=='hips':
        ank=old['foot.l'].z; nh=Vector((h.x,h.y,(h.z-old['upperleg.l'].z)+(old['upperleg.l'].z-ank)*LEG+ank))
    elif p: nh=new[p.name]+(h-old[p.name])*sc(b.name)
    else: nh=h.copy()
    new[b.name]=nh; d=b.tail-b.head
    for c in list(b.children): walk(c)
    b.use_connect=False; b['_d']=0
    tails[b.name]=(nh,d,b.roll)
tails={}
for b in [b for b in eb if not b.parent]: walk(b)
for b in eb: b.use_connect=False
for n,(h,d,r) in tails.items(): eb[n].head=h; eb[n].tail=h+d; eb[n].roll=r
bpy.ops.object.mode_set(mode='OBJECT')
for k in('hips','upperleg.l','lowerleg.l','foot.l','toes.l','spine','chest','upperarm.l','lowerarm.l','wrist.l','hand.l','handslot.r','head'):
    if k in new: print('NEW',k,[round(v,3) for v in new[k]])
def curves(a):
    for l in a.layers:
        for s in l.strips:
            for cb in s.channelbags: yield cb
for a in bpy.data.actions:
    for cb in curves(a):
        for f in list(cb.fcurves):
            if 'IK' in f.data_path or 'control' in f.data_path: cb.fcurves.remove(f)
            elif '"hips"' in f.data_path and f.data_path.endswith('location'):
                for k in f.keyframe_points: k.co.y*=LEG; k.handle_left.y*=LEG; k.handle_right.y*=LEG
def mat(n,c,m,r):
    x=bpy.data.materials.new(n); x.use_nodes=True; p=x.node_tree.nodes['Principled BSDF']
    p.inputs['Base Color'].default_value=(*c,1); p.inputs['Metallic'].default_value=m; p.inputs['Roughness'].default_value=r; return x
LAC=mat('lacquer',(.03,.03,.035),.4,.35); RED=mat('red',(.35,.02,.02),.1,.5); CLO=mat('cloth',(.05,.06,.09),0,.95); GLD=mat('gold',(.7,.45,.12),1,.35); BON=mat('mask',(.75,.7,.6),0,.55); STE=mat('steel',(.7,.72,.75),1,.2)
parts=[]
def fin(o,bone,m,bev=0):
    o.data.materials.append(m)
    if bev:
        b=o.modifiers.new('b','BEVEL'); b.width=bev; b.segments=2
        bpy.context.view_layer.objects.active=o; bpy.ops.object.modifier_apply(modifier='b')
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active=o
    bpy.ops.object.transform_apply(location=True,rotation=True,scale=True); bpy.ops.object.shade_auto_smooth()
    if o.modifiers:
        for mo in list(o.modifiers): bpy.ops.object.modifier_apply(modifier=mo.name)
    g=o.vertex_groups.new(name=bone); g.add(range(len(o.data.vertices)),1,'REPLACE'); parts.append(o)
def box(c,s,bone,m,bev=.01,rot=(0,0,0)):
    bpy.ops.mesh.primitive_cube_add(size=1,location=c,rotation=rot); o=bpy.context.object; o.scale=s
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True); fin(o,bone,m,bev)
def limb(a,b,r1,r2,bone,m):
    a,b=Vector(a),Vector(b); d=b-a
    bpy.ops.mesh.primitive_cone_add(vertices=14,radius1=r1,radius2=r2,depth=d.length,location=(a+b)/2,rotation=d.to_track_quat('Z','Y').to_euler()); fin(bpy.context.object,bone,m,.01)
def ball(c,s,bone,m):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=20,ring_count=12,location=c); o=bpy.context.object; o.scale=s; fin(o,bone,m)
N=new
for s in '.l','.r':
    x=1 if s=='.l' else -1
    ul,ll,ft,to=N['upperleg'+s],N['lowerleg'+s],N['foot'+s],N['toes'+s]
    limb(ul,ll,.115,.085,'upperleg'+s,CLO); ball(ll,(.08,.08,.08),'lowerleg'+s,CLO); limb(ll,ft,.08,.055,'lowerleg'+s,CLO)
    box((ll+ft)/2+Vector((0,-.06,0)),(.11,.05,(ll-ft).length*.8),'lowerleg'+s,LAC,.015)
    box(ft+Vector((0,-.05,-ft.z+.045)),(.1,.24,.085),'foot'+s,LAC,.03)
    ua,la,wr=N['upperarm'+s],N['lowerarm'+s],N['wrist'+s]
    ball(ua,(.08,.08,.08),'upperarm'+s,CLO); limb(ua,la,.07,.055,'upperarm'+s,CLO); ball(la,(.055,.055,.055),'lowerarm'+s,CLO); limb(la,wr,.06,.04,'lowerarm'+s,LAC)
    ball(wr+Vector((.05*x,0,0)),(.06,.04,.045),'hand'+s,CLO)
    for i in range(4): box(ua+Vector((x*(.05+.055*i),0,.09-.008*i)),(.07,.24,.02),'upperarm'+s,RED if i%2 else LAC,.008,(0,x*.15,0))
    for i in range(4): box(ul+Vector((x*.05,-.12-.012*i,.04-.07*i)),(.17,.02,.075),'upperleg'+s,RED if i%2 else LAC,.008)
h,sp,ch,hd=N['hips'],N['spine'],N['chest'],N['head']
sh=N['upperarm.l']
limb(h+Vector((0,0,-.05)),ch,.15,.17,'spine',CLO); box((h.x,h.y,h.z+.02),(.34,.26,.08),'hips',RED,.03)
for i in range(5):
    z=ch.z-.08+i*.065; box((0,0,z),(.36+.016*i,.26,.06),'chest',LAC if i%2==0 else RED,.02)
limb((0,0,sh.z),hd+Vector((0,0,.05)),.07,.06,'chest',CLO)
c=hd+Vector((0,0,.13)); ball(c,(.095,.115,.13),'head',CLO); box(c+Vector((0,-.095,-.035)),(.13,.05,.13),'head',BON,.02)
ball(c+Vector((0,.01,.045)),(.135,.15,.115),'head',LAC)
for i in range(3): box(c+Vector((0,.1+.025*i,-.02-.045*i)),(.28+.03*i,.1,.02),'head',LAC,.008,(-.4,0,0))
for x in(1,-1): box(c+Vector((.07*x,-.15,.2)),(.02,.015,.2),'head',GLD,.005,(0,.45*x,0))
print('handslot' , 'handslot.r' in N)
bone='handslot.r' if 'handslot.r' in N else 'hand.r'; hs=N[bone]
box(hs,(.03,.035,.26),bone,CLO,.008); box(hs+Vector((0,0,.135)),(.08,.08,.012),bone,GLD,.004); box(hs+Vector((0,0,.5)),(.01,.032,.72),bone,STE,.003)
bpy.ops.object.select_all(action='DESELECT')
for o in parts: o.select_set(True)
bpy.context.view_layer.objects.active=parts[0]; bpy.ops.object.join(); body=bpy.context.object; body.name='Samurai'
m=body.modifiers.new('a','ARMATURE'); m.object=arm; body.parent=arm
print('verts',len(body.data.vertices),'dims',[round(v,2) for v in body.dimensions])
bpy.ops.export_scene.gltf(filepath=out,export_animation_mode='ACTIONS',export_def_bones=False); print('done',round(time.time()-t0,1))
