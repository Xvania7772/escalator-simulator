class_name Nav
## Сетка проходимости 1 м: враги и бот обходят камни и стены.
static var g:AStarGrid2D; static var ox:=0; static var oz:=0
static func build(w:World)->void:
	ox=int(w.x0); oz=int(w.z0); g=AStarGrid2D.new(); var W:=int((w.nx-1)*w.S); var H:=int((w.ny-1)*w.S); g.region=Rect2i(0,0,W,H); g.diagonal_mode=AStarGrid2D.DIAGONAL_MODE_ONLY_IF_NO_OBSTACLES; g.default_estimate_heuristic=AStarGrid2D.HEURISTIC_OCTILE; g.update(); g.fill_solid_region(g.region,true)
	for y in H: for x in W: var s:=w.sdf(ox+x+.5,-(oz+y+.5)); if s>.40: g.set_point_solid(Vector2i(x,y),false); if s<1.1: g.set_point_weight_scale(Vector2i(x,y),1.8)
	for c in w.j.col:
		var top:float=(c[3]+c[5]) if c[0]=="c" else c[3]+c[6]*.5; var cx:float=c[1]; var cy:float=c[2]; var gr:=w.h(cx,-cy); if top<gr+.45 or (c[0]=="b" and c[3]-c[6]*.5>gr+2.0): continue
		var r:float=(c[4] if c[0]=="c" else Vector2(c[4],c[5]).length()*.5)+.36
		for y in range(floori(cy-r)-oz,ceili(cy+r)-oz+1): for x in range(floori(cx-r)-ox,ceili(cx+r)-ox+1):
			if not g.is_in_bounds(x,y): continue
			var p:=Vector2(ox+x+.5-cx,oz+y+.5-cy); var in_:=false
			if c[0]=="c": in_=p.length()<r
			else: var q:=p.rotated(-c[7]); in_=absf(q.x)<c[4]*.5+.36 and absf(q.y)<c[5]*.5+.36
			if in_: g.set_point_solid(Vector2i(x,y),true)
static func cell(p:Vector3)->Vector2i: return Vector2i(floori(p.x)-ox,floori(-p.z)-oz)
static func pos(c:Vector2i)->Vector3: var x:=ox+c.x+.5; var z:=-(oz+c.y+.5); return Vector3(x,World.me.h(x,z),z)
static func near(c:Vector2i)->Vector2i: # ближайшая свободная клетка
	if g.is_in_boundsv(c) and not g.is_point_solid(c): return c
	for r in range(1,8): for y in range(-r,r+1): for x in range(-r,r+1): if maxi(absi(x),absi(y))==r: var q:=c+Vector2i(x,y); if g.is_in_boundsv(q) and not g.is_point_solid(q): return q
	return c
static func line(a:Vector3,b:Vector3)->bool:
	var n:=int(Vector2(a.x-b.x,a.z-b.z).length()*2.5)+1
	for i in n+1: var c:=cell(a.lerp(b,float(i)/n)); if not g.is_in_boundsv(c) or g.is_point_solid(c): return false
	return true
static func path(a:Vector3,b:Vector3)->PackedVector3Array:
	var o:=PackedVector3Array(); if g==null: return o
	for c in g.get_id_path(near(cell(a)),near(cell(b)),true): o.append(pos(c))
	return o
static func solid(p:Vector3,r:float,v:bool)->void:
	if g==null: return
	for y in range(-int(r),int(r)+1): for x in range(-int(r),int(r)+1): var c:=cell(p)+Vector2i(x,y); if g.is_in_boundsv(c): g.set_point_solid(c,v)
