"""Облегчает сканы Poly Haven: упрощение, сборка в один nature.glb, текстуры в game/tex. venv/bin/python nature.py"""
import sys,os,glob,io; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from kit import *
from PIL import Image
G=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','game'); os.makedirs(G+'/tex',exist_ok=True); os.makedirs(G+'/models',exist_ok=True)
CFG={'fern_02':(1.,4),'rock_moss_set_01':(.16,6),'rock_moss_set_02':(.12,7),'weed_plant_02':(.6,5),'boulder_01':(.05,1),'dead_tree_trunk':(.06,1),'tree_stump_01':(.08,1),'grass_medium_01':(.7,12),'wooden_bucket_01':(.5,2),'wicker_basket_01':(.18,1),'wooden_barrels_01':(.3,12),'shrub_03':(.8,4),'nettle_plant':(.45,6),'root_cluster_01':(.025,1),'rock_07':(.25,1),'namaqualand_boulder_05':(.035,1),'antique_katana_01':(.35,1)}
def tex(src,dst,size=1024,q=88):
    if os.path.exists(dst): return
    im=Image.open(src); 
    if im.width>size: im=im.resize((size,size),Image.LANCZOS)
    im.convert('RGB').save(dst,quality=q)
def whole(ps,V):
    '''Скан камня + выпуклая оболочка чуть меньше него: дыр не видно ни с какой стороны.'''
    import bmesh
    from mathutils import noise
    bm=bmesh.new(); [bm.verts.new(v) for v in V]; r=bmesh.ops.convex_hull(bm,input=bm.verts); bmesh.ops.delete(bm,geom=list({v for v in r['geom_interior']+r['geom_unused'] if isinstance(v,bmesh.types.BMVert)}),context='VERTS')
    bmesh.ops.dissolve_limit(bm,angle_limit=.30,verts=bm.verts,edges=bm.edges); bmesh.ops.triangulate(bm,faces=bm.faces); sz=float((V.max(0)-V.min(0)).max())
    for _ in range(2):
        e=[e for e in bm.edges if e.calc_length()>sz*.17]; bmesh.ops.subdivide_edges(bm,edges=e,cuts=1); bmesh.ops.triangulate(bm,faces=bm.faces)
    c=(V.max(0)+V.min(0))/2; bm.normal_update()
    for v in bm.verts:
        q=np.array(v.co); f=noise.noise(v.co*(5.5/sz))*.055+noise.noise(v.co*(13/sz))*.022-.035; v.co=q+(q-c)*(-.03)+np.array(v.normal)*f*sz
    bm.normal_update(); bmesh.ops.recalc_face_normals(bm,faces=bm.faces); bm.verts.index_update(); H=np.array([v.co for v in bm.verts]); HN=np.array([v.normal for v in bm.verts]); HT=np.array([[v.index for v in f.verts] for f in bm.faces]); bm.free()
    k=len(ps[0].P); q=Part.__new__(Part); q.P=np.concatenate([ps[0].P,H]); q.N=np.concatenate([ps[0].N,HN]); q.U=np.concatenate([ps[0].U,np.zeros((len(H),2))]); q.T=np.concatenate([ps[0].T,HT+k]); q.C=np.ones((len(q.P),4)); q.C[:,0]=np.clip(.45+q.P[:,2]/(.45*np.ptp(V[:,2])+1e-6)*.55,0,1); q.C[:,1]=0; q.C[:,2]=0; q.mat='rock'; return q
def models():
    g=GLB()
    for n,(ra,mx) in CFG.items():
        reset(); d=f'{G}/ph/models/{n}'; bpy.ops.import_scene.gltf(filepath=f'{d}/{n}.gltf'); obs=[o for o in bpy.data.objects if o.type=='MESH'][:mx]
        for im in glob.glob(d+'/textures/*'):
            k='diff' if '_diff' in im else 'nor' if '_nor' in im else 'arm' if '_arm' in im else None
            if k is None: 
                if 'alpha' in im: print('ALPHA',im)
                continue
            multi=len(glob.glob(d+'/textures/*_diff*')); base=os.path.basename(im).split('_'+k)[0] if multi>1 else n
            if im.endswith('.png'): 
                i=Image.open(im); print(n,'png',i.mode); i.save(f'{G}/tex/m_{base}_{k}.png')
            else: tex(im,f'{G}/tex/m_{base}_{k}.jpg')
        for j,o in enumerate(obs):
            bpy.context.view_layer.objects.active=o; bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.ops.object.make_single_user(object=True,obdata=True); bpy.ops.object.transform_apply(location=False,rotation=True,scale=True)
            if ra<1: apply(o,'DECIMATE',ratio=ra)
            me=o.data; me.calc_loop_triangles(); V=np.array([v.co for v in me.vertices]); c=(V.max(0)+V.min(0))/2; c[2]=V[:,2].min() if n in('fern_02','weed_plant_02','grass_medium_01','shrub_03','nettle_plant') and 0 else (0 if n in('fern_02','weed_plant_02','grass_medium_01','shrub_03','nettle_plant') else V[:,2].min()); 
            if n=='antique_katana_01': c=A(0,0,V[:,2].min())
            V-=c; nL=len(me.loops); vi=np.empty(nL,'i'); me.loops.foreach_get('vertex_index',vi); nr=np.empty(nL*3,'f'); me.corner_normals.foreach_get('vector',nr); uv=np.empty(nL*2,'f'); me.uv_layers[0].data.foreach_get('uv',uv); tr=np.empty(len(me.loop_triangles)*3,'i'); me.loop_triangles.foreach_get('loops',tr); mi=np.array([t.material_index for t in me.loop_triangles]); tr=tr.reshape(-1,3); ps=[]
            K=np.concatenate([V[vi],nr.reshape(-1,3),uv.reshape(-1,2)],1)
            for m in np.unique(mi):
                t=tr[mi==m]; u,inv=np.unique(t.reshape(-1),return_inverse=True); q=Part.__new__(Part); k=np.round(K[u]*4096).astype('i8'); _,ix,iv=np.unique(k,axis=0,return_index=True,return_inverse=True); KK=K[u][ix]; q.P=KK[:,:3].astype(float); q.N=KK[:,3:6]; q.U=KK[:,6:8]; q.T=iv.reshape(-1)[inv.reshape(-1)].reshape(-1,3); q.C=np.ones((len(KK),4)); nm=me.materials[m].name.split('.')[0]; q.mat='m_'+(nm if len(me.materials)>1 or len(bpy.data.materials)>1 else n); ps.append(q)
                if n in('fern_02','weed_plant_02','grass_medium_01','shrub_03','nettle_plant'): q.C[:,2]=np.clip(q.P[:,2]/.5,0,1); q.N=q.N*.5+A(0,0,.6)
            if n.startswith('rock_moss') or n in('boulder_01','namaqualand_boulder_05','rock_07'): ps=[whole(ps,V)] # у сканов нет задней стенки: закрываем её
            name='%s_%d'%(n,j); g.mesh(name,ps); s=V.max(0)-V.min(0); print(name,tris(ps),[p.mat for p in ps],s.round(2).tolist())
    g.save(G+'/models/nature.glb')
if __name__=='__main__':
    for f in glob.glob(G+'/ph/tex/*.jpg'):
        big=any(x in f for x in('rock_pitted_mossy','forest_leaves_03','japanese_cedar_bark','weathered_peeling')); tex(f,G+'/tex/'+os.path.basename(f).replace('_Diffuse','_diff').replace('_nor_gl','_nor'),2048 if big else 1024,84 if big else 88)
    models()
