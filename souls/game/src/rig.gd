class_name Rig extends Node3D
## Персонаж: модель, скелет, свой смеситель поз (растянутые по времени удары, верх/низ отдельно), руки на рукояти, пружинные ткани.
static var CL:={}; static var BN:Array=[]; const FPS:=30.0
static func load_db()->void:
	if CL.size()>0: return
	var j:Dictionary=JSON.parse_string(FileAccess.get_file_as_string("res://data/anims.json")); BN=j.bones; var d:=FileAccess.get_file_as_bytes("res://data/anims.bin").to_float32_array(); var nb:=BN.size(); var st:=nb*4+3
	for k in j.clips:
		var o:int=j.clips[k][0]; var F:int=j.clips[k][1]; var q:Array[Quaternion]=[]; q.resize(F*nb); var h:=PackedVector3Array(); h.resize(F)
		for f in F:
			var b:=o+f*st
			for i in nb: q[f*nb+i]=Quaternion(d[b+i*4],d[b+i*4+1],d[b+i*4+2],d[b+i*4+3]).normalized()
			h[f]=Vector3(d[b+nb*4],d[b+nb*4+1],d[b+nb*4+2])
		CL[k]={"q":q,"h":h,"n":F,"t":float(j.clips[k][2])}
static func dur(c:String)->float: load_db(); return CL[c].t
var mdl:Node3D; var sk:Skeleton3D; var bi:PackedInt32Array; var meta:={}; var leg:=2.36; var hips0:Vector3; var nb:=0
var pose:Array[Quaternion]=[]; var hips:=Vector3.ZERO; var snap:Array[Quaternion]=[]; var snaph:=Vector3.ZERO; var fade:=1.0; var fade_t:=.15
var tA:Array[Quaternion]=[]; var tB:Array[Quaternion]=[]
# ходьба
var idle:="Idle"; var walk:="Walking_A"; var run:="Running_A"; var back:="Walking_Backwards"; var sl:="Running_Strafe_Left"; var sr:="Running_Strafe_Right"; var vel:=Vector2.ZERO; var phase:=0.0; var idle_t:=0.0; var walk_v:=1.5; var run_v:=4.6; var mw:=0.0; var idle_speed:=1.0
# действие
var act:={}; var at:=0.0; var up:={}; var upt:=0.0; var upw:=0.0; var freeze:=0.0; var tscale:=1.0
# поправки
var add:={}; var kick:=Vector3.ZERO; var kickv:=Vector3.ZERO; var look:=Vector2.ZERO; var lookw:=0.0; var twist:=0.0; var lean:=Vector2.ZERO; var tuck:=0.0; var roll:=0.0; var rollax:=Vector3.RIGHT
var two:=false; var grip_off:=-.20; var grip_l:=.55; var grip_r:=1.0; var springs:SpringBoneSimulator3D; var weapon_r:Node3D; var weapon_l:Node3D; var idx:={}; var drive:=true; var lod_skip:=0; var stance:={}; var straight:=.0; var st_idle:=.62; var st_move:=.18; var st_act:=.22; var ground:=1.0; var foot0:=.09; var lb:PackedInt32Array; var lr:Array[Quaternion]=[]; var fl:=-1; var fr:=-1; var gy:=0.0; var tl:=-1; var tr_:=-1; var kl:=-1; var kr:=-1; var hb:=-1; var cb:=-1; var hd:=-1; var bulk:=1.0; var toe0:=0.0
const UP:=["spine","chest","head","upperarm.l","lowerarm.l","wrist.l","hand.l","handslot.l","upperarm.r","lowerarm.r","wrist.r","hand.r","handslot.r"]; static var upm:PackedByteArray
signal event(n:String)
func setup(model:String)->Rig:
	if not ResourceLoader.exists("res://models/%s.glb"%model): model="hero"
	load_db(); var g:Node3D=(load("res://models/%s.glb"%model) as PackedScene).instantiate(); add_child(g); mdl=g; sk=g.find_children("*","Skeleton3D",true,false)[0]; Mats.dress(g)
	for m in meshes_of(g):
		m.lod_bias=.85 if model in ["hero","last","guard","bride"] else .42
		m.layers=3; m.cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		var sh:=MeshInstance3D.new(); sh.name=m.name+"_sh"; sh.skin=m.skin; sh.skeleton=m.skeleton; sh.transform=m.transform; sh.cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_SHADOWS_ONLY; sh.mesh=Mats.shadow(m.mesh); sh.layers=3|1<<9; sh.add_to_group("shmesh"); sh.visibility_range_end=42.0; m.get_parent().add_child(sh)
	meta=JSON.parse_string(FileAccess.get_file_as_string("res://models/%s.json"%model)); leg=meta.hipscale; nb=BN.size(); bi.resize(nb); pose.resize(nb); snap.resize(nb); tA.resize(nb); tB.resize(nb); upm.resize(nb)
	for i in nb: var n:String=BN[i]; bi[i]=sk.find_bone(n.replace("handslot","grip")); idx[n]=i; upm[i]=1 if n in UP else 0
	hips0=sk.get_bone_rest(bi[idx.hips]).origin; fl=sk.find_bone("foot.l"); fr=sk.find_bone("foot.r"); foot0=sk.get_bone_global_rest(fl).origin.y; tl=sk.find_bone("toes.l"); tr_=sk.find_bone("toes.r"); kl=sk.find_bone("lowerleg.l"); kr=sk.find_bone("lowerleg.r"); hb=sk.find_bone("hips"); cb=sk.find_bone("chest"); hd=sk.find_bone("head"); bulk=meta.get("bulk",1.0)
	var a0:=sk.get_bone_global_rest(fl).origin; var a1:=sk.get_bone_global_rest(tl).origin; toe0=(a1+(a1-a0).normalized()*.11).y
	for b in ["upperleg.l","lowerleg.l","foot.l","upperleg.r","lowerleg.r","foot.r"]: lb.append(idx[b]); lr.append(sk.get_bone_rest(bi[idx[b]]).basis.get_rotation_quaternion())
	_springs(); sample(idle,0,pose); return self
static func meshes_of(n:Node)->Array: return n.find_children("*","MeshInstance3D",true,false)
func meshes()->Array: return sk.find_children("*","MeshInstance3D",true,false)
func set_param(n:String,v)->void:
	for m in meshes():
		if m.is_in_group("shmesh"): # у тени своя простая сетка: она гаснет целиком на середине растворения
			if n=="dissolve": m.visible=v<.45
			elif n=="ghost": m.visible=v<.2
		else: m.set_instance_shader_parameter(n,v)
	for w in [weapon_r,weapon_l]:
		if w: 
			for m in w.find_children("*","MeshInstance3D",true,false): m.set_instance_shader_parameter(n,v)
const SPR:={"cloak":[.9,.45,.055,.9],"scarf":[.85,.35,.02,.14],"hair":[1.3,.5,.03,.6],"plate":[3.4,.7,.05,1.6],"cord":[.6,.3,.02,1.2],"mino":[4.5,.75,.05,.5],"sleeve":[1.6,.5,.04,.9],"train":[.8,.6,.05,.9]}
func _springs()->void:
	if meta.chains.is_empty(): return
	springs=SpringBoneSimulator3D.new(); springs.name="Springs"; sk.add_child(springs); springs.setting_count=meta.chains.size(); var i:=0
	var cols:=[["hips",.150,.0,Vector3(0,.02,0)],["chest",.165,.0,Vector3(0,.02,0)],["upperleg.l",meta.get("thigh",.105),.5,Vector3(0,.25,0)],["upperleg.r",meta.get("thigh",.105),.5,Vector3(0,.25,0)],["lowerleg.l",.07,.42,Vector3(0,.18,0)],["lowerleg.r",.07,.42,Vector3(0,.18,0)]]
	for c in cols:
		var s:=SpringBoneCollisionCapsule3D.new() if c[2]>0 else SpringBoneCollisionSphere3D.new(); springs.add_child(s); s.bone_name=c[0]; s.radius=c[1]*meta.get("bulk",1.0); s.position_offset=c[3]
		if c[2]>0: s.height=c[2]
	var pl:=SpringBoneCollisionPlane3D.new(); springs.add_child(pl); pl.position=Vector3(0,.03,0)
	var sks:SpringBoneCollisionSphere3D
	if meta.has("skirt"): sks=SpringBoneCollisionSphere3D.new(); springs.add_child(sks); sks.bone_name="hips"; sks.radius=meta.skirt[0]; sks.position_offset=Vector3(0,meta.skirt[1],0)
	for k in meta.chains:
		var c:Dictionary=meta.chains[k]; var p:Array=SPR.get(c.kind,SPR.cloak); springs.set_root_bone_name(i,c.bones[0]); springs.set_end_bone_name(i,c.bones[-1]); springs.set_extend_end_bone(i,true); springs.set_end_bone_direction(i,SkeletonModifier3D.BONE_DIRECTION_PLUS_Y); springs.set_end_bone_length(i,c.tip)
		springs.set_stiffness(i,p[0]); springs.set_drag(i,p[1]); springs.set_radius(i,p[2]); springs.set_gravity(i,p[3]); springs.set_gravity_direction(i,Vector3.DOWN); springs.set_enable_all_child_collisions(i,c.kind in ["cloak","train","hair","scarf"] or String(k).begins_with("ks"))
		if sks and c.kind=="plate" and String(k).begins_with("ks"): springs.set_exclude_collision_count(i,1); springs.set_exclude_collision_path(i,0,springs.get_path_to(sks))
		i+=1
func attach(m:Node3D,left:=false)->void:
	var b:=BoneAttachment3D.new(); b.bone_name="grip.l" if left else "grip.r"; sk.add_child(b); b.add_child(m)
	for q in meshes_of(m): q.layers=3
	if left: 
		if weapon_l: weapon_l.get_parent().queue_free()
		weapon_l=m
	else:
		if weapon_r: weapon_r.get_parent().queue_free()
		weapon_r=m
func biwa()->void: # лютня на коленях сказительницы
	var m:=World.piece("biwa"); add_child(m); m.layers=3; m.position=Vector3(-.20,.35,.27); m.rotation=Vector3(-.42,.10,-1.12)
# ---------- выборка
func sample(c:String,t:float,o:Array[Quaternion])->Vector3:
	var d:Dictionary=CL[c]; var n:int=d.n; var q:Array=d.q; var h:PackedVector3Array=d.h
	if n<2:
		for i in nb: o[i]=q[i]
		return h[0]
	var x:=clampf(t*FPS,0,n-1.001); var f:=int(x); var u:=x-f; var a:=f*nb; var b:=a+nb
	for i in nb: o[i]=(q[a+i] as Quaternion).slerp(q[b+i],u)
	return h[f].lerp(h[f+1],u)
func mixin(a:Array[Quaternion],b:Array[Quaternion],w:float,mask:=false)->void:
	if w<=.001: return
	for i in nb:
		if not mask or upm[i]==1: a[i]=a[i].slerp(b[i],w)
static func keymap(keys:PackedVector2Array,t:float)->float:
	for i in range(1,keys.size()):
		if t<keys[i].x: var a:=keys[i-1]; var b:=keys[i]; return lerpf(a.y,b.y,(t-a.x)/maxf(.0001,b.x-a.x))
	return keys[-1].y
func start_fade(t:float)->void:
	for i in nb: snap[i]=pose[i]
	snaph=hips; fade=0.0; fade_t=maxf(.001,t)
## keys: точки (время, фаза клипа 0..1). Без keys клип идёт со своей скоростью.
func play(clip:String,keys:=PackedVector2Array(),fin:=.10,o:={})->void:
	start_fade(fin); if keys.is_empty(): var sp:float=o.get("speed",1.0); keys=PackedVector2Array([Vector2(0,o.get("from",0.0)),Vector2(dur(clip)/sp*absf(o.get("to",1.0)-o.get("from",0.0)),o.get("to",1.0))])
	act={"c":clip,"k":keys,"end":keys[-1].x,"loop":o.get("loop",false),"hold":o.get("hold",false),"out":o.get("out",.18)}; at=0.0
func stop(f:=.18)->void:
	if not act.is_empty(): start_fade(f); act={}
func play_up(clip:String,keys:=PackedVector2Array(),o:={})->void:
	if keys.is_empty(): keys=PackedVector2Array([Vector2(0,o.get("from",0.0)),Vector2(dur(clip)/o.get("speed",1.0),o.get("to",1.0))])
	up={"c":clip,"k":keys,"end":keys[-1].x,"hold":o.get("hold",false),"in":o.get("fin",.12),"out":o.get("out",.15),"dying":false}; upt=0.0
func stop_up()->void:
	if not up.is_empty(): up.dying=true
func playing()->String: return act.get("c","")
# ---------- кадр
func tick(dt:float)->void:
	if freeze>0: freeze-=dt; dt*=.04
	dt*=tscale; idle_t+=dt*idle_speed; var sp:=vel.length(); mw=move_toward(mw,1.0 if sp>.15 else 0.0,dt*7.0)
	var h:=sample(idle,fmod(idle_t,dur(idle)),tA)
	if mw>.001 and (act.is_empty() or act.get("legs",false)):
		var d:=vel/maxf(sp,.001); var r:=clampf((sp-walk_v)/(run_v-walk_v),0,1); var fwd:=maxf(0,d.y); var bk:=maxf(0,-d.y); var s:=absf(d.x); var tot:=fwd+bk+s; var stride:=lerpf(1.75,3.7,r)*leg/2.36
		phase=fposmod(phase+dt*sp/stride,1.0); var hh:=sample(walk,phase*dur(walk),tB)
		if r>.01: var tc:Array[Quaternion]=[]; tc.resize(nb); var h2:=sample(run,phase*dur(run),tc); mixin(tB,tc,r); hh=hh.lerp(h2,r)
		if bk/tot>.01: var tc:Array[Quaternion]=[]; tc.resize(nb); var h2:=sample(back,phase*dur(back),tc); mixin(tB,tc,bk/tot); hh=hh.lerp(h2,bk/tot)
		if s/tot>.01: var tc:Array[Quaternion]=[]; tc.resize(nb); var cc:=sr if d.x>0 else sl; var h2:=sample(cc,phase*dur(cc),tc); mixin(tB,tc,s/tot*.85); hh=hh.lerp(h2,s/tot*.85)
		var e:=mw*mw*(3-2*mw); mixin(tA,tB,e); h=h.lerp(hh,e)
	elif mw<=.001: phase=0.0
	if not act.is_empty():
		at+=dt
		if at>=act.end:
			if act.loop: at=fmod(at,act.end)
			elif not act.hold: start_fade(act.out); var c:String=act.c; act={}; event.emit(c)
	if not act.is_empty(): h=sample(act.c,keymap(act.k,at)*dur(act.c),tA)
	if not up.is_empty():
		upt+=dt; upw=move_toward(upw,0.0 if up.dying else 1.0,dt/(up.out if up.dying else up.in))
		if upt>=up.end and not up.hold: up.dying=true
		sample(up.c,keymap(up.k,minf(upt,up.end))*dur(up.c),tB); mixin(tA,tB,upw*upw*(3-2*upw),true)
		if up.dying and upw<=0: up={}
	else: upw=0.0
	if fade<1.0:
		fade=minf(1.0,fade+dt/fade_t); var e:=fade*fade*(3-2*fade)
		for i in nb: tA[i]=snap[i].slerp(tA[i],e)
		h=snaph.lerp(h,e)
	for i in nb: pose[i]=tA[i]
	straight=lerpf(straight,st_act if not act.is_empty() and act.c!=idle else lerpf(st_idle,st_move,mw),1.0-exp(-dt*10.0)) if dt<.5 else st_idle
	hips=h
	var kd:=minf(dt,.034); kickv+=(-kick*190.0-kickv*17.0)*kd; kick+=kickv*kd; apply()
## Кувырок: тело сворачивается и поворачивается вокруг центра
func spin(a:float,ax:Vector3,h:=.62)->void:
	if a==0.0: mdl.transform=Transform3D.IDENTITY; return
	var b:=Basis(ax,a); mdl.transform=Transform3D(b,Vector3(0,h,0)-b*Vector3(0,h,0))
func apply()->void:
	for i in nb:
		if bi[i]>=0: sk.set_bone_pose_rotation(bi[i],pose[i])
	if straight>.01:
		for i in 6: sk.set_bone_pose_rotation(bi[lb[i]],pose[lb[i]].slerp(lr[i],straight))
	sk.set_bone_pose_position(bi[idx.hips],hips0+Vector3(hips.x*leg*.6,hips.y*leg,hips.z*leg*.6)-Vector3(0,tuck*.42,0))
	var Y:=Vector3.UP; var X:=Vector3.RIGHT; var Z:=Vector3.BACK
	for b in stance: 
		for q in stance[b]: turn(b,q[0],q[1])
	if absf(twist)>.001: turn("spine",Y,rad_to_deg(twist)*.5); turn("chest",Y,rad_to_deg(twist)*.5)
	if lean!=Vector2.ZERO: turn("hips",X,lean.y); turn("hips",Z,-lean.x); turn("head",X,-lean.y*.7)
	if kick.length_squared()>.00001: turn("spine",X,kick.x*.6); turn("chest",X,kick.x*.5); turn("chest",Y,kick.y); turn("head",X,kick.x*.7); turn("chest",Z,kick.z)
	for b in add: turn(b,add[b][0],add[b][1])
	if lookw>.01: turn("head",Y,rad_to_deg(look.x)*lookw*.75); turn("chest",Y,rad_to_deg(look.x)*lookw*.25); turn("head",X,rad_to_deg(look.y)*lookw)
	if tuck>.001:
		for s in [".l",".r"]: turn("upperleg"+s,X,-95*tuck); turn("lowerleg"+s,X,120*tuck); turn("upperarm"+s,X,-40*tuck)
		turn("spine",X,38*tuck); turn("chest",X,30*tuck); turn("head",X,35*tuck)
	if ground>.01: # опора на землю самой нижней частью тела: стопа, носок, колено, а у лежащего таз, грудь или голова
		var up_y:=(sk.get_bone_global_pose(hd).origin-sk.get_bone_global_pose(hb).origin).normalized().y; var li:=smoothstep(.62,.25,up_y) # 1 — тело лежит
		var d:=minf(under(fl,tl,kl),under(fr,tr_,kr))
		if li>0: d=lerpf(d,minf(sk.get_bone_global_pose(hb).origin.y-.15*bulk,minf(sk.get_bone_global_pose(cb).origin.y-.18*bulk,sk.get_bone_global_pose(hd).origin.y-.10)),li)
		gy=d if fade>=1.0 else lerpf(gy,d,.5); sk.set_bone_pose_position(bi[idx.hips],sk.get_bone_pose_position(bi[idx.hips])-Vector3(0,gy*ground,0))
		if li>.05: raise_leg(fl,tl,kl,"upperleg.l"); raise_leg(fr,tr_,kr,"upperleg.r")
	if two: ik_left()
	if bow_w>0.0 and weapon_l: bow_up()
	for s in ["l","r"]:
		var g:=grip_l if s=="l" and not two and weapon_l==null else grip_r if s=="r" else 1.0; var m:=-1.0 if s=="l" else 1.0
		if g<1.0: sk.set_bone_pose_rotation(sk.find_bone("fa."+s),sk.get_bone_rest(sk.find_bone("fa."+s)).basis.get_rotation_quaternion()*Quaternion(Vector3.FORWARD if s=="l" else Vector3.BACK,(1-g)*1.0*m*-1)); sk.set_bone_pose_rotation(sk.find_bone("fb."+s),sk.get_bone_rest(sk.find_bone("fb."+s)).basis.get_rotation_quaternion()*Quaternion(Vector3.FORWARD if s=="l" else Vector3.BACK,(1-g)*1.3*m*-1))
## Лук в натяжении стоит вертикально, тетива к себе
var bow_w:=0.0
func bow_up()->void:
	var par:Node3D=weapon_l.get_parent(); var i:=sk.find_bone("grip.l"); var g:=sk.global_transform.basis.orthonormalized()*sk.get_bone_global_pose(i).basis.orthonormalized(); var f:=global_basis.orthonormalized().z; var z:=(Vector3.UP+global_basis.orthonormalized().x*.16).normalized(); var x:=(-f-z*(-f).dot(z)).normalized(); var goal:=Basis(x,z,x.cross(z))
	weapon_l.basis=Basis(Quaternion.IDENTITY.slerp((g.inverse()*goal).get_rotation_quaternion(),bow_w)); if par==null: return
func turn(bone:String,axis:Vector3,deg:float)->void:
	var i:int=bi[idx[bone]]; var p:=sk.get_bone_parent(i); var pb:=sk.get_bone_global_pose(p).basis.get_rotation_quaternion() if p>=0 else Quaternion.IDENTITY; sk.set_bone_pose_rotation(i,(pb.inverse()*Quaternion(axis,deg_to_rad(deg))*pb*sk.get_bone_pose_rotation(i)).normalized())
func gset(i:int,g:Quaternion)->void: var p:=sk.get_bone_parent(i); sk.set_bone_pose_rotation(i,(sk.get_bone_global_pose(p).basis.get_rotation_quaternion().inverse()*g).normalized())
func ik_left()->void: # левая кисть ложится на рукоять ниже правой
	var gr:=sk.get_bone_global_pose(sk.find_bone("grip.r")); var tgt:=gr.origin+gr.basis.y*grip_off; var ua:int=bi[idx["upperarm.l"]]; var la:int=bi[idx["lowerarm.l"]]; var hd:int=bi[idx["hand.l"]]; var gi:=sk.find_bone("grip.l")
	# кисть: ось рукояти совпадает, ладонь повёрнута навстречу
	var grip_rel:=sk.get_bone_rest(gi); var hq:=sk.get_bone_global_pose(hd).basis.get_rotation_quaternion(); var cur:=hq*grip_rel.basis.y; var want:=gr.basis.y.normalized(); hq=Quaternion(cur.normalized(),want)*hq
	var toel:=(sk.get_bone_global_pose(ua).origin-tgt); var palm:=hq*Vector3(0,-1,0); palm=(palm-want*palm.dot(want)).normalized(); var goal:=(toel-want*toel.dot(want)).normalized(); var an:=palm.signed_angle_to(goal,want); hq=Quaternion(want,an*.85)*hq
	var wrist:=tgt-hq*grip_rel.origin; var A:=sk.get_bone_global_pose(ua).origin; var B:=sk.get_bone_global_pose(la).origin; var C:=sk.get_bone_global_pose(hd).origin; var l1:=A.distance_to(B); var l2:=B.distance_to(C); var d:=wrist-A; var L:=clampf(d.length(),.05,(l1+l2)*.995); d=d.normalized()
	var pole:=(B-(A+C)*.5); pole=pole.lerp(Vector3(.25,-.35,-.12),.55); pole=(pole-d*pole.dot(d)).normalized(); var ca:=clampf((l1*l1+L*L-l2*l2)/(2*l1*L),-1,1); var el:=A+d*l1*ca+pole*l1*sqrt(1-ca*ca)
	gset(ua,Quaternion((B-A).normalized(),(el-A).normalized())*sk.get_bone_global_pose(ua).basis.get_rotation_quaternion())
	B=sk.get_bone_global_pose(la).origin; C=sk.get_bone_global_pose(hd).origin; gset(la,Quaternion((C-B).normalized(),(A+d*L-B).normalized())*sk.get_bone_global_pose(la).basis.get_rotation_quaternion()); gset(hd,hq)
func hit(dir:Vector3,f:=1.0)->void: var l:=global_basis.inverse()*dir; kickv+=Vector3(l.z,l.x,-l.x*.5)*240.0*f
func bone_pos(b:String)->Vector3: return sk.global_transform*sk.get_bone_global_pose(sk.find_bone(b)).origin
## Ткань и волосы считаются только рядом с героем: это самая дорогая часть кадра
func near_by(d:float)->void:
	if springs==null: return
	var v:=d<24.0 and DisplayServer.get_name()!="headless"
	if v!=springs.active:
		springs.active=v; if v: springs.reset()
func reset_springs()->void:
	if springs: springs.reset()
func visibility(r:float)->void:
	for m in meshes(): m.visibility_range_end=r
## Насколько нижняя точка ноги (подошва, носок, колено) выше земли
func under(f:int,t:int,k:int)->float:
	var a:=sk.get_bone_global_pose(f).origin; var b:=sk.get_bone_global_pose(t).origin; var tip:=b+(b-a).normalized()*.11
	return minf(minf(a.y-foot0,tip.y-toe0),sk.get_bone_global_pose(k).origin.y-.075)
## Лежащему: поднять ногу от бедра, чтобы она легла на землю, а не ушла под неё
func raise_leg(f:int,t:int,k:int,u:String)->void:
	var d:=under(f,t,k); if d>=0.0: return
	var ub:=bi[idx[u]]; var g:=sk.get_bone_global_pose(ub); var v:=sk.get_bone_global_pose(f).origin-g.origin; var ax:=v.cross(Vector3.UP); if ax.length()<.01: return
	var par:=sk.get_bone_global_pose(sk.get_bone_parent(ub)); var q:=Basis(ax.normalized(),asin(clampf(-d/maxf(v.length(),.2),0,.8)))*g.basis
	sk.set_bone_pose_rotation(ub,(par.basis.inverse()*q).get_rotation_quaternion())
