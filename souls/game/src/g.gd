extends Node
var args:={}
func _enter_tree()->void:
	for a in OS.get_cmdline_user_args(): var kv:=a.trim_prefix("--").split("=",true,1); args[kv[0]]=kv[1] if kv.size()>1 else "1"
