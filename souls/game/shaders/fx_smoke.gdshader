shader_type spatial;
render_mode cull_disabled,shadows_disabled,depth_draw_never,blend_mix,diffuse_lambert_wrap;
#include "res://shaders/lib.gdshaderinc"
uniform sampler2D depth_tex:hint_depth_texture,filter_nearest; varying float id;
void vertex(){ mat4 b=mat4(INV_VIEW_MATRIX[0],INV_VIEW_MATRIX[1],INV_VIEW_MATRIX[2],MODEL_MATRIX[3]); float s=length(MODEL_MATRIX[0].xyz); float a=INSTANCE_CUSTOM.x; vec2 p=mat2(vec2(cos(a),sin(a)),vec2(-sin(a),cos(a)))*VERTEX.xy; VERTEX=vec3(p*s,0.0); MODELVIEW_MATRIX=VIEW_MATRIX*b; NORMAL=vec3(0.0,1.0,0.0); id=float(INSTANCE_ID%16); }
void fragment(){ vec2 u=UV*2.0-1.0; float r=length(u); float n=fbm(UV*3.0+id*3.7); float a=smoothstep(1.0,.1,r+(n-.5)*.9)*smoothstep(1.0,.45,r); vec4 q=INV_PROJECTION_MATRIX*vec4(SCREEN_UV*2.0-1.0,texture(depth_tex,SCREEN_UV).r,1.0); a*=smoothstep(0.0,.30,VERTEX.z-q.z/q.w); ALBEDO=COLOR.rgb; ALPHA=a*COLOR.a; ROUGHNESS=1.0; }
