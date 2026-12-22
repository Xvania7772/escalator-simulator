shader_type spatial;
render_mode cull_disabled,depth_draw_opaque,diffuse_burley,specular_schlick_ggx;
#include "res://shaders/lib.gdshaderinc"
uniform sampler2D scr:hint_screen_texture,filter_linear_mipmap,repeat_disable; uniform sampler2D dep:hint_depth_texture,filter_nearest,repeat_disable; uniform vec3 deep:source_color=vec3(.010,.022,.022); uniform float rain=1.0; uniform vec4 rip[8]; uniform float dark=0.0;
varying vec3 wp;
void vertex(){ wp=(MODEL_MATRIX*vec4(VERTEX,1.0)).xyz; }
float drop(vec2 p,float t){ vec2 i=floor(p),f=fract(p)-.5; float r=h1(i); float q=fract(t*(.6+.5*r)+r*7.0); vec2 c=(vec2(h1(i+3.1),h1(i+8.7))-.5)*.5; float d=length(f-c); float w=q*.42; return sin((d-w)*62.0)*smoothstep(.07,.0,abs(d-w))*(1.0-q)*(1.0-q); }
float hh(vec2 p){ float t=TIME; float v=fbm(p*.55+vec2(t*.10,t*.06))*.55+fbm(p*1.9-vec2(t*.17,-t*.12))*.16; if(rain>0.0) v+=rain*(drop(p*2.3,t)+drop(p*3.7+5.0,t*1.2)*.7)*.022; for(int i=0;i<8;i++){ float a=rip[i].w; if(a>0.0){ float d=distance(p,rip[i].xy); float w=(1.0-a)*rip[i].z*2.6; v+=sin((d-w)*14.0)*exp(-abs(d-w)*4.5)*a*a*.10; } } return v; }
void fragment(){ vec2 e=vec2(.035,0.0); float c=hh(wp.xz); vec3 N=normalize(vec3((c-hh(wp.xz+e.xy))/e.x*.42,1.0,(c-hh(wp.xz+e.yx))/e.x*.42)); vec3 vN=normalize((VIEW_MATRIX*vec4(N,0.0)).xyz);
	vec2 o=N.xz*.035; float z=textureLod(dep,SCREEN_UV+o,0.0).r; vec4 vp=INV_PROJECTION_MATRIX*vec4((SCREEN_UV+o)*2.0-1.0,z,1.0); float dz=-vp.z/vp.w+VERTEX.z; if(dz<0.0){ o=vec2(0.0); z=textureLod(dep,SCREEN_UV,0.0).r; vp=INV_PROJECTION_MATRIX*vec4(SCREEN_UV*2.0-1.0,z,1.0); dz=-vp.z/vp.w+VERTEX.z; }
	float ab=1.0-exp(-max(dz,0.0)*1.9); vec3 bg=textureLod(scr,SCREEN_UV+o,0.0).rgb; float fr=pow(1.0-clamp(dot(vN,VIEW),0.0,1.0),4.0);
	float foam=smoothstep(.10,.0,dz)*smoothstep(.42,.6,fbm(wp.xz*5.0+TIME*.2)); ALBEDO=deep*ab*.6+vec3(.25)*foam*.4; EMISSION=bg*(1.0-ab)*(1.0-fr*.7)*vec3(.72,.82,.78); METALLIC=0.0; ROUGHNESS=.05; SPECULAR=.75; NORMAL=vN; ALPHA=smoothstep(0.0,.03,dz); }
