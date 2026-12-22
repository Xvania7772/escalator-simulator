extends Node
## Замер: сколько миллисекунд на кадр уходит в деревне. --bot=… не нужен: сцена запускается с --prof
var t0:=0
func _ready()->void:
	await get_tree().create_timer(2.0).timeout
	var g:=Game.me
	for m in ["всё","без пружин","без врагов вовсе"]:
		if m=="без пружин": 
			for r in g.find_children("Springs","",true,false): r.active=false
		if m=="без врагов вовсе": 
			for f in g.foes.values(): f.set_physics_process(false)
		await get_tree().physics_frame; var a:=Time.get_ticks_usec()
		for i in 180: await get_tree().physics_frame
		print("ПРОФ ",m,": ",(Time.get_ticks_usec()-a)/180000.0," мс на кадр; физика ",Performance.get_monitor(Performance.TIME_PHYSICS_PROCESS)*1000.0," процесс ",Performance.get_monitor(Performance.TIME_PROCESS)*1000.0)
	get_tree().quit()
