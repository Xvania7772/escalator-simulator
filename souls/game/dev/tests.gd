extends Node
## Автопроверки боя и правил: --bot=tests [--only=имя]. Кнопки жмёт бот, числа берутся из игры.
var B:Node; var g:Game; var h:Player; var ok:=0; var bad:=[]
func chk(n:String,v:bool,x:="")->void:
	if v: ok+=1; print("  да   ",n," ",x)
	else: bad.append(n); print("  НЕТ  ",n," ",x)
func near(a:float,b:float,e:float)->bool: return absf(a-b)<=e
func dbg()->void:
	var f:=await dummy("foot",1.5); press("heavy",true)
	for i in 130:
		await B.phys(1)
		if i%10==0 or h.st=="atk" and h.t>.42 and h.t<.64: print(i," ",h.st," ",snappedf(h.t,.01)," ",snappedf(h.charge,.01)," ",h.charging," дист ",snappedf(h.flat(f.global_position),.01)," угол ",snappedf(h.ang(f.global_position),.01)," ",h.tip().snapped(Vector3.ONE*.01)-h.global_position.snapped(Vector3.ONE*.01)," ",f.hp)
func all()->void:
	g=B.g; h=B.h; await B.secs(2.5); await fresh()
	for m in (["dbg"] if G.args.get("only","")=="dbg" else []) + ["numbers","telegraph","damage","iframes","parry","block","stamina","poise","backstab","heal","rest","echo","twice","levels","gates","saves","binds","cliff","water","cutdeath","camera","lockon","weapons","avoid"]:
		if G.args.has("only") and not m in String(G.args.only).split(","): continue
		print("== ",m); await call(m); await fresh()
	print("ТЕСТЫ: прошло ",ok,", провалено ",bad.size()," ",bad)
var fk:Array[Foe]=[]
func fresh()->void: # чистое состояние на открытом месте
	B.halt(); for a in ["block","light","heavy","dodge","sprint","heal"]: B.hold(a,0)
	for a in ["heavy","block"]: press(a,false)
	for f in fk: f.queue_free()
	fk.clear(); await B.phys(2)
	if g.boss: g.boss_reset()
	G.reset(); g.setup_state(); h.equip("katana"); h.refresh(true); g.place_hero(Vector3(10,0,-62),PI); g.play(); for f in g.foes.values(): f.set_physics_process(false); f.collision_layer=0; f.active=false
	h.stat={"dmg":0.0,"hits":0,"parry":0,"by":{},"took":0.0,"tookn":0}; await B.secs(.4)
func dummy(k:="foot",d:=1.5,y:=0.0)->Foe: # стоит на месте и не думает
	var f:Foe=Foe.new() if not k in ["guard","bride","last"] else Boss.new(); g.add_child(f); f.setup(k,{}); fk.append(f); var p:=h.global_position+h.fwd()*(d+(f.rad-.36)); f.place(Vector3(p.x,g.w.h(p.x,p.z)+.05,p.z),y); f.active=true; f.tgt=h; f.to("still"); f.rest="stand"; f.rig.idle=f.d.idle; f.rig.st_idle=.45; f.rig.ground=1.0; await B.phys(3); return f
func strike(from:Foe,kind:="light",dmg:=20.0,p:=20.0)->String: return h.hurt({"from":from,"dmg":dmg,"poise":p,"pos":from.chest(),"dir":from.fwd(),"kind":kind,"push":0.0,"gb":0.0})
func press(a:String,v:bool)->void: var e:=InputEventAction.new(); e.action=a; e.pressed=v; Input.parse_input_event(e)
func numbers()->void:
	chk("уклонение 0,6 с, неуязвимость 0,05–0,35",Player.DODGE==.6 and Player.IFRAME==[.05,.35]); chk("окно отражения 0,18, буфер 0,2",Player.PARRY==.18 and Player.BUF==.2)
	chk("катана: лёгкий 18, тяжёлый 32",Moves.hero().katana.light[0].stam==18 and Moves.hero().katana.heavy.stam==32)
func telegraph()->void:
	var D:=Foes.D(); var worst:=9.0; var wh:=9.0; var n:=0
	for k in D: for a in D[k].atks: for i in a.s.size():
		var q:Dictionary=a.s[i]; var w:float=q.on[0][0] if q.on.size() else q.wind; if q.has("ev"):
			for v in q.ev: if v[1] in ["emerge","shoot","wave","arc"]: w=v[0]
		if i>0: w+=a.s[i-1].next+.10-a.s[i-1].on[-1][1]
		n+=1; var hv:bool=q.kind in ["heavy","grab"]
		if w<(.80 if hv else .45): chk("замах %s.%s.%d"%[k,a.n,i],false,str(w))
		if hv: wh=minf(wh,w)
		else: worst=minf(worst,w)
	chk("замахи всех %d ударов"%n,true,"самый быстрый %.2f, самый быстрый тяжёлый %.2f"%[worst,wh]); for k in ["bride","last"]: chk("у %s не меньше 6 приёмов"%k,D[k].atks.size()>=6,str(D[k].atks.size()))
func damage()->void:
	var f:=await dummy(); var hp0:=f.hp; B.tap("light"); var early:=false; var drops:=0; var last:=f.hp; var out:=false
	for i in 50:
		await B.phys(1)
		if f.hp<last: drops+=1; if h.st!="atk" or h.t<h.atk.on[0][0]-.02 or h.t>h.atk.on[0][1]+.05: out=true
		last=f.hp
	chk("удар попал и ровно один раз",drops==1,"раз: %d"%drops); chk("урон только в активных кадрах",not out); chk("величина урона",near(hp0-f.hp,20.0,.6),str(hp0-f.hp))
	f.global_position+=h.fwd()*4; await B.phys(3); last=f.hp; await B.tap("light"); await B.secs(.9); chk("издалека не достаёт",f.hp==last)
	f.to("still"); f.active=false; f.global_position=h.global_position+h.fwd()*1.5; f.hp=f.hpmax; await B.secs(.3); f.to("still"); last=f.hp; press("heavy",true); await B.secs(2.1); press("heavy",false); await B.secs(.6); chk("заряженный удар сильнее простого",last-f.hp>46*1.5 or f.dead,str(last-f.hp))
	f.queue_free(); fk.erase(f); await B.phys(2); var f2:=await dummy("hollow"); var c:=0; var p:=f2.hp
	for i in 3: B.tap("light"); await B.secs(.50 if i<2 else 1.0); if f2.hp<p: c+=1; p=f2.hp
	chk("серия из трёх ударов",c==3,str(c))
func iframes()->void:
	var f:=await dummy("foot",2.0,PI)
	for q in [[.02,false],[.08,true],[.20,true],[.33,true],[.40,false],[.55,false]]:
		await B.secs(1.2); h.hp=h.hpmax; h.inv=0; await B.tap("dodge"); var e:=0; while h.st!="dodge" and e<20: await B.phys(1); e+=1
		while h.st=="dodge" and h.t<q[0]: await B.phys(1)
		var r:=strike(f); chk("удар на %.2f с уклонения — %s"%[q[0],"мимо" if q[1] else "попал"],(r=="dodge")==q[1],r+" t=%.3f"%h.t)
	await B.secs(1); await B.tap("dodge"); await B.phys(8); chk("захват не проходит насквозь",strike(f,"grab")!="dodge")
func parry()->void:
	var f:=await dummy("foot",1.6,PI); h.lock=f; await B.phys(5)
	for q in [[.05,"parry"],[.15,"parry"],[.24,"block"]]:
		await B.secs(1.2); h.hp=h.hpmax; f.poise=f.poisemax; f.to("still"); B.hold("block",1); await B.tap("block") if false else null
		var e:=InputEventAction.new(); e.action="block"; e.pressed=true; Input.parse_input_event(e); var n:=0; while h.parry_t<=0 and n<10: await B.phys(1); n+=1
		var t0:float=0.0
		while t0<q[0]: await B.phys(1); t0+=1.0/60
		var r:=strike(f); chk("удар через %.2f с после нажатия — %s"%[q[0],q[1]],r==q[1],r); if q[1]=="parry": await B.phys(3); chk("  враг открыт",f.st=="broken",f.st)
		B.hold("block",0); e=InputEventAction.new(); e.action="block"; e.pressed=false; Input.parse_input_event(e)
	f.poise=0; f.crumble(); await B.secs(.3); var hp:=f.hp; await B.tap("light"); await B.secs(1.3); chk("добивание после отражения",hp-f.hp>70 or f.dead,str(hp-f.hp))
func block()->void:
	var f:=await dummy("foot",1.6,PI); B.hold("block",1); await B.secs(.5); var s:=h.stam; var hp:=h.hp; var r:=strike(f); chk("блок держит удар",r=="block" and hp-h.hp<3 and h.stam<s-10,"%s жизнь −%.1f дыхание −%.1f"%[r,hp-h.hp,s-h.stam]); await B.secs(.3)
	h.stam=5; strike(f,"light",30); await B.phys(2); chk("без дыхания блок пробит",h.st=="guardbreak",h.st); await B.secs(1.3); f.global_position=h.global_position-h.fwd()*1.6; await B.phys(2); hp=h.hp; chk("в спину блок не помогает",strike(f)=="hit" and h.hp<hp); B.hold("block",0)
func stamina()->void:
	for q in [["light",18.0],["heavy",32.0],["dodge",22.0]]:
		await B.secs(2.2); var s:=h.stam; B.tap(q[0]); await B.secs(.2); chk("дыхание за %s"%q[0],near(s-h.stam,q[1],.6),str(s-h.stam))
	await B.secs(1.2); h.stam=20; h.stam_t=.7; await B.secs(.6); chk("0,7 с дыхание не растёт",near(h.stam,20,.5),str(h.stam)); await B.secs(.1); var a:=h.stam; await B.secs(1.0); chk("потом 40 в секунду",near(h.stam-a,40,1.5),str(h.stam-a))
	h.stam=0; h.stam_t=5; await B.tap("light"); await B.phys(4); chk("без дыхания удара нет",h.st=="move",h.st); h.stam_t=0; await B.secs(3)
	B.tap("light"); await B.secs(.34); var n0:=h.combo; B.tap("light"); await B.secs(.4); chk("буфер: второе нажатие заранее не пропало",h.combo==n0+1 or h.combo==2,"%d→%d"%[n0,h.combo])
func poise()->void:
	var f:=await dummy("hollow",1.6,0); f.hp=900; f.hpmax=900; f.poise=30; f.poise_t=9; await B.tap("light"); await B.secs(.45); await B.tap("light"); await B.secs(.6); print("    ",f.st," ",f.hp," ",f.poise," комбо ",h.combo); chk("сломанная стойка",f.st=="broken",f.st); var hp:=f.hp; await B.tap("light"); await B.secs(1.2); chk("добивание сломанного",hp-f.hp>70,str(hp-f.hp))
func backstab()->void:
	var f:=await dummy("foot",1.2,h.yaw); f.hp=300; f.hpmax=300; var hp:=f.hp; await B.tap("light"); await B.secs(1.2); chk("удар в спину",hp-f.hp>70,str(hp-f.hp))
	var f2:=await dummy("foot",1.2,h.yaw+PI); f.queue_free(); fk.erase(f); f2.hp=300; await B.secs(.5); hp=f2.hp; await B.tap("light"); await B.secs(1.0); chk("спереди — обычный удар",near(hp-f2.hp,20,1),str(hp-f2.hp))
func heal()->void:
	h.hp=20; var n:int=G.s.gourds; await B.tap("heal"); await B.secs(.4); chk("лечение не мгновенное",h.hp==20); await B.secs(1.1); chk("тыква лечит",h.hp>70 and G.s.gourds==n-1,str(h.hp)); var f:=await dummy("foot",1.6,PI); h.hp=50; await B.tap("heal"); await B.secs(.2); strike(f,"light",5); await B.secs(1.2); chk("лечение можно сбить",h.hp<=45 and G.s.gourds==n-1,str(h.hp))
	G.s.gourds=0; await B.tap("heal"); await B.phys(3); chk("пустая тыква",h.st=="move")
func rest()->void:
	var f:Foe=g.foes.values()[0]; f.set_physics_process(true); f.hp=1; f.dead=true; f.gone=true; var b:Boss=g.bosses.guard; G.setf("dead_guard"); b.renew(true); G.s.lit.append("b1"); G.s.gourds=0; h.hp=5; g.sit("b1") if g.has_method("sit") else await sit_by("b1")
	await B.secs(3.5); chk("отдых лечит и наполняет тыквы",h.hp==h.hpmax and G.s.gourds==3,"%s %s"%[h.hp,G.s.gourds]); chk("обычные враги встали",not f.dead and f.hp==f.hpmax); chk("босс не встал",b.dead); chk("огонь запомнен",G.s.at=="b1",G.s.at); if g.ui.modal.size(): await B.menu_pick("Встать"); await B.secs(1.5)
func sit_by(id:String)->void: g.use(B.find_act("brazier",id))
func die_now()->void:
	h.harm(9999); h.die("hit"); var n:=0; while (g.mode!="play" or h.dead) and n<1500: await B.phys(1); n+=1
	await B.secs(.3)
func echo()->void:
	G.s.echo=123; var p:=h.global_position; await die_now(); chk("после смерти отголосков нет",G.s.echo==0); chk("они лежат на месте смерти",G.s.lost!=null and Vector3(G.s.lost.x,G.s.lost.y,G.s.lost.z).distance_to(p)<1.5,str(G.s.lost)); chk("герой у начала",h.global_position.distance_to(Vector3(0,0,-3))<8,str(h.global_position)); chk("жив и цел",h.hp==h.hpmax and not h.dead); chk("смерть посчитана",G.s.deaths==1)
	for f in g.foes.values(): f.set_physics_process(false)
	g.place_hero(p,PI); await B.secs(.3); await B.tap("use"); await B.phys(5); chk("отголоски вернулись",G.s.echo==123 and G.s.lost==null,str(G.s.echo))
func twice()->void:
	G.s.echo=50; await die_now(); G.s.echo=0; await die_now(); chk("вторая смерть — потеря навсегда",G.s.lost==null and G.s.echo==0,str(G.s.lost))
func levels()->void:
	var c:=G.cost(); G.s.echo=c+5; var a:=G.hpmax(); chk("жизнь растёт",g.do_level("hp") and G.hpmax()>a and G.s.echo==5); chk("без отголосков нельзя",not g.do_level("str")); G.s.echo=99999; a=G.stmax(); g.do_level("st"); chk("дыхание растёт",G.stmax()>a); a=G.dmgk(); g.do_level("str"); chk("сила растёт",G.dmgk()>a); chk("цена растёт",G.cost()>c)
	G.s.ore=9; a=G.dmgk(); chk("клинок улучшается",g.can_up("katana")=="" and g.do_up("katana") and G.dmgk()>a)
func ray(a:Vector3,b:Vector3)->bool: var q:=PhysicsRayQueryParameters3D.create(a,b,1); return not h.get_world_3d().direct_space_state.intersect_ray(q).is_empty()
func gates()->void:
	for id in g.gates:
		var a:Dictionary=B.find_act("open",id); if a.is_empty(): chk("есть рычаг "+id,false); continue
		G.setf("dead_guard"); g.set_gate(id,false); await B.phys(3); var acts:=g.acts.filter(func(q): return q.get("id","")==id); var sides:=0; for q in acts: if q.t=="open": sides+=1
		var far:Dictionary; for q in acts: if q.t=="locked": far=q
		if not far.is_empty(): g.place_hero(far.p,0); h.global_position.y=far.p.y+.1; await B.secs(.3); g.near_act(); chk(id+": снаружи не открыть",g.near_.get("t","")!="open",str(g.near_.get("t","")))
		g.place_hero(a.p,0); h.global_position.y=a.p.y+.1; await B.secs(.4); chk(id+": изнутри есть действие",g.near_.get("t","")=="open",str(g.near_.get("t",""))); await B.tap("use"); await B.secs(3.5); chk(id+": открылось и записано",g.gates[id].open and G.flag(id))
	G.save(); G.reset(); G.load_save(); g.setup_state(); chk("после загрузки открыто",g.gates.gateA.open and g.gates.gateB.open)
func saves()->void:
	G.s.echo=77; G.s.lvl.hp=3; G.s.ore=4; G.s.weapons.append("twin"); G.s.weapon="twin"; G.s.lit=["b1","b2"]; G.s.at="b2"; G.s.items={"ribbon":1}; G.s.notes=["draw"]; G.setf("dead_guard"); G.s.lost={"x":1.0,"y":2.0,"z":3.0,"n":9}; G.s.deaths=6; var a:=JSON.stringify(G.s); G.save(); G.reset(); chk("сброс пуст",G.s.echo==0); chk("загрузка",G.load_save()); var b:=JSON.stringify(G.s); chk("всё совпало",JSON.parse_string(a)==JSON.parse_string(b)); g.continue_game(); await B.secs(.6); chk("место, оружие, жизнь",h.global_position.distance_to(g.braz.b2.p)<5 and G.s.weapon=="twin" and h.hpmax==142,"%s %s"%[h.global_position,h.hpmax]); chk("стража нет",g.bosses.guard.dead)
	var f:=FileAccess.open(G.path(),FileAccess.WRITE); f.store_string("{битый"); f.close(); var r:=G.load_save(); chk("битый файл не роняет игру",not r)
	DirAccess.remove_absolute(G.path())
func binds()->void:
	var old:Array=G.binds.dodge.duplicate(); G.binds.dodge[0]="kC"; G.apply_binds(); var e:=InputEventKey.new(); e.physical_keycode=KEY_C; e.pressed=true; Input.parse_input_event(e); await B.phys(4); chk("переназначенная клавиша работает",h.st=="dodge",h.st); e=InputEventKey.new(); e.physical_keycode=KEY_C; Input.parse_input_event(e); await B.secs(1); G.binds.dodge=old; G.apply_binds()
	for a in G.ACT: if not G.HIDDEN.has(a) and (G.binds[a][0]=="" or G.binds[a][1]==""): chk("назначено "+a,false)
	var J:=InputEventJoypadButton.new(); J.button_index=JOY_BUTTON_B; J.pressed=true; Input.parse_input_event(J); await B.phys(4); chk("геймпад: уклонение",h.st=="dodge",h.st); J=InputEventJoypadButton.new(); J.button_index=JOY_BUTTON_B; Input.parse_input_event(J); await B.secs(1)
func cliff()->void: # шагнуть с края вершины и упасть
	G.s.lit=["b4"]; G.s.at="b4"; G.setf("dead_last"); g.setup_state(); g.place_hero(Vector3(0,0,-500),PI/2); await B.secs(.3); var d0:int=G.s.deaths; G.s.echo=40; var n:=0
	while G.s.deaths==d0 and n<1500: B.walk(h.global_position+Vector3(4,0,0)); await B.phys(1); n+=1
	B.halt(); chk("падение с обрыва — смерть",G.s.deaths==d0+1,str(h.global_position)); n=0
	while (g.mode!="play" or h.dead) and n<1500: await B.phys(1); n+=1
	chk("ожил у жаровни",h.global_position.distance_to(g.braz.b4.p)<5,str(h.global_position)); chk("отголоски лежат на твёрдой земле",G.s.lost!=null and g.w.sdf(G.s.lost.x,G.s.lost.z)>.3,str(G.s.lost))
func water()->void: # канал в деревне: войти, не застрять
	g.place_hero(Vector3(14,0,-268),PI); await B.secs(.3); for i in 240: B.walk(h.global_position+Vector3(0,0,-4)); await B.phys(1)
	var p:=h.global_position; for i in 240: B.walk(h.global_position+Vector3(0,0,4)); await B.phys(1)
	B.halt(); chk("из воды можно выйти или вода не пускает",h.dead or h.global_position.distance_to(p)>1.5 or p.z>-272,"%s → %s"%[p,h.global_position]); var n:=0
	while (g.mode!="play" or h.dead) and n<1500: await B.phys(1); n+=1
func cutdeath()->void: # гибель во время выхода босса
	G.s.lit=["b2"]; G.s.at="b2"; g.setup_state(); var b:Boss=g.bosses.guard; var o:Dictionary=b.get_meta("o"); g.place_hero(Vector3(o.ax,0,-o.line+.5),PI); await B.secs(.2); var n:=0
	while g.mode!="cut" and n<200: B.walk(b.global_position); await B.phys(1); n+=1
	B.halt(); chk("сцена выхода пошла",g.mode=="cut"); await B.secs(1); h.harm(9999); h.die("fall"); n=0
	while (g.mode!="play" or h.dead) and n<1800: await B.phys(1); n+=1
	await B.secs(1); chk("игра продолжилась",g.mode=="play" and not h.dead and h.can_ctl() and not g.cam.cine,"%s %s"%[g.mode,h.st]); chk("босс на месте, бой не идёт",g.boss==null and not b.started and b.hp==b.hpmax); chk("полосы кино убраны, преграда снята",g.arena_r==0)
func camera()->void: # из многих точек во все стороны: между героем и камерой нет стен
	for b in g.bosses: G.setf("dead_"+b)
	g.setup_state(); var n:=0; var c:=0; var under:=0; var P:=[[1.,-260.],[27.,-238.],[-22.,-262.],[28.6,-258.5],[14.,-288.],[-25.,-239.],[-6.,-436.],[0.,-510.],[35.,-82.],[8.,-183.],[-15.,-92.],[10.,-64.],[-9.,-147.]]
	for p in P:
		g.place_hero(Vector3(p[0],0,p[1]),0); await B.phys(6); var y0:=h.global_position.y
		for a in 12:
			g.cam.yaw=a*TAU/12; g.cam.pitch=-.3+.25*(a%3); await B.phys(24); n+=1; var q:=PhysicsRayQueryParameters3D.create(h.global_position+Vector3.UP*1.42,g.cam.global_position,4); if not h.get_world_3d().direct_space_state.intersect_ray(q).is_empty(): c+=1; var r:=h.get_world_3d().direct_space_state.intersect_ray(q); print("    сквозь стену ",p," угол ",a," что ",r.collider.name," ",(r.position-h.global_position).snapped(Vector3.ONE*.01)," камера ",(g.cam.global_position-h.global_position).snapped(Vector3.ONE*.01))
			if g.cam.global_position.y<g.w.h(g.cam.global_position.x,g.cam.global_position.z)+.1: under+=1
	chk("камера не за стеной (%d проверок)"%n,c==0,str(c)); chk("камера не под землёй",under==0,str(under))
func lockon()->void:
	var a:=await dummy("foot",4.0); var b:=await dummy("foot",4.0); b.global_position+=h.global_basis.x.rotated(Vector3.UP,h.yaw)*3; await B.phys(3); await B.tap("lock"); await B.phys(3); chk("цель захвачена",h.lock!=null); var L:=h.lock
	for s in ["lright","lleft"]:
		if h.lock==L: B.hold(s,1); await B.phys(4); B.hold(s,0); await B.secs(.5)
	chk("переключение цели",h.lock!=null and h.lock!=L); var bs:Boss=g.bosses.guard; bs.active=true; bs.set_physics_process(false); G.setf("seen_guard"); g.place_hero(bs.global_position+Vector3(0,0,6),PI); h.lock=bs; var lost:=0
	for i in 16:
		var w:=bs.global_position+Vector3(sin(i*.4),0,cos(i*.4))*6.0; h.global_position=Vector3(w.x,g.w.h(w.x,w.z)+.05,w.z); h.lock=bs; await B.phys(40); var q:=g.cam.c.unproject_position(bs.chest()); var V:=Vector2(g.get_viewport().get_visible_rect().size); if g.cam.c.is_position_behind(bs.chest()) or q.x<0 or q.y<0 or q.x>V.x or q.y>V.y: lost+=1
	chk("босс всегда в кадре при захвате",lost==0,str(lost)); h.lock=null
func weapons()->void:
	G.s.weapons=["katana","naginata","twin"]
	for i in 3:
		var w:String=G.s.weapon; var f:=await dummy("hollow",1.7); var hp:=f.hp; for k in 3: await B.tap("light"); await B.secs(.55)
		await B.secs(.7); chk("%s наносит урон серией"%w,hp-f.hp>35,str(hp-f.hp)); f.queue_free(); fk.erase(f); await B.tap("weapon"); await B.secs(1.2); chk("сменилось",G.s.weapon!=w)
	chk("круг из трёх замкнулся",G.s.weapon=="katana",G.s.weapon)
# каждый удар каждого врага можно обойти уклонением
func avoid()->void:
	var D:=Foes.D(); var hard:=[]; for b in g.bosses: G.setf("dead_"+b); g.bosses[b].renew(true) # на площади не должно быть настоящего стража
	for f in g.foes.values(): f.set_physics_process(false)
	for k in D:
		var A:Array=D[k].atks.duplicate(); 
		for a in A:
			var won:=""; var best:=99
			for ph in ([1,2] if k=="bride" and a.n=="wave" else [1]):
				won=""; var tries:=[]
				for lead in [.16,.10,.22]:
					for dir in ["side","side2","in","out"]:
						if won!="": continue
						var n:=await dodge_try(k,a,lead,dir,ph); best=mini(best,n); tries.append("%s %s %s"%[dir,lead,logs]); if n==0: won="%s за %.2f"%[dir,lead]
				if won=="": print("\n      ".join(tries))
				chk("%s.%s обходится"%[k,a.n],won!="",won if won!="" else "минимум попаданий %d"%best); if won=="": hard.append(a.n)
var logs:=[]
func dodge_try(k:String,a:Dictionary,lead:float,dir:String,ph:int)->int:
	for f in fk: f.queue_free()
	fk.clear(); for s in g.get_children(): if s is Shot: s.queue_free()
	h.refresh(true); h.inv=0; h.stat.tookn=0; g.place_hero(Vector3(8,0,-166),PI); await B.phys(2); var dist:=clampf(lerpf(a.min,a.max,.55),1.5,9.0); var f:=await dummy(k,dist+.3,0); f.phase=ph; if f is Boss: f.arena=Vector3(8,0,-171); f.arena_r=12.5; f.started=true
	h.lock=f; h.face(f.global_position,99,1); f.face(h.global_position,99,1); f.go(a); f.used.clear(); var side:=1.0 if dir!="side2" else -1.0; var last:=-1.0; var e:=0.0; logs=[]; var tk:=0
	while e<9.0:
		await B.phys(1); e+=1.0/60; f.cd=9; if h.stat.tookn>tk: tk=h.stat.tookn; logs.append("удар %.2f герой %s %.2f враг %s %.2f дист %.1f"%[e,h.st,h.t,f.st,f.t,h.flat(f.global_position)])
		var over:=true; for s in g.get_children(): if s is Shot and not s.done: over=false
		if f.st!="atk" and over and not f.get("hid"): break
		if h.stam<30: h.stam=60
		var th:float=B.threat(f); for s in g.get_children(): if s is Shot and not s.done: var r:Vector3=h.chest()-s.global_position; var v:Vector3=s.v; if v.normalized().dot(r.normalized())>.6: th=minf(th,(r.length()-(.8 if s.kind!="arrow" else .0))/maxf(1,v.length()))
		B.halt()
		if th<lead and th>-.01 and h.st=="move" and e-last>.3:
			last=e; logs.append("уход %.2f враг %.2f"%[e,f.t]); var to_:=f.global_position-h.global_position; to_.y=0; to_=to_.normalized(); var d:={"side":to_.rotated(Vector3.UP,PI*.5)+to_*.35,"side2":to_.rotated(Vector3.UP,-PI*.5)+to_*.35,"in":to_+to_.rotated(Vector3.UP,PI*.5)*.3,"out":-to_}[dir] as Vector3; B.walk(h.global_position+d.normalized()*3); await B.tap("dodge")
	B.halt(); return h.stat.tookn
