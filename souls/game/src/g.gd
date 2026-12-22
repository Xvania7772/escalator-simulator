extends Node
## Общее: запуск, ввод и его переназначение, настройки, сохранение.
signal changed
var args:={}; var game:Node; var frozen:=false; var pad:=false; var slot:="save"
# действие: [подпись, клавиша/мышь, геймпад]. Мышь: "m1"; ось: "a5+"; кнопка: "b0"
const ACT:={"fwd":["Вперёд","kW","a1-"],"back":["Назад","kS","a1+"],"left":["Влево","kA","a0-"],"right":["Вправо","kD","a0+"],"light":["Лёгкий удар","m1","b10"],"heavy":["Тяжёлый удар (держать — заряд)","kF","a5+"],"block":["Блок, вовремя — отражение","m2","b9"],"dodge":["Уклонение","kSpace","b1"],"sprint":["Бег","kShift","b7"],"lock":["Захват цели","kQ","b8"],"heal":["Выпить из тыквы","kR","b2"],"use":["Взаимодействие","kE","b0"],"weapon":["Сменить оружие","kTab","b14"],"bag":["Котомка","kI","b4"],"pause":["Пауза","kEscape","b6"],"lup":["Камера вверх","","a3-"],"ldown":["Камера вниз","","a3+"],"lleft":["Камера влево","","a2-"],"lright":["Камера вправо","","a2+"]}
const HIDDEN:=["lup","ldown","lleft","lright"]
var binds:={}
var cfg:={"vol":.8,"mus":.7,"sfx":.9,"sens":1.0,"pads":1.0,"inv":false,"shake":1.0,"gfx":2,"full":true,"bright":1.0,"vsync":true,"hints":true}
const NEW:={"lvl":{"hp":0,"st":0,"str":0},"echo":0,"lost":null,"at":"start","lit":[],"items":{},"taken":[],"weapon":"katana","weapons":["katana"],"up":{"katana":0,"naginata":0,"twin":0},"ore":0,"gourds":3,"deaths":0,"flags":{},"dead":[],"time":0.0,"notes":[],"echo_total":0,"ended":""}
var s:Dictionary=NEW.duplicate(true)
func _enter_tree()->void:
	for a in OS.get_cmdline_user_args(): var kv:=a.trim_prefix("--").split("=",true,1); args[kv[0]]=kv[1] if kv.size()>1 else "1"
	if args.has("slot"): slot=args.slot
	process_mode=Node.PROCESS_MODE_ALWAYS; load_cfg(); for k in ACT: if not binds.has(k): binds[k]=[ACT[k][1],ACT[k][2]]
	apply_binds()
func _init()->void: ## в сборке модели и текстуры лежат рядом с игрой в отдельных файлах
	if OS.has_feature("editor") and not OS.has_feature("template"):
		if FileAccess.file_exists("res://models/hero.json"): return
	var d:=OS.get_executable_path().get_base_dir(); var no:=[]
	for a in OS.get_cmdline_user_args(): if a.begins_with("--packs="): d=a.trim_prefix("--packs=")
	for i in range(1,4):
		var f:="dannye%d.pck"%i
		if not ProjectSettings.load_resource_pack(d.path_join(f)): no.append(f)
	if no.size(): OS.alert("Рядом с игрой нет файлов: %s.\nРаспакуй все три архива в одну и ту же папку."%", ".join(no),"Безмолвный колокол"); OS.kill(OS.get_process_id())
func _ready()->void:
	if args.has("prof"): add_child((load("res://dev/prof.gd") as GDScript).new())
	if args.has("bot") and ResourceLoader.exists("res://dev/bot.gd"): add_child((load("res://dev/bot.gd") as GDScript).new())
func _input(e:InputEvent)->void:
	if e is InputEventKey or e is InputEventMouseButton or (e is InputEventMouseMotion and e.relative.length()>2): pad=false
	elif e is InputEventJoypadButton or (e is InputEventJoypadMotion and absf(e.axis_value)>.5): pad=true
static func ev(c:String)->InputEvent:
	if c=="": return null
	match c[0]:
		"k": var k:=InputEventKey.new(); k.physical_keycode=OS.find_keycode_from_string(c.substr(1)); return k
		"m": var m:=InputEventMouseButton.new(); m.button_index=int(c.substr(1)) as MouseButton; return m
		"b": var b:=InputEventJoypadButton.new(); b.button_index=int(c.substr(1)) as JoyButton; return b
		"a": var a:=InputEventJoypadMotion.new(); a.axis=int(c.substr(1,c.length()-2)) as JoyAxis; a.axis_value=1.0 if c.ends_with("+") else -1.0; return a
	return null
static func code(e:InputEvent)->String:
	if e is InputEventKey: return "k"+OS.get_keycode_string(e.physical_keycode if e.physical_keycode else e.keycode)
	if e is InputEventMouseButton: return "m%d"%e.button_index
	if e is InputEventJoypadButton: return "b%d"%e.button_index
	if e is InputEventJoypadMotion and absf(e.axis_value)>.6: return "a%d%s"%[e.axis,"+" if e.axis_value>0 else "-"]
	return ""
func apply_binds()->void:
	for k in ACT:
		if not InputMap.has_action(k): InputMap.add_action(k,.35)
		InputMap.action_erase_events(k)
		for c in binds[k]:
			var e:=ev(c)
			if e: e.device=-1; InputMap.action_add_event(k,e)
const KN:={"Space":"Пробел","Escape":"Esc","Up":"Стрелка вверх","Down":"Стрелка вниз","Left":"Стрелка влево","Right":"Стрелка вправо","CapsLock":"Caps Lock"}
static func bname(c:String)->String:
	if c=="": return "—"
	match c[0]:
		"k": var n:=c.substr(1); return KN.get(n,n)
		"m": return {"1":"Левая кнопка мыши","2":"Правая кнопка мыши","3":"Колесо мыши","4":"Колесо вверх","5":"Колесо вниз","8":"Боковая кнопка 1","9":"Боковая кнопка 2"}.get(c.substr(1),"Кнопка мыши "+c.substr(1))
		"b": return {"0":"A","1":"B","2":"X","3":"Y","4":"Обзор","6":"Меню","7":"Левый стик (нажать)","8":"Правый стик (нажать)","9":"LB","10":"RB","11":"Крестовина вверх","12":"Крестовина вниз","13":"Крестовина влево","14":"Крестовина вправо"}.get(c.substr(1),"Кнопка "+c.substr(1))
		"a": return {"a0-":"Левый стик влево","a0+":"Левый стик вправо","a1-":"Левый стик вверх","a1+":"Левый стик вниз","a2-":"Правый стик влево","a2+":"Правый стик вправо","a3-":"Правый стик вверх","a3+":"Правый стик вниз","a4+":"LT","a5+":"RT"}.get(c,c)
	return c
const SHORT:={"Левая кнопка мыши":"ЛКМ","Правая кнопка мыши":"ПКМ","Колесо мыши":"СКМ"}
func key(a:String)->String: var n:=bname(binds[a][1 if pad else 0]); return SHORT.get(n,n)
# ---------- настройки
func load_cfg()->void:
	if FileAccess.file_exists("user://settings.json"):
		var j=JSON.parse_string(FileAccess.get_file_as_string("user://settings.json"))
		if j is Dictionary: cfg.merge(j.get("cfg",{}),true); binds=j.get("binds",{})
func save_cfg()->void: var f:=FileAccess.open("user://settings.json",FileAccess.WRITE); f.store_string(JSON.stringify({"cfg":cfg,"binds":binds}))
func apply_audio()->void:
	for q in [["Master","vol"],["Music","mus"],["Sfx","sfx"]]: var i:=AudioServer.get_bus_index(q[0]); if i>=0: AudioServer.set_bus_volume_db(i,linear_to_db(maxf(.0001,cfg[q[1]]))); AudioServer.set_bus_mute(i,cfg[q[1]]<.01)
func apply_cfg()->void:
	apply_audio()
	if DisplayServer.get_name()!="headless" and not args.has("win"): DisplayServer.window_set_mode(DisplayServer.WINDOW_MODE_FULLSCREEN if cfg.full else DisplayServer.WINDOW_MODE_WINDOWED); DisplayServer.window_set_vsync_mode(DisplayServer.VSYNC_ENABLED if cfg.vsync else DisplayServer.VSYNC_DISABLED)
# ---------- сохранение
func path()->String: return "user://%s.json"%slot
func has_save()->bool: return FileAccess.file_exists(path())
func save()->void: var f:=FileAccess.open(path()+".tmp",FileAccess.WRITE); f.store_string(JSON.stringify(s)); f.close(); DirAccess.rename_absolute(ProjectSettings.globalize_path(path()+".tmp"),ProjectSettings.globalize_path(path()))
func load_save()->bool:
	if not has_save(): return false
	var js:=JSON.new(); if js.parse(FileAccess.get_file_as_string(path()))!=OK or not js.data is Dictionary: return false
	var j:Dictionary=js.data
	s=NEW.duplicate(true); s.merge(j,true); return true
func reset()->void: s=NEW.duplicate(true)
func flag(k:String)->bool: return s.flags.get(k,false)
func setf(k:String,v:=true)->void: s.flags[k]=v
func hpmax()->float: return 100.0+14.0*s.lvl.hp
func stmax()->float: return 100.0+6.0*s.lvl.st
func dmgk()->float: return (1.0+.075*s.lvl.str)*(1.0+.16*s.up[s.weapon])
func level()->int: return int(1+s.lvl.hp+s.lvl.st+s.lvl.str)
func cost()->int: return int(80+34*(level()-1)+6*pow(level()-1,2))
