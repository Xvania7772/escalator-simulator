"""Скелет KayKit -> взрослые пропорции. Ориентация костей не меняется, меняются только длины."""
import bpy
from mathutils import Vector
LEG=2.2
def sc(n):
    if n.startswith(('lowerleg','foot')): return LEG
    if n.startswith('upperleg'): return .62
    if n.startswith(('lowerarm','wrist')): return 1.12
    if n.startswith('upperarm'): return .85
    if n in('spine','chest','head'): return .85
    return 1.0
def retarget(src,keep=None):
    bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=src)
    arm=[o for o in bpy.data.objects if o.type=='ARMATURE'][0]
    for o in list(bpy.data.objects):
        if o is not arm: bpy.data.objects.remove(o)
    if keep:
        for a in list(bpy.data.actions):
            if a.name.split('.')[0] not in keep and a.name not in keep: bpy.data.actions.remove(a)
    old={b.name:b.head_local.copy() for b in arm.data.bones}
    bpy.context.view_layer.objects.active=arm; bpy.ops.object.mode_set(mode='EDIT'); eb=arm.data.edit_bones
    for n in [b.name for b in eb if 'IK' in b.name or 'control' in b.name]: eb.remove(eb[n])
    N={}; T={}
    def walk(b):
        p=b.parent; h=old[b.name]
        if b.name=='hips':
            a=old['foot.l'].z; u=old['upperleg.l'].z; N[b.name]=Vector((h.x,h.y,(h.z-u)+(u-a)*LEG+a))
        elif p: N[b.name]=N[p.name]+(h-old[p.name])*sc(b.name)
        else: N[b.name]=h.copy()
        T[b.name]=(N[b.name],b.tail-b.head,b.roll)
        for c in list(b.children): walk(c)
    for b in [b for b in eb if not b.parent]: walk(b)
    for b in eb: b.use_connect=False
    for n,(h,d,r) in T.items(): eb[n].head=h; eb[n].tail=h+d; eb[n].roll=r
    bpy.ops.object.mode_set(mode='OBJECT')
    for a in bpy.data.actions:
        for l in a.layers:
            for s in l.strips:
                for cb in s.channelbags:
                    for f in list(cb.fcurves):
                        if 'IK' in f.data_path or 'control' in f.data_path: cb.fcurves.remove(f)
                        elif '"hips"' in f.data_path and f.data_path.endswith('location'):
                            for k in f.keyframe_points: k.co.y*=LEG; k.handle_left.y*=LEG; k.handle_right.y*=LEG
    return arm,N
