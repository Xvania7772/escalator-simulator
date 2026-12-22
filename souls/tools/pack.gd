extends SceneTree
func _init()->void:
	var w:=OS.get_cmdline_user_args()[0]
	for i in range(1,4):
		var p:=PCKPacker.new(); assert(p.pck_start("%s/dannye%d.pck"%[w,i])==OK)
		var n:=0
		for l in FileAccess.get_file_as_string("%s/list%d.txt"%[w,i]).split("\n",false): var a:=l.split("\t"); assert(p.add_file(a[0],a[1])==OK); n+=1
		assert(p.flush()==OK); print("dannye",i," файлов ",n)
	quit()
