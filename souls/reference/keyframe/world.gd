class_name World
const STONE := """
shader_type spatial;
uniform sampler2D alb:source_color,repeat_enable,filter_linear_mipmap_anisotropic; uniform sampler2D nrm:hint_normal,repeat_enable,filter_linear_mipmap_anisotropic; uniform sampler2D arm:repeat_enable,filter_linear_mipmap_anisotropic;
uniform sampler2D moss:source_color,repeat_enable,filter_linear_mipmap_anisotropic; uniform float scale=.7; uniform vec3 tint:source_color=vec3(1.0); uniform float moss_amt=.5; uniform float wet=.5;
varying vec3 wp; varying vec3 wn;
float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){return vn(p)*.5+vn(p*2.1)*.25+vn(p*4.3)*.15+vn(p*9.1)*.1;}
void vertex(){ wp=(MODEL_MATRIX*vec4(VERTEX,1.0)).xyz; wn=normalize((MODEL_MATRIX*vec4(NORMAL,0.0)).xyz); }
vec3 tri(sampler2D s,vec3 b){return texture(s,wp.zy*scale).rgb*b.x+texture(s,wp.xz*scale).rgb*b.y+texture(s,wp.xy*scale).rgb*b.z;}
void fragment(){ vec3 b=pow(abs(wn),vec3(5.0)); b/=b.x+b.y+b.z; vec3 a=tri(alb,b)*tint; vec3 ar=tri(arm,b);
	vec3 nx=texture(nrm,wp.zy*scale).rgb*2.0-1.0, ny=texture(nrm,wp.xz*scale).rgb*2.0-1.0, nzz=texture(nrm,wp.xy*scale).rgb*2.0-1.0;
	vec3 N=normalize(wn*.0+vec3(0,nx.y,nx.x)*b.x+vec3(ny.x,0,-ny.y)*b.y+vec3(nzz.x,nzz.y,0)*b.z+wn*1.1);
	float f=fbm(wp.xz*1.7+wp.y*.8); float side=smoothstep(.7,1.6,abs(wp.x)); float mm=smoothstep(.62-.30*side,.78-.25*side,f+.35*N.y*moss_amt-.18)*moss_amt*1.6; mm=clamp(mm*(.4+ar.g),0.0,1.0);
	vec3 mo=texture(moss,wp.xz*1.3+wp.y*.7).rgb*vec3(.55,.80,.30); a=mix(a,mo,mm);
	float pud=smoothstep(.52,.64,fbm(wp.xz*.9+7.0))*smoothstep(.85,.98,wn.y)*wet; a*=mix(1.0,.55,wet*.6+pud*.4);
	ALBEDO=a; ROUGHNESS=mix(mix(ar.g,.42,wet*.7),.06,pud*(1.0-mm)); ROUGHNESS=mix(ROUGHNESS,.95,mm); SPECULAR=.5; AO=ar.r; NORMAL=normalize((VIEW_MATRIX*vec4(mix(N,wn,pud*.85),0.0)).xyz); }
"""
const PAINT := """
shader_type spatial;
uniform sampler2D alb:source_color,repeat_enable,filter_linear_mipmap_anisotropic; uniform sampler2D nrm:hint_normal,repeat_enable,filter_linear_mipmap_anisotropic; uniform vec3 paint:source_color; uniform float wear=.5;
varying vec3 wp; varying float ly; varying vec3 wn;
float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
void vertex(){ wp=(MODEL_MATRIX*vec4(VERTEX,1.0)).xyz; ly=VERTEX.y; wn=normalize((MODEL_MATRIX*vec4(NORMAL,0.0)).xyz); }
void fragment(){ vec2 uv=UV*vec2(.9,.6); vec3 w=texture(alb,uv).rgb; vec3 nn=texture(nrm,uv).rgb; vec2 s=vec2(UV.x*26.0,UV.y*2.6)+wp.xz; float n=vn(s)*.45+vn(s*2.7)*.3+vn(UV*9.0+wp.zx)*.35;
	float low=smoothstep(1.6,.2,ly)*.22; float m=smoothstep(wear-.05,wear+.04,n-low+.12*dot(w,vec3(.33))); float gr=vn(UV*vec2(40.0,3.0));
	vec3 p=paint*(.62+.5*vn(UV*4.0+wp.x)+.2*gr); vec3 bare=w*vec3(.36,.31,.27); vec3 a=mix(bare,p,m); a=mix(a,vec3(.03,.045,.018),smoothstep(.75,.0,ly)*vn(UV*8.0)*.8);
	ALBEDO=a; NORMAL_MAP=nn; NORMAL_MAP_DEPTH=mix(1.4,.55,m); ROUGHNESS=mix(.92,.44+.25*gr,m); SPECULAR=.45; }
"""
const LEAF := """
shader_type spatial; render_mode cull_disabled;
uniform float sway=0.0; varying vec3 c;
void vertex(){ c=INSTANCE_CUSTOM.rgb; VERTEX+=sway*vec3(sin(TIME*2.0+INSTANCE_CUSTOM.a*40.0),cos(TIME*1.6+INSTANCE_CUSTOM.a*30.0),0.0)*.01; }
void fragment(){ ALBEDO=c; ROUGHNESS=.6; SPECULAR=.35; BACKLIGHT=c*1.3; }
"""
static func t(p:String)->Texture2D: return load("res://ph/tex/"+p+".jpg")
static func sh(code:String,p:Dictionary)->ShaderMaterial:
	var s:=Shader.new(); s.code=code; var m:=ShaderMaterial.new(); m.shader=s
	for k in p: m.set_shader_parameter(k,p[k])
	return m
static func stone(tex:String,sc:float,tint:Color,moss:float,wet:float)->ShaderMaterial:
	return sh(STONE,{"alb":t(tex+"_Diffuse"),"nrm":t(tex+"_nor_gl"),"arm":t(tex+"_arm"),"moss":t("forest_ground_04_Diffuse"),"scale":sc,"tint":tint,"moss_amt":moss,"wet":wet})
static func paint(c:Color,wear:float)->ShaderMaterial: return sh(PAINT,{"alb":t("weathered_peeling_timber_Diffuse"),"nrm":t("weathered_peeling_timber_nor_gl"),"paint":c,"wear":wear})
static func mats()->Dictionary:
	var d:={}
	d["stone"]=stone("rock_pitted_mossy",.8,Color(.72,.74,.78),.55,.25); d["stair"]=stone("rock_pitted_mossy",.55,Color(.50,.57,.68),.6,.9)
	d["ground"]=stone("forest_leaves_03",.42,Color(.42,.36,.33),.45,.05)
	d["torii_red"]=paint(Color(.44,.040,.018),.40); d["torii_black"]=paint(Color(.022,.021,.022),.30); d["wood_dark"]=paint(Color(.05,.03,.02),.5)
	d["roof"]=paint(Color(.03,.034,.04),.2)
	var b:=Mats.pbr("japanese_cedar_bark",Color(.62,.55,.52),.55); b.normal_scale=1.6; d["bark"]=b; d["twig"]=Mats.pbr("japanese_cedar_bark",Color(.28,.24,.23),1.0)
	d["rope"]=Mats.cloth("reed_roof_04",Color(.60,.50,.36),1.0,0,.5,.5,.2)
	var p:=StandardMaterial3D.new(); p.albedo_color=Color(.80,.78,.72); p.cull_mode=BaseMaterial3D.CULL_DISABLED; p.backlight_enabled=true; p.backlight=Color(.5,.5,.48); p.roughness=.9; d["paper"]=p
	var g:=StandardMaterial3D.new(); g.albedo_color=Color(1,.6,.25); g.emission_enabled=true; g.emission=Color(1,.42,.10); g.emission_energy_multiplier=2.4; d["glow"]=g
	d["plaque_gold"]=Mats.pbr("rusty_metal_02",Color(.30,.20,.09),1.2,.8,.8); d["bronze"]=Mats.pbr("rusty_metal_02",Color(.25,.32,.28),.6,.8,.7)
	return d
