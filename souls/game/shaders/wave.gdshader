shader_type spatial;
render_mode cull_disabled,depth_draw_always;
#include "res://shaders/lib.gdshaderinc"
// Водяной гребень: пологая спина, острый верх, загнутая вперёд губа с рваной пеной
varying vec3 q; // поперёк, вдоль профиля, высота
void vertex(){
	float x=UV.x*2.0-1.0; float s=UV.y; float e=pow(1.0-x*x,1.35); float bump=.84+.16*sin(x*7.0+TIME*5.0)+.08*sin(x*17.0-TIME*9.0);
	float top=1.15*e*bump; float z; float h;
	if(s<.62){ float k=s/.62; h=top*(k*k*(1.6-.6*k)); z=mix(-1.15,.0,k); }
	else { float a=(s-.62)/.38*2.5; h=top*(1.0-(1.0-cos(a))*.23); z=sin(a)*.34*e+a*.05; }
	VERTEX=vec3(x*(1.0+.0*s)*1.725,h,z-x*x*.75); q=vec3(x,s,h);
}
void fragment(){
	vec3 N=normalize(cross(dFdy(VERTEX),dFdx(VERTEX))); if(N.z<0.0) N=-N; NORMAL=N;
	float st=fbm(vec2(q.x*11.0,q.y*3.0-TIME*2.2)); float fine=fbm(vec2(q.x*30.0+TIME,q.y*13.0-TIME*4.0));
	float lip=smoothstep(.60,.88,q.y); float f=smoothstep(.55,.80,lip*.42+st*.45+fine*.30)*mix(.15,1.0,smoothstep(.34,.58,fine)); // пена только на гребне и редкими прожилками
	f=max(f*lip,smoothstep(.60,.74,st)*.30*smoothstep(.2,.7,q.y));
	vec3 deep=mix(vec3(.008,.022,.027),vec3(.015,.060,.066),smoothstep(.25,1.1,q.z)); ALBEDO=mix(deep,vec3(.44,.53,.55),f); ROUGHNESS=mix(.55,.85,f); SPECULAR=.3; EMISSION=vec3(.006,.022,.024)*smoothstep(.4,1.1,q.z)*(1.0-f);
	float edge=smoothstep(1.0,.86,q.y+(st-.5)*.34+(fine-.5)*.22); ALPHA=smoothstep(.0,.16,q.z)*edge*mix(.72,1.0,f);
}
