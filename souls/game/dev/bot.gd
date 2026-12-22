extends Node
## Проверяющий игрок. Нажимает те же действия ввода. bot=smoke|route|boss|tests|shots
var g:Game; var h:Player; var mode:=""; var held:={}; var t:=0.0; var last_shot:=0; var shot_n:=0; var shot_t:=0.0; var bad:=0
func _ready()->void:
	if G.args.has("hq"): get_viewport().anisotropic_filtering_level=Viewport.ANISOTROPY_8X
	mode=G.args.bot; if G.args.has("seed"): seed(int(G.args.seed))
	process_priority=-10; process_mode=Node.PROCESS_MODE_ALWAYS; await get_tree().process_frame
	while Game.me==null: await get_tree().process_frame
	g=Game.me; await g.ready_; h=g.hero; print("БОТ ",mode); pic(false); g.ui.black.color.a=0; call_deferred(mode)
func tap(a:String,s:=1.0)->void: var e:=InputEventAction.new(); e.action=a; e.pressed=true; e.strength=s; Input.parse_input_event(e); await phys(2); e=InputEventAction.new(); e.action=a; e.pressed=false; Input.parse_input_event(e)
func hold(a:String,s:float)->void:
	if s>.02: Input.action_press(a,s); held[a]=1
	elif held.has(a): Input.action_release(a); held.erase(a)
func phys(n:int)->void: for i in n: await get_tree().physics_frame
func secs(s:float)->void: await phys(int(s*60))
func pic(on:bool)->void: get_viewport().disable_3d=not on # совсем выключать отрисовку нельзя: очередь видеокоманд растёт и всё встаёт
func shot(n:String)->void: 
	if DisplayServer.get_name()=="headless": return
	var T0:=Time.get_ticks_msec(); pic(true)
	for i in int(G.args.get("warm","2")):
		await RenderingServer.frame_post_draw
	print("снимок ",n," с ",T0/1000.0," за ",(Time.get_ticks_msec()-T0)/1000.0); get_viewport().get_texture().get_image().save_jpg("%s/%s.jpg"%[G.args.get("out","/tmp/claude-0/s"),n],.88); pic(false)
func walk(p:Vector3,run:=0.0)->void: # стик в сторону точки
	var d:=p-h.global_position; d.y=0; var v:=Basis(Vector3.UP,-g.cam.yaw)*d.normalized(); hold("right",maxf(0,v.x)); hold("left",maxf(0,-v.x)); hold("back",maxf(0,v.z)); hold("fwd",maxf(0,-v.z)); hold("sprint",run)
func halt()->void: for a in ["right","left","back","fwd","sprint"]: hold(a,0)
func smoke()->void:
	await secs(1.0)
	for i in 6: await shot("smoke%d"%i); walk(h.global_position+Vector3(0,0,-1)); await secs(.8); 
	halt(); await tap("light"); await secs(.25); await shot("smoke_l"); await tap("light"); await secs(.3); await shot("smoke_l2"); await secs(1); await tap("dodge"); await secs(.25); await shot("smoke_d"); await secs(1); print("КОНЕЦ hp ",h.hp," поз ",h.global_position," st ",h.st," время ",Time.get_ticks_msec()); get_tree().quit()
# ---------- бой
var style:="dodge"; var react:=0.0; var acted:=""; var side:=1.0; var lt:=0.0; var fight_log:={}
func foe_near(r:=18.0)->Foe:
	var b:=r; var o:Foe
	for f in Fighter.all: if f is Foe and not f.dead and not f.gone and (f.active) and not (f is Boss and f.hid): var d:=h.flat(f.global_position); if d<b: b=d; o=f
	return o
func threat(f:Foe)->float: # через сколько секунд ударит; 99 — не бьёт
	if f.st!="atk" or f.atk.is_empty(): return 99.0
	if f.atk.get("w","")!="none" or f.atk.has("body"):
		for w in f.atk.on: if f.t<w[1]: return w[0]-f.t
	for e in f.atk.get("ev",[]): if e[1] in ["quake","fire","emerge"] and f.t<e[0]+.05: return e[0]-f.t
	if f.part+1<f.cur.s.size(): return maxf(.05,f.atk.next+.1-f.t)+f.cur.s[f.part+1].wind
	return 99.0
func fight(f:Foe,dt:float)->void:
	lt-=dt; var d:=h.flat(f.global_position)-f.rad; if h.lock==null and lt<=0: lt=.5; tap("lock")
	if style=="mash":
		walk(f.global_position) if d>1.5 else halt(); react-=dt
		if react<=0 and h.st in ["move","atk"]: react=.22; tap("light")
		return
	# опасность: любой враг, что вот-вот ударит, или летящий снаряд
	var th:=99.0; var tf:Foe=f
	for q in Fighter.all: if q is Foe and q.active and not q.dead and h.flat(q.global_position)<(9.0 if q is Boss else 6.0): var x:=threat(q); if x<th and (q is Boss or h.flat(q.global_position)-q.rad<float(q.cur.get("max",3.0))+.9): th=x; tf=q # чужой удар, который не достанет, не повод тратить дыхание
	var shotv:=false
	for s in g.get_children(): if s is Shot and not s.done: var r:Vector3=h.chest()-s.global_position; var v:Vector3=s.v; var ti:=(r.length()-(.8 if s.kind!="arrow" else 0.0))/maxf(1,v.length()); if v.normalized().dot(r.normalized())>.8 and ti<.25: shotv=true
	var key:=str(tf.get_instance_id())+str(tf.atk.get("c",""))+str(snappedf(tf.t,.0)) if false else ""
	if key=="x": return
	react-=dt
	if h.st in ["move","atk","heal"] and ((th<.17 and th>-.02 and react<=0) or shotv) and h.stam>0:
		var a:=tf.global_position-h.global_position; a.y=0; a=a.normalized(); side=-side if randf()<.3 else side; var dir:=(a.rotated(Vector3.UP,PI*.5*side)+a*.55) if tf.atk.get("kind","")!="grab" else -a+a.rotated(Vector3.UP,1.5)
		if h.global_position.distance_to(g.arena)>g.arena_r-3 and g.arena_r>0: dir=(g.arena-h.global_position).normalized()+a.rotated(Vector3.UP,PI*.5*side)
		walk(h.global_position+dir*3); tap("dodge"); react=.30; fight_log.dodge=fight_log.get("dodge",0)+1; return
	if h.st!="move" and h.st!="atk": return
	var safe:=th>.62 and (f.st in ["broken","parried","hit","downed","chase","circle"] or (f.st=="atk" and th>.62))
	if h.hp<h.hpmax*.5 and G.s.gourds>0 and th>=99 and (d>3.5 or f.st in ["broken"] or f.st=="atk"):
		if h.st=="move": halt(); tap("heal"); react=.2
		return
	var c:=Vector3.ZERO; var nn:=0
	for q in Fighter.all: if q is Foe and q.active and not q.dead and h.flat(q.global_position)<7.0: c+=q.global_position; nn+=1
	if nn>=2 and h.stam<34 and h.st=="move":
		var o:=h.global_position-c/nn; o.y=0; o=o.normalized(); var bk:=anc-h.global_position; bk.y=0; if bk.length()>2.0: o=(o+bk.normalized()*.8).normalized() # туда, откуда пришёл: там уже никого группы: отойти и отдышаться
		for k in 6: if World.me.sdf(h.global_position.x+o.x*2.0,h.global_position.z+o.z*2.0)<1.0: o=o.rotated(Vector3.UP,.9*side)
		walk(h.global_position+o*3); return
	if d>1.5+(.6 if G.s.weapon=="naginata" else 0.0): toward(f.global_position,1.0 if d>6 and h.stam>40 else 0.0)
	elif safe and h.stam>32 and react<=0 and h.st=="move": walk(f.global_position); tap("light"); react=.36
	elif safe and h.st=="atk" and h.combo<(3 if f.st in ["broken","downed"] or not f is Boss else 2) and h.stam>40 and react<=0: tap("light"); react=.32
	elif h.stam<30 or not safe: var a:=(h.global_position-f.global_position).normalized(); walk(h.global_position+a.rotated(Vector3.UP,1.2*side)*2) if d<2.6 else halt()
	else: halt()
func boss()->void:
	style=G.args.get("style","dodge"); var id:String=G.args.get("id","guard"); var b:Boss=g.bosses[id]; var o:Dictionary=b.get_meta("o"); var lv:=int(G.args.get("lvl",str({"guard":3,"bride":9,"last":14}[id]))); G.s.lvl={"hp":lv/3+lv%3,"st":lv/3,"str":lv/3}; G.s.up[G.s.weapon]=int(G.args.get("up",str({"guard":1,"bride":2,"last":4}[id]))); G.s.gourds={"guard":4,"bride":5,"last":6}[id]; h.equip(G.args.get("weapon","katana")); h.refresh(true); if not G.args.has("intro"): G.setf("seen_"+id)
	g.place_hero(Vector3(o.ax,0,-o.line+.4),PI); g.play(); await secs(.3); walk(b.global_position); var e:=0.0; var win:=false; var tm:=float(G.args.get("max","240")); var sh:=0.0
	var ls:=""; var lh:=0.0
	while e<tm:
		await get_tree().physics_frame; var dt:=1.0/60; e+=dt; sh-=dt
		if G.args.has("trace"): var q:=b.st+" "+String(b.cur.get("n","") if b.st=="atk" else "")+str(b.part); if q!=ls or h.hp<lh: print(snappedf(e,.01)," босс ",q," ",roundi(b.hp)," стойк ",roundi(b.poise)," | герой ",h.st," ",roundi(h.hp)," дых ",roundi(h.stam)," дист ",snappedf(h.flat(b.global_position),.1)); ls=q
		lh=h.hp
		if h.dead: break
		if b.dead: win=true; break
		if G.args.has("shots") and sh<=0 and b.started: sh=float(G.args.shots); await shot("%s_%03d"%[id,int(e*10)])
		if h.can_ctl():
			var f:=foe_near(40); if b.started and f==null and b.hid: dark_step(b,dt)
			elif f: fight(f,dt)
			else: walk(b.global_position)
	halt(); print("ИТОГ ",id," ",style," победа=",win," время=",snappedf(e,.1)," hp=",roundi(h.hp),"/",h.hpmax," босс=",roundi(b.hp),"/",b.hpmax," тыкв=",G.s.gourds," пропустил ударов=",h.stat.tookn," урона=",roundi(h.stat.took)," уклонений=",fight_log.get("dodge",0)," получил=",h.stat.by); await secs(.2); get_tree().quit()
func dark_step(b:Boss,dt:float)->void: # невеста во тьме: слушаем и уходим вбок
	react-=dt; halt(); if b.st=="dark" and b.evi==1: h.cam.yaw=lerp_angle(h.cam.yaw,atan2(h.global_position.x-b.global_position.x,h.global_position.z-b.global_position.z),.2)
func arena()->void: # один враг: k=foot
	await secs(2.5); style=G.args.get("style","dodge"); var n:=0; var wins:=0
	for k in String(G.args.get("k","foot,yari,hollow,archer")).split(","):
		for q in g.foes: g.foes[q].renew(true)
		h.refresh(true); h.stat={"dmg":0.0,"hits":0,"parry":0,"by":{},"took":0.0,"tookn":0}; G.s.gourds=3; var f:=Foe.new(); g.add_child(f); f.setup(k,{}); g.foes["t%d"%n]=f; n+=1; g.place_hero(Vector3(8,0,-64),PI); f.place(Vector3(11,g.w.h(11,-69)+.05,-69),0); await secs(.2); f.alert(); var e:=0.0
		while e<90 and not h.dead and not f.dead:
			await get_tree().physics_frame; e+=1.0/60
			if h.can_ctl(): fight(f,1.0/60)
			if G.args.has("trace") and int(e*60)%15==0: print(snappedf(e,.01)," ",f.st," ",snappedf(f.t,.01)," cd ",snappedf(f.cd,.1)," хп ",roundi(f.hp)," | ",h.st," дых ",roundi(h.stam)," дист ",snappedf(h.flat(f.global_position),.1)," угроза ",snappedf(threat(f),.01)," линия ",Nav.line(h.global_position,f.global_position)," ",f.global_position.snapped(Vector3.ONE*.1))
		halt(); print("БОЙ ",k," ",style," победа=",f.dead," время=",snappedf(e,.1)," hp=",roundi(h.hp)," враг=",roundi(f.hp)," пропустил=",h.stat.tookn); wins+=1 if f.dead else 0
		if h.dead: break
		await secs(1.5)
	get_tree().quit()

func budget()->void: # сколько треугольников и вызовов в кадре по точкам, с разбивкой
	var P:=[["старт",0,4,180],["кладбище",10,50,190],["тории",35,78,170],["терраса",-12,100,90],["жаровня2",-10,142,150],["площадь",8,162,180],["деревня",0,228,180],["деревня2",10,250,240],["невеста",0,296,180],["подъём",8,340,190],["двор",-6,412,180],["вершина",0,486,180]]
	# считаем так, будто экран 1080 строк: на малом окне порог упрощения сеток уменьшаем во столько же раз, тяжёлые экранные эффекты на счёт сеток не влияют
	var vp:=get_viewport(); vp.mesh_lod_threshold*=vp.get_visible_rect().size.y/1080.0*(DisplayServer.window_get_size().y/vp.get_visible_rect().size.y)
	if not G.args.has("pics"): for e in ["ssao_enabled","ssil_enabled","ssr_enabled","volumetric_fog_enabled","glow_enabled"]: g.air.e.set(e,false)
	print("порог сеток ",vp.mesh_lod_threshold)
	for q in P:
		if G.args.has("at") and not q[0] in String(G.args.at).split(","): continue
		g.place_hero(Vector3(q[1],0,-q[2]),deg_to_rad(q[3])); for f in g.foes.values(): f.hp=9e6
		h.hp=9e6; await secs(1.2); var r:=[]; await info(); var base:=await info(); r.append("всё %dк/%d"%[base.x/1000,base.y]); print(q[0]," ",r[-1])
		var sets:={"тени":[],"лампы":[],"зелень":[],"земля":[],"люди":[]}
		for m in g.w.get_children(): 
			if m is MultiMeshInstance3D: sets["зелень"].append(m)
			elif m is MeshInstance3D: sets["земля"].append(m)
		if G.args.has("kinds"):
			for k in ["m:fern","grass","susuki","cedar","bamboo","pine","maple","higan","m:weed","m:rock","slab","leaf","ДАЛЬ","torii","lantern"]: sets[k]=g.w.get_children().filter(func(m): return String(m.get_meta("kind","-")).begins_with(k))
		for f in Fighter.all: sets["люди"].append(f)
		for id in g.orins: if g.orins[id].has("rig"): sets["люди"].append(g.orins[id].rig)
		for k in (sets if not G.args.has("fast") else {}):
			if G.args.has("k") and not k in String(G.args.k).split(","): continue
			var v:=[]
			if k=="тени":
				for l in g.w.lamps: l.n.shadow_enabled=false
				g.w.set_process(false); g.air.moon.shadow_enabled=false
			if k=="лампы":
				g.w.set_process(false)
				for l in g.w.lamps: l.n.shadow_enabled=false
			for m in sets[k]: v.append(m.visible); m.visible=false
			var i:=await info(); r.append("%s %dк/%d"%[k,(base.x-i.x)/1000,base.y-i.y]); print("  ",r[-1])
			for n in v.size(): sets[k][n].visible=v[n]
			if k in ["тени","лампы"]: g.w.set_process(true); g.w.lt=0; g.air.moon.shadow_enabled=true
		print("БЮДЖЕТ ",q[0],": ",", ".join(r)); if G.args.has("pics"): await shot("b_"+str(P.find(q)))
	get_tree().quit()
func levels3()->void: # одна точка на трёх уровнях графики: --bot=levels3 --start=x,y --look=градусы. Настройки на диск не пишутся
	var vp:=get_viewport(); vp.mesh_lod_threshold*=vp.get_visible_rect().size.y/1080.0*(DisplayServer.window_get_size().y/vp.get_visible_rect().size.y)
	var a:PackedStringArray=String(G.args.start).split(","); g.place_hero(Vector3(float(a[0]),0,-float(a[1])),deg_to_rad(float(G.args.get("look","180"))))
	for f in g.foes.values(): f.hp=9e6
	h.hp=9e6; await secs(1.2)
	for q in [0,1,2]:
		G.cfg.gfx=q; g.gfx(); await secs(.6); await info(); var v:=await info(); print("УРОВЕНЬ ",q,": ",v.x/1000,"к треугольников, ",v.y," вызовов"); await shot("%s_%d"%[G.args.get("name","l"),q])
	get_tree().quit()
func info()->Vector2i:
	pic(true)
	for i in 3: await RenderingServer.frame_post_draw
	var v:=Vector2i(RenderingServer.get_rendering_info(RenderingServer.RENDERING_INFO_TOTAL_PRIMITIVES_IN_FRAME),RenderingServer.get_rendering_info(RenderingServer.RENDERING_INFO_TOTAL_DRAW_CALLS_IN_FRAME)); pic(false); return v
func tests()->void: var T:=(load("res://dev/tests.gd") as GDScript).new() as Node; T.set("B",self); add_child(T); await T.call("all"); get_tree().quit()
# ---------- вся дорога от меню до концовки, только нажатиями
var tr:PackedVector3Array; var trg:=Vector3.INF; var trt:=0.0; var stuck_p:=Vector3.ZERO; var stuck_t:=0.0; var stucks:=0; var snapt:=0.0; var clockt:=0.0; var fails:=[]; var deaths:=[]; var fightt:=0.0; var fseen:=0.0
func toward(p:Vector3,run:=0.0)->void:
	if Nav.line(h.global_position,p): walk(p,run); return
	trt-=1.0/60
	if trt<=0 or trg.distance_to(p)>1.5: trt=.7; trg=p; tr=Nav.path(h.global_position,p)
	while tr.size()>1 and (h.flat(tr[0])<.4 or (tr.size()>2 and Nav.line(h.global_position,tr[1]))): tr.remove_at(0)
	walk(tr[0] if tr.size()>1 or (tr.size() and h.flat(tr[0])>.7) else p,run)
func tick_()->void: # один кадр: снимок по расписанию
	await get_tree().physics_frame; clockt+=1.0/60
	if G.args.has("shots") and (not G.args.has("endonly") or g.ended):
		snapt-=1.0/60
		if snapt<=0: snapt=float(G.args.shots); await shot("r%05d"%int(clockt))
func menu_pick(t:String)->bool: # стрелками до нужной строки и подтвердить
	for i in 14:
		var fo:=get_viewport().gui_get_focus_owner()
		if fo is Button and fo.text.begins_with(t): await tap("ui_accept"); await phys(6); return true
		await tap("ui_right" if i in [4,5,11] else "ui_down"); await phys(4)
	var fo2:=get_viewport().gui_get_focus_owner(); print("МЕНЮ: не нашёл «",t,"» фокус ",fo2.text if fo2 is Button else str(fo2)," окон ",g.ui.modal.size()," режим ",g.mode," уровень ",G.level()," эхо ",G.s.echo); fails.append("меню "+t); return false
func calm_ui()->void: # дочитать разговоры и записки
	var n:=0
	while (g.ui.sayi or g.ui.modal.size() or not h.ctl) and n<900 and g.mode=="play" and not h.dead:
		n+=1; if n%50==25 and (g.ui.sayi or (g.ui.modal.size() and g.ui.modal[-1].has_meta("page"))): await tap("use")
		elif g.ui.modal.size() and not g.ui.modal[-1].has_meta("page") and n%60==59: return
		await tick_()
var foc:Foe; var anc:=Vector3.ZERO
func step_frame(p:Vector3,run:bool)->void: # кадр дороги: драться, лечиться или идти
	var f:=foe_near(15.0)
	if foc and is_instance_valid(foc) and not foc.dead and not foc.gone and foc.active and foc.st!="back" and h.flat(foc.global_position)<7.0 and f and h.flat(foc.global_position)<h.flat(f.global_position)+3.0: f=foc # добиваем начатого
	foc=f; if f and (absf(f.global_position.y-h.global_position.y)>4 or f.st=="back"): f=null
	if not h.can_ctl(): halt(); return
	if f:
		if fightt==0: anc=h.global_position
		fightt+=1.0/60; fight(f,1.0/60); stuck_t=0
		if fightt>45 and fmod(fightt,15.0)<1.0/60: print('ДОЛГИЙ БОЙ ',f.kind,' ',f.id,' ',f.st,' ',roundi(f.hp),' он ',f.global_position.snapped(Vector3.ONE*.1),' я ',h.global_position.snapped(Vector3.ONE*.1),' ',h.st,' дых ',roundi(h.stam),' путь ',tr.slice(0,2))
		return
	fightt=0; if h.lock: tap("lock")
	if h.hp<h.hpmax*.55 and G.s.gourds>0 and h.st=="move": halt(); if react<=0: react=.6; tap("heal")
	react-=1.0/60; if h.st!="heal": toward(p,1.0 if run and h.stam>25 and h.flat(p)>6 else 0.0)
	if h.global_position.distance_to(stuck_p)>.6: stuck_p=h.global_position; stuck_t=0
	else: stuck_t+=1.0/60
	if stuck_t>2.5 and h.st=="move":
		stucks+=1; print("ЗАСТРЯЛ у ",h.global_position.snapped(Vector3.ONE*.1)," цель ",p.snapped(Vector3.ONE*.1)," путь ",tr.slice(0,3)); stuck_t=0; var a:=randf()*TAU
		for i in 40: walk(h.global_position+Vector3(sin(a),0,cos(a))); await tick_()
func go(p:Vector3,r:=1.2,tmax:=150.0,act:={})->bool:
	var e:=0.0; stuck_t=0; stucks=0
	while e<tmax:
		if g.mode=="cut": halt(); await tick_(); continue
		if h.dead or g.mode!="play": halt(); return false
		if g.boss: await bossfight(); if h.dead: return false
		if foe_near(12.0)==null and (h.flat(p)<r or (not act.is_empty() and g.near_.get("t","")==act.t and g.near_.get("id","")==act.get("id",""))): halt(); return true
		await step_frame(p,true); await tick_(); e+=1.0/60
		if stucks>4: break
	halt(); print("НЕ ДОШЁЛ ",p," стою ",h.global_position); fails.append("не дошёл %s"%p); return false
func bossfight()->void:
	var b=g.boss; var e:=0.0; style="dodge"; halt(); print("  бой: ",b.id," ур.",G.level()," клинок +",G.s.up[G.s.weapon]," глотков ",G.s.gourds); var hp0:float=h.stat.took
	while g.boss==b and not h.dead and not b.dead and e<420:
		if h.can_ctl() and b.started:
			var f:=foe_near(40)
			if f==null and b.hid: dark_step(b,1.0/60)
			elif f: fight(f,1.0/60)
			else: halt()
		else: halt()
		await tick_(); e+=1.0/60
	halt(); print("  ",b.id," победа=",b.dead," за ",roundi(e)," с, пропустил урона ",roundi(h.stat.took-hp0)," осталось у босса ",roundi(b.hp))
func act_at(a:Dictionary,tmax:=150.0)->bool: # подойти и нажать «взаимодействие»
	if not await go(a.p,maxf(.9,a.r*.62),tmax,a): return false
	for i in 90:
		if not g.near_.is_empty() and g.near_.get("id","")==a.get("id","") and g.near_.t==a.t: break
		walk(a.p); await tick_()
	halt(); await tick_()
	if g.near_.is_empty() or g.near_.t!=a.t: fails.append("нет подсказки у %s %s"%[a.t,a.get("id","")]); print("НЕТ ДЕЙСТВИЯ ",a.t," ",a.get("id","")," рядом ",g.near_.get("t","-")," в бою ",g.in_fight," я ",h.global_position.snapped(Vector3.ONE*.1)," до цели ",snappedf(h.flat(a.p),.01)," управление ",h.can_ctl()); return false
	await tap("use")
	for i in 12: await tick_()
	return true
func find_act(t:String,id:="")->Dictionary:
	for a in g.acts: if a.t==t and (id=="" or a.get("id","")==id): return a
	return {}
func rest_at(id:String,talk:=true)->bool:
	if not await act_at(find_act("brazier",id)): return false
	for i in 300:
		if g.ui.modal.size(): break
		await tick_()
	await phys(20); if g.ui.modal.is_empty(): fails.append("нет меню жаровни "+id); return false
	if talk and await menu_pick("Говорить"): await calm_ui(); await phys(20)
	if G.s.echo>=G.cost() and await menu_pick("Вплести"):
		await phys(12); var n:=0
		while G.s.echo>=G.cost() and n<12: await menu_pick(["Жизнь","Сила","Жизнь","Дыхание"][G.level()%4]); n+=1; await tick_()
		await menu_pick("Довольно"); await phys(12)
	await menu_pick("Встать"); await phys(80); print("  отдых ",id," ур.",G.level()," жизнь ",h.hpmax," эхо ",G.s.echo); return true
func done(q:Array)->bool:
	match q[0]:
		"item": return q[1] in G.s.taken
		"note": return find_act("note",q[1]).get("note","") in G.s.notes
		"light": return q[1] in G.s.lit
		"rest": return G.flag("botr_"+q[2])
		"open": return G.flag(q[1])
		"boss": return G.flag("dead_"+q[1])
		"smith": return G.flag("bots_"+q[1])
	return false
const ROUTE:=[["note","n_grave"],["item","i_suzu_2_9"],["light","b1"],["rest","b1","a"],["note","n_names"],["item","i_ore_18_72"],["item","i_seed_2_75"],["rest","b1","b"],["note","n_torii"],["item","i_naginata_66_121"],["note","n_nun"],["item","i_ore_22_122"],["item","i_ribbon_-8_96"],["note","n_draw"],["open","gateA"],["light","b2"],["rest","b2","c"],["note","n_oath"],["boss","guard"],["open","gate2"],["light","b3"],["rest","b3","d"],["smith","1"],["item","i_doll_-1_261"],["item","i_hammer_25_237"],["item","i_seed_28_257"],["item","i_ore_31_285"],["item","i_ore_14_288"],["note","n_wed"],["open","gateB"],["item","i_twin_-22_264"],["smith","2"],["rest","b3","e"],["boss","bride"],["item","i_sandal_20_352"],["item","i_ore_-1_375"],["light","b4"],["rest","b4","f"],["item","i_rope_-6_439"],["note","n_ringer"],["item","i_seed_-17_433"],["note","n_gen"],["item","i_ore_4_457"],["rest","b4","g"],["note","n_snow"],["boss","last"]]
func do_step(q:Array)->bool:
	match q[0]:
		"item","note","open":
			var a:=find_act(q[0],q[1]); if a.is_empty(): fails.append("нет %s"%q[1]); return false
			if not await act_at(a): return false
			await secs(.5); await calm_ui(); if q[0]=="open": await secs(2.2)
			return done(q)
		"light":
			if not await act_at(find_act("brazier",q[1])): return false
			await secs(1.6); return done(q)
		"rest":
			var ok:=await rest_at(q[1]); if ok: G.setf("botr_"+q[2]); return ok
		"smith":
			if not await act_at(find_act("gendzo")): return false
			await calm_ui(); await phys(20); var n:=0
			while g.can_up("katana")=="" and n<5: await menu_pick("Клинок"); n+=1; await phys(8)
			await menu_pick("Уйти"); await phys(20); G.setf("bots_"+q[1]); print("  кузнец: клинок +",G.s.up.katana," сталь ",G.s.ore); return true
		"boss":
			var b:Boss=g.bosses[q[1]]; var o:Dictionary=b.get_meta("o"); await go(Vector3(o.ax,0,-o.ay+6),2.0); if G.flag("dead_"+q[1]): await secs(7.0); await calm_ui()
			return done(q)
	return false
func route()->void:
	var T0:=Time.get_ticks_msec(); await secs(2.0)
	if G.args.has("start"):
		var lv:=int(G.args.get("lvl","0")); G.s.lvl={"hp":lv/3+lv%3,"st":lv/3,"str":lv/3}; G.s.up.katana=int(G.args.get("up","0"))
		for q in ROUTE.slice(0,int(G.args.get("from","0"))): # состояние, как будто прошлые шаги пройдены
			match q[0]:
				"light": if not q[1] in G.s.lit: G.s.lit.append(q[1]); G.s.at=q[1]
				"open": G.setf(q[1])
				"boss": G.setf("dead_"+q[1])
				"item": G.s.taken.append(q[1]); if "seed" in q[1]: G.s.flags["seeds"]=int(G.s.flags.get("seeds",0))+1; G.s.items["seed"]=int(G.s.items.get("seed",0))+1
				"rest": G.setf("botr_"+q[2])
				"smith": G.setf("bots_"+q[1])
		if G.args.has("lvl"): var L:=int(G.args.lvl)/3; G.s.lvl={"hp":L,"st":L,"str":L}; G.s.up[G.s.weapon]=int(G.args.get("up","4")); G.setf("smith")
		var at:=h.global_position; g.setup_state(); g.place_hero(at,PI); h.refresh(true); G.s.gourds=g.gourd_max()
	elif G.args.has("cont"): await menu_pick("Продолжить")
	else:
		await menu_pick("Новая дорога"); await phys(20); if g.ui.modal.size()>1: await menu_pick("Да")
	while g.mode!="play": await tick_()
	print("НАЧАЛО ",roundi(clockt)," с"); await secs(1.5); var guard_:=0; var tries:={}
	while guard_<400:
		guard_+=1; var q:Array=[]
		for s in ROUTE.slice(int(G.args.get("from","0"))): if not done(s) and tries.get(str(s),0)<(9 if s[0]=="boss" else 3): q=s; break
		if q.is_empty(): break
		if G.args.has("until") and q[0]=="boss" and q[1]==G.args.until: break
		if tries.get(str(q),0)>0 and q[0]=="boss" and G.s.gourds<3: await rest_at(G.s.at,false)
		print("[",int(clockt/60),":",("%02d"%(int(clockt)%60))," жизнь ",roundi(h.hp),"/",roundi(h.hpmax)," глотков ",G.s.gourds," эхо ",G.s.echo,"] ",q)
		var ok:=await do_step(q); if not ok: tries[str(q)]=tries.get(str(q),0)+1
		if h.dead or g.mode=="dead":
			deaths.append("%s@%s"%[q[1],str(h.global_position.snapped(Vector3.ONE))]); print("  СМЕРТЬ ",deaths[-1]," от ",h.stat.by); h.stat.by={}
			while g.mode!="play" or h.dead: await tick_()
			await secs(1.0); if G.s.lost: await go(Vector3(G.s.lost.x,G.s.lost.y,G.s.lost.z),1.0,120); if not h.dead and g.near_.get("t","")=="lost": await tap("use"); await phys(10); print("  отголоски вернул: ",G.s.echo)
		elif not ok: await calm_ui()
		if G.args.has("maxt") and clockt>float(G.args.maxt): break
	var left:=[]; for s in ROUTE: if not done(s): left.append(s)
	print("ДОРОГА: ",roundi(clockt/60)," мин, смертей ",deaths.size()," ",deaths,", осталось ",left,", сбои ",fails," машинных секунд ",(Time.get_ticks_msec()-T0)/1000)
	if G.flag("dead_last"):
		await ending(G.args.get("end","bell"))
		if G.args.has("both"): 
			while Game.me==null: await get_tree().process_frame
			await g.ready_; h=g.hero; await secs(2.5); await menu_pick("Продолжить"); while g.mode!="play": await tick_()
			await secs(1.0); await ending("sit" if G.args.get("end","bell")=="bell" else "bell")
	get_tree().quit()
func ending(k:String)->void:
	while find_act(k).is_empty() or g.ui.sayi: await tick_()
	var g0=g; if not await act_at(find_act(k)): fails.append("концовка "+k); print("НЕ ВЫШЛО: концовка ",k); return
	var e:=0.0
	while is_instance_valid(g0) and g0.is_inside_tree() and e<200: await tick_(); e+=1.0/60
	print("КОНЦОВКА ",k," записано=",G.s.ended," длилась ",roundi(e)," с"); while Game.me==g0 or Game.me==null: await get_tree().process_frame
	g=Game.me
# ---------- все экраны по очереди: bot=screens
func screens()->void:
	G.s.weapons=["katana","naginata","twin"]; G.s.lit=["b1","b2","b3","b4"]; G.s.echo=840; G.s.ore=3; G.s.gourds=3; G.s.deaths=3
	for i in Lore.IT: if not i in G.s.items and not i in G.s.weapons: G.s.items[i]=1
	for n in Lore.NOTE: if not n in G.s.notes: G.s.notes.append(n)
	g.ui.black.color.a=0; await secs(.5); var snap:=func(n:String): await secs(.9); await shot("u_"+n)
	g.ui.pause(); await snap.call("pause"); g.ui.settings(); await snap.call("settings"); g.ui.keys(); await snap.call("keys"); g.ui.close(); g.ui.close(); g.ui.bag(); await snap.call("bag")
	for i in 5: await tap("ui_down")
	await snap.call("bag2"); g.ui.close(); g.ui.close(); await secs(.3); g.ui.rest_menu("b1"); await snap.call("rest"); g.ui.level(); await snap.call("level"); g.ui.close(); g.ui.travel("b1"); await snap.call("travel"); g.ui.close(); g.ui.modal[0].set_meta("go",1); g.ui.close(); await secs(.3)
	g.ui.smith(); await snap.call("smith"); g.ui.close(); await secs(.3); G.s.weapon="katana"
	g.ui.death(); await secs(3.2); await shot("u_death"); await secs(4); g.ui.black.color.a=0; get_tree().quit()
# ---------- каждый удар каждого врага: bot=atks --k=foot,yari — замах, перед ударом, удар, выход
func atks()->void:
	var P:={"foot":[10,60],"yari":[10,60],"hollow":[0,303],"archer":[10,60],"guard":[8,168],"bride":[0,306],"last":[0,497]}
	for id in ["guard","bride","last"]: G.setf("seen_"+id)
	for k in String(G.args.get("k","foot,yari,hollow,archer,guard,bride,last")).split(","):
		for q in g.foes: g.foes[q].visible=false; g.foes[q].set_physics_process(false)
		var f:Foe; var q:Array=P[k]; g.place_hero(Vector3(q[0],0,-q[1]),PI); g.play(); await secs(.3); g.mode="test"; g.ui.visible=false; g.boss=null
		if g.bosses.has(k): f=g.bosses[k]; g.boss=null; f.arena_r=60.0
		else: f=Foe.new(); g.add_child(f); f.setup(k,{})
		var D:Dictionary=f.d; f.hp=9e6; f.hpmax=9e6
		for a in D.atks:
			if G.args.has("a") and not a.n in String(G.args.a).split(","): continue
			h.hp=h.hpmax; h.to("move"); h.set_physics_process(false); var dist:float=clampf((float(a.min)+float(a.max))*.5,1.7,6.0)
			g.place_hero(Vector3(q[0],0,-q[1]),PI); f.place(Vector3(q[0],g.w.h(q[0],-q[1]-dist)+.05,-q[1]-dist),0.0); f.active=true; f.rest="stand"; f.rig.idle=D.idle; f.rig.st_idle=.4; f.rig.two=D.get("two",false); f.visible=true; f.to("chase"); f.cd=99; f.phase=int(a.get("ph",1)); await secs(.12)
			f.go(a); var i:=0; var last:=-1; var e:=0.0; var tt:=[]
			while f.st=="atk" and e<9.0:
				if f.part!=last or tt.is_empty() and i==0: last=f.part; var A:Dictionary=f.atk; var w:float=A.wind; tt=[w*.5,w*.97,w+.06,w+.32]
				if tt.size() and f.t>=tt[0]:
					tt.pop_front(); var z:=f.scale_k*1.15; var c:=f.global_position.lerp(h.global_position,.22)+Vector3.UP*1.0*z
					var air_:=c+Vector3(4.2,.35,.9)*z; g.cam.cine=true; g.cam.global_transform=Transform3D(Basis(),air_).looking_at(c,Vector3.UP); g.cam.c.transform=Transform3D(); g.cam.c.fov=42; await shot("%s_%s_%d_%d"%[k,a.n,last,i]); i+=1
				if h.dead or h.hp<h.hpmax*.5: h.hp=h.hpmax
				await get_tree().physics_frame; e+=1.0/60
			print("УДАР ",k,".",a.n," частей ",a.s.size()," снято ",i)
		if g.bosses.has(k): f.visible=false; f.set_physics_process(false)
		else: f.queue_free()
	get_tree().quit()
# ---------- удары героя всем оружием, нажатиями: bot=hero_atks
func hero_atks()->void:
	g.play(); g.place_hero(Vector3(10,0,-60),PI); await secs(.4); g.ui.visible=false; G.s.weapons=["katana","naginata","twin"]
	for q in g.foes: g.foes[q].visible=false; g.foes[q].set_physics_process(false)
	for w in String(G.args.get("k","twin,naginata,katana")).split(","):
		h.equip(w); await secs(.6)
		for c in [["light",3],["heavy",1]]:
			g.place_hero(Vector3(10,0,-60),PI); await secs(1.2); var n:=0; h.stam=999
			for hit in c[1]:
				tap(c[0]); var e:=0.0
				while h.st!="atk" and e<1.0: await get_tree().physics_frame; e+=1.0/60
				var tt:=[h.atk.wind*.6,h.atk.wind+.04,h.atk.wind+.14] if h.st=="atk" else []; var A:Dictionary=h.atk
				while tt.size() and h.st=="atk":
					if h.t>=tt[0]:
						tt.pop_front(); var p:=h.global_position+Vector3.UP*1.05; g.cam.cine=true; g.cam.global_transform=Transform3D(Basis(),p+Vector3(2.6,.5,-3.0)).looking_at(p,Vector3.UP); g.cam.c.transform=Transform3D(); g.cam.c.fov=44; await shot("%s_%s_%d_%d"%[w,c[0],hit,n]); n+=1
					await get_tree().physics_frame
				if hit+1<c[1]: tap(c[0]); await secs(.05)
	get_tree().quit()
