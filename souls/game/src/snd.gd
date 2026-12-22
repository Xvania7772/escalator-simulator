class_name Snd
## Звуки: имя -> варианты файлов имя_0, имя_1… Музыка и фон слоями с плавным переходом.
static var root:Node; static var pool:={}; static var miss:={}; static var last:={}; static var mus:={}; static var cur:=""; static var amb:={}; static var log_:=[]
static func setup(n:Node)->void:
	root=n; mus.clear(); amb.clear(); cur="" # сцена могла смениться: старые проигрыватели уже удалены
	for b in ["Music","Sfx"]:
		if AudioServer.get_bus_index(b)<0: AudioServer.add_bus(); AudioServer.set_bus_name(AudioServer.bus_count-1,b); AudioServer.set_bus_send(AudioServer.bus_count-1,"Master")
	if AudioServer.get_bus_effect_count(AudioServer.get_bus_index("Sfx"))==0:
		var r:=AudioEffectReverb.new(); r.room_size=.55; r.damping=.6; r.wet=.10; r.dry=1.0; AudioServer.add_bus_effect(AudioServer.get_bus_index("Sfx"),r); var l:=AudioEffectHardLimiter.new(); l.ceiling_db=-.5; AudioServer.add_bus_effect(0,l)
	G.apply_cfg()
static func pick(n:String)->AudioStream:
	if not pool.has(n):
		var L:=[]; 
		if ResourceLoader.exists("res://snd/%s.ogg"%n): L.append(load("res://snd/%s.ogg"%n))
		var i:=0
		while ResourceLoader.exists("res://snd/%s_%d.ogg"%[n,i]): L.append(load("res://snd/%s_%d.ogg"%[n,i])); i+=1
		if L.is_empty() and not miss.has(n): miss[n]=1; push_warning("нет звука "+n)
		pool[n]=L
	var P:Array=pool[n]; if P.is_empty(): return null
	var k:=randi()%P.size(); if P.size()>1 and k==last.get(n,-1): k=(k+1)%P.size()
	last[n]=k; return P[k]
static func at(n:String,p:Vector3,db:=0.0,low:=1.0)->void:
	if root==null or n=="none": return
	var s:=pick(n); if s==null or DisplayServer.get_name()=="headless": return
	var a:=AudioStreamPlayer3D.new(); a.stream=s; a.bus="Sfx"; a.volume_db=db; a.pitch_scale=randf_range(.93,1.07)/clampf(low,.7,1.5); a.unit_size=6.0; a.max_distance=60; a.attenuation_filter_cutoff_hz=9000; root.add_child(a); a.global_position=p; a.play(); a.finished.connect(a.queue_free)
static func ui(n:String,db:=0.0,pitch:=1.0)->void:
	if root==null: return
	var s:=pick(n); if s==null or DisplayServer.get_name()=="headless": return
	var a:=AudioStreamPlayer.new(); a.stream=s; a.bus="Sfx"; a.volume_db=db; a.pitch_scale=pitch; root.add_child(a); a.play(); a.finished.connect(a.queue_free)
static func music(n:String,fade:=2.0,db:=-6.0)->void:
	if n==cur or root==null: return
	cur=n
	if DisplayServer.get_name()=="headless": return
	for k in mus: var a:AudioStreamPlayer=mus[k]; var tw:=a.create_tween(); tw.tween_property(a,"volume_db",-60.0,fade); tw.tween_callback(a.queue_free)
	mus.clear(); if n=="": return
	var s:=pick("mus_"+n); if s==null: return
	var p:=AudioStreamPlayer.new(); p.stream=s; p.bus="Music"; p.volume_db=-50; p.process_mode=Node.PROCESS_MODE_ALWAYS; root.add_child(p); p.play(); p.create_tween().tween_property(p,"volume_db",db,fade*.7); mus[n]=p
static func ambient(w:Dictionary)->void: # имя -> громкость 0..1
	if root==null or DisplayServer.get_name()=="headless": return
	for k in w:
		if not amb.has(k):
			var s:=pick("amb_"+k); if s==null: amb[k]=null
			else: var p:=AudioStreamPlayer.new(); p.stream=s; p.bus="Sfx"; p.volume_db=-60; root.add_child(p); p.play(randf()*s.get_length()*.9); amb[k]=p
	for k in amb: if amb[k]: amb[k].volume_db=lerpf(amb[k].volume_db,linear_to_db(maxf(.001,w.get(k,0.0)))-4.0,.05)
