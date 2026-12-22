#include "res://shaders/lib.gdshaderinc"
uniform sampler2D alb:source_color,repeat_enable,filter_linear_mipmap_anisotropic; uniform sampler2D nrm:hint_normal,repeat_enable,filter_linear_mipmap_anisotropic; uniform sampler2D arm:repeat_enable,filter_linear_mipmap_anisotropic;
uniform float snowk=1.0; uniform vec3 tint:source_color=vec3(1.0); uniform vec3 edge:source_color=vec3(.5); uniform float edge_amt=0.0; uniform float scale=1.0; uniform float nstr=1.0; uniform float keep=.6; uniform float gain=2.0; uniform float metal=0.0; uniform float rough=1.0; uniform float vary=.2; uniform float moss=0.0; uniform vec3 moss_col:source_color=vec3(.105,.125,.045); uniform float dirt=.5; uniform float flex=0.0; uniform float back=0.0; uniform vec3 worn:source_color=vec3(.2); uniform float worn_amt=0.0; uniform float lacq=0.0; uniform float damp=.6;
varying vec3 wp; varying vec3 wn; varying float seed;
void vertex(){ wp=(MODEL_MATRIX*vec4(VERTEX,1.0)).xyz; wn=normalize(mat3(MODEL_MATRIX)*NORMAL); seed=INSTANCE_CUSTOM.x+COLOR.a;
	if(flex>0.0){ float w=COLOR.b*flex; float t=TIME*(1.2+wind.w); vec3 o=vec3(wind.x,0.0,wind.y)*wind.z*(.35+.35*sin(t*1.7+wp.y*3.0+seed*6.0)+.2*sin(t*4.3+wp.x*6.0+wp.z*5.0)); VERTEX+=(inverse(MODEL_MATRIX)*vec4(o*w*.25,0.0)).xyz; } }
void fragment(){ vec3 a,r,nm;
#ifdef SEE
	if(!IN_SHADOW_PASS&&veil(wp,CAMERA_POSITION_WORLD,FRAGCOORD.xy)) discard;
#endif
	 float n=fbm(wp.xz*.9+wp.y*.7), n2=vn(wp.xz*9.0+wp.y*7.0+seed);
#ifdef TRI
	vec3 b=pow(abs(normalize(wn)),vec3(5.0)); b/=(b.x+b.y+b.z); vec3 q=wp*scale+seed*3.7; vec2 u1=q.zy,u2=q.xz,u3=q.xy; a=texture(alb,u1).rgb*b.x+texture(alb,u2).rgb*b.y+texture(alb,u3).rgb*b.z; r=texture(arm,u1).rgb*b.x+texture(arm,u2).rgb*b.y+texture(arm,u3).rgb*b.z;
	vec3 t1=texture(nrm,u1).rgb*2.0-1.0,t2=texture(nrm,u2).rgb*2.0-1.0,t3=texture(nrm,u3).rgb*2.0-1.0; vec3 g=vec3(0.0,t1.y,t1.x)*b.x+vec3(t2.x,0.0,-t2.y)*b.y+vec3(t3.x,t3.y,0.0)*b.z; vec3 N=normalize(normalize(wn)+g*nstr*.9);
#else
	vec2 uv=UV*scale+seed*vec2(3.1,7.7); a=texture(alb,uv).rgb; r=texture(arm,uv).rgb; vec3 N=normalize(wn);
#endif
	float ao=COLOR.r; float l=dot(a,vec3(.33)); a=mix(vec3(mix(l,.27,lacq)),a,keep)*gain*tint; a*=1.0+vary*(fract(seed*7.13)-.5)*2.0; a*=.72+.55*n;
	float coat=lacq;
	if(worn_amt>0.0){ float w=smoothstep(1.02-worn_amt*.62,1.10-worn_amt*.62,n*.62+l*.55+.22*n2+COLOR.g*.35); a=mix(a,worn*(.45+1.1*l),w); coat*=1.0-w; }
	float e=clamp(edge_amt*smoothstep(.14,.5,COLOR.g+.28*(n2-.5)),0.0,1.0); a=mix(a,edge*(.55+.8*l),e*.8);
	a=mix(a,a*vec3(.42,.38,.33),clamp(dirt*(smoothstep(.85,.3,ao)+smoothstep(.55,.8,n)*.35),0.0,1.0));
	float up=N.y; float sl=snowat(wp.y,n)*snowk; float ms=moss*(1.0-sl)*smoothstep(.40,.78,up*.55+n*.62+(1.0-ao)*.18-COLOR.g*.2); a=mix(a,moss_col*(.55+1.3*n2*n+.5*l),ms);
	float wet=wetness*damp*(.6+.4*n); a*=mix(1.0,.62,wet);
	float sn=sl*smoothstep(.30,.62,up+.5*(n-.45)+.10*(n2-.5))*smoothstep(.12,.5,ao); a=mix(a,vec3(.74,.79,.88)*(.88+.16*n2),sn);
	float cr=sl*(1.0-smoothstep(.25,.75,ao))*.85; a=mix(a,vec3(.50,.56,.68),cr); // снег набился в швы и щели
	ALBEDO=a*mix(mix(.42,.86,sl),1.0,ao); METALLIC=metal*(1.0-ms)*(1.0-sn)*(1.0-e*.0); float ro=clamp(mix(r.g*rough,.40+.22*l,coat*(1.0-e))+.25*ms,0.05,1.0); ro=mix(ro,.30,wet*(1.0-ms*.6)*smoothstep(.25,.7,n+up*.15)); ROUGHNESS=mix(ro,.85,sn); SPECULAR=.35*(1.0-.5*ms); AO=mix(.38,1.0,ao); AO_LIGHT_AFFECT=.4;
#ifdef TRI
	NORMAL=normalize((VIEW_MATRIX*vec4(mix(N,normalize(wn),sn*.7),0.0)).xyz)*1.0;
#else
	NORMAL_MAP=texture(nrm,uv).rgb; NORMAL_MAP_DEPTH=nstr*(1.0-.75*sn);
#endif
	if(back>0.0) BACKLIGHT=tint*back; }
