shader_type spatial;
render_mode unshaded,cull_disabled,shadows_disabled,blend_add,depth_draw_never;
#include "res://shaders/roofs.gdshaderinc"
varying float dd;
void vertex(){ vec3 p=MODEL_MATRIX[3].xyz; dd=smoothstep(1.2,7.0,length(CAMERA_POSITION_WORLD-p)); float on=under(p)?0.0:1.0; vec3 up=normalize(vec3(-.10,1.0,.05)); vec3 v=normalize(CAMERA_POSITION_WORLD-p); vec3 r=normalize(cross(up,v)); VERTEX=(inverse(MODEL_MATRIX)*vec4(p+(r*VERTEX.x+up*VERTEX.y)*on,1.0)).xyz; }
void fragment(){ float a=smoothstep(.5,.0,abs(UV.x-.5))*smoothstep(.0,.35,UV.y)*smoothstep(1.0,.7,UV.y); ALBEDO=vec3(.42,.52,.54)*a*mix(.02,.13,dd); }
