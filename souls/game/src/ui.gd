class_name UI extends CanvasLayer
## Весь интерфейс: тушь на бумаге. Меню, полосы, подписи, котомка, настройки.
const INK:=Color(.055,.05,.05); const PAP:=Color(.90,.86,.76); const RED:=Color(.62,.09,.06); const DIMC:=Color(.72,.69,.62)
var root:Control; var hudn:Control; var th:Theme; var f:Font; var hpv:=1.0; var stv:=1.0; var bhv:=1.0; var bd:=0.0; var bd_t:=0.0; var bs:Boss; var bossn:Control; var bossa:=0.0; var bossl:Label; var bosss:Label; var bdl:Label; var promptl:Label; var promptn:Control; var hintn:Control; var hintl:Label; var hint_t:=0.0; var subn:Control; var subl:Label; var subn_:Label; var sub_t:=0.0; var linel:Label; var zonen:Control; var zonel:Label; var zones:Label; var black:ColorRect; var bar_t:ColorRect; var bar_b:ColorRect; var modal:Array[Control]=[]; var load_n:Control; var load_v:=0.0; var toastn:VBoxContainer; var echol:Label; var echog:Label; var gl:Label; var wpi:TextureRect; var wpl:Label; var lockr:TextureRect; var red:TextureRect; var red_a:=0.0; var next_:=false; var sayi:=false; var lowt:=0.0; var echov:=0.0; var egain:=0; var egt:=0.0; var hudon:=false; var blurr:=0.0; var last_focus:={}; var phase_mark:=false
static var tx:={}
static func T(n:String)->Texture2D:
	if not tx.has(n): tx[n]=load("res://ui/%s.png"%n) if ResourceLoader.exists("res://ui/%s.png"%n) else null
	return tx[n]
func _ready()->void:
	layer=10; process_mode=Node.PROCESS_MODE_ALWAYS; f=load("res://font.ttf"); th=Theme.new(); th.default_font=f; th.default_font_size=28; styles(); root=Control.new(); add_child(root); root.theme=th; full(root); root.mouse_filter=Control.MOUSE_FILTER_IGNORE; G.changed.connect(refresh)
	red=img("blood",root); full(red); red.modulate.a=0; build_hud(); build_sub()
	bar_t=ColorRect.new(); bar_b=ColorRect.new(); for b in [bar_t,bar_b]: b.color=Color.BLACK; root.add_child(b); b.mouse_filter=Control.MOUSE_FILTER_IGNORE; b.anchor_right=1
	bar_b.anchor_top=1; bar_b.anchor_bottom=1; bar_b.grow_vertical=Control.GROW_DIRECTION_BEGIN; black=ColorRect.new(); black.color=Color(.008,.008,.011,0); root.add_child(black); full(black); black.mouse_filter=Control.MOUSE_FILTER_IGNORE; linel=label("",36,PAP); root.add_child(linel); place(linel,.5,.945,1720,110); linel.modulate.a=0; build_zone(); toastn=VBoxContainer.new(); root.add_child(toastn); place(toastn,.5,.655,900,200); toastn.alignment=BoxContainer.ALIGNMENT_END
func styles()->void:
	var e:=StyleBoxEmpty.new(); e.content_margin_left=34; e.content_margin_right=34; e.content_margin_top=7; e.content_margin_bottom=9; var b:=StyleBoxTexture.new(); b.texture=T("brush"); b.modulate_color=Color(RED.r,RED.g,RED.b,.92); b.content_margin_left=34; b.content_margin_right=34; b.content_margin_top=7; b.content_margin_bottom=9
	for s in ["normal","disabled","pressed","hover"]: th.set_stylebox(s,"Button",e)
	th.set_stylebox("focus","Button",b); th.set_color("font_color","Button",DIMC); th.set_color("font_focus_color","Button",Color(1,.96,.88)); th.set_color("font_hover_color","Button",Color(1,.96,.88)); th.set_color("font_pressed_color","Button",Color(1,1,1)); th.set_color("font_disabled_color","Button",Color(.42,.40,.37)); th.set_color("font_hover_pressed_color","Button",Color(1,1,1))
	var sl:=StyleBoxTexture.new(); sl.texture=T("barthin"); sl.modulate_color=Color(.35,.33,.30,.8); sl.content_margin_top=8; sl.content_margin_bottom=8; var sg:=StyleBoxTexture.new(); sg.texture=T("barthin"); sg.modulate_color=RED.lightened(.1); sg.content_margin_top=8; sg.content_margin_bottom=8; th.set_stylebox("slider","HSlider",sl); th.set_stylebox("grabber_area","HSlider",sg); th.set_stylebox("grabber_area_highlight","HSlider",sg); var gi:=T("lock"); for k in ["grabber","grabber_highlight","grabber_disabled"]: th.set_icon(k,"HSlider",gi)
	var se:=StyleBoxEmpty.new(); th.set_stylebox("focus","HSlider",se); th.set_stylebox("panel","ScrollContainer",se); var sb:=StyleBoxFlat.new(); sb.bg_color=Color(.5,.45,.4,.5); sb.set_corner_radius_all(3); sb.content_margin_left=5; for k in ["grabber","grabber_highlight","grabber_pressed"]: th.set_stylebox(k,"VScrollBar",sb)
	th.set_stylebox("scroll","VScrollBar",se)
# ---------- мелкие помощники
func full(c:Control)->void: c.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
func place(c:Control,ax:float,ay:float,w:float,h:float)->void: c.anchor_left=ax; c.anchor_right=ax; c.anchor_top=ay; c.anchor_bottom=ay; c.offset_left=-w/2; c.offset_right=w/2; c.offset_top=-h/2; c.offset_bottom=h/2
func corner(c:Control,ax:float,ay:float,x:float,y:float,w:float,h:float)->void: c.anchor_left=ax; c.anchor_right=ax; c.anchor_top=ay; c.anchor_bottom=ay; c.offset_left=x; c.offset_top=y; c.offset_right=x+w; c.offset_bottom=y+h
func img(n:String,p:Node,c:=Color.WHITE)->TextureRect: var t:=TextureRect.new(); t.texture=T(n); t.expand_mode=TextureRect.EXPAND_IGNORE_SIZE; t.stretch_mode=TextureRect.STRETCH_SCALE; t.mouse_filter=Control.MOUSE_FILTER_IGNORE; t.modulate=c; p.add_child(t); return t
func icon(n:String,p:Node,s:float,c:=PAP)->TextureRect: var t:=img(n,p,c); t.custom_minimum_size=Vector2(s,s); t.size=Vector2(s,s); t.stretch_mode=TextureRect.STRETCH_KEEP_ASPECT_CENTERED; return t
func label(t:String,s:int,c:=PAP,al:=HORIZONTAL_ALIGNMENT_CENTER,out:=true)->Label:
	var l:=Label.new(); l.text=t; l.add_theme_font_size_override("font_size",s); l.add_theme_color_override("font_color",c); l.horizontal_alignment=al; l.vertical_alignment=VERTICAL_ALIGNMENT_CENTER; l.autowrap_mode=TextServer.AUTOWRAP_WORD_SMART; l.mouse_filter=Control.MOUSE_FILTER_IGNORE
	if out: l.add_theme_color_override("font_shadow_color",Color(0,0,0,.75)); l.add_theme_constant_override("shadow_offset_x",0); l.add_theme_constant_override("shadow_offset_y",2); l.add_theme_constant_override("shadow_outline_size",7)
	return l
func btn(t:String,cb:Callable,s:=30)->Button:
	var b:=Button.new(); b.text=t; b.add_theme_font_size_override("font_size",s); b.alignment=HORIZONTAL_ALIGNMENT_LEFT; b.mouse_entered.connect(func(): if not b.disabled: b.grab_focus()); b.focus_entered.connect(func(): Snd.ui("ui_move",-14)); b.pressed.connect(func(): Snd.ui("ui_ok",-8); cb.call()); return b
func tw()->Tween: return create_tween().set_pause_mode(Tween.TWEEN_PAUSE_PROCESS)
# ---------- полосы и счётчики
func build_hud()->void:
	hudn=Control.new(); root.add_child(hudn); full(hudn); hudn.mouse_filter=Control.MOUSE_FILTER_IGNORE; hudn.modulate.a=0; hudn.draw.connect(draw_hud)
	var k1:=img("ink",hudn,Color(1,1,1,.82)); corner(k1,0,1,-90,-215,760,250); var k2:=img("ink",hudn,Color(1,1,1,.82)); corner(k2,1,1,-420,-225,520,260) # тушь под значками: на снегу иначе не видно
	var gi:=icon("gourd",hudn,64); corner(gi,0,1,66,-132,64,64); gl=label("3",34); hudn.add_child(gl); corner(gl,0,1,122,-108,60,50); wpi=icon("katana",hudn,84); corner(wpi,0,1,190,-144,84,84); wpl=label("",26,Color(.92,.88,.80),HORIZONTAL_ALIGNMENT_LEFT); hudn.add_child(wpl); corner(wpl,0,1,282,-112,420,40)
	var ei:=icon("echo",hudn,34,Color(.62,.82,1)); corner(ei,1,1,-250,-112,34,34); echol=label("0",34,PAP,HORIZONTAL_ALIGNMENT_RIGHT); hudn.add_child(echol); corner(echol,1,1,-220,-120,150,50); echog=label("",24,Color(.66,.85,1),HORIZONTAL_ALIGNMENT_RIGHT); hudn.add_child(echog); corner(echog,1,1,-270,-162,200,40); echog.modulate.a=0
	lockr=icon("lock",hudn,40,Color(1,.93,.82)); lockr.visible=false
	bossn=Control.new(); root.add_child(bossn); place(bossn,.5,.885,1080,120); bossn.modulate.a=0; bossn.mouse_filter=Control.MOUSE_FILTER_IGNORE; var k3:=img("ink",bossn,Color(1,1,1,.80)); corner(k3,0,0,-170,-60,1420,220); k3.show_behind_parent=true; bossl=label("",32,PAP,HORIZONTAL_ALIGNMENT_LEFT); bossn.add_child(bossl); corner(bossl,0,0,8,4,760,44); bdl=label("",28,Color(1,.86,.66),HORIZONTAL_ALIGNMENT_RIGHT); bossn.add_child(bdl); corner(bdl,1,0,-208,4,200,44); bossn.draw.connect(draw_boss)
	promptn=Control.new(); root.add_child(promptn); place(promptn,.5,.775,560,58); promptn.modulate.a=0; var pi:=img("brush2",promptn,Color(.03,.03,.035,.80)); full(pi); promptl=label("",27); promptn.add_child(promptl); full(promptl); promptn.mouse_filter=Control.MOUSE_FILTER_IGNORE
	hintn=Control.new(); root.add_child(hintn); place(hintn,.5,.155,1080,104); hintn.modulate.a=0; hintn.mouse_filter=Control.MOUSE_FILTER_IGNORE; var hi:=img("paper",hintn,Color(1,1,1,.95)); full(hi); hintl=label("",30,INK,HORIZONTAL_ALIGNMENT_CENTER,false); hintn.add_child(hintl); full(hintl); hintl.offset_left=46; hintl.offset_right=-46
func bar(c:CanvasItem,x:float,y:float,w:float,h:float,v:float,v2:float,col:Color,back:=Color(.02,.02,.025,.78))->void:
	var t:=T("bar"); c.draw_texture_rect(t,Rect2(x-5,y-4,w+10,h+8),false,back); var W:=t.get_width(); var H:=t.get_height()
	if v2>v: c.draw_texture_rect_region(t,Rect2(x,y,w*v2,h),Rect2(0,0,W*v2,H),Color(.93,.80,.55,.75))
	if v>0: c.draw_texture_rect_region(t,Rect2(x,y,w*v,h),Rect2(0,0,W*v,H),col)
func draw_hud()->void:
	if Game.me==null or Game.me.hero==null: return
	var h=Game.me.hero; var w=360.0*h.hpmax/100.0; w=minf(w,900); var sw:=minf(300.0*G.stmax()/100.0,800); bar(hudn,70,58,w,20,clampf(h.hp/h.hpmax,0,1),hpv,Color(.68,.085,.055).lerp(Color(1,.25,.15),lowt)); bar(hudn,70,90,sw,11,clampf(h.stam/G.stmax(),0,1),stv,Color(.56,.66,.44) if h.stam>0 else Color(.4,.3,.25))
func draw_boss()->void: if bs: bar(bossn,4,58,1072,18,clampf(bs.hp/bs.hpmax,0,1),bhv,Color(.62,.075,.05)); if phase_mark: bossn.draw_texture_rect(T("lock"),Rect2(4+1072*.52-9,56,18,24),false,PAP)
func refresh()->void:
	if gl==null: return
	gl.text=str(int(G.s.gourds)); wpi.texture=T(G.s.weapon); wpl.text=Lore.IT[G.s.weapon][0]+("  +%d"%G.s.up[G.s.weapon] if G.s.up[G.s.weapon]>0 else "")
func _process(dt:float)->void:
	var g=Game.me; if g==null: return
	if load_n: load_n.queue_redraw()
	bar_t.size.y=lerpf(bar_t.size.y,0,0)
	if g.hero and hudon:
		var h=g.hero; hpv=maxf(h.hp/h.hpmax,move_toward(hpv,h.hp/h.hpmax,dt*.35)); stv=maxf(maxf(0,h.stam)/G.stmax(),move_toward(stv,maxf(0,h.stam)/G.stmax(),dt*.9)); lowt=(.5+.5*sin(Time.get_ticks_msec()*.006)) if h.hp/h.hpmax<.28 else 0.0; echov=lerpf(echov,G.s.echo,1-exp(-dt*7)); echol.text=str(roundi(echov)); egt-=dt; echog.modulate.a=clampf(egt,0,1); if egt<=0: egain=0
		var L=h.lock; lockr.visible=L!=null and is_instance_valid(L) and not L.dead
		if lockr.visible: var c=g.cam.c; var p=L.chest(); lockr.visible=not c.is_position_behind(p); var q=c.unproject_position(p)*root.size/get_viewport().get_visible_rect().size; lockr.position=q-Vector2(20,20)
		hudn.queue_redraw()
	red_a=move_toward(red_a,.42 if g.hero and g.mode=="play" and g.hero.hp/g.hero.hpmax<.28 else 0.0,dt*.9); red.modulate.a=red_a
	if bs and is_instance_valid(bs):
		bossa=move_toward(bossa,1,dt*1.5); bhv=maxf(bs.hp/bs.hpmax,move_toward(bhv,bs.hp/bs.hpmax,dt*.18)); bossn.queue_redraw(); bd_t-=dt; bdl.modulate.a=clampf(bd_t,0,1)
		if bd_t<=0: bd=0
	else: bossa=move_toward(bossa,0,dt*.7)
	bossn.modulate.a=bossa if hudon else 0.0
	zonen.visible=modal.is_empty(); hint_t-=dt; hintn.modulate.a=move_toward(hintn.modulate.a,1.0 if hint_t>0 and hudon and modal.is_empty() else 0.0,dt*3)
	promptn.modulate.a=move_toward(promptn.modulate.a,1.0 if promptl.text!="" and hudon and modal.is_empty() else 0.0,dt*6)
	if sub_t>0 and not sayi: sub_t-=dt; subn.modulate.a=move_toward(subn.modulate.a,1.0 if sub_t>0 else 0.0,dt*3)
	elif not sayi: subn.modulate.a=move_toward(subn.modulate.a,0.0,dt*3)
func hud(on:bool)->void: hudon=on; tw().tween_property(hudn,"modulate:a",1.0 if on else 0.0,.5); refresh(); if on: echov=G.s.echo; hpv=1
func prompt(t:String)->void:
	if t!="": promptl.text="%s  —  %s"%[G.key("use"),t]
	else: promptl.text=""
func hint(k:String)->void:
	var s:String=Lore.HINT["pmove" if k=="move" and G.pad else k]
	for a in G.ACT: s=s.replace("{%s}"%a,G.key(a))
	hintl.text=s; hint_t=8.5; Snd.ui("paper",-10)
func hurt(_d:float)->void: red_a=.8
func echo_gain(n:int)->void: egain+=n; echog.text="+%d"%egain; egt=2.6
func boss(b:Boss)->void: 
	if b: bossl.text=b.title+"   "+b.d.sub; bhv=1; bs=b; phase_mark=b.kind!="guard"
	else: bs=null
func boss_hit(d:float)->void: bd+=d; bd_t=1.6; bdl.text=str(roundi(bd))
func boss_phase()->void: phase_mark=false
# ---------- подписи
func build_sub()->void:
	subn=Control.new(); root.add_child(subn); place(subn,.5,.845,1180,150); subn.modulate.a=0; subn.mouse_filter=Control.MOUSE_FILTER_IGNORE; var b:=img("ink",subn,Color(1,1,1,.72)); full(b); b.offset_left=-160; b.offset_right=160; b.offset_top=-30; b.offset_bottom=30; subn_=label("",24,Color(.88,.46,.34)); subn.add_child(subn_); corner(subn_,0,0,0,0,1180,36); subl=label("",34); subn.add_child(subl); corner(subl,0,0,40,38,1100,104)
func sub(n:String,t:String,d:=3.5)->void: 
	if sayi: return
	subn_.text=n; subl.text=t; subl.visible_ratio=1; sub_t=d
func say(n:String,t:String)->void:
	sayi=true; subn_.text=n; subl.text=t; subl.visible_ratio=0; subn.modulate.a=1; next_=false; var v:=0.0; await get_tree().process_frame; next_=false; hud_dim(true)
	while v<1.0 and not next_: v+=get_process_delta_time()*42.0/maxf(10,t.length()); subl.visible_ratio=v; await get_tree().process_frame
	subl.visible_ratio=1; next_=false
	while not next_: await get_tree().process_frame
	next_=false
func say_end()->void: sayi=false; sub_t=0; hud_dim(false)
func hud_dim(_v:bool)->void: promptl.text=""
func line(t:String)->void:
	var w:=tw(); w.tween_property(linel,"modulate:a",0.0,.35); w.tween_callback(func(): linel.text=t); if t!="": w.tween_property(linel,"modulate:a",1.0,.9)
func build_zone()->void: zonen=Control.new(); root.add_child(zonen); place(zonen,.5,.34,1500,260); zonen.modulate.a=0; zonen.mouse_filter=Control.MOUSE_FILTER_IGNORE; var b:=img("ink",zonen,Color(1,1,1,.55)); full(b); b.offset_top=-40; b.offset_bottom=40; var s:=img("stroke",zonen,Color(.72,.12,.08,.95)); corner(s,0,0,420,148,660,14); zonel=label("",62); zonel.autowrap_mode=TextServer.AUTOWRAP_OFF; zonen.add_child(zonel); corner(zonel,0,0,0,50,1500,96); zones=label("",28,DIMC); zonen.add_child(zones); corner(zones,0,0,0,166,1500,50)
func zone(a:String,b:String)->void: zonel.text=a; zones.text=b; Snd.ui("zone",-8); var w:=tw(); w.tween_property(zonen,"modulate:a",1.0,1.2); w.tween_interval(2.6); w.tween_property(zonen,"modulate:a",0.0,1.4)
func banner(t:String)->void: zone(t,""); Snd.ui("victory",0)
func toast(t:String)->void:
	var l:=label(t,27); toastn.add_child(l); l.modulate.a=0; if toastn.get_child_count()>3: toastn.get_child(0).queue_free()
	var w:=tw(); w.tween_property(l,"modulate:a",1.0,.3); w.tween_interval(3.0); w.tween_property(l,"modulate:a",0.0,.6); w.tween_callback(l.queue_free)
func found(i:String)->void:
	var c:=HBoxContainer.new(); c.alignment=BoxContainer.ALIGNMENT_CENTER; c.add_theme_constant_override("separation",18); icon(i,c,54,Color(1,.9,.72)); var l:=label(Lore.IT[i][0],30); l.autowrap_mode=TextServer.AUTOWRAP_OFF; c.add_child(l); toastn.add_child(c); c.modulate.a=0; var w:=tw(); w.tween_property(c,"modulate:a",1.0,.3); w.tween_interval(3.6); w.tween_property(c,"modulate:a",0.0,.6); w.tween_callback(c.queue_free)
func bars(on:bool)->void: var h:=118.0 if on else 0.0; var w:=tw().set_parallel(); w.tween_property(bar_t,"offset_bottom",h,.8).set_trans(Tween.TRANS_SINE); w.tween_property(bar_b,"offset_top",-h,.8).set_trans(Tween.TRANS_SINE)
func fade(v:float,d:float)->void:
	if d<=0: black.color.a=v; return
	var w:=tw(); w.tween_property(black,"color:a",v,d); await w.finished
func dim(v:float,d:float)->void: await fade(v,d)
# ---------- окна
func busy()->bool: return not modal.is_empty() or sayi
func loop_focus(c:Control)->void: # с последней строки вниз — на первую, и наоборот
	var L:=c.find_children("*","Control",true,false).filter(func(q): return (q is Button or q is HSlider) and q.focus_mode==Control.FOCUS_ALL)
	if L.size()>1: L[-1].focus_neighbor_bottom=L[-1].get_path_to(L[0]); L[0].focus_neighbor_top=L[0].get_path_to(L[-1])
func trap(c:Control,on:bool)->void: # нижнее окно не ловит ни стрелки, ни мышь
	c.focus_behavior_recursive=Control.FOCUS_BEHAVIOR_DISABLED if on else Control.FOCUS_BEHAVIOR_INHERITED; c.mouse_behavior_recursive=Control.MOUSE_BEHAVIOR_DISABLED if on else Control.MOUSE_BEHAVIOR_INHERITED; tw().tween_property(c,"modulate:a",0.0 if on else 1.0,.15)
func open(c:Control,focus:Control=null,pause_:=false)->void:
	if modal.size(): trap(modal[-1],true)
	root.add_child(c); full(c); modal.append(c); loop_focus(c); G.frozen=true; Input.mouse_mode=Input.MOUSE_MODE_VISIBLE; if pause_: get_tree().paused=true
	c.set_meta("pause",pause_); c.modulate.a=0; tw().tween_property(c,"modulate:a",1.0,.18); if focus: focus.grab_focus.call_deferred()
func close()->void:
	if modal.is_empty(): return
	var c:Control=modal.pop_back(); if c.has_meta("done"): (c.get_meta("done") as Callable).call()
	if c.get_meta("pause"): get_tree().paused=false
	c.queue_free(); if modal.size(): trap(modal[-1],false)
	if modal.is_empty(): 
		await get_tree().process_frame; if not modal.is_empty(): return
		G.frozen=false; if Game.me.mode=="play" and DisplayServer.get_name()!="headless": Input.mouse_mode=Input.MOUSE_MODE_CAPTURED
	else: var fo=modal[-1].get_meta("focus") if modal[-1].has_meta("focus") else null; if fo and is_instance_valid(fo): fo.grab_focus()
func remember()->void: var fo:=root.get_viewport().gui_get_focus_owner(); if fo and modal.size(): modal[-1].set_meta("focus",fo)
var bindw:=""; var bindb:Button
func _input(e:InputEvent)->void:
	if bindw!="": 
		var c:=G.code(e); if c=="" or (e is InputEventKey and not e.pressed) or (e is InputEventMouseButton and not e.pressed) or (e is InputEventJoypadButton and not e.pressed): return
		get_viewport().set_input_as_handled(); var i:=0 if c[0] in ["k","m"] else 1; if c!="kEscape": rebind(bindw,i,c)
		bindw=""; keys_fill(); return
	if Game.me and Game.me.cam and Game.me.cam.cine and Game.me.mode=="cut" and not Game.me.ended and (e.is_action_pressed("use") or e.is_action_pressed("dodge") or e.is_action_pressed("ui_accept")): Game.me.skip=true
	if sayi and modal.is_empty() and (e.is_action_pressed("use") or e.is_action_pressed("light") or e.is_action_pressed("ui_accept")): next_=true; get_viewport().set_input_as_handled(); return
	if modal.size() and e.is_action_pressed("ui_cancel") or modal.size() and e.is_action_pressed("pause"):
		get_viewport().set_input_as_handled(); if not modal[-1].has_meta("stay"): Snd.ui("ui_back",-8); close()
	elif modal.size() and modal[-1].has_meta("page") and (e.is_action_pressed("use") or e.is_action_pressed("ui_accept") or e.is_action_pressed("light")): get_viewport().set_input_as_handled(); Snd.ui("paper",-8); close()
func rebind(a:String,i:int,c:String)->void:
	for k in G.binds: if k!=a and G.binds[k][i]==c and not k in G.HIDDEN: G.binds[k][i]=G.binds[a][i]
	G.binds[a][i]=c; G.apply_binds(); G.save_cfg()
func shade(c:Control,a:=.72)->void: var r:=ColorRect.new(); r.color=Color(.01,.01,.014,a); c.add_child(r); full(r); r.mouse_filter=Control.MOUSE_FILTER_IGNORE; var v:=img("vign",c,Color(1,1,1,.8)); full(v)
func sheet(c:Control,w:float,h:float,ax:=.5,ay:=.5)->Control: var p:=Control.new(); c.add_child(p); place(p,ax,ay,w,h); var i:=img("paper",p); full(i); return p
func read(t:String,b:String)->void:
	var c:=Control.new(); shade(c,.45); var p:=sheet(c,860,470); var l:=label(t,40,Color(.45,.06,.04),HORIZONTAL_ALIGNMENT_CENTER,false); p.add_child(l); corner(l,0,0,60,40,740,60); var s:=img("stroke",p,Color(.10,.08,.07,.7)); corner(s,0,0,240,108,380,9); var x:=label(b,29,INK,HORIZONTAL_ALIGNMENT_CENTER,false); p.add_child(x); corner(x,0,0,80,128,700,250); var k:=label("%s — отложить"%G.key("use"),21,Color(.35,.31,.27),HORIZONTAL_ALIGNMENT_CENTER,false); p.add_child(k); corner(k,0,1,60,-74,740,36); c.set_meta("page",1); open(c)
func column(c:Control,x:float,y:float,w:float,h:float,sep:=2)->VBoxContainer: var v:=VBoxContainer.new(); c.add_child(v); v.position=Vector2(x,y); v.size=Vector2(w,h); v.add_theme_constant_override("separation",sep); return v
# главное меню
func main_menu()->void:
	hud(false); black.color.a=1; fade(0,2.0); var c:=Control.new(); var v:=img("vign",c,Color(1,1,1,.95)); full(v); var i:=img("ink",c,Color(1,1,1,.80)); corner(i,0,0,-260,-120,1300,1320); var t:=label("Безмолвный\nколокол",112,PAP,HORIZONTAL_ALIGNMENT_LEFT); c.add_child(t); corner(t,0,0,140,150,1000,300); var s:=img("stroke",c,Color(.74,.12,.08)); corner(s,0,0,140,462,560,16)
	var L:=column(c,118,540,620,420); var first:Button
	if G.has_save(): first=btn("Продолжить",func(): start_(func(): Game.me.continue_game()),36); L.add_child(first)
	var n:=btn("Новая дорога",fresh,36); L.add_child(n); if first==null: first=n
	L.add_child(btn("Настройки",func(): settings(),36)); L.add_child(btn("Выйти",func(): get_tree().quit(),36)); c.set_meta("stay",1); var cr:=label("Гора Канэяма. Лучше в наушниках.",22,DIMC,HORIZONTAL_ALIGNMENT_LEFT); c.add_child(cr); corner(cr,0,1,152,-90,800,40); open(c,first)
func fresh()->void:
	if G.has_save(): ask("Прежняя дорога сотрётся. Начать заново?",func(): start_(func(): Game.me.new_game()))
	else: start_(func(): Game.me.new_game())
func start_(f_:Callable)->void:
	if black.color.a>.5 and Game.me.mode!="menu": return
	Game.me.mode="wait"; await fade(1.0,1.1); while modal.size(): var c:Control=modal.pop_back(); c.queue_free()
	G.frozen=false; f_.call()
func ask(t:String,yes:Callable)->void:
	remember(); var c:=Control.new(); shade(c,.5); var p:=sheet(c,760,300); var l:=label(t,30,INK,HORIZONTAL_ALIGNMENT_CENTER,false); p.add_child(l); corner(l,0,0,60,40,640,110); var h:=HBoxContainer.new(); p.add_child(h); corner(h,0,1,60,-112,640,64); h.alignment=BoxContainer.ALIGNMENT_CENTER; h.add_theme_constant_override("separation",60); var n:=btn("Нет",func(): close()); var y:=btn("Да",func(): close(); yes.call()); for b in [n,y]: b.add_theme_color_override("font_color",INK); h.add_child(b)
	open(c,n,get_tree().paused)
func pause()->void:
	var c:=Control.new(); shade(c,.62); var t:=label("Передышка",64); c.add_child(t); place(t,.5,.26,900,90); var s:=img("stroke",c,Color(.74,.12,.08)); place(s,.5,.315,420,12); var L:=column(c,0,0,440,420); place(L,.5,.56,440,420); var b:=btn("Вернуться",func(): close()); L.add_child(b); L.add_child(btn("Котомка",func(): bag())); L.add_child(btn("Настройки",func(): settings())); L.add_child(btn("Уйти в меню",func(): ask("Выйти в меню? Дорога запомнит всё до последней жаровни.",func(): G.save(); get_tree().paused=false; get_tree().reload_current_scene()))); for q in L.get_children(): q.alignment=HORIZONTAL_ALIGNMENT_CENTER
	open(c,b,true)
# настройки
func settings()->void:
	remember(); var c:=Control.new(); shade(c,.84); var t:=label("Настройки",56); c.add_child(t); place(t,.5,.09,900,80); var L:=column(c,0,0,980,800,-7); place(L,.5,.535,980,800); var fst:Control
	for q in [["Громкость","vol",0.0,1.0],["Музыка","mus",0.0,1.0],["Звуки","sfx",0.0,1.0],["Чувствительность мыши","sens",.2,3.0],["Чувствительность стика","pads",.3,2.5],["Дрожание камеры","shake",0.0,1.5],["Яркость","bright",.6,1.6]]:
		var h:=row(L,q[0]); var s:=HSlider.new(); s.min_value=q[2]; s.max_value=q[3]; s.step=.05; s.value=G.cfg[q[1]]; s.custom_minimum_size=Vector2(420,38); s.size_flags_vertical=Control.SIZE_SHRINK_CENTER; h.add_child(s); var l:=h.get_child(0) as Label; s.focus_entered.connect(func(): mark(l,true)); s.focus_exited.connect(func(): mark(l,false)); s.mouse_entered.connect(s.grab_focus); s.value_changed.connect(func(v): G.cfg[q[1]]=v; G.apply_audio(); if Game.me.air: Game.me.air.bright=G.cfg.bright; Game.me.air.cur.h=0; G.save_cfg()); if fst==null: fst=s
	for q in [["Графика","gfx",["Быстрая","Сбалансированная","Красивая"],[0,1,2],func(): Game.me.gfx()],["Во весь экран","full",["Нет","Да"],[false,true],func(): G.apply_cfg()],["Вертикальная синхронизация","vsync",["Нет","Да"],[false,true],func(): G.apply_cfg()],["Переворот по вертикали","inv",["Нет","Да"],[false,true],func(): pass],["Подсказки","hints",["Нет","Да"],[false,true],func(): pass]]: opt(L,q)
	var b1:=btn("Управление",func(): keys()); L.add_child(b1); b1.alignment=HORIZONTAL_ALIGNMENT_CENTER; var b2:=btn("Назад",func(): close()); L.add_child(b2); b2.alignment=HORIZONTAL_ALIGNMENT_CENTER; open(c,fst,get_tree().paused)
func opt(L:Node,q:Array)->void:
	var h:=row(L,q[0]); var V:Array=q[3]; var i0:=0; for i in V.size(): if V[i]==G.cfg[q[1]] or (V[i] is int and int(G.cfg[q[1]])==V[i]): i0=i
	var b:=btn(q[2][i0],Callable()); b.pressed.disconnect(b.pressed.get_connections()[0].callable); b.set_meta("i",i0); b.pressed.connect(func(): Snd.ui("ui_ok",-8); var i:int=(b.get_meta("i")+1)%V.size(); b.set_meta("i",i); G.cfg[q[1]]=V[i]; b.text=q[2][i]; (q[4] as Callable).call(); G.save_cfg()); b.custom_minimum_size=Vector2(420,0); b.alignment=HORIZONTAL_ALIGNMENT_CENTER; h.add_child(b)
func mark(l:Label,on:bool)->void: ## выбранная строка настроек: тот же красный мазок, что у кнопок
	if on: var b:=(th.get_stylebox("focus","Button") as StyleBoxTexture).duplicate() as StyleBoxTexture; b.content_margin_left=0; b.expand_margin_left=22; l.add_theme_stylebox_override("normal",b); l.add_theme_color_override("font_color",Color(1,.96,.88))
	else: l.remove_theme_stylebox_override("normal"); l.add_theme_color_override("font_color",PAP)
func row(L:Node,t:String)->HBoxContainer: var h:=HBoxContainer.new(); L.add_child(h); var l:=label(t,27,PAP,HORIZONTAL_ALIGNMENT_LEFT); l.custom_minimum_size=Vector2(520,44); l.autowrap_mode=TextServer.AUTOWRAP_OFF; h.add_child(l); return h
var keyL:VBoxContainer
func keys_reset()->void:
	for k in G.ACT: G.binds[k]=[G.ACT[k][1],G.ACT[k][2]]
	G.apply_binds(); G.save_cfg(); keys_fill()
func keys()->void:
	remember(); var c:=Control.new(); shade(c,.88); var t:=label("Управление",56); c.add_child(t); place(t,.5,.08,900,80); var h:=label("Выбери действие и нажми новую клавишу или кнопку геймпада. Esc — отменить.",22,DIMC); c.add_child(h); place(h,.5,.135,1200,40); var sc:=ScrollContainer.new(); c.add_child(sc); place(sc,.5,.53,1240,780); sc.follow_focus=true; sc.horizontal_scroll_mode=ScrollContainer.SCROLL_MODE_DISABLED; keyL=VBoxContainer.new(); keyL.custom_minimum_size=Vector2(1210,0); sc.add_child(keyL); var d:=HBoxContainer.new(); c.add_child(d); place(d,.5,.945,900,60); d.alignment=BoxContainer.ALIGNMENT_CENTER; d.add_theme_constant_override("separation",50); d.add_child(btn("Вернуть как было",keys_reset)); var b:=btn("Назад",func(): close()); d.add_child(b); open(c,b,get_tree().paused); keys_fill()
func keys_fill()->void:
	if keyL==null or not is_instance_valid(keyL): return
	var at:=-1; for q in keyL.get_children(): if q.has_focus(): at=q.get_index()
	for q in keyL.get_children(): keyL.remove_child(q); q.queue_free()
	for k in G.ACT:
		if k in G.HIDDEN: continue
		var b:=btn("",func(): pass,25); keyL.add_child(b); b.custom_minimum_size=Vector2(1200,46); b.pressed.connect(func(): bindw=k; (b.get_child(1) as Label).text="нажми…"); var X:=0; for t in [G.ACT[k][0],G.bname(G.binds[k][0]),G.bname(G.binds[k][1])]: var l:=label(t,25,PAP if X==0 else Color(.95,.78,.60) if X==1 else Color(.68,.80,.90),HORIZONTAL_ALIGNMENT_LEFT); l.autowrap_mode=TextServer.AUTOWRAP_OFF; b.add_child(l); l.position=Vector2([34,560,900][X],4); l.size=Vector2(330 if X else 520,40); l.clip_text=true; X+=1
	if at>=0 and at<keyL.get_child_count(): keyL.get_child(at).grab_focus()
# котомка
func bag_pick(w:String,ok:bool)->void: if ok: Game.me.hero.equip(w); G.changed.emit(); close(); bag()
func bag()->void:
	remember(); var c:=Control.new(); shade(c,.80); var t:=label("Котомка",56); c.add_child(t); place(t,.5,.09,900,80); var p:=sheet(c,760,620,.70,.53); var ic:=icon("suzu",p,170,Color(.12,.10,.09)); corner(ic,.5,0,-85,50,170,170); var tt:=label("",36,Color(.45,.06,.04),HORIZONTAL_ALIGNMENT_CENTER,false); p.add_child(tt); corner(tt,0,0,50,232,660,56); var tx_:=label("",26,INK,HORIZONTAL_ALIGNMENT_CENTER,false); p.add_child(tx_); corner(tx_,0,0,70,296,620,270)
	var sc:=ScrollContainer.new(); c.add_child(sc); place(sc,.27,.53,760,700); sc.follow_focus=true; sc.horizontal_scroll_mode=ScrollContainer.SCROLL_MODE_DISABLED; var L:=VBoxContainer.new(); L.custom_minimum_size=Vector2(730,0); sc.add_child(L); var fst:Button
	var E:=[]; for w in G.s.weapons: E.append([w,Lore.IT[w],"+%d"%G.s.up[w] if G.s.up[w]>0 else "",true])
	E.append(["gourd",Lore.IT.gourd,"%d из %d"%[G.s.gourds,Game.me.gourd_max()],false]); for i in G.s.items: if not i in G.s.weapons: E.append([i,Lore.IT[i],"×%d"%(G.s.ore if i=="ore" else G.s.items[i]) if i in ["ore","seed"] else "",false])
	for n in G.s.notes: E.append(["note",Lore.NOTE[n],"",false])
	for q in E:
		var b:=btn(q[1][0]+("   "+q[2] if q[2]!="" else "")+("   • в руках" if q[3] and G.s.weapon==q[0] else ""),bag_pick.bind(q[0],q[3]),27); L.add_child(b); b.focus_entered.connect(func(): ic.texture=T(q[0]); tt.text=q[1][0]; tx_.text=q[1][1]); if fst==null: fst=b
	var k:=label("Оружие меняется здесь же.   Уровень %d   Жизнь %d   Дыхание %d   Сила ×%.2f"%[G.level(),G.hpmax(),G.stmax(),G.dmgk()],22,DIMC); c.add_child(k); place(k,.5,.94,1500,40); open(c,fst,true)
# жаровня
func rest_menu(id:String)->void:
	var c:=Control.new(); var i:=img("ink",c,Color(1,1,1,.85)); corner(i,0,0,-300,60,1200,1000); var t:=label(Game.me.braz[id].o.name,44,PAP,HORIZONTAL_ALIGNMENT_LEFT); c.add_child(t); corner(t,0,0,140,240,800,70); var s:=img("stroke",c,Color(.74,.12,.08)); corner(s,0,0,140,314,420,12); var L:=column(c,118,350,620,500); var b:=btn("Говорить с О-Рин",rest_talk.bind(c,id)); L.add_child(b); L.add_child(btn("Вплести отголоски",func(): level())); if G.s.lit.size()>1: L.add_child(btn("Идти по дыму к другой жаровне",func(): travel(id)))
	var e:=btn("Встать",func(): close()); L.add_child(e); c.set_meta("done",func(): if not c.has_meta("go"): Game.me.stand()); c.set_meta("focus",b); open(c,b)
func rest_talk(c:Control,id:String)->void: c.visible=false; modal.erase(c); await Game.me.talk_orin(id); modal.append(c); c.visible=true; b_focus(c)
func b_focus(c:Control)->void: var x=c.get_meta("focus"); if x and is_instance_valid(x): x.grab_focus()
func go_to(k:String)->void:
	modal[0].set_meta("go",1)
	while modal.size()>0: close()
	Game.me.travel(k)
func travel(id:String)->void:
	remember(); var c:=Control.new(); shade(c,.55); var t:=label("Куда тянется дым?",44); c.add_child(t); place(t,.5,.28,900,70); var L:=column(c,0,0,560,400); place(L,.5,.55,560,400); var fst:Button; 
	for k in ["b1","b2","b3","b4"]: if k in G.s.lit and k!=id: var b:=btn(Game.me.braz[k].o.name,go_to.bind(k)); L.add_child(b); if fst==null: fst=b
	L.add_child(btn("Остаться",func(): close())); open(c,fst)
func level()->void:
	remember(); var c:=Control.new(); shade(c,.55); var p:=sheet(c,860,560); var t:=label("",32,INK,HORIZONTAL_ALIGNMENT_CENTER,false); p.add_child(t); corner(t,0,0,40,36,780,60); var u:=label("",26,Color(.35,.08,.05),HORIZONTAL_ALIGNMENT_CENTER,false); p.add_child(u); corner(u,0,0,40,96,780,50); var L:=column(p,60,170,740,360,8); var B:={}
	var up:=func(): t.text="Память, уровень %d"%G.level(); u.text="Отголосков %d, нужно %d"%[G.s.echo,G.cost()]; B.hp.text="Жизнь    %d  →  %d"%[G.hpmax(),G.hpmax()+14]; B.st.text="Дыхание    %d  →  %d"%[G.stmax(),G.stmax()+6]; B.str.text="Сила    ×%.2f  →  ×%.2f"%[1.0+.075*G.s.lvl.str,1.075+.075*G.s.lvl.str]
	for k in ["hp","st","str"]: B[k]=btn("",func(): up.call() if Game.me.do_level(k) else no(u,"Отголосков не хватает: %d из %d"%[G.s.echo,G.cost()])); L.add_child(B[k]); B[k].add_theme_color_override("font_color",INK)
	var e:=btn("Довольно",func(): close()); e.add_theme_color_override("font_color",INK); L.add_child(e); up.call(); open(c,B.hp)
func no(u:Label,t:String)->void: Snd.ui("no_stam",-6); u.text=t
func smith_do(w:String,u:Label,up:Callable)->void:
	var r=Game.me.can_up(w); if r!="": no(u,r); return
	Game.me.do_up(w); u.text="Клинок запел иначе"; up.call()
func smith()->void:
	var c:=Control.new(); shade(c,.5); var p:=sheet(c,940,520); var t:=label("",30,INK,HORIZONTAL_ALIGNMENT_CENTER,false); p.add_child(t); corner(t,0,0,40,36,860,60); var u:=label("",25,Color(.45,.08,.05),HORIZONTAL_ALIGNMENT_CENTER,false); p.add_child(u); corner(u,0,0,40,92,860,46); var L:=column(p,60,150,820,340,8); var B:={}; var fst:Button
	var up:=func(): t.text="Тамахаганэ %d      Отголоски %d"%[G.s.ore,G.s.echo]; for w in B: var cc=Game.me.up_cost(w); B[w].text="%s  +%d"%[Lore.IT[w][0],G.s.up[w]]+("    сталь %d, отголоски %d"%[cc[0],cc[1]] if cc.size() else "    лучше не станет")
	for w in G.s.weapons: B[w]=btn("",smith_do.bind(w,u,up)); L.add_child(B[w]); B[w].add_theme_color_override("font_color",INK); if fst==null: fst=B[w]
	var e:=btn("Уйти",func(): close()); e.add_theme_color_override("font_color",INK); L.add_child(e); up.call(); open(c,fst)
# ---------- загрузка, смерть, титры
func loading(on:bool)->void:
	if on: load_n=Control.new(); root.add_child(load_n); full(load_n); var r:=ColorRect.new(); r.color=Color(.012,.012,.016); load_n.add_child(r); full(r); var t:=label("Безмолвный колокол",54); load_n.add_child(t); place(t,.5,.44,1200,90); var s:=Control.new(); load_n.add_child(s); place(s,.5,.52,520,14); load_n.draw.connect(func(): pass); s.draw.connect(func(): s.draw_texture_rect(T("stroke"),Rect2(0,0,520,14),false,Color(.25,.24,.23)); s.draw_texture_rect_region(T("stroke"),Rect2(0,0,520*load_v,14),Rect2(0,0,1024*load_v,28),Color(.74,.12,.08))); load_n.set_meta("s",s)
	elif load_n: var l:=load_n; load_n=null; var w:=tw(); w.tween_property(l,"modulate:a",0.0,.8); w.tween_callback(l.queue_free)
func loadp(v:float)->void: load_v=v; if load_n: load_n.get_meta("s").queue_redraw()
func death()->void:
	hud(false); var c:=Control.new(); root.add_child(c); full(c); c.modulate.a=0; var r:=ColorRect.new(); r.color=Color(.02,.01,.012,.62); c.add_child(r); full(r); var i:=img("ink",c,Color(1,1,1,1)); place(i,.5,.5,1700,620); var e:=img("enso",c,Color(.70,.09,.06,.9)); place(e,.5,.47,560,560); e.pivot_offset=Vector2(280,280); var t:=label(Lore.DEATH[int(G.s.deaths-1)%Lore.DEATH.size()],72); c.add_child(t); place(t,.5,.47,1300,110)
	var w:=tw(); w.tween_interval(1.1); w.tween_property(c,"modulate:a",1.0,1.3); w.parallel().tween_property(e,"rotation",.35,3.6); w.tween_interval(1.5); w.tween_property(black,"color:a",1.0,.9); await w.finished; c.queue_free()
func credits(k:String)->void:
	Snd.music("credits",1.0,-6); var c:=Control.new(); root.add_child(c); full(c); var s:=label("",34); c.add_child(s); place(s,.5,.5,1200,600)
	var m:=int(G.s.time/60); for q in ["Безмолвный колокол\n\n"+("Колокол ударил" if k=="bell" else "Колокол молчит"),"Дорога заняла %d мин.\nСмертей: %d.   Отголосков собрано: %d."%[m,G.s.deaths,G.s.echo_total],"Текстуры и растения: Poly Haven\nДвижения: набор KayKit\nГолоса: RHVoice\nШрифт: Yuji Syuku\nДвижок: Godot","Судзу, О-Рин, Гэндзо, Дзёкан,\nневеста и тот, кто остался","Спасибо, что поднялся."]:
		s.text=q; var w:=tw(); w.tween_property(s,"modulate:a",1.0,1.2).from(0.0); w.tween_interval(3.0); w.tween_property(s,"modulate:a",0.0,1.0); await w.finished
