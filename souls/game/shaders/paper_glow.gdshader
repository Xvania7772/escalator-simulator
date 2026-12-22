shader_type spatial;
render_mode cull_disabled;
#include "res://shaders/lib.gdshaderinc"
uniform vec3 col:source_color=vec3(1.0,.46,.15); uniform float e=5.0; uniform float ribs=0.0; uniform float lit=1.0; uniform float bride=1.0;
varying vec3 wp; varying float on; varying float sd;
void vertex(){ wp=(MODEL_MATRIX*vec4(VERTEX,1.0)).xyz; sd=INSTANCE_CUSTOM.x; float f=INSTANCE_CUSTOM.y; on=f>.9?0.0:(f>.4?bride:1.0); }
void fragment(){ if(!IN_SHADOW_PASS&&veil_(wp,CAMERA_POSITION_WORLD,FRAGCOORD.xy,1.0,2.4)) discard; float n=fbm(UV*7.0+sd*9.0); float fl=.86+.10*sin(TIME*7.3+sd*40.0)+.08*sin(TIME*17.1+sd*90.0)+.10*(vn(vec2(TIME*3.0,sd*50.0))-.5); vec3 a=vec3(.55,.46,.33)*(.5+.8*n)*COLOR.r; float r=ribs>0.0?.65+.35*smoothstep(.1,.5,abs(fract(UV.y*13.0)-.5)*2.0):1.0; float fr=.35+.65*pow(clamp(abs(dot(NORMAL,VIEW)),0.0,1.0),.8); ALBEDO=a*.4; ROUGHNESS=.9; EMISSION=col*e*lit*on*fl*(.55+.75*n)*r*fr; }
