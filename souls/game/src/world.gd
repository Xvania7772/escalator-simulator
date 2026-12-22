class_name World extends Node3D
## Гора: рельеф, предметы, свет, столкновения. Данные готовит tools/world.py.
static var me:World
var j:={}; var H:PackedFloat32Array; var SD:PackedByteArray; var nx:=0; var ny:=0; var x0:=0.0; var z0:=0.0; var S:=.5; var water:=29.55
var lamps:=[]; var water_mat:ShaderMaterial; var ground_mat:ShaderMaterial; var rip:=[]; var hmap:ImageTexture; var rect:Vector4; var bride_on:=1.0
static var meshes:={}
static func mesh(n:String)->Mesh:
	if meshes.is_empty():
		for f in [["kit",""],["nature","m:"]]:
			var g:Node=(load("res://models/%s.glb"%f[0]) as PackedScene).instantiate()
			for q in g.find_children("*","MeshInstance3D",true,false): meshes[f[1]+String(q.name)]=Mats.dress_mesh(q.mesh)
			g.free()
	return meshes[n]
static func piece(n:String)->MeshInstance3D: var i:=MeshInstance3D.new(); i.mesh=mesh(n); return i
func h(x:float,z:float)->float:
	var u:=clampf((x-x0)/S,0,nx-1.001); var v:=clampf((-z-z0)/S,0,ny-1.001); var a:=int(u); var b:=int(v); u-=a; v-=b; var k:=b*nx+a
	return lerpf(lerpf(H[k],H[k+1],u),lerpf(H[k+nx],H[k+nx+1],u),v)
## Запас до края проходимого места, м. Больше нуля — можно идти.
func sdf(x:float,z:float)->float:
	var u:=clampf((x-x0)/S,0,nx-1.001); var v:=clampf((-z-z0)/S,0,ny-1.001); var a:=int(u); var b:=int(v); u-=a; v-=b; var k:=b*nx+a
	return (lerpf(lerpf(SD[k],SD[k+1],u),lerpf(SD[k+nx],SD[k+nx+1],u),v)-128.0)/16.0
func sdf_grad(x:float,z:float)->Vector3: return Vector3(sdf(x+.4,z)-sdf(x-.4,z),0,sdf(x,z+.4)-sdf(x,z-.4)).normalized()
## Открытый обрыв: в метре с лишним наружу земля резко падает
func cliff(p:Vector3,out:Vector3)->bool: return h(p.x+out.x*1.6,p.z+out.z*1.6)<h(p.x,p.z)-1.5 and h(p.x+out.x*4.0,p.z+out.z*4.0)<h(p.x,p.z)-5.0
func paved(p:Vector3)->bool: return sdf(p.x,p.z)>.35 and p.z<-70
func in_water(p:Vector3)->bool: return p.z<-222 and p.z>-332 and p.y<water-.04 and h(p.x,p.z)<water-.05
func load_data()->void:
	me=self; j=JSON.parse_string(FileAccess.get_file_as_string("res://data/world.json")); nx=int(j.nx); ny=int(j.ny); x0=j.x0; z0=j.y0; S=j.s; water=j.water; H=FileAccess.get_file_as_bytes("res://data/height.bin").to_float32_array(); SD=FileAccess.get_file_as_bytes("res://data/sdf.bin")
func build(vis:=true)->World:
	load_data(); colliders()
	if vis: terrain(); props(); lights(); water_plane()
	return self
static func img(p:String)->ImageTexture: var i:=Image.new(); i.load_png_from_buffer(FileAccess.get_file_as_bytes(p)); return ImageTexture.create_from_image(i)
func terrain()->void:
	# карты: строка 0 — дальний (северный) край, чтобы v росло вместе с z
	var W:=nx*S; var D:=ny*S; var hi:=Image.create(nx,ny,false,Image.FORMAT_RF); var by:=PackedByteArray()
	for r in ny: by.append_array(H.slice((ny-1-r)*nx,(ny-r)*nx).to_byte_array())
	hi.set_data(nx,ny,false,Image.FORMAT_RF,by); hmap=ImageTexture.create_from_image(hi); rect=Vector4(x0-.25,-(z0+(ny-1)*S)-.25,1.0/W,1.0/D)
	var T:=func(p): var i:=Image.new(); i.load_png_from_buffer(FileAccess.get_file_as_bytes(p)); i.flip_y(); return ImageTexture.create_from_image(i)
	ground_mat=Mats.sm("ground",{"hmap":hmap,"nmap":T.call("res://data/nrm.dat"),"splat":T.call("res://data/splat.dat"),"rect":rect,"la":Mats.tex("forest_leaves_03_diff"),"ln":Mats.tex("forest_leaves_03_nor"),"ma":Mats.tex("brown_mud_leaves_01_diff"),"mn":Mats.tex("brown_mud_leaves_01_nor"),"pa":Mats.tex("rocky_trail_diff"),"pn":Mats.tex("rocky_trail_nor"),"ra":Mats.tex("rock_pitted_mossy_diff"),"rn":Mats.tex("rock_pitted_mossy_nor"),"sn_":Mats.tex("snow_02_nor"),"lit":Mats.tex("litter_diff"),"litn":Mats.tex("litter_nor")})
	var lod:=[patch(1),patch(2),patch(4),patch(8)]; var C:=32.0; var ends:=[44.0,92.0,180.0,0.0]
	for a in int((nx-1)*S/C): for b in int((ny-1)*S/C):
		var lo:=1e9; var hi_:=-1e9
		for u in range(0,65,4): for v in range(0,65,4): var q:=H[(b*64+v)*nx+a*64+u]; lo=minf(lo,q); hi_=maxf(hi_,q)
		for l in 4:
			var m:=MeshInstance3D.new(); m.mesh=lod[l]; m.material_override=ground_mat; m.position=Vector3(x0+a*C,0,-(z0+b*C)-C); m.custom_aabb=AABB(Vector3(0,lo-2,0),Vector3(C,hi_-lo+4,C)); m.visibility_range_begin=0.0 if l==0 else ends[l-1]; m.visibility_range_end=ends[l]; if l>1: m.cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
			add_child(m)
func patch(st:int)->ArrayMesh:
	var n:=64/st; var V:=PackedVector3Array(); var I:=PackedInt32Array()
	for a in range(-1,n+2): for b in range(-1,n+2): V.append(Vector3(clampi(a,0,n)*st*S,.6*st if a<0 or b<0 or a>n or b>n else 0.0,clampi(b,0,n)*st*S))
	var w:=n+3
	for a in n+2: for b in n+2: var k:=a*w+b; I.append_array([k,k+w,k+1,k+1,k+w,k+w+1])
	var A:=[]; A.resize(Mesh.ARRAY_MAX); A[Mesh.ARRAY_VERTEX]=V; A[Mesh.ARRAY_INDEX]=I; var m:=ArrayMesh.new(); m.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES,A); return m
# [начало имени, дальность, тень, ячейка, запасная дальняя модель]
const RULE:=[["lantern",150,0,48,""],["brazier",0,0,24,""],["leaf",30,0,24,""],["slab",110,0,48,""],["grass",38,0,24,""],["higan",48,0,16,""],["susuki",60,0,24,""],["reed",60,0,24,""],["m:fern",55,0,20,""],["m:weed",30,0,16,""],["candles",40,0,24,""],["cedar_n",150,1,48,"cedar_l1"],["cedar_f",45,1,24,"cedar_l1"],["pine_s",45,1,24,"pine_l0"],["bamboo",36,1,24,"bamboo_l"],["maple",54,1,24,"maple_l"],["cedar_l",0,0,128,""],["pine_l",0,0,128,""],["m:rock",90,1,24,""],["torii",0,1,48,""],["pier",130,1,48,""]]
const FARC:=64.0
const LAMPSH:=["torii","house","hall","belltower","gate","tgate","smithy","twall","retwall","grave","altar"] # что отбрасывает тень от фонарей и жаровен
const BIG:=["cedar","pine","bamboo","maple","torii","house","hall","belltower","gate","tgate","smithy","twall","retwall","deadtree"]
func props()->void:
	var A:=FileAccess.get_file_as_bytes("res://data/inst.bin").to_float32_array(); var groups:={}; var K:Array=j.kinds; var rule:=[]
	for k in K:
		var r:=["",140,1,48,""]
		for q in RULE: if String(k).begins_with(q[0]): r=q; break
		rule.append(r)
	for i in int(j.n):
		var o:=i*12; var k:=int(A[o]); var c:float=rule[k][3]; var key:=Vector3i(k,floori(A[o+1]/c),floori(A[o+2]/c)); if not groups.has(key): groups[key]=PackedInt32Array()
		groups[key].append(o)
	var fars:={}
	for key in groups:
		var r:Array=rule[key.x]; var c:float=r[3]; var L:PackedInt32Array=groups[key]; var org:=Vector3((key.y+.5)*c,0,-(key.z+.5)*c); org.y=A[L[0]+3]
		var mm:=multi(mesh(K[key.x]),L,A,org); var mi:=MultiMeshInstance3D.new(); mi.multimesh=mm; mi.position=org; mi.set_meta("kind",String(K[key.x])); add_child(mi); mi.cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		if r[2]: # тень бросает упрощённая сетка: её не видно, а стоит она вдесятеро дешевле
			var kn:=String(K[key.x]); var bigk:=BIG.any(func(q): return kn.begins_with(q)); var far_sh:float=52.0 if bigk else 20.0+c*.5; var near_sh:float=14.0+c*.6 if r[4]!="" else far_sh
			var sh:=shade(Mats.shadow(mesh(kn),.30,1.0),L,A,org); sh.visibility_range_end=near_sh; sh.layers=1|(1<<9 if LAMPSH.any(func(q): return kn.begins_with(q)) else 0)
			if near_sh<far_sh: var s2:=shade(Mats.shadow(mesh(r[4]),.45,1.0),L,A,org); s2.visibility_range_begin=near_sh; s2.visibility_range_end=far_sh
		if r[1]>0: mi.visibility_range_end=r[1]+c*.7; mi.add_to_group("scatter"); mi.set_meta("end",mi.visibility_range_end)
		if r[4]!="": # дальний план: одна партия на крупную клетку, общая для всех похожих деревьев
			var e:float=mi.visibility_range_end; var fk:=[r[4],floori(org.x/FARC),floori(org.z/FARC),r[1]]
			if not fars.has(fk): fars[fk]=PackedInt32Array()
			fars[fk].append_array(L); mi.set_meta("e0",e)
	for fk in fars:
		var org:=Vector3((fk[1]+.5)*FARC,0,(fk[2]+.5)*FARC); org.y=A[fars[fk][0]+3]
		var f:=MultiMeshInstance3D.new(); f.multimesh=multi(mesh(fk[0]),fars[fk],A,org); f.position=org; f.visibility_range_begin=maxf(4.0,float(fk[3])-FARC*.42); f.cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF; add_child(f); f.add_to_group("far"); f.set_meta("kind","ДАЛЬ"); f.set_meta("begin",f.visibility_range_begin)
func shade(m:Mesh,L:PackedInt32Array,A:PackedFloat32Array,org:Vector3)->MultiMeshInstance3D:
	var s:=MultiMeshInstance3D.new(); s.multimesh=multi(m,L,A,org); s.position=org; s.cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_SHADOWS_ONLY; add_child(s); s.add_to_group("shadow"); return s
## Дальность мелочи по уровню графики
func range_k(k:float)->void:
	for m in get_tree().get_nodes_in_group("scatter"):
		var e:float=m.get_meta("end")*k; m.visibility_range_end=e
	for f in get_tree().get_nodes_in_group("far"): f.visibility_range_begin=f.get_meta("begin")*k
func multi(m:Mesh,L:PackedInt32Array,A:PackedFloat32Array,org:Vector3)->MultiMesh:
	var mm:=MultiMesh.new(); mm.transform_format=MultiMesh.TRANSFORM_3D; mm.use_custom_data=true; mm.mesh=m; mm.instance_count=L.size()
	for i in L.size():
		var o:=L[i]; var b:=Basis(Vector3.UP,A[o+4])*Basis(Vector3.RIGHT,A[o+5])*Basis(Vector3.BACK,A[o+6]); b=b.scaled_local(Vector3(A[o+7],A[o+9],A[o+8]))
		mm.set_instance_transform(i,Transform3D(b,Vector3(A[o+1],A[o+3],-A[o+2])-org)); mm.set_instance_custom_data(i,Color(A[o+10],A[o+11],0,0))
	return mm
const LC:={"fire":Color(1,.52,.20),"brazier":Color(1,.46,.15),"lamp":Color(1,.42,.14),"bride":Color(1,.40,.15)}
func lights()->void:
	for l in j.lamps:
		var o:=OmniLight3D.new(); o.position=Vector3(l.p[0],l.p[2],-l.p[1]); o.light_color=LC[l.c]; o.light_energy=l.e*2.7; o.omni_range=l.r*1.25; o.omni_attenuation=1.5; o.light_volumetric_fog_energy=.55*l.fog; o.light_size=.10; o.light_specular=.6; o.distance_fade_enabled=true; o.distance_fade_begin=42; o.distance_fade_length=14; o.shadow_bias=.05; o.shadow_caster_mask=1<<9; o.omni_shadow_mode=OmniLight3D.SHADOW_DUAL_PARABOLOID; add_child(o); lamps.append({"n":o,"e":o.light_energy,"c":l.c,"s":randf()*99,"on":1.0})
var lt:=0.0; var near:=[]; var shadow_n:=2
func _process(dt:float)->void:
	if lamps.is_empty(): return
	var c:=get_viewport().get_camera_3d(); if c==null: return
	lt-=dt; var t:=Time.get_ticks_msec()*.001
	if lt<=0:
		lt=.35; var p:=c.global_position; near=lamps.filter(func(l): return l.n.position.distance_squared_to(p)<3000.0); near.sort_custom(func(a,b): return a.n.position.distance_squared_to(p)<b.n.position.distance_squared_to(p))
		for i in near.size(): near[i].n.shadow_enabled=i<shadow_n and near[i].e>1.2
	for l in near:
		var on:float=l.on*(bride_on if l.c=="bride" else 1.0); l.n.light_energy=l.e*on*(.90+.09*sin(t*7.3+l.s)+.07*sin(t*13.7+l.s*2.0)+.05*sin(t*23.0+l.s)); l.n.visible=on>.01
	for i in rip.size(): rip[i].w=maxf(0,rip[i].w-dt*.8)
	if water_mat: water_mat.set_shader_parameter("rip",rip); (Mats.get_mat("lamp_paper") as ShaderMaterial).set_shader_parameter("bride",bride_on)
func water_plane()->void:
	for i in 8: rip.append(Vector4.ZERO)
	water_mat=Mats.sm("water",{}); var m:=MeshInstance3D.new(); var p:=PlaneMesh.new(); p.size=Vector2(116,112); p.subdivide_width=8; p.subdivide_depth=8; m.mesh=p; m.position=Vector3(0,water,-277); m.material_override=water_mat; m.cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF; add_child(m)
var ri:=0
func ripple(p:Vector3,power:=1.0)->void: 
	if rip.size()==8: rip[ri]=Vector4(p.x,p.z,power,1.0); ri=(ri+1)%8
func colliders()->void:
	var C:=32.0
	for a in int((nx-1)*S/C): for b in int((ny-1)*S/C):
		var hs:=HeightMapShape3D.new(); hs.map_width=65; hs.map_depth=65; var d:=PackedFloat32Array(); d.resize(65*65)
		for v in 65: for u in 65: d[v*65+u]=H[(b*64+64-v)*nx+a*64+u]*2.0
		hs.map_data=d; var sb:=StaticBody3D.new(); sb.collision_layer=5; sb.collision_mask=0; var cs:=CollisionShape3D.new(); cs.shape=hs; cs.scale=Vector3.ONE*S; sb.add_child(cs); sb.position=Vector3(x0+a*C+C/2,0,-(z0+b*C)-C/2); add_child(sb)
	var cells:={}
	for c in j.col:
		var key:=Vector2i(floori(c[1]/24),floori(c[2]/24)); if not cells.has(key): var n:=StaticBody3D.new(); n.collision_layer=1; n.collision_mask=0; add_child(n); var w:=StaticBody3D.new(); w.collision_layer=5; w.collision_mask=0; add_child(w); cells[key]=[n,w]
		var cs:=CollisionShape3D.new()
		if c[0]=="c": var y:=CylinderShape3D.new(); y.radius=c[4]; y.height=c[5]+.6; cs.shape=y; cs.position=Vector3(c[1],c[3]+c[5]/2-.3,-c[2]); cells[key][0].add_child(cs)
		else: var b:=BoxShape3D.new(); b.size=Vector3(c[4],c[6],c[5]); cs.shape=b; cs.position=Vector3(c[1],c[3],-c[2]); cs.rotation.y=c[7]; cells[key][1 if c[4]>1.7 or c[5]>1.7 else 0].add_child(cs)
