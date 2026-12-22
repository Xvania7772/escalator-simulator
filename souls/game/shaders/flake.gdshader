shader_type spatial;
render_mode unshaded,cull_disabled,shadows_disabled,depth_draw_never;
#include "res://shaders/roofs.gdshaderinc"
uniform vec3 col:source_color=vec3(1.0); uniform float e=.75; uniform float blink=0.0; varying float s;
void vertex(){ s=INSTANCE_CUSTOM.x+float(INSTANCE_ID)*.37; MODELVIEW_MATRIX=VIEW_MATRIX*mat4(INV_VIEW_MATRIX[0],INV_VIEW_MATRIX[1],INV_VIEW_MATRIX[2],MODEL_MATRIX[3]); MODELVIEW_MATRIX=MODELVIEW_MATRIX*mat4(vec4(length(MODEL_MATRIX[0].xyz),0,0,0),vec4(0,length(MODEL_MATRIX[1].xyz),0,0),vec4(0,0,1,0),vec4(0,0,0,1)); if(blink<.5&&under(MODEL_MATRIX[3].xyz)) VERTEX*=0.0; }
void fragment(){ float d=length(UV-.5)*2.0; float b=mix(1.0,smoothstep(.2,1.0,sin(TIME*1.3+s*6.0)),blink); ALBEDO=col*e; ALPHA=smoothstep(1.0,.25,d)*.85*b; }
