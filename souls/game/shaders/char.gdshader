shader_type spatial;
render_mode cull_disabled, diffuse_burley;
#include "res://shaders/lib.gdshaderinc"
uniform sampler2D alb:source_color,repeat_enable,filter_linear_mipmap_anisotropic; uniform sampler2D nrm:hint_normal,repeat_enable,filter_linear_mipmap_anisotropic; uniform sampler2D arm:repeat_enable,filter_linear_mipmap_anisotropic;
uniform vec3 tint:source_color=vec3(1.0); uniform vec3 edge:source_color=vec3(.5); uniform float edge_amt=0.0; uniform float scale=1.0; uniform float nstr=1.0; uniform float keep=.35; uniform float gain=2.0;
uniform float dirt=.5; uniform vec3 dirt_col:source_color=vec3(.16,.13,.10); uniform float back=.2; uniform float metal=0.0; uniform float rough=1.0; uniform float vary=.25; uniform float flex=1.0; uniform float scratch=0.0; uniform float sheen=0.0; uniform float spec=.4;
uniform float pattern=0.0; uniform sampler2D pat:repeat_enable,filter_linear_mipmap_anisotropic,hint_default_black; uniform vec3 pattern_col:source_color=vec3(.5,.1,.1);
instance uniform float dissolve:instance_index(0)=0.0; instance uniform vec4 flash:instance_index(1)=vec4(0.0); instance uniform float blood:instance_index(2)=0.0; instance uniform float ghost:instance_index(5)=0.0;
varying vec3 op; varying vec3 wn;
void vertex(){ op=VERTEX; float w=COLOR.b*flex; float t=TIME*(1.2+wind.w); vec3 p=(MODEL_MATRIX*vec4(VERTEX,1.0)).xyz; vec3 o=vec3(wind.x,0.0,wind.y)*wind.z*(.35+.35*sin(t*1.7+p.y*5.0+COLOR.a*6.0)+.2*sin(t*4.3+p.x*9.0+p.z*7.0)); o.y+=.25*sin(t*3.1+p.x*6.0+COLOR.a*9.0)*wind.z;
	VERTEX+=(inverse(MODEL_MATRIX)*vec4(o*w*.12,0.0)).xyz; wn=normalize((MODEL_MATRIX*vec4(NORMAL,0.0)).xyz); }
void fragment(){ vec2 uv=UV*scale; vec3 a=texture(alb,uv).rgb; vec3 r=texture(arm,uv).rgb; float l=dot(a,vec3(.33)); a=mix(vec3(l),a,keep)*gain*tint;
	float n=fbm(UV*7.0+COLOR.a*13.0), n2=vn(UV*43.0+COLOR.a*5.0); float ao=COLOR.r;
	a*=1.0+vary*(COLOR.a-.5)*2.0; a*=mix(1.0,.55+.9*n,.6);
	if(pattern>0.0){ float pt=texture(pat,UV*pattern).r; a=mix(a,pattern_col*(.55+.9*n),pt*smoothstep(.75,.45,n2*.6+n*.4)*.9); }
	float d=clamp(dirt*(smoothstep(.75,.25,ao)*.9+smoothstep(.75,.0,op.y)*(.25+.8*n)+smoothstep(.62,.85,n)*.5),0.0,1.0); a=mix(a,dirt_col*(.35+.6*n),d*.85);
	float sc=scratch*smoothstep(.80,.92,vn(vec2(UV.x*19.0+UV.y*6.0,UV.y*210.0)))*smoothstep(.45,.7,n);
	float e=clamp(edge_amt*smoothstep(.16,.55,COLOR.g+.25*(n2-.5))+sc,0.0,1.0); a=mix(a,edge*(.6+.7*n2),e);
	float wet=wetness*(.5+.5*smoothstep(.3,.7,n)); a*=mix(1.0,.55,wet*(1.0-metal));
	float bl=blood*smoothstep(.66-.35*blood,.74-.35*blood,fbm(UV*5.0+3.7+COLOR.a)); a=mix(a,vec3(.10,.004,.003),bl);
	float sn=snowat((INV_VIEW_MATRIX*vec4(VERTEX,1.0)).y,.5)*smoothstep(.60,1.02,wn.y+.30*(n-.5))*smoothstep(.3,.8,ao)*.72; a=mix(a,vec3(.78,.82,.9),sn);
	a*=mix(.35,1.0,ao);
	float ds=dissolve>0.0?vn(op.xy*22.0)*.6+vn(op.zy*9.0)*.4:1.0; if(ds<dissolve*1.08) discard; float eg=dissolve>0.0?smoothstep(dissolve*1.08+.09,dissolve*1.08,ds):0.0;
	ALBEDO=a; NORMAL_MAP=texture(nrm,uv).rgb; NORMAL_MAP_DEPTH=nstr*(1.0-.6*sn); METALLIC=mix(metal,mix(metal,1.0,step(.01,edge_amt)),e)*(1.0-d*.7)*(1.0-sn);
	ROUGHNESS=clamp(mix(mix(mix(r.g*rough,.42,e*.7),.92,d*.7),mix(.56,.26,metal),wet*.75)*(1.0-.35*bl),.05,1.0); SPECULAR=mix(spec,.16,wet); AO=ao; AO_LIGHT_AFFECT=.45; BACKLIGHT=tint*back*ao;
	if(sheen>0.0){ RIM=sheen; RIM_TINT=.6; }
	EMISSION=vec3(1.0,.34,.07)*eg*7.0+flash.rgb*flash.a*(.25+pow(1.0-clamp(dot(NORMAL,VIEW),0.0,1.0),2.0)); 
	if(ghost>0.0){ float ig=fract(52.9829189*fract(dot(FRAGCOORD.xy,vec2(.06711056,.00583715)))); if(ig<ghost*(.18+.82*smoothstep(.55,.0,op.y))) discard; ALBEDO=mix(ALBEDO,vec3(dot(ALBEDO,vec3(.33)))*vec3(.75,.9,1.15),ghost*.45); EMISSION+=ghost*(vec3(.10,.17,.30)*.35+vec3(.35,.55,.95)*1.3*pow(max(1.0-abs(dot(NORMAL,VIEW)),0.001),2.5)); } }
