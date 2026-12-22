extends Node
## Проверяющий игрок. Нажимает те же действия ввода. bot=smoke|route|boss|tests|shots
var g:Game; var h:Player; var mode:=""; var held:={}; var t:=0.0; var last_shot:=0; var shot_n:=0; var shot_t:=0.0; var bad:=0
func _ready()->void:
	mode=G.args.bot; if G.args.has("seed"): seed(int(G.args.seed))
	process_priority=-10; process_mode=Node.PROCESS_MODE_ALWAYS; await get_tree().process_frame
	while Game.me==null: await get_tree().process_frame
	g=Game.me; await g.ready_; h=g.hero; print("БОТ ",mode); RenderingServer.render_loop_enabled=false; g.ui.black.color.a=0; call_deferred(mode)
func tap(a:String,s:=1.0)->void: var e:=InputEventAction.new(); e.action=a; e.pressed=true; e.strength=s; Input.parse_input_event(e); await phys(2); e=InputEventAction.new(); e.action=a; e.pressed=false; Input.parse_input_event(e)
func hold(a:String,s:float)->void:
	if s>.02: Input.action_press(a,s); held[a]=1
	elif held.has(a): Input.action_release(a); held.erase(a)
func phys(n:int)->void: for i in n: await get_tree().physics_frame
func secs(s:float)->void: await phys(int(s*60))
func shot(n:String)->void: 
	if DisplayServer.get_name()=="headless": return
	RenderingServer.render_loop_enabled=true; for i in int(G.args.get("warm","2")): await RenderingServer.frame_post_draw
	print("снимок ",n," ",Time.get_ticks_msec()); get_viewport().get_texture().get_image().save_jpg("%s/%s.jpg"%[G.args.get("out","/tmp/claude-0/s"),n],.88); RenderingServer.render_loop_enabled=false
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
	for q in Fighter.all: if q is Foe and q.active and not q.dead and h.flat(q.global_position)<(9.0 if q is Boss else 6.0): var x:=threat(q); if x<th: th=x; tf=q
	var shotv:=false
	for s in g.get_children(): if s is Shot and not s.done: var r:Vector3=h.chest()-s.global_position; var v:Vector3=s.v; var ti:=r.length()/maxf(1,v.length()); if v.normalized().dot(r.normalized())>.8 and ti<.28: shotv=true
	var key:=str(tf.get_instance_id())+str(tf.atk.get("c",""))+str(snappedf(tf.t,.0)) if false else ""
	if key=="x": return
	react-=dt
	if h.st in ["move","atk","heal"] and ((th<.17 and th>-.02) or shotv) and react<=0 and h.stam>0:
		var a:=tf.global_position-h.global_position; a.y=0; a=a.normalized(); side=-side if randf()<.3 else side; var dir:=(a.rotated(Vector3.UP,PI*.5*side)+a*.55) if tf.atk.get("kind","")!="grab" else -a+a.rotated(Vector3.UP,1.5)
		if h.global_position.distance_to(g.arena)>g.arena_r-3 and g.arena_r>0: dir=(g.arena-h.global_position).normalized()+a.rotated(Vector3.UP,PI*.5*side)
		walk(h.global_position+dir*3); tap("dodge"); react=.30; fight_log.dodge=fight_log.get("dodge",0)+1; return
	if h.st!="move" and h.st!="atk": return
	var safe:=th>.62 and (f.st in ["broken","parried","hit","downed","chase","circle"] or (f.st=="atk" and th>.62))
	if h.hp<h.hpmax*.5 and G.s.gourds>0 and th>=99 and (d>3.5 or f.st in ["broken"] or f.st=="atk"):
		if h.st=="move": halt(); tap("heal"); react=.2
		return
	if d>1.75+(.6 if G.s.weapon=="naginata" else 0.0): walk(f.global_position,1.0 if d>6 and h.stam>40 else 0.0)
	elif safe and h.stam>32 and react<=0 and h.st=="move": walk(f.global_position); tap("light"); react=.36
	elif safe and h.st=="atk" and h.combo<(3 if f.st in ["broken","downed"] or not f is Boss else 2) and h.stam>40 and react<=0: tap("light"); react=.32
	elif h.stam<30 or not safe: var a:=(h.global_position-f.global_position).normalized(); walk(h.global_position+a.rotated(Vector3.UP,1.2*side)*2) if d<2.6 else halt()
	else: halt()
func boss()->void:
	style=G.args.get("style","dodge"); var id:String=G.args.get("id","guard"); var b:Boss=g.bosses[id]; var o:Dictionary=b.get_meta("o"); var lv:=int(G.args.get("lvl",str({"guard":3,"bride":9,"last":14}[id]))); G.s.lvl={"hp":lv/3+lv%3,"st":lv/3,"str":lv/3}; G.s.up[G.s.weapon]=int(G.args.get("up",str({"guard":1,"bride":2,"last":4}[id]))); G.s.gourds={"guard":4,"bride":5,"last":6}[id]; h.equip(G.args.get("weapon","katana")); h.refresh(true); G.setf("seen_"+id)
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
	halt(); print("ИТОГ ",id," ",style," победа=",win," время=",snappedf(e,.1)," hp=",roundi(h.hp),"/",h.hpmax," босс=",roundi(b.hp),"/",b.hpmax," тыкв=",G.s.gourds," ударов по герою=",h.stat.hits," урон=",roundi(h.stat.dmg)," уклонений=",fight_log.get("dodge",0)," получил=",h.stat.by); await secs(.2); get_tree().quit()
func dark_step(b:Boss,dt:float)->void: # невеста во тьме: слушаем и уходим вбок
	react-=dt; halt(); if b.st=="dark" and b.evi==1: h.cam.yaw=lerp_angle(h.cam.yaw,atan2(h.global_position.x-b.global_position.x,h.global_position.z-b.global_position.z),.2)
func arena()->void: # один враг: k=foot
	style=G.args.get("style","dodge"); var n:=0; var wins:=0
	for k in String(G.args.get("k","foot,yari,hollow,archer")).split(","):
		for q in g.foes: g.foes[q].renew(true)
		h.refresh(true); h.stat={"dmg":0.0,"hits":0,"parry":0,"by":{}}; G.s.gourds=3; var f:=Foe.new(); g.add_child(f); f.setup(k,{}); g.foes["t%d"%n]=f; n+=1; g.place_hero(Vector3(8,0,-64),PI); f.place(Vector3(11,g.w.h(11,-69)+.05,-69),0); await secs(.2); f.alert(); var e:=0.0
		while e<90 and not h.dead and not f.dead: await get_tree().physics_frame; e+=1.0/60; if h.can_ctl(): fight(f,1.0/60)
		halt(); print("БОЙ ",k," ",style," победа=",f.dead," время=",snappedf(e,.1)," hp=",roundi(h.hp)," враг=",roundi(f.hp)," по герою=",h.stat.hits); wins+=1 if f.dead else 0
		if h.dead: break
		await secs(1.5)
	get_tree().quit()
