shader_type spatial;
render_mode diffuse_burley;
#include "res://shaders/lib.gdshaderinc"
uniform sampler2D hmap:filter_linear,repeat_disable; uniform sampler2D nmap:filter_linear,repeat_disable; uniform sampler2D splat:filter_linear,repeat_disable;
uniform sampler2D la:source_color,repeat_enable,filter_linear_mipmap_anisotropic; uniform sampler2D ln:hint_normal,repeat_enable,filter_linear_mipmap_anisotropic; uniform sampler2D pa:source_color,repeat_enable,filter_linear_mipmap_anisotropic; uniform sampler2D pn:hint_normal,repeat_enable,filter_linear_mipmap_anisotropic; uniform sampler2D ra:source_color,repeat_enable,filter_linear_mipmap_anisotropic; uniform sampler2D rn:hint_normal,repeat_enable,filter_linear_mipmap_anisotropic; uniform sampler2D ma:source_color,repeat_enable,filter_linear_mipmap_anisotropic; uniform sampler2D mn:hint_normal,repeat_enable,filter_linear_mipmap_anisotropic; uniform sampler2D sn_:hint_normal,repeat_enable,filter_linear_mipmap_anisotropic;
uniform vec4 rect; // x0, z0, 1/ширина, 1/глубина
varying vec3 wp;
void vertex(){ vec3 w=(MODEL_MATRIX*vec4(VERTEX.x,0.0,VERTEX.z,1.0)).xyz; vec2 uv=(w.xz-rect.xy)*rect.zw; w.y=textureLod(hmap,uv,0.0).r-VERTEX.y; vec2 g=textureLod(nmap,uv,0.0).rg*2.0-1.0; NORMAL=vec3(g.x,sqrt(max(.02,1.0-dot(g,g))),g.y); VERTEX.y=w.y; wp=w; }
vec3 two(sampler2D t,vec2 u,float k){ return mix(texture(t,u).rgb,texture(t,mat2(vec2(.82,.57),vec2(-.57,.82))*u*.43+.37).rgb,k); }
void fragment(){ vec2 uv=(wp.xz-rect.xy)*rect.zw; vec4 s=texture(splat,uv); vec2 g=texture(nmap,uv).rg*2.0-1.0; vec3 N=vec3(g.x,sqrt(max(.02,1.0-dot(g,g))),g.y); float n=fbm(wp.xz*.33), n2=fbm(wp.xz*2.7+9.0); float k=smoothstep(.35,.65,vn(wp.xz*.21+4.0));
	vec2 u=wp.xz*.42; vec3 lA=two(la,u,k),lN=two(ln,u,k); vec3 mA=two(ma,u*.9,k),mN=two(mn,u*.9,k); vec3 pA=two(pa,u*.8,k),pN=two(pn,u*.8,k);
	float vill=smoothstep(-222.0,-228.0,wp.z)*smoothstep(-332.0,-322.0,wp.z); float mud=clamp(max(vill*.9,smoothstep(.52,.72,n)*.85),0.0,1.0);
	lA=pow(lA,vec3(1.1))*vec3(.80,.66,.52); vec3 red=vec3(.62,.052,.026)*(.25+1.7*dot(lA,vec3(.5))); lA=mix(lA,red,smoothstep(.10,.55,s.b*(.55+.9*n2))*.9);
	vec3 a=mix(lA,mA*vec3(.72,.62,.50),mud*(1.0-s.b*.7)); vec3 nm=mix(lN,mN,mud); float hp=dot(pA,vec3(.33)); float pk=smoothstep(.30,.62,s.r*(.72+.7*hp+.35*(n2-.5))); a=mix(a,pA*vec3(.60,.52,.44),pk*(1.0-smoothstep(.1,.5,s.b*n2*1.6)*.75)); nm=mix(nm,pN,pk);
	float gm=smoothstep(.50,.74,fbm(wp.xz*.6+20.0)+.12*(1.0-s.g)); a=mix(a,vec3(.085,.105,.035)*(.5+1.5*n2),gm*(1.0-pk*.8)*(1.0-mud*.5)*.8);
	float sl=1.0-N.y; float rk=smoothstep(.20,.34,sl+.16*(n2-.5)); vec2 ru=abs(N.x)>abs(N.z)?wp.zy:wp.xy; vec3 rA=mix(two(ra,wp.xz*.25,k),two(ra,ru*.25,k),smoothstep(.3,.6,sl)); vec3 rN=mix(two(rn,wp.xz*.25,k),two(rn,ru*.25,k),smoothstep(.3,.6,sl)); a=mix(a,rA*vec3(.72,.70,.66),rk); nm=mix(nm,rN,rk);
	float wt=clamp(wetness*(.45+.55*s.a),0.0,1.0); float pud=wetness*smoothstep(.55,.85,s.a+.25*(n2-.5))*s.r*smoothstep(.985,.998,N.y); float under=smoothstep(29.75,29.45,wp.y)*vill; wt=max(wt,under); a*=mix(1.0,.48,wt); a=mix(a,a*.45,pud);
	float sno=snowat(wp.y,n)*smoothstep(.52,.36,sl+.12*(n2-.5))*(1.0-pk*smoothstep(.42,.62,n2+.15*n)*.35); vec3 sN=two(sn_,wp.xz*.3,k); a=mix(a,vec3(.70,.76,.86)*(.86+.2*n2),sno); nm=mix(nm,mix(vec3(.5,.5,1.0),sN,.9),sno); nm=mix(nm,vec3(.5,.5,1.0),pud);
	ALBEDO=a*mix(.28,1.0,s.g); vec3 t=nm*2.0-1.0; vec3 W=normalize(N+vec3(t.x,0.0,-t.y)*.95); NORMAL=normalize((VIEW_MATRIX*vec4(W,0.0)).xyz); ROUGHNESS=mix(mix(mix(.95,.55,wt),.06,pud),.72,sno); SPECULAR=mix(.22,.5,max(pud,sno*.4)); AO=s.g; AO_LIGHT_AFFECT=.45; }
