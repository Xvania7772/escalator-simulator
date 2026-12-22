shader_type spatial;
render_mode unshaded,cull_disabled,depth_draw_never,blend_add,shadows_disabled,fog_disabled;
void fragment(){ vec2 u=UV*2.0-1.0; float a=smoothstep(1.0,.0,abs(u.x))*smoothstep(1.0,.2,abs(u.y)); ALBEDO=COLOR.rgb*a; }
