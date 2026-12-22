shader_type spatial;
render_mode unshaded,cull_disabled,depth_draw_never,depth_test_disabled,blend_add,shadows_disabled,fog_disabled;
uniform vec4 col:source_color=vec4(1.0); uniform float t=0.0;
void vertex(){ float s=length(MODEL_MATRIX[0].xyz); MODELVIEW_MATRIX=VIEW_MATRIX*mat4(INV_VIEW_MATRIX[0]*s,INV_VIEW_MATRIX[1]*s,INV_VIEW_MATRIX[2],MODEL_MATRIX[3]); }
void fragment(){ vec2 u=UV*2.0-1.0; float k=sin(t*3.1416); float a=.012*k/(abs(u.y)*abs(u.y)*6.0+abs(u.x)*.25+.012)*smoothstep(1.0,.1,abs(u.x)); float b=.010*k/(abs(u.x)*abs(u.x)*6.0+abs(u.y)*.5+.012)*smoothstep(.6,.05,abs(u.y)); float c=.03*k/(dot(u,u)*8.0+.03)*smoothstep(1.0,.4,length(u)); ALBEDO=col.rgb*(a+b+c)*1.6; }
